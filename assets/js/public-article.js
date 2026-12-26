
function ensureAdLightbox() {
  if (document.getElementById("roAdLightbox")) return;

  const style = document.createElement("style");
  style.id = "roAdLightboxStyle";
  style.textContent = `
    .ro-ad-card{display:flex;flex-direction:column;gap:8px;padding:12px;border:1px solid #e5e7eb;background:#fff;border-radius:10px}
    .ro-ad-card img{display:block;max-width:100%;height:auto;max-height:260px;object-fit:contain;margin:auto;border-radius:6px}
    .ro-ad-card button{cursor:pointer;border:0;border-radius:6px;padding:9px 12px;background:#102f50;color:#fff;font-weight:700}
    .ro-ad-card .ro-ad-label{font-size:10px;letter-spacing:.12em;color:#9a6b24;font-weight:800}
    .ro-ad-lightbox{position:fixed;inset:0;z-index:99999;background:rgba(5,18,32,.88);display:flex;align-items:center;justify-content:center;padding:18px}
    .ro-ad-lightbox[hidden]{display:none}
    .ro-ad-lightbox-panel{position:relative;max-width:min(94vw,900px);max-height:92vh;background:#fff;border-radius:12px;padding:18px;display:flex;flex-direction:column;align-items:center;gap:14px}
    .ro-ad-lightbox-panel img{max-width:100%;max-height:72vh;width:auto;height:auto;object-fit:contain}
    .ro-ad-lightbox-close{position:absolute;right:8px;top:8px;width:38px;height:38px;border-radius:50%;border:0;background:#102f50;color:#fff;font-size:24px;cursor:pointer}
    .ro-ad-lightbox-visit{display:inline-block;background:#df8b25;color:#fff;text-decoration:none;padding:11px 18px;border-radius:6px;font-weight:800}
    .ro-ad-click{cursor:zoom-in;border:0;background:transparent;padding:0;width:100%;display:block}
    .ro-mobile-ad{display:none}
    @media(max-width:600px){
      .ro-mobile-ad{display:block;position:relative;margin:12px auto;max-width:100%}
      .ro-mobile-ad .ro-ad-card img{max-height:100px}
    }
  `;
  document.head.appendChild(style);

  const box = document.createElement("div");
  box.id = "roAdLightbox";
  box.className = "ro-ad-lightbox";
  box.hidden = true;
  box.innerHTML = `
    <div class="ro-ad-lightbox-panel" role="dialog" aria-modal="true" aria-label="Iklan">
      <button class="ro-ad-lightbox-close" type="button" aria-label="Tutup">×</button>
      <img alt="">
      <strong class="ro-ad-lightbox-title"></strong>
      <a class="ro-ad-lightbox-visit" hidden target="_blank" rel="noopener noreferrer sponsored">Kunjungi Iklan ↗</a>
    </div>
  `;
  document.body.appendChild(box);

  const close = () => {
    box.hidden = true;
    box.querySelector("img").removeAttribute("src");
  };

  box.querySelector(".ro-ad-lightbox-close").addEventListener("click", close);

  box.addEventListener("click", (e) => {
    if (e.target === box) close();
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !box.hidden) close();
  });
}

function showAdLightbox(ad) {
  ensureAdLightbox();

  const box = document.getElementById("roAdLightbox");
  const img = box.querySelector("img");

  img.src = ad.image_url;
  img.alt = ad.title || "Iklan RUANG OPINI";

  box.querySelector(".ro-ad-lightbox-title").textContent =
    ad.title || "Iklan";

  const visit = box.querySelector(".ro-ad-lightbox-visit");
  let target = "";

  try {
    const u = new URL(String(ad.target_url || "").trim());
    if (["http:", "https:"].includes(u.protocol)) target = u.href;
  } catch (_) {}

  visit.hidden = !target;

  if (target) visit.href = target;
  else visit.removeAttribute("href");

  box.hidden = false;
}

