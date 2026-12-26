
function ensureAdLightbox(){
  if(document.getElementById('roAdLightbox')) return;
  const style=document.createElement('style');
  style.id='roAdLightboxStyle';
  style.textContent=`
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
    @media(max-width:600px){.ro-mobile-ad{display:block;position:relative;margin:12px auto;max-width:100%}.ro-mobile-ad .ro-ad-card img{max-height:100px}}
  `;
  document.head.appendChild(style);
  const box=document.createElement('div');
  box.id='roAdLightbox';box.className='ro-ad-lightbox';box.hidden=true;
  box.innerHTML=`<div class="ro-ad-lightbox-panel" role="dialog" aria-modal="true" aria-label="Iklan"><button class="ro-ad-lightbox-close" type="button" aria-label="Tutup">×</button><img alt=""><strong class="ro-ad-lightbox-title"></strong><a class="ro-ad-lightbox-visit" hidden target="_blank" rel="noopener noreferrer sponsored">Kunjungi Iklan ↗</a></div>`;
  document.body.appendChild(box);
  const close=()=>{box.hidden=true;box.querySelector('img').removeAttribute('src');};
  box.querySelector('.ro-ad-lightbox-close').addEventListener('click',close);
  box.addEventListener('click',e=>{if(e.target===box)close();});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!box.hidden)close();});
}
function showAdLightbox(ad){
  ensureAdLightbox();
  const box=document.getElementById('roAdLightbox');
  const img=box.querySelector('img');
  img.src=ad.image_url;img.alt=ad.title||'Iklan RUANG OPINI';
  box.querySelector('.ro-ad-lightbox-title').textContent=ad.title||'Iklan';
  const visit=box.querySelector('.ro-ad-lightbox-visit');
  let target='';
  try{const u=new URL(String(ad.target_url||'').trim());if(['http:','https:'].includes(u.protocol))target=u.href;}catch(_){}
  visit.hidden=!target;
  if(target)visit.href=target;else visit.removeAttribute('href');
  box.hidden=false;
}
async function getLiveAds(){
  if(!RO.client)return [];
  const now=new Date().toISOString();
  const {data,error}=await RO.client.from('ads')
    .select('id,title,image_url,target_url,placement,starts_at,ends_at,status,payment_status')
    .eq('status','active').eq('payment_status','paid')
    .lte('starts_at',now).gte('ends_at',now)
    .order('starts_at',{ascending:false});
  if(error)throw error;
  return data||[];
}
function renderAdCard(ad,extraClass=''){
  const title=String(ad.title||'Iklan RUANG OPINI');
  return `<div class="ro-ad-card ${extraClass}"><span class="ro-ad-label">IKLAN · RUANG KEMITRAAN</span><button class="ro-ad-click" type="button" aria-label="Lihat iklan ${RO.esc(title)}"><img src="${RO.esc(ad.image_url)}" alt="${RO.esc(title)}" loading="lazy"></button><strong>${RO.esc(title)}</strong></div>`;
}
function bindAdClicks(root=document){
  root.querySelectorAll('.ro-ad-click').forEach(btn=>{
    if(btn.dataset.bound)return;btn.dataset.bound='1';
    btn.addEventListener('click',()=>{
      const id=btn.dataset.adId;
      const ad=window.__roLiveAds?.find(x=>String(x.id)===String(id));
      if(ad)showAdLightbox(ad);
    });
  });
}

/* RUANG OPINI — konten beranda dan banner kemitraan */
(async()=>{
  const latest=RO.$('#homeLatest');
  const opinions=RO.$('#homeOpinions');
  if(!latest||!opinions){
    console.error('Elemen daftar berita beranda tidak ditemukan.');
    return;
  }

  // Ambil berita terbaru dan opini secara terpisah.
  // Dengan begitu, opini tidak hilang dari beranda hanya karena
  // lebih dari 12 berita kategori lain terbit setelahnya.
  const [latestResult,opinionResult]=await Promise.all([
    RO.articles(3),
    RO.client
      ?RO.client.from('articles').select('*')
        .eq('status','published')
        .eq('category','Opini')
        .order('published_at',{ascending:false,nullsFirst:false})
        .order('created_at',{ascending:false})
        .limit(4)
      :Promise.resolve({data:[],error:null})
  ]);

  if(latestResult.error){
    RO.showConfigMessage(latest);
    RO.showConfigMessage(opinions);
    return;
  }

  const rows=latestResult.data||[];
  latest.innerHTML=rows.map(RO.card).join('')||
    '<div class="empty-state"><strong>Belum ada berita terbit.</strong><p>Berita akan ditampilkan setelah disetujui redaksi.</p></div>';

  if(opinionResult.error){
    console.warn('Opini beranda tidak dapat dimuat:',opinionResult.error.message);
  }
  const opinion=opinionResult.data||[];
  opinions.innerHTML=opinion.map(a=>
    `<a class="opinion-row" href="artikel.html?id=${encodeURIComponent(a.id)}"><small>${RO.fmtDate(a.published_at)}</small><strong>${RO.esc(a.title)}</strong><span>↗</span></a>`
  ).join('')||'<div class="empty-state">Belum ada kolom opini yang diterbitkan.</div>';


  if(!RO.client)return;
  try{
    const ads=await getLiveAds();
    window.__roLiveAds=ads.filter(a=>a.image_url);
    const byPlacement=p=>window.__roLiveAds.find(a=>a.placement===p);
    const sidebar=byPlacement('sidebar');
    const homepage=byPlacement('homepage_banner');
    const mobile=byPlacement('mobile_banner');
    const sideSlot=RO.$('#adSidebarSlot');
    const homeSlot=RO.$('#adHomepageSlot');
    const mobileSlot=RO.$('#adMobileSlot');
    if(sidebar&&sideSlot){sideSlot.innerHTML=renderAdCard(sidebar);sideSlot.querySelector('.ro-ad-click').dataset.adId=sidebar.id;}
    if(homepage&&homeSlot){homeSlot.innerHTML=renderAdCard(homepage);homeSlot.querySelector('.ro-ad-click').dataset.adId=homepage.id;}
    if(mobile&&mobileSlot){mobileSlot.innerHTML=renderAdCard(mobile);mobileSlot.querySelector('.ro-ad-click').dataset.adId=mobile.id;}
    bindAdClicks(document);
  }catch(e){console.warn('Iklan beranda tidak dapat dimuat:',e?.message||e);}
})();
