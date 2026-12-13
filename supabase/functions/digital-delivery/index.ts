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
