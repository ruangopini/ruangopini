import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...corsHeaders, "Content-Type": "application/json" },
});
const enc = new TextEncoder();
async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", enc.encode(value));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function getClientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return req.headers.get("cf-connecting-ip") || forwarded || req.headers.get("x-real-ip") || "unknown";
}
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ success: false, error: "Metode tidak didukung." }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceKey) return json({ success: false, error: "Konfigurasi fungsi belum lengkap." }, 500);
  const db = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
  const ip = getClientIp(req);
  const ipHash = await sha256(`${ip}:${serviceKey}`);

  let payload: Record<string, unknown>;
  try { payload = await req.json(); } catch { return json({ success: false, error: "Data permintaan tidak valid." }, 400); }
  const action = String(payload.action || "");

  if (action === "challenge") {
    const { data: allowed, error: limitError } = await db.rpc("check_comment_rate_limit", {
      p_ip_hash: ipHash, p_action: "challenge", p_limit: 8, p_window_seconds: 600,
    });
    if (limitError) return json({ success: false, error: "Pemeriksaan keamanan belum siap." }, 500);
    if (!allowed) return json({ success: false, error: "Terlalu banyak permintaan soal. Coba lagi dalam 10 menit." }, 429);

    const a = crypto.getRandomValues(new Uint8Array(1))[0] % 9 + 1;
    const b = crypto.getRandomValues(new Uint8Array(1))[0] % 9 + 1;
    const id = crypto.randomUUID();
    const answerHash = await sha256(`${id}:${a + b}:${serviceKey}`);
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();
    const { error: insertError } = await db.from("comment_challenges").insert({
      id, ip_hash: ipHash, answer_hash: answerHash, expires_at: expiresAt,
    });
    if (insertError) return json({ success: false, error: "Gagal menyiapkan soal verifikasi." }, 500);
    // Bersihkan tiket verifikasi kedaluwarsa secara berkala.
    await db.from("comment_challenges").delete().lt("expires_at", new Date(Date.now() - 86400000).toISOString());
    return json({ success: true, challenge_id: id, question: `${a} + ${b} = ?` });
  }

  if (action !== "submit") return json({ success: false, error: "Aksi tidak dikenali." }, 400);

  const { data: allowed, error: limitError } = await db.rpc("check_comment_rate_limit", {
    p_ip_hash: ipHash, p_action: "submit", p_limit: 3, p_window_seconds: 900,
  });
  if (limitError) return json({ success: false, error: "Pemeriksaan batas pengiriman gagal." }, 500);
  if (!allowed) return json({ success: false, error: "Batas komentar tercapai. Coba kembali 15 menit lagi." }, 429);

  // Honeypot: bot yang mengisi field tersembunyi tidak diteruskan ke tabel komentar.
  if (String(payload.website || "").trim()) return json({ success: true, message: "Komentar diterima untuk pemeriksaan." });

  const articleId = String(payload.article_id || "").trim();
  const displayName = String(payload.display_name || "").trim();
  const body = String(payload.body || "").trim();
  const challengeId = String(payload.challenge_id || "").trim();
  const answer = String(payload.captcha_answer || "").trim();
  if (!/^[0-9a-f-]{36}$/i.test(articleId) || !/^[0-9a-f-]{36}$/i.test(challengeId)) {
    return json({ success: false, error: "Artikel atau verifikasi tidak valid. Muat ulang halaman." }, 400);
  }
  if (displayName.length < 1 || displayName.length > 80) return json({ success: false, error: "Nama harus berisi 1–80 karakter." }, 400);
  if (body.length < 5 || body.length > 2000) return json({ success: false, error: "Komentar harus berisi 5–2.000 karakter." }, 400);
  if (!/^\d{1,3}$/.test(answer)) return json({ success: false, error: "Jawaban verifikasi harus berupa angka." }, 400);

  const { data: article, error: articleError } = await db.from("articles")
    .select("id").eq("id", articleId).eq("status", "published").maybeSingle();
  if (articleError || !article) return json({ success: false, error: "Berita tidak ditemukan atau tidak sedang terbit." }, 404);

  const answerHash = await sha256(`${challengeId}:${Number(answer)}:${serviceKey}`);
  const { data: ticket, error: ticketError } = await db.from("comment_challenges")
    .update({ consumed_at: new Date().toISOString() })
    .eq("id", challengeId).eq("ip_hash", ipHash).eq("answer_hash", answerHash)
    .is("consumed_at", null).gt("expires_at", new Date().toISOString())
    .select("id").maybeSingle();
  if (ticketError || !ticket) return json({ success: false, error: "Jawaban verifikasi salah atau kedaluwarsa. Silakan coba soal baru." }, 400);

  const { error: insertError } = await db.from("comments").insert({
    article_id: articleId, display_name: displayName, body, status: "pending",
  });
  if (insertError) return json({ success: false, error: "Komentar gagal disimpan. Silakan coba kembali." }, 500);
  return json({ success: true, message: "Komentar diterima dan menunggu pemeriksaan redaksi." });
});
