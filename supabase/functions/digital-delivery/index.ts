import { createClient } from "npm:@supabase/supabase-js@2";

const SITE_ORIGIN = "https://gmas50689-web.github.io";
const corsHeaders = {
  "Access-Control-Allow-Origin": SITE_ORIGIN,
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
};

const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: {
    ...corsHeaders,
    "Content-Type": "application/json",
    "Cache-Control": "no-store, private",
  },
});

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return reply({ error: "Gunakan metode POST." }, 405);

  const origin = req.headers.get("Origin");
  if (origin && origin !== SITE_ORIGIN) return reply({ error: "Asal permintaan tidak diizinkan." }, 403);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceKey) return reply({ error: "Layanan unduhan belum dikonfigurasi." }, 503);

  try {
    const body = await req.json();
    const orderId = String(body.order_id || "").trim().slice(0, 120);
    const email = String(body.email || "").trim().toLowerCase().slice(0, 200);
    if (!orderId || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return reply({ error: "Masukkan nomor pesanan dan email yang benar." }, 400);
    }

    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const clientIp = req.headers.get("cf-connecting-ip")
      || req.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
      || "unknown";
    const ipDigest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(clientIp));
    const ipHash = Array.from(new Uint8Array(ipDigest))
      .map((byte) => byte.toString(16).padStart(2, "0")).join("");
    const since = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    const { count, error: rateReadError } = await admin
      .from("digital_delivery_attempts")
      .select("id", { count: "exact", head: true })
      .eq("ip_hash", ipHash)
      .gte("created_at", since);
    if (rateReadError) throw rateReadError;
    if ((count || 0) >= 10) {
      return reply({ error: "Terlalu banyak percobaan. Silakan coba lagi sekitar 10 menit." }, 429);
    }
    const { error: rateWriteError } = await admin
      .from("digital_delivery_attempts").insert({ ip_hash: ipHash });
    if (rateWriteError) throw rateWriteError;

    const { data: order, error: orderError } = await admin
      .from("store_orders")
      .select("id,owner_id,product_id,customer_email,payment_status")
      .eq("provider_order_id", orderId)
      .maybeSingle();

    if (orderError) throw orderError;
    if (!order || String(order.customer_email || "").trim().toLowerCase() !== email
      || order.payment_status !== "paid") {
      return reply({ error: "Pesanan tidak ditemukan atau pembayaran belum terkonfirmasi. Periksa kembali nomor pesanan dan email." }, 404);
    }

    const { data: product, error: productError } = await admin
      .from("business_products")
      .select("name,digital_file_path")
      .eq("id", order.product_id)
      .eq("owner_id", order.owner_id)
      .maybeSingle();

    if (productError) throw productError;
    const path = String(product?.digital_file_path || "");
    if (!path || !path.startsWith(order.owner_id + "/")) {
      return reply({ error: "Berkas produk belum tersedia. Silakan hubungi pengelola dengan nomor pesanan Anda." }, 409);
    }

    const { data: signed, error: signedError } = await admin.storage
      .from("aibcc-digital-products")
      .createSignedUrl(path, 600, { download: true });

    if (signedError || !signed?.signedUrl) throw signedError || new Error("Tautan unduhan tidak dapat dibuat.");

    return reply({
      success: true,
      product_name: product.name,
      download_url: signed.signedUrl,
      expires_in_seconds: 600,
    });
  } catch (error) {
    console.error("digital-delivery:", error);
    return reply({ error: "Terjadi gangguan saat menyiapkan unduhan. Silakan coba kembali." }, 500);
  }
});