async function getLiveAds() {
  if (!RO.client) return [];

  const now = new Date().toISOString();

  const { data, error } = await RO.client
    .from("ads")
    .select(
      "id,title,image_url,target_url,placement,starts_at,ends_at,status,payment_status"
    )
    .eq("status", "active")
    .eq("payment_status", "paid")
    .lte("starts_at", now)
    .gte("ends_at", now)
    .order("starts_at", { ascending: false });

  if (error) throw error;

  return data || [];
}

function renderAdCard(ad, extraClass = "") {
  const title = String(ad.title || "Iklan RUANG OPINI");

  return `
    <div class="ro-ad-card ${extraClass}">
      <span class="ro-ad-label">IKLAN · RUANG KEMITRAAN</span>
      <button class="ro-ad-click" type="button" aria-label="Lihat iklan ${RO.esc(title)}">
        <img src="${RO.esc(ad.image_url)}" alt="${RO.esc(title)}" loading="lazy">
      </button>
      <strong>${RO.esc(title)}</strong>
    </div>
  `;
}

function bindAdClicks(root = document) {
  root.querySelectorAll(".ro-ad-click").forEach((btn) => {
    if (btn.dataset.bound) return;

    btn.dataset.bound = "1";

    btn.addEventListener("click", () => {
      const id = btn.dataset.adId;
      const ad = window.__roLiveAds?.find(
        (x) => String(x.id) === String(id)
      );

      if (ad) showAdLightbox(ad);
    });
  });
}

