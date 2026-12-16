import { createClient } from "npm:@supabase/supabase-js@2";
import { Document, Packer, Paragraph, TextRun, HeadingLevel, AlignmentType } from "npm:docx@9.5.1";
import ExcelJS from "npm:exceljs@4.4.0";
import JSZip from "npm:jszip@3.10.1";

const SITE_ORIGIN = "https://gmas50689-web.github.io";
const corsHeaders = {
  "Access-Control-Allow-Origin": SITE_ORIGIN,
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
};
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" },
});
const clean = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);
const slug = (v: string) => v.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 70) || "produk-digital";

function parseJson(raw: string): any {
  const trimmed = raw.trim().replace(/^\x60\x60\x60(?:json)?\s*/i, "").replace(/\s*\x60\x60\x60$/i, "");
  const first = trimmed.indexOf("{");
  const last = trimmed.lastIndexOf("}");
  if (first < 0 || last <= first) throw new Error("Format jawaban AI tidak valid. Silakan ulangi produksi.");
  return JSON.parse(trimmed.slice(first, last + 1));
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return reply({ error: "Gunakan metode POST." }, 405);
  const origin = req.headers.get("Origin");
  if (origin && origin !== SITE_ORIGIN) return reply({ error: "Asal permintaan tidak diizinkan." }, 403);

  let uploadedPath = "";
  let client: any = null;
  try {
    const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    if (!token) return reply({ error: "Sesi Owner tidak ditemukan. Silakan login kembali." }, 401);

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const keys = Deno.env.get("SUPABASE_PUBLISHABLE_KEYS");
    const publicKey = keys ? JSON.parse(keys).default : Deno.env.get("SUPABASE_ANON_KEY");
    const geminiKey = Deno.env.get("GEMINI_API_KEY");
    if (!supabaseUrl || !publicKey || !geminiKey) throw new Error("Konfigurasi Supabase atau AI belum lengkap.");

    client = createClient(supabaseUrl, publicKey, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: authData, error: authError } = await client.auth.getUser(token);
    if (authError || !authData.user) return reply({ error: "Sesi login tidak valid." }, 401);
    const ownerId = authData.user.id;
    const { data: role, error: roleError } = await client.from("user_roles").select("role").eq("id", ownerId).maybeSingle();
    if (roleError || role?.role !== "owner") return reply({ error: "Hanya Owner yang dapat membuat produk." }, 403);

    const body = await req.json();
    const productName = clean(body.product_name, 160);
    const audience = clean(body.audience, 180);
    const brief = clean(body.brief, 2500);
    const productType = clean(body.product_type, 80) || "Paket administrasi guru";
    const price = Number(body.price);
    if (productName.length < 4 || audience.length < 3 || brief.length < 12 || !Number.isSafeInteger(price) || price < 1000 || price > 100000000) {
      return reply({ error: "Lengkapi nama produk, calon pengguna, uraian minimal 12 karakter, dan harga Rp1.000–Rp100.000.000." }, 400);
    }

    const prompt = [
      "Anda adalah tim pengembang produk digital AIBCC Global yang teliti dan bertanggung jawab.",
      "Buat paket produk digital Bahasa Indonesia yang benar-benar dapat diedit dan digunakan. Jangan mengklaim sudah divalidasi atau resmi.",
      "Kembalikan HANYA JSON valid, tanpa markdown, dengan struktur:",
      '{"description":"deskripsi produk 2-4 kalimat","sections":[{"heading":"Judul bagian","paragraphs":["paragraf..."],"bullets":["butir..."]}],"worksheets":[{"name":"Nama lembar kerja","headers":["Kolom 1","Kolom 2"],"rows":[["isi","isi"]]}],"review_notes":["hal yang wajib diperiksa sebelum dijual"]}',
      "Buat 5-8 bagian, isi praktis dan cukup lengkap, minimal 3 paragraf atau butir per bagian. Buat 1-3 worksheet yang berguna bila sesuai; bila tidak relevan gunakan array kosong.",
      "Jangan mengarang regulasi, kutipan, sumber, data pasar, atau jaminan hasil. Untuk bahan pendidikan, tulis sebagai draf yang perlu ditelaah guru dan disesuaikan dengan kurikulum/satuan pendidikan. Gunakan bahasa ramah, instruksi jelas, dan contoh yang konkret.",
      "Nama produk: " + productName,
      "Jenis produk: " + productType,
      "Target pengguna: " + audience,
      "Kebutuhan/brief: " + brief,
    ].join("\n\n");

    const aiResponse = await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=" + encodeURIComponent(geminiKey), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.45, maxOutputTokens: 6500, responseMimeType: "application/json" },
      }),
    });
    const aiData = await aiResponse.json();
    if (!aiResponse.ok) throw new Error(aiData?.error?.message || "AI gagal menyusun materi produk.");
    const raw = aiData?.candidates?.[0]?.content?.parts?.map((p: any) => p.text || "").join("\n") || "";
    const content = parseJson(raw);
    if (!Array.isArray(content.sections) || content.sections.length < 3) throw new Error("Materi yang dihasilkan belum cukup lengkap. Silakan ulangi.");

    const children: any[] = [
      new Paragraph({ text: productName, heading: HeadingLevel.TITLE, alignment: AlignmentType.CENTER, spacing: { after: 260 } }),
      new Paragraph({ text: "AIBCC GLOBAL • DRAF PRODUK DIGITAL", alignment: AlignmentType.CENTER, spacing: { after: 300 } }),
      new Paragraph({ children: [new TextRun({ text: "Target pengguna: ", bold: true }), new TextRun(audience)], spacing: { after: 160 } }),
      new Paragraph({ text: clean(content.description, 1200), spacing: { after: 300 } }),
    ];
    for (const section of content.sections.slice(0, 12)) {
      const heading = clean(section?.heading, 180);
      if (heading) children.push(new Paragraph({ text: heading, heading: HeadingLevel.HEADING_1, spacing: { before: 260, after: 120 } }));
      for (const paragraph of (Array.isArray(section?.paragraphs) ? section.paragraphs : []).slice(0, 12)) {
        const value = clean(paragraph, 3000);
        if (value) children.push(new Paragraph({ text: value, spacing: { after: 130 } }));
      }
      for (const bullet of (Array.isArray(section?.bullets) ? section.bullets : []).slice(0, 20)) {
        const value = clean(bullet, 1000);
        if (value) children.push(new Paragraph({ text: value, bullet: { indent: 360 }, spacing: { after: 80 } }));
      }
    }
    if (Array.isArray(content.review_notes) && content.review_notes.length) {
      children.push(new Paragraph({ text: "CATATAN PENINJAUAN SEBELUM DIPUBLIKASIKAN", heading: HeadingLevel.HEADING_1, spacing: { before: 300 } }));
      for (const note of content.review_notes.slice(0, 12)) {
        const value = clean(note, 1000);
        if (value) children.push(new Paragraph({ text: value, bullet: { indent: 360 } }));
      }
    }
    children.push(new Paragraph({ text: "Status: DRAF. Periksa fakta, ejaan, hak penggunaan aset, kesesuaian kebutuhan pengguna, dan kelengkapan sebelum produk diterbitkan atau dijual.", spacing: { before: 350 } }));
    const doc = new Document({ sections: [{ properties: {}, children }] });
    const docxBytes = new Uint8Array(await Packer.toBuffer(doc));

    const workbook = new ExcelJS.Workbook();
    workbook.creator = "AIBCC Global";
    workbook.created = new Date();
    const sheets = Array.isArray(content.worksheets) ? content.worksheets.slice(0, 5) : [];
    for (let i = 0; i < sheets.length; i++) {
      const spec = sheets[i] || {};
      const ws = workbook.addWorksheet(clean(spec.name, 28) || `Lembar ${i + 1}`);
      const headers = Array.isArray(spec.headers) ? spec.headers.slice(0, 16).map((v: any) => clean(v, 80)) : [];
      if (headers.length) ws.addRow(headers);
      for (const row of (Array.isArray(spec.rows) ? spec.rows : []).slice(0, 100)) {
        ws.addRow((Array.isArray(row) ? row : []).slice(0, headers.length || 16).map((v: any) => clean(v, 500)));
      }
      ws.views = [{ state: "frozen", ySplit: headers.length ? 1 : 0 }];
      ws.columns = headers.map(() => ({ width: 22 }));
    }
    if (sheets.length === 0) {
      const ws = workbook.addWorksheet("Catatan");
      ws.addRow(["Catatan"]);
      ws.addRow(["Produk ini belum memerlukan lembar kerja spreadsheet khusus."]);
    }
    const xlsxBytes = new Uint8Array(await workbook.xlsx.writeBuffer());

    const zip = new JSZip();
    zip.file("Panduan_Produk.docx", docxBytes);
    zip.file("Lembar_Kerja.xlsx", xlsxBytes);
    zip.file("PETUNJUK.txt", [
      "AIBCC GLOBAL - PAKET PRODUK DIGITAL",
      "Status: DRAF - belum disetujui untuk penjualan.",
      "Periksa isi, rumus, fakta, ejaan, dan kesesuaian target pengguna.",
      "Untuk produk pendidikan, guru perlu menelaah dan menyesuaikan materi dengan kurikulum dan kondisi satuan pendidikan.",
      "Jangan mengunggah data pribadi peserta didik atau data sensitif ke dalam lembar kerja.",
    ].join("\n"));
    const zipBytes = await zip.generateAsync({ type: "uint8array", compression: "DEFLATE", compressionOptions: { level: 6 } });

    const folder = crypto.randomUUID();
    uploadedPath = ownerId + "/" + folder + "/" + slug(productName) + ".zip";
    const { error: uploadError } = await client.storage.from("aibcc-digital-products").upload(uploadedPath, zipBytes, {
      upsert: false, contentType: "application/zip",
    });
    if (uploadError) throw new Error("File produk gagal disimpan: " + uploadError.message);

    const { data: saved, error: insertError } = await client.from("business_products").insert({
      owner_id: ownerId,
      name: productName,
      description: clean(content.description, 2000) || "Paket produk digital AIBCC Global.",
      price,
      status: "draft",
      digital_file_path: uploadedPath,
    }).select("id,name,status,digital_file_path").single();
    if (insertError) throw new Error("File tersimpan tetapi data produk gagal dibuat: " + insertError.message);

    return reply({
      success: true,
      status: "draft",
      product: { id: saved.id, name: saved.name, status: saved.status },
      files: ["Panduan_Produk.docx", "Lembar_Kerja.xlsx", "PETUNJUK.txt"],
      message: "Paket berhasil dibuat dan disimpan sebagai draf. Periksa isi sebelum mengubah status menjadi aktif.",
    });
  } catch (error) {
    if (uploadedPath && client) {
      try { await client.storage.from("aibcc-digital-products").remove([uploadedPath]); } catch (_) { /* best effort cleanup */ }
    }
    console.error("product-factory:", error);
    return reply({ error: error instanceof Error ? error.message : "Produksi produk gagal." }, 500);
  }
});
