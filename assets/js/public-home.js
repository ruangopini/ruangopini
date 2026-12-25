(async()=>{
  const latest=RO.$('#homeLatest');
  const opinions=RO.$('#homeOpinions');

  const {data,error}=await RO.articles(12);
  if(error){
    RO.showConfigMessage(latest);
    RO.showConfigMessage(opinions);
  }else{
    const rows=data||[];
    latest.innerHTML=rows.slice(0,3).map(RO.card).join('')||
      '<div class="empty-state"><strong>Belum ada berita terbit.</strong><p>Berita akan ditampilkan setelah disetujui redaksi.</p></div>';
    const opinion=rows.filter(a=>a.category==='Opini').slice(0,4);
    opinions.innerHTML=opinion.map(a=>`<a class="opinion-row" href="artikel.html?id=${encodeURIComponent(a.id)}"><small>${RO.fmtDate(a.published_at)}</small><strong>${RO.esc(a.title)}</strong><span>↗</span></a>`).join('')||
      '<div class="empty-state">Belum ada kolom opini yang diterbitkan.</div>';
  }

  // Iklan hanya ditampilkan jika pembayaran lunas, status aktif,
  // dan periode tayang mencakup waktu saat ini.
  if(!RO.client)return;
  const now=new Date().toISOString();
  const {data:ads,error:adsError}=await RO.client.from('ads')
    .select('id,title,image_url,target_url,placement,payment_status,status,starts_at,ends_at')
    .eq('payment_status','paid')
    .eq('status','active')
    .lte('starts_at',now)
    .gte('ends_at',now)
    .limit(20);

  if(adsError){
    console.warn('Iklan RUANG OPINI tidak dapat dimuat:',adsError.message);
    return;
  }

  const valid=(ads||[]).filter(a=>a.image_url&&a.target_url);
  const renderAd=(ad,kind='')=>{
    const title=RO.esc(ad.title||'Iklan RUANG OPINI');
    const image=RO.esc(ad.image_url);
    const target=RO.esc(ad.target_url);
    return `<div class="ro-public-ad ${kind}" style="margin:14px 0;padding:12px;border:1px solid #e5e9ef;background:#fff">
      <span style="display:block;margin-bottom:8px;font-size:10px;letter-spacing:1.2px;color:#9a6a28;font-weight:700">IKLAN · RUANG KEMITRAAN</span>
      <a href="${target}" target="_blank" rel="noopener noreferrer sponsored" aria-label="Kunjungi ${title}" style="display:block;text-decoration:none;color:inherit">
        <img src="${image}" alt="${title}" loading="lazy" style="display:block;width:100%;height:auto;max-height:260px;object-fit:contain">
        <strong style="display:block;margin-top:8px;font-size:13px">${title}</strong>
      </a>
    </div>`;
  };

  const sidebarAds=valid.filter(a=>a.placement==='sidebar');
  const sidebar=RO.$('.hero-aside');
  if(sidebar&&sidebarAds.length){
    const host=document.createElement('div');
    host.className='ro-sidebar-ads';
    host.innerHTML=sidebarAds.map(a=>renderAd(a,'ro-sidebar-ad')).join('');
    const note=sidebar.querySelector('.editorial-note');
    if(note)note.insertAdjacentElement('afterend',host);
    else sidebar.appendChild(host);
  }

  const homepageAds=valid.filter(a=>a.placement==='homepage_banner');
  const bannerSlot=RO.$('.ad-placeholder');
  if(bannerSlot&&homepageAds.length){
    bannerSlot.innerHTML=homepageAds.map(a=>renderAd(a,'ro-homepage-ad')).join('');
  }
})();