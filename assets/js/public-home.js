/* RUANG OPINI — konten beranda dan banner kemitraan */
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

  const slot=RO.$('.ad-placeholder');
  if(!slot)return;

  try{
    const now=new Date().toISOString();
    const {data:ads,error:adError}=await RO.client.from('ads')
      .select('id,title,image_url,target_url,starts_at,ends_at,status,payment_status')
      .eq('placement','homepage_banner')
      .eq('status','active')
      .eq('payment_status','paid')
      .lte('starts_at',now)
      .gte('ends_at',now)
      .order('starts_at',{ascending:false})
      .limit(1);

    if(adError)throw adError;
    const ad=ads?.[0];
    if(!ad?.image_url)return; // Pertahankan tampilan ruang kemitraan bila tidak ada iklan aktif.

    const title=RO.esc(ad.title||'Mitra RUANG OPINI');
    const image=`<img class="homepage-ad-image" src="${RO.esc(ad.image_url)}" alt="${title}" loading="lazy">`;
    let visual=image;

    let target='';
    try{
      const u=new URL(String(ad.target_url||'').trim());
      if(['http:','https:'].includes(u.protocol))target=u.href;
    }catch(_){/* URL kosong/tidak valid: tampilkan banner tanpa tautan. */}

    if(target){
      visual=`<a class="homepage-ad-link" href="${RO.esc(target)}" target="_blank" rel="noopener noreferrer sponsored" aria-label="Kunjungi ${title}">${image}</a>`;
    }

    slot.innerHTML=`
      <span>MITRA RUANG OPINI</span>
      <strong>${title}</strong>
      <div class="homepage-ad-visual">${visual}</div>
    `;
    slot.classList.add('has-live-ad');

    if(!document.getElementById('homepageAdStyle')){
      const style=document.createElement('style');
      style.id='homepageAdStyle';
      style.textContent=`
        .ad-placeholder.has-live-ad{display:flex;flex-direction:column;align-items:center;gap:12px}
        .homepage-ad-visual{width:100%;display:flex;justify-content:center}
        .homepage-ad-link{display:block;max-width:100%;line-height:0}
        .homepage-ad-image{display:block;width:auto;max-width:100%;height:auto;max-height:240px;object-fit:contain;border-radius:10px}
        @media(max-width:600px){.homepage-ad-image{max-height:180px}}
      `;
      document.head.appendChild(style);
    }
  }catch(e){
    console.warn('Banner kemitraan tidak dapat dimuat:',e?.message||e);
  }
})();
