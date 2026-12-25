/* RUANG OPINI — konten beranda dan sistem banner iklan */
(async()=>{
  const latest=RO.$('#homeLatest');
  const opinions=RO.$('#homeOpinions');
  const {data,error}=await RO.articles(12);

  if(error){
    RO.showConfigMessage(latest);
    RO.showConfigMessage(opinions);
    return;
  }

  const rows=data||[];
  latest.innerHTML=rows.slice(0,3).map(RO.card).join('')||
    '<div class="empty-state"><strong>Belum ada berita terbit.</strong><p>Berita akan ditampilkan setelah disetujui redaksi.</p></div>';

  const opinion=rows.filter(a=>a.category==='Opini').slice(0,4);
  opinions.innerHTML=opinion.map(a=>
    `<a class="opinion-row" href="artikel.html?id=${encodeURIComponent(a.id)}"><small>${RO.fmtDate(a.published_at)}</small><strong>${RO.esc(a.title)}</strong><span>↗</span></a>`
  ).join('')||'<div class="empty-state">Belum ada kolom opini yang diterbitkan.</div>';

  if(!RO.client)return;

  const sidebar=document.querySelector('.hero-aside');
  const sidebarAnchor=sidebar?.querySelector('.editorial-note');
  const footerSlot=RO.$('.ad-placeholder');

  try{
    const now=new Date().toISOString();
    const {data:ads,error:adError}=await RO.client.from('ads')
      .select('id,title,image_url,target_url,placement,starts_at,ends_at,status,payment_status')
      .in('placement',['sidebar','homepage_banner'])
      .eq('status','active')
      .eq('payment_status','paid')
      .lte('starts_at',now)
      .gte('ends_at',now)
      .order('starts_at',{ascending:false});

    if(adError)throw adError;

    const valid=(ads||[]).filter(ad=>ad.image_url);
    const sidebarAd=valid.find(ad=>ad.placement==='sidebar');
    const footerAd=valid.find(ad=>ad.placement==='homepage_banner');

    if(!document.getElementById('roAdLightbox')){
      const modal=document.createElement('div');
      modal.id='roAdLightbox';
      modal.className='ro-ad-lightbox';
      modal.hidden=true;
      modal.setAttribute('role','dialog');
      modal.setAttribute('aria-modal','true');
      modal.setAttribute('aria-label','Tampilan iklan');
      modal.innerHTML=`
        <div class="ro-ad-lightbox-panel">
          <button type="button" class="ro-ad-close" aria-label="Tutup">×</button>
          <img class="ro-ad-large-image" alt="Banner iklan">
          <div class="ro-ad-lightbox-actions">
            <a class="ro-ad-visit" target="_blank" rel="noopener noreferrer sponsored" hidden>Kunjungi Iklan ↗</a>
          </div>
        </div>`;
      document.body.appendChild(modal);
      const close=()=>{modal.hidden=true;document.body.classList.remove('ro-ad-modal-open');};
      modal.querySelector('.ro-ad-close').addEventListener('click',close);
      modal.addEventListener('click',e=>{if(e.target===modal)close();});
      document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!modal.hidden)close();});
    }

    const modal=document.getElementById('roAdLightbox');
    const openAd=ad=>{
      const img=modal.querySelector('.ro-ad-large-image');
      const visit=modal.querySelector('.ro-ad-visit');
      img.src=ad.image_url;
      img.alt=ad.title||'Banner iklan RUANG OPINI';
      let target='';
      try{
        const u=new URL(String(ad.target_url||'').trim());
        if(['http:','https:'].includes(u.protocol))target=u.href;
      }catch(_){/* URL opsional. */}
      if(target){visit.href=target;visit.hidden=false;}
      else{visit.removeAttribute('href');visit.hidden=true;}
      modal.hidden=false;
      document.body.classList.add('ro-ad-modal-open');
      modal.querySelector('.ro-ad-close').focus();
    };

    const renderAd=(ad,slot,kind)=>{
      if(!ad||!slot)return;
      const title=RO.esc(ad.title||'Mitra RUANG OPINI');
      const wrapper=document.createElement('section');
      wrapper.className=`ro-live-ad ro-live-ad-${kind}`;
      wrapper.innerHTML=`<span class="ro-live-ad-label">IKLAN · RUANG KEMITRAAN</span><button type="button" class="ro-live-ad-open" aria-label="Lihat iklan ${title}"><img class="ro-live-ad-image" src="${RO.esc(ad.image_url)}" alt="${title}" loading="lazy"><strong>${title}</strong></button>`;
      wrapper.querySelector('.ro-live-ad-open').addEventListener('click',()=>openAd(ad));
      if(kind==='sidebar'){
        slot.insertAdjacentElement('afterend',wrapper);
      }else{
        slot.innerHTML='';
        slot.appendChild(wrapper);
        slot.classList.add('has-live-ad');
      }
    };

    renderAd(sidebarAd,sidebarAnchor,'sidebar');
    renderAd(footerAd,footerSlot,'homepage');

    if(!document.getElementById('roAdStyle')){
      const style=document.createElement('style');
      style.id='roAdStyle';
      style.textContent=`
        .ro-live-ad{box-sizing:border-box;width:100%;margin:16px 0;padding:12px;border:1px solid #e5e9ee;background:#fff;border-radius:8px;display:flex;flex-direction:column;gap:9px}
        .ro-live-ad-label{font-size:9px;letter-spacing:.13em;font-weight:800;color:#a77b35}
        .ro-live-ad-open{display:flex;flex-direction:column;align-items:center;gap:8px;width:100%;padding:0;border:0;background:transparent;text-align:left;color:inherit;cursor:pointer}
        .ro-live-ad-image{display:block;width:auto;max-width:100%;height:auto;max-height:220px;object-fit:contain;border-radius:4px}
        .ro-live-ad-open strong{align-self:flex-start;font-size:12px;line-height:1.45}
        .ro-live-ad-homepage .ro-live-ad-image{max-height:280px}
        .ad-placeholder.has-live-ad{display:block}
        .ro-ad-lightbox[hidden]{display:none!important}
        .ro-ad-lightbox{position:fixed;z-index:99999;inset:0;background:rgba(5,18,32,.88);display:flex;align-items:center;justify-content:center;padding:18px;box-sizing:border-box}
        .ro-ad-lightbox-panel{position:relative;display:flex;flex-direction:column;align-items:center;gap:14px;max-width:min(94vw,900px);max-height:94vh;padding:48px 16px 18px;background:#fff;border-radius:12px;box-sizing:border-box;overflow:auto}
        .ro-ad-close{position:absolute;top:8px;right:10px;width:38px;height:38px;border:0;border-radius:50%;background:#edf1f5;color:#102f50;font-size:28px;line-height:1;cursor:pointer}
        .ro-ad-large-image{display:block;max-width:100%;max-height:72vh;width:auto;height:auto;object-fit:contain}
        .ro-ad-lightbox-actions{display:flex;justify-content:center;width:100%}
        .ro-ad-visit{padding:11px 18px;border-radius:6px;background:#d98222;color:#fff;text-decoration:none;font-size:13px;font-weight:700}
        body.ro-ad-modal-open{overflow:hidden}
        @media(max-width:600px){.ro-live-ad-image{max-height:180px}.ro-ad-lightbox{padding:10px}.ro-ad-lightbox-panel{max-width:96vw;padding:46px 10px 14px}.ro-ad-large-image{max-height:76vh}}
      `;
      document.head.appendChild(style);
    }
  }catch(e){
    console.warn('Iklan beranda tidak dapat dimuat:',e?.message||e);
  }
})();
