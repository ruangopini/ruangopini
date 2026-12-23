import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...corsHeaders, "Content-Type": "application/json" },
});
const allowedCategories = ["Nasional", "Dana BOS", "Guru & Sekolah", "Kebijakan Pendidikan", "Pendidikan Dunia", "Investigasi", "Opini"];
const slugify = (value: string) => value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const jakartaDate = () => { const p = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date()).reduce((o, x) => ({ ...o, [x.type]: x.value }), {} as Record<string, string>); return `${p.year}-${p.month}-${p.day}`; };

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ ok: false, error: "Method not allowed" }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const aiUrl = Deno.env.get("AI_API_URL");
  const aiKey = Deno.env.get("AI_API_KEY");
  const aiModel = Deno.env.get("AI_MODEL");
  if (!supabaseUrl || !anonKey || !serviceKey) return json({ ok: false, error: "Supabase Edge Function secrets are incomplete." }, 500);
  if (!aiUrl || !aiKey || !aiModel) return json({ ok: false, error: "AI provider belum dikonfigurasi pada Edge Function secrets." }, 503);
  if (!aiUrl.startsWith("https://")) return json({ ok: false, error: "AI_API_URL harus menggunakan HTTPS." }, 500);

  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) return json({ ok: false, error: "Authentication required." }, 401);
  const userClient = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authHeader } }, auth: { persistSession: false } });
  const { data: userData, error: userError } = await userClient.auth.getUser();
  if (userError || !userData.user) return json({ ok: false, error: "Invalid or expired session." }, 401);

  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
  const { data: profile, error: profileError } = await admin.from("profiles").select("role,is_active").eq("id", userData.user.id).maybeSingle();
  if (profileError || !profile?.is_active || !["super_admin", "editor"].includes(profile.role)) {
    return json({ ok: false, error: "Akun tidak memiliki hak untuk menjalankan tugas AI." }, 403);
  }

  let input: { staff_code?: string; topic?: string; source_urls?: string[] };
  try { input = await req.json(); } catch { return json({ ok: false, error: "Invalid JSON body." }, 400); }
  const staffCode = String(input.staff_code || "").slice(0, 60);
  const topic = String(input.topic || "").trim().slice(0, 240);
  const sourceUrls = Array.isArray(input.source_urls) ? input.source_urls.slice(0, 8).map(x => String(x).trim()).filter(x => /^https:\/\//i.test(x)).map(x => x.slice(0, 1000)) : [];
  if (!staffCode || topic.length < 5) return json({ ok: false, error: "Pilih karyawan AI dan isi topik minimal 5 karakter." }, 400);

  const { data: staff, error: staffError } = await admin.from("ai_employees").select("code,name,description,system_prompt,is_active").eq("code", staffCode).maybeSingle();
  if (staffError || !staff?.is_active) return json({ ok: false, error: "Karyawan AI tidak tersedia atau sedang nonaktif." }, 400);
  const { data: settings } = await admin.from("site_settings").select("ai_daily_target,ai_daily_max").eq("id", 1).single();
  const hardLimit = Math.max(1, Math.min(5, Number(settings?.ai_daily_max || 5)));
  const dayKey = jakartaDate();
  const { data: allowed, error: quotaError } = await admin.rpc("reserve_ai_daily_quota", { p_day: dayKey, p_limit: hardLimit });
  if (quotaError) return json({ ok: false, error: `Gagal memeriksa kuota AI: ${quotaError.message}` }, 500);
  if (allowed !== true) return json({ ok: false, error: `Batas maksimal ${hardLimit} tugas artikel AI hari ini telah tercapai. Target awal redaksi adalah 2 artikel per hari.` }, 429);

  const { data: run, error: runError } = await admin.from("ai_runs").insert({ staff_code: staff.code, created_by: userData.user.id, topic, source_urls: sourceUrls, status: "running" }).select("id").single();
  if (runError) return json({ ok: false, error: `Tidak dapat mencatat tugas AI: ${runError.message}` }, 500);

  try {
    const systemPrompt = `${staff.system_prompt}\n\nATURAN WAJIB: Hasil adalah DRAF INTERNAL untuk media pendidikan Indonesia. Jangan pernah mengklaim Anda telah membuka atau memverifikasi URL. URL yang diberikan pengguna adalah bahan rujukan awal yang harus diperiksa editor manusia. Jangan menciptakan angka, kutipan, nama narasumber, dokumen, tanggal, atau fakta. Jika data tidak tersedia, tulis [PERLU VERIFIKASI] pada bagian terkait. Jangan menulis tuduhan sebagai fakta. Jangan menerbitkan artikel.\nKembalikan hanya JSON valid dengan properti: title, excerpt, body, category, source_urls. body berupa teks biasa dengan paragraf dipisahkan dua baris.`;
    const userPrompt = `Topik tugas: ${topic}\nURL sumber awal yang diberikan redaksi (belum otomatis diverifikasi):\n${sourceUrls.length ? sourceUrls.join("\n") : "Tidak ada URL sumber yang diberikan."}\n\nSusun draf awal yang berhati-hati dan berimbang. Cantumkan daftar bagian yang masih perlu diverifikasi di dalam body. Kategori harus salah satu dari: ${allowedCategories.join(", ")}.`;
    const response = await fetch(aiUrl, {
      method: "POST",
      headers: { "Authorization": `Bearer ${aiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: aiModel, temperature: 0.3, messages: [{ role: "system", content: systemPrompt }, { role: "user", content: userPrompt }] }),
    });
    if (!response.ok) throw new Error(`AI provider returned ${response.status}: ${(await response.text()).slice(0, 500)}`);
    const completion = await response.json();
    let content = completion?.choices?.[0]?.message?.content;
    if (Array.isArray(content)) content = content.map((part: { text?: string }) => part.text || "").join("\n");
    if (typeof content !== "string" || !content.trim()) throw new Error("AI provider returned an empty response.");
    const cleaned = content.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
    let draft: Record<string, unknown>;
    try { draft = JSON.parse(cleaned); } catch { throw new Error("AI response bukan JSON terstruktur. Periksa konfigurasi model atau format respons provider."); }
    const title = String(draft.title || "").trim().slice(0, 220);
    const excerpt = String(draft.excerpt || "").trim().slice(0, 320);
    const body = String(draft.body || "").trim().slice(0, 30000);
    const category = allowedCategories.includes(String(draft.category)) ? String(draft.category) : "Nasional";
    const modelSources = sourceUrls; // Only retain URLs supplied by the editor; never trust model-invented references.
    if (title.length < 5 || body.length < 80) throw new Error("Draf AI terlalu pendek atau tidak lengkap; tugas tidak disimpan sebagai artikel.");
    const slug = `${slugify(title).slice(0, 150)}-${crypto.randomUUID().slice(0, 8)}`;
    const { data: article, error: articleError } = await admin.from("articles").insert({
      title, slug, category, excerpt, body, author_name: `Draf AI — ${staff.name}`, source_urls: modelSources,
      status: "review", published_at: null,
    }).select("id,title,status").single();
    if (articleError) throw new Error(`Gagal menyimpan draf artikel: ${articleError.message}`);
    await admin.from("ai_runs").update({ status: "completed", article_id: article.id, result_summary: `Draf masuk antrean review: ${title}`, finished_at: new Date().toISOString() }).eq("id", run.id);
    await admin.from("audit_logs").insert({ actor_id: userData.user.id, action: "ai_draft_created", entity_type: "article", entity_id: article.id, details: { staff_code: staff.code, run_id: run.id, title } });
    return json({ ok: true, run_id: run.id, article });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown AI task error";
    await admin.from("ai_runs").update({ status: "failed", error_message: message.slice(0, 1000), finished_at: new Date().toISOString() }).eq("id", run.id);
    return json({ ok: false, error: message, run_id: run.id }, 502);
  }
});
