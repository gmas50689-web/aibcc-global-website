import { createClient } from "npm:@supabase/supabase-js@2";

const SITE_ORIGIN = "https://gmas50689-web.github.io";
const corsHeaders = {
  "Access-Control-Allow-Origin": SITE_ORIGIN,
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
};

const json = (body: unknown, status = 200, extra: Record<string,string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json", ...extra },
  });

const hex = (buffer: ArrayBuffer) =>
  Array.from(new Uint8Array(buffer)).map((b) => b.toString(16).padStart(2, "0")).join("");

async function sha512(value: string) {
  return hex(await crypto.subtle.digest("SHA-512", new TextEncoder().encode(value)));
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Gunakan metode POST." }, 405);

  const url = new URL(req.url);
  const isNotification = url.pathname.endsWith("/notification");
  const origin = req.headers.get("Origin");
  if (!isNotification && origin !== SITE_ORIGIN) {
    return json({ error: "Asal permintaan tidak diizinkan." }, 403);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const serverKey = Deno.env.get("MIDTRANS_SERVER_KEY");
  const signatureSecret = Deno.env.get("MIDTRANS_SIGNATURE_KEY");
  if (!supabaseUrl || !serviceKey) return json({ error: "Konfigurasi backend Supabase belum lengkap." }, 503);

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  try {
    const body = await req.json();

    if (isNotification) {
      if (!signatureSecret) return json({ error: "MIDTRANS_SIGNATURE_KEY belum dipasang." }, 503);
      const orderId = String(body.order_id || "");
      const statusCode = String(body.status_code || "");
      const grossAmount = String(body.gross_amount || "");
      const signature = String(body.signature_key || "").toLowerCase();
      if (!orderId || !statusCode || !grossAmount || !signature) {
        return json({ error: "Payload notifikasi tidak lengkap." }, 400);
      }
      const expected = await sha512(orderId + statusCode + grossAmount + signatureSecret);
      if (expected.length !== signature.length || expected !== signature) {
        return json({ error: "Signature notifikasi tidak valid." }, 401);
      }

      const { data: order, error: orderError } = await admin
        .from("store_orders").select("*").eq("provider_order_id", orderId).maybeSingle();
      if (orderError) throw orderError;
      if (!order) return json({ error: "Pesanan tidak ditemukan." }, 404);
      if (Number(grossAmount) !== Number(order.amount)) {
        return json({ error: "Nominal notifikasi tidak sesuai pesanan." }, 400);
      }

      const transactionStatus = String(body.transaction_status || "");
      const fraudStatus = String(body.fraud_status || "").toLowerCase();
      let nextStatus = "pending";
      // Only accept successful statuses with Midtrans' documented success code
      // and an accepted fraud result when that field is present.
      if (
        statusCode === "200" &&
        (transactionStatus === "settlement" ||
          (transactionStatus === "capture" && fraudStatus === "accept")) &&
        (!body.fraud_status || fraudStatus === "accept")
      ) {
        nextStatus = "paid";
      } else if (transactionStatus === "deny") nextStatus = "failed";
      else if (transactionStatus === "expire") nextStatus = "expired";
      else if (transactionStatus === "cancel") nextStatus = "cancelled";

      // Status paid tidak boleh diturunkan oleh notifikasi lama yang datang terlambat.
      if (order.payment_status !== "paid" || nextStatus === "paid") {
        const { error: updateError } = await admin.from("store_orders").update({
          payment_status: order.payment_status === "paid" ? "paid" : nextStatus,
          provider_transaction_id: body.transaction_id || order.provider_transaction_id,
          payment_type: body.payment_type || order.payment_type,
          paid_at: nextStatus === "paid" ? (order.paid_at || new Date().toISOString()) : order.paid_at,
          updated_at: new Date().toISOString(),
        }).eq("id", order.id);
        if (updateError) throw updateError;
      }

      if (nextStatus === "paid") {
        const { error: financeError } = await admin.from("finance_transactions").upsert({
          owner_id: order.owner_id,
          type: "income",
          description: "Pembayaran pesanan " + order.product_name + " (" + order.provider_order_id + ")",
          amount: order.amount,
          source_order_id: order.id,
        }, { onConflict: "source_order_id", ignoreDuplicates: true });
        if (financeError) throw financeError;
      }
      return json({ success: true, received: true });
    }

    if (!serverKey) return json({ error: "MIDTRANS_SERVER_KEY Sandbox belum dipasang pada Supabase Secrets." }, 503);

    const productId = String(body.product_id || "");
    const customerName = String(body.customer_name || "").trim().slice(0, 120);
    const customerEmail = String(body.customer_email || "").trim().slice(0, 200);
    const customerPhone = String(body.customer_phone || "").trim().slice(0, 30);
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(productId)) {
      return json({ error: "Produk tidak valid." }, 400);
    }
    if (customerName.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail)) {
      return json({ error: "Nama dan email pembeli wajib diisi dengan benar." }, 400);
    }

    const { data: product, error: productError } = await admin
      .from("business_products").select("id,owner_id,name,price,status")
      .eq("id", productId).eq("status", "active").maybeSingle();
    if (productError) throw productError;
    if (!product) return json({ error: "Produk tidak ditemukan atau belum tersedia." }, 404);
    const amount = Number(product.price);
    if (!Number.isSafeInteger(amount) || amount <= 0) {
      return json({ error: "Harga produk harus berupa angka Rupiah bulat lebih dari nol." }, 400);
    }

    const orderId = "AIBCC-" + Date.now().toString(36).toUpperCase() + "-" + crypto.randomUUID().slice(0, 8).toUpperCase();
    const { data: order, error: insertError } = await admin.from("store_orders").insert({
      owner_id: product.owner_id,
      product_id: product.id,
      product_name: product.name,
      customer_name: customerName,
      customer_email: customerEmail,
      customer_phone: customerPhone || null,
      amount,
      provider: "midtrans",
      provider_order_id: orderId,
      payment_status: "pending",
    }).select("id").single();
    if (insertError) throw insertError;

    const auth = btoa(serverKey + ":");
    const midtransResponse = await fetch("https://app.sandbox.midtrans.com/snap/v1/transactions", {
      method: "POST",
      headers: {
        "Accept": "application/json",
        "Content-Type": "application/json",
        "Authorization": "Basic " + auth,
      },
      body: JSON.stringify({
        transaction_details: { order_id: orderId, gross_amount: amount },
        customer_details: {
          first_name: customerName,
          email: customerEmail,
          phone: customerPhone || undefined,
        },
        item_details: [{ id: product.id, price: amount, quantity: 1, name: String(product.name).slice(0, 50) }],
        callbacks: {
          finish: "https://gmas50689-web.github.io/aibcc-global-website/?delivery=1",
        },
      }),
    });
    const midtransData = await midtransResponse.json().catch(() => ({}));
    if (!midtransResponse.ok || !midtransData.redirect_url || !midtransData.token) {
      await admin.from("store_orders").update({ payment_status: "failed", updated_at: new Date().toISOString() }).eq("id", order.id);
      const providerMessage = Array.isArray(midtransData.error_messages)
        ? midtransData.error_messages.join(" | ")
        : (typeof midtransData.message === "string" ? midtransData.message : "Respons Midtrans tidak memuat token/URL pembayaran.");
      console.error("Midtrans Snap rejected checkout", {
        http_status: midtransResponse.status,
        provider_message: providerMessage,
        order_id: orderId,
      });
      return json({
        error: "Midtrans menolak pembuatan sesi (HTTP " + midtransResponse.status + "): " + providerMessage,
      }, 502);
    }

    const { error: saveError } = await admin.from("store_orders").update({
      snap_token: midtransData.token,
      redirect_url: midtransData.redirect_url,
      updated_at: new Date().toISOString(),
    }).eq("id", order.id);
    if (saveError) throw saveError;

    return json({ success: true, order_id: orderId, redirect_url: midtransData.redirect_url });
  } catch (error) {
    console.error("midtrans-gateway:", error);
    return json({ error: error instanceof Error ? error.message : "Terjadi kesalahan pada gateway pembayaran." }, 500);
  }
});
