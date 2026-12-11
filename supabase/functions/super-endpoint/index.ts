import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const agentGuidance: Record<string, string> = {
  ceo: "Bertindak sebagai AI CEO Assistant. Analisis tujuan bisnis, prioritas, risiko, dan berikan keputusan strategis yang praktis.",
  content: "Bertindak sebagai AI Content Creator. Buat konten yang menarik, jelas, orisinal, sesuai audiens dan siap digunakan.",
  designer: "Bertindak sebagai AI Graphic Designer. Buat konsep desain rinci: tujuan, ukuran, komposisi, warna, tipografi, elemen visual, dan prompt gambar bila relevan.",
  finance: "Bertindak sebagai AI Finance Analyst. Analisis angka dan asumsi secara hati-hati. Tampilkan perhitungan, temuan, risiko, dan rekomendasi. Jangan mengarang data.",
  product: "Bertindak sebagai AI Product Creator. Rancang produk digital yang bernilai, target pengguna, fitur, isi produk, proses pembuatan, dan strategi monetisasi.",
  researcher: "Bertindak sebagai AI Market Researcher. Susun riset pasar, segmen pelanggan, kebutuhan, pesaing, peluang, dan keterbatasan informasi.",
  sales: "Bertindak sebagai AI Sales Manager. Susun strategi penjualan, pendekatan pelanggan, tindak lanjut, dan target yang terukur.",
  seo: "Bertindak sebagai AI SEO Specialist. Optimalkan kata kunci, judul, deskripsi, struktur konten, dan strategi SEO secara etis.",
};

Deno.serve(async (req: Request) => {
  let failureClient: any = null;
  let failureTaskId = "";
  let failureOwnerId = "";
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Gunakan metode POST." }), {
      status: 405, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  try {
    const authHeader = req.headers.get("Authorization") || "";
    const token = authHeader.replace(/^Bearer\s+/i, "");
    if (!token) throw new Error("Sesi login tidak ditemukan. Silakan login kembali.");

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const publishableKeys = Deno.env.get("SUPABASE_PUBLISHABLE_KEYS");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const supabaseKey = publishableKeys
      ? JSON.parse(publishableKeys).default
      : anonKey;
    const geminiKey = Deno.env.get("GEMINI_API_KEY");

    if (!supabaseUrl || !supabaseKey) throw new Error("Konfigurasi Supabase belum tersedia.");
    if (!geminiKey) throw new Error("GEMINI_API_KEY belum dipasang pada Secrets Supabase.");

    const supabase = createClient(supabaseUrl, supabaseKey, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    });

    failureClient = supabase;
    const { data: userData, error: userError } = await supabase.auth.getUser(token);
    if (userError || !userData.user) throw new Error("Sesi login tidak valid.");

    const { data: roleRow, error: roleError } = await supabase
      .from("user_roles").select("role").eq("id", userData.user.id).maybeSingle();
    if (roleError || roleRow?.role !== "owner") {
      return new Response(JSON.stringify({ error: "Hanya Owner yang dapat menjalankan AI." }), {
        status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    failureOwnerId = userData.user.id;
    const body = await req.json();
    const taskId = String(body.task_id || "");
    failureTaskId = taskId;
    if (!taskId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(taskId)) {
      throw new Error("ID tugas tidak valid.");
    }

    const { data: task, error: taskError } = await supabase
      .from("ai_tasks").select("*").eq("id", taskId)
      .eq("owner_id", userData.user.id).maybeSingle();
    if (taskError || !task) throw new Error("Tugas tidak ditemukan atau bukan milik Owner.");
    if (!["pending", "rejected"].includes(task.status)) {
      return new Response(JSON.stringify({ error: "Tugas tidak dapat dijalankan pada status saat ini." }), {
        status: 409, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    if (String(task.title || "").length > 200 || String(task.instruction || "").length > 16000) {
      throw new Error("Judul atau instruksi tugas terlalu panjang. Batasi judul 200 dan instruksi 16.000 karakter.");
    }

    // Klaim tugas secara atomik agar tugas yang sama tidak diproses dua kali.
    const { data: claimedTask, error: startError } = await supabase.from("ai_tasks")
      .update({ status: "in_progress", updated_at: new Date().toISOString() })
      .eq("id", taskId).eq("owner_id", userData.user.id)
      .in("status", ["pending", "rejected"]).select("id").maybeSingle();
    if (startError) throw startError;
    if (!claimedTask) {
      return new Response(JSON.stringify({ error: "Tugas sudah diproses atau statusnya telah berubah. Muat ulang daftar tugas." }), {
        status: 409, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const guidance = agentGuidance[task.agent_key] || "Bertindak sebagai asisten AI bisnis profesional.";
    const prompt = [
      "Anda adalah bagian dari AIBCC Global, sebuah platform asisten bisnis digital.",
      guidance,
      "Jawab dalam Bahasa Indonesia. Berikan hasil yang terstruktur, konkret, dan dapat ditindaklanjuti.",
      "Jangan mengklaim telah melakukan tindakan di luar percakapan. Jika data kurang, nyatakan asumsi dan data yang dibutuhkan.",
      "",
      "Judul tugas: " + task.title,
      "Instruksi Owner: " + task.instruction,
    ].join("\n");

    const aiResponse = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=" + encodeURIComponent(geminiKey),
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.6, maxOutputTokens: 1800 },
        }),
      },
    );

    const aiData = await aiResponse.json();
    if (!aiResponse.ok) {
      const providerMessage = aiData?.error?.message || "Layanan AI gagal memproses permintaan.";
      throw new Error(providerMessage);
    }

    const result = aiData?.candidates?.[0]?.content?.parts
      ?.map((part: { text?: string }) => part.text || "").join("\n").trim();
    if (!result) throw new Error("AI tidak mengembalikan hasil. Coba ulangi tugas.");

    const { error: saveError } = await supabase.from("ai_tasks").update({
      status: "review",
      result,
      updated_at: new Date().toISOString(),
    }).eq("id", taskId).eq("owner_id", userData.user.id);
    if (saveError) throw saveError;

    return new Response(JSON.stringify({ success: true, status: "review", result }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    // Kegagalan teknis bukan penolakan Owner. Kembalikan tugas ke pending
    // agar Owner dapat menjalankannya kembali dari Task Center.
    if (failureClient && failureTaskId && failureOwnerId) {
      const { error: resetError } = await failureClient.from("ai_tasks")
        .update({ status: "pending", updated_at: new Date().toISOString() })
        .eq("id", failureTaskId).eq("owner_id", failureOwnerId).eq("status", "in_progress");
      if (resetError) console.error("Gagal mengembalikan status tugas:", resetError);
    }
    return new Response(JSON.stringify({ error: error instanceof Error ? error.message : "Terjadi kesalahan." }), {
      status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