(async () => {
  const id = new URLSearchParams(location.search).get("id");
  const host = RO.$("#articleDetail");
  const related = RO.$("#relatedNews");

  if (!host) {
    console.error("Elemen #articleDetail tidak ditemukan.");
    return;
  }

  if (!id) {
    host.innerHTML = `
      <div class="empty-state">
        <strong>Artikel tidak ditemukan.</strong>
        <p>Silakan kembali ke arsip berita.</p>
      </div>
    `;
    return;
  }

  const { data, error } =
    (await RO.client
      ?.from("articles")
      .select(
        "id,title,category,excerpt,body,cover_image,author_name,location,source_urls,published_at"
      )
      .eq("id", id)
      .eq("status", "published")
      .maybeSingle()) || {
      data: null,
      error: new Error("Supabase belum dikonfigurasi"),
    };

  if (error || !data) {
    RO.showConfigMessage(host);
    return;
  }

  document.title = `${data.title} — RUANG OPINI`;

  const sources = Array.isArray(data.source_urls)
    ? data.source_urls.filter((s) => /^https:\/\//i.test(String(s)))
    : [];

  host.innerHTML = `
    <header class="article-head">
      <span class="tag">${RO.esc(data.category)}</span>
      <h1>${RO.esc(data.title)}</h1>
      <p class="article-dek">${RO.esc(data.excerpt || "")}</p>
      <div class="meta">
        ${RO.esc(data.author_name || "Redaksi RUANG OPINI")}
        · ${RO.fmtDate(data.published_at)}
        ${data.location ? " · " + RO.esc(data.location) : ""}
      </div>
    </header>

    <img
      class="article-cover"
      src="${RO.esc(data.cover_image || "assets/img/hero-education.svg")}"
      alt="${RO.esc(data.title)}"
    >

    <div class="article-body-layout">
      <div class="article-body">
        ${(() => {
          const html = RO.plainParagraphs(data.body);
          const slot = '<div id="adInArticleSlot" class="article-ad-slot"></div>';
          const parts = html.split(/(<\/p>)/i);

          if (parts.length > 2) parts.splice(2, 0, slot);
          else parts.push(slot);

          return parts.join("");
        })()}

        ${
          sources.length
            ? `
              <div class="source-list">
                <b>Sumber dan referensi</b>
                ${sources
                  .map(
                    (s) => `
                      <a href="${RO.esc(s)}" rel="noopener noreferrer" target="_blank">
                        ${RO.esc(s)}
                      </a>
                    `
                  )
                  .join("")}
              </div>
            `
            : ""
        }

        <p class="editorial-disclaimer">
          Catatan redaksi: artikel ini diterbitkan setelah melalui proses editorial RUANG OPINI.
          Koreksi dan hak jawab dapat disampaikan kepada redaksi.
        </p>
      </div>

      <aside class="article-side">
        <b>RUANG OPINI</b>
        <p>Suara Pendidikan Indonesia</p>
        <a href="kirim-berita.html">Kirim informasi →</a>
      </aside>
    </div>
  `;

  // ==========================================
  // RUANG KOMENTAR
  // Komentar langsung tampil setelah berhasil dikirim.
  // ==========================================

  const commentStyle = document.createElement("style");
  commentStyle.id = "roArticleCommentsStyle";

  commentStyle.textContent = `
    .ro-comments{
      margin:34px 0 12px;
      padding:22px;
      border:1px solid #e2e8ee;
      border-radius:10px;
      background:#fff;
      color:#183b59
    }
    .ro-comments h2{
      margin:0 0 6px;
      font-size:23px;
      color:#173b5b
    }
    .ro-comments-intro{
      margin:0 0 18px;
      color:#667789;
      font-size:14px;
      line-height:1.6
    }
    .ro-comment-list{
      display:grid;
      gap:12px;
      margin:18px 0 24px
    }
    .ro-comment-item{
      padding:14px 15px;
      border:1px solid #e7edf2;
      border-radius:8px;
      background:#f9fbfc
    }
    .ro-comment-item strong{
      display:block;
      margin-bottom:5px;
      color:#183b59
    }
    .ro-comment-item time{
      display:block;
      margin-bottom:8px;
      color:#8793a0;
      font-size:11px
    }
    .ro-comment-item p{
      margin:0;
      color:#34495e;
      line-height:1.65;
      white-space:pre-wrap;
      overflow-wrap:anywhere
    }
    .ro-comment-empty{
      padding:16px;
      border:1px dashed #d5dfe7;
      border-radius:8px;
      color:#7a8794;
      text-align:center;
      font-size:13px
    }
    .ro-comment-form{
      display:grid;
      gap:13px;
      border-top:1px solid #e8edf1;
      padding-top:20px
    }
    .ro-comment-form label{
      display:grid;
      gap:7px;
      font-size:13px;
      font-weight:700;
      color:#26455f
    }
    .ro-comment-form input,
    .ro-comment-form textarea{
      box-sizing:border-box;
      width:100%;
      min-height:44px;
      padding:11px 12px;
      border:1px solid #d5dee6;
      border-radius:7px;
      background:#fff;
      color:#243746;
      font:400 14px/1.5 inherit
    }
    .ro-comment-form textarea{
      min-height:112px;
      resize:vertical
    }
    .ro-comment-captcha{
      display:flex;
      align-items:center;
      gap:10px;
      flex-wrap:wrap
    }
    .ro-comment-captcha .question{
      font-weight:800;
      color:#173b5b;
      background:#f0f4f7;
      border-radius:6px;
      padding:10px 12px
    }
    .ro-comment-captcha input{
      width:110px
    }
    .ro-comment-submit{
      justify-self:start;
      border:0;
      border-radius:6px;
      background:#153b5b;
      color:#fff;
      padding:12px 18px;
      font-weight:800;
      cursor:pointer
    }
    .ro-comment-submit:disabled{
      opacity:.65;
      cursor:wait
    }
    .ro-comment-message{
      margin:0;
      min-height:18px;
      font-size:13px;
      line-height:1.5
    }
    .ro-comment-message.success{color:#18734a}
    .ro-comment-message.error{color:#b42318}
    .ro-comment-hp{
      position:absolute!important;
      left:-10000px!important;
      width:1px!important;
      height:1px!important;
      overflow:hidden!important
    }
    @media(max-width:640px){
      .ro-comments{
        padding:16px;
        margin-top:26px
      }
      .ro-comments h2{font-size:21px}
      .ro-comment-submit{width:100%}
    }
  `;

  if (!document.getElementById(commentStyle.id)) {
    document.head.appendChild(commentStyle);
  }

  const commentSection = document.createElement("section");
  commentSection.className = "ro-comments";
  commentSection.id = "roArticleComments";

  commentSection.innerHTML = `
    <h2>Ruang Komentar</h2>

    <p class="ro-comments-intro">
      Sampaikan pendapat secara santun dan bertanggung jawab.
      Komentar akan langsung ditampilkan. Redaksi berhak menghapus komentar yang tidak pantas.
    </p>

    <div class="ro-comment-list" id="roCommentList" aria-live="polite">
      <div class="ro-comment-empty">Memuat komentar…</div>
    </div>

    <form class="ro-comment-form" id="roCommentForm">
      <label>
        Nama
        <input
          name="display_name"
          maxlength="80"
          autocomplete="name"
          required
          placeholder="Nama Anda"
        >
      </label>

      <label>
        Komentar
        <textarea
          name="body"
          minlength="5"
          maxlength="2000"
          required
          placeholder="Tulis komentar Anda…"
        ></textarea>
      </label>

      <label class="ro-comment-hp" aria-hidden="true">
        Jangan isi kolom ini
        <input name="website" tabindex="-1" autocomplete="off">
      </label>

      <label>
        Verifikasi sederhana
        <span class="ro-comment-captcha">
          <span class="question" id="roCommentQuestion">Memuat soal…</span>
          <input
            name="captcha_answer"
            inputmode="numeric"
            pattern="[0-9]{1,2}"
            maxlength="2"
            required
            placeholder="Jawaban"
          >
        </span>
      </label>

      <button class="ro-comment-submit" id="roCommentSubmit" type="submit">
        Kirim komentar
      </button>

      <p
        class="ro-comment-message"
        id="roCommentMessage"
        role="status"
        aria-live="polite"
      ></p>
    </form>
  `;

  host.appendChild(commentSection);

  const commentList = commentSection.querySelector("#roCommentList");
  const commentForm = commentSection.querySelector("#roCommentForm");
  const questionNode = commentSection.querySelector("#roCommentQuestion");
  const messageNode = commentSection.querySelector("#roCommentMessage");
  const submitButton = commentSection.querySelector("#roCommentSubmit");

  let challengeId = "";
  let sessionToken = "";

  const setCommentMessage = (text, type = "") => {
    messageNode.textContent = text;
    messageNode.className =
      "ro-comment-message" + (type ? " " + type : "");
  };

  // Memuat komentar yang sudah berstatus approved.
  const loadApprovedComments = async () => {
    commentList.innerHTML =
      '<div class="ro-comment-empty">Memuat komentar…</div>';

    try {
      const { data: comments, error: commentsError } = await RO.client
        .from("comments")
        .select("id,display_name,body,created_at")
        .eq("article_id", data.id)
        .eq("status", "approved")
        .order("created_at", { ascending: true })
        .limit(100);

      if (commentsError) throw commentsError;

      commentList.innerHTML =
        (comments || [])
          .map(
            (c) => `
              <article class="ro-comment-item">
                <strong>${RO.esc(c.display_name)}</strong>
                <time>${RO.fmtDate(c.created_at)}</time>
                <p>${RO.esc(c.body)}</p>
              </article>
            `
          )
          .join("") ||
        `
          <div class="ro-comment-empty">
            Belum ada komentar yang ditampilkan. Jadilah yang pertama berkomentar.
          </div>
        `;
    } catch (err) {
      console.error("Gagal memuat komentar:", err);

      commentList.innerHTML = `
        <div class="ro-comment-empty">
          Komentar belum dapat dimuat. Silakan coba lagi nanti.
        </div>
      `;
    }
  };

  // Membuat CAPTCHA baru beserta token sesi.
  const loadCommentChallenge = async () => {
    questionNode.textContent = "Memuat soal…";
    challengeId = "";
    sessionToken = "";

    try {
      const { data: challenge, error: challengeError } =
        await RO.client.functions.invoke("comment-submit", {
          body: { action: "challenge" },
        });

      if (challengeError) throw challengeError;

      if (
        !challenge?.success ||
        !challenge.challenge_id ||
        !challenge.session_token ||
        !challenge.question
      ) {
        throw new Error(
          challenge?.error || "Respons CAPTCHA tidak lengkap."
        );
      }

      challengeId = challenge.challenge_id;
      sessionToken = challenge.session_token;
      questionNode.textContent = challenge.question;
    } catch (err) {
      console.error("Captcha komentar tidak tersedia:", err);

      questionNode.textContent = "Verifikasi tidak tersedia";

      setCommentMessage(
        "Form komentar sementara belum siap. Silakan coba beberapa saat lagi.",
        "error"
      );
    }
  };

  // Pengiriman komentar.
  commentForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    if (!challengeId || !sessionToken) {
      setCommentMessage(
        "Soal verifikasi belum tersedia. Muat ulang soal.",
        "error"
      );
      return;
    }

    const values = Object.fromEntries(
      new FormData(commentForm).entries()
    );

    // Perlindungan honeypot.
    if (String(values.website || "").trim()) {
      setCommentMessage(
        "Komentar tidak dapat dikirim.",
        "error"
      );
      return;
    }

    submitButton.disabled = true;
    submitButton.textContent = "Mengirim…";

    setCommentMessage("Mengirim komentar…");

    try {
      const { data: result, error: submitError } =
        await RO.client.functions.invoke("comment-submit", {
          body: {
            action: "submit",
            article_id: data.id,
            display_name: String(values.display_name || "").trim(),
            body: String(values.body || "").trim(),
            answer: String(values.captcha_answer || "").trim(),
            challenge_id: challengeId,
            session_token: sessionToken,
            website: String(values.website || ""),
          },
        });

      if (submitError) throw submitError;

      if (!result?.success) {
        throw new Error(
          result?.error || "Komentar tidak berhasil dikirim."
        );
      }

      // Kosongkan formulir setelah berhasil.
      commentForm.reset();

      setCommentMessage(
        "Terima kasih. Komentar berhasil dikirim dan langsung ditampilkan.",
        "success"
      );

      // Perbarui daftar komentar tanpa memuat ulang halaman.
      await loadApprovedComments();

      // Siapkan CAPTCHA baru untuk komentar berikutnya.
      await loadCommentChallenge();

    } catch (err) {
      console.error("Pengiriman komentar gagal:", err);

      setCommentMessage(
        err?.message ||
          "Komentar gagal dikirim. Silakan coba kembali.",
        "error"
      );

      await loadCommentChallenge();

    } finally {
      submitButton.disabled = false;
      submitButton.textContent = "Kirim komentar";
    }
  });

  // Muat komentar dan CAPTCHA saat halaman dibuka.
  await Promise.all([
    loadApprovedComments(),
    loadCommentChallenge(),
  ]);

  // ==========================================
  // IKLAN IN ARTICLE
  // ==========================================

  if (RO.client) {
    try {
      const ads = await getLiveAds();

      const ad = ads.find(
        (a) => a.placement === "in_article" && a.image_url
      );

      if (ad) {
        window.__roLiveAds = ads;

        const slot = document.getElementById("adInArticleSlot");

        if (slot) {
          slot.innerHTML = renderAdCard(ad);

          slot.querySelector(".ro-ad-click").dataset.adId = ad.id;

          bindAdClicks(slot);
        }
      }
    } catch (e) {
      console.warn(
        "Iklan artikel tidak dapat dimuat:",
        e?.message || e
      );
    }
  }

  // ==========================================
  // ARTIKEL LAINNYA
  // ==========================================

  const { data: more } = await RO.articles(4);

  if (related) {
    related.innerHTML = (more || [])
      .filter((x) => x.id !== id)
      .slice(0, 3)
      .map(RO.card)
      .join("");
  }
})();
