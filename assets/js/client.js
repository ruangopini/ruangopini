(function(){
  const $=(s,r=document)=>r.querySelector(s);const $$=(s,r=document)=>[...r.querySelectorAll(s)];
  const dateText=new Intl.DateTimeFormat('id-ID',{weekday:'long',day:'numeric',month:'long',year:'numeric'}).format(new Date());
  const d=$('#dateNow');if(d)d.textContent=dateText;$$('[data-year]').forEach(x=>x.textContent=new Date().getFullYear());
  const nav=$('.nav');const toggle=$('[data-nav-toggle]');if(toggle&&nav)toggle.addEventListener('click',()=>nav.classList.toggle('nav-open'));
  const cfg=window.RO_CONFIG||{};const configured=!window.RO_DEMO_MODE&&/^https:\/\//.test(cfg.SUPABASE_URL||'')&&cfg.SUPABASE_ANON_KEY&&!cfg.SUPABASE_ANON_KEY.startsWith('PASTE_');
  let client=null;if(configured&&window.supabase)client=window.supabase.createClient(cfg.SUPABASE_URL,cfg.SUPABASE_ANON_KEY);
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fmtDate=v=>{if(!v)return 'Tanggal tidak tersedia';const d=new Date(v);return Number.isNaN(d.getTime())?'Tanggal tidak tersedia':new Intl.DateTimeFormat('id-ID',{day:'numeric',month:'long',year:'numeric'}).format(d)};
  const slugify=s=>String(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
  const card=a=>`<article class="news-card"><a class="news-card-image" href="artikel.html?id=${encodeURIComponent(a.id)}"><img loading="lazy" src="${esc(a.cover_image||'assets/img/hero-education.svg')}" alt="${esc(a.title)}"></a><div class="news-card-body"><span class="tag">${esc(a.category||'Pendidikan')}</span><h3><a href="artikel.html?id=${encodeURIComponent(a.id)}">${esc(a.title)}</a></h3><p>${esc(a.excerpt||'')}</p><div class="meta">${esc(a.author_name||'Redaksi RUANG OPINI')} · ${fmtDate(a.published_at)}</div></div></article>`;
  async function articles(limit=30,category=''){if(!client)return {data:[],error:configured?null:new Error('Supabase belum dikonfigurasi. Konten publik akan muncul setelah koneksi database diaktifkan.')};let q=client.from('articles').select('id,title,slug,category,excerpt,body,cover_image,author_name,location,source_urls,published_at,created_at').eq('status','published').order('published_at',{ascending:false}).limit(limit);if(category)q=q.eq('category',category);return await q;}
  function plainParagraphs(text){return String(text||'').split(/\n\s*\n/).filter(Boolean).map(p=>`<p>${esc(p).replace(/\n/g,'<br>')}</p>`).join('')}
  window.RO={client,configured,$,$$,esc,fmtDate,slugify,card,articles,plainParagraphs,showConfigMessage(host){if(host)host.innerHTML='<div class="empty-state"><strong>Website sedang menyiapkan koneksi database.</strong><p>Administrator perlu menghubungkan Supabase sebelum konten berita tampil untuk publik.</p></div>'}};
  // Dynamic public identity, color theme, layout and SEO settings.
  function roSafePublicColor(value,fallback){return /^#[0-9a-f]{6}$/i.test(String(value||''))?value:fallback;}
  function roSetMeta(selector,attribute,value){
    if(!value)return;
    let node=document.querySelector(selector);
    if(!node){
      node=document.createElement('meta');
      const match=selector.match(/meta\[(name|property)="([^"]+)"\]/);
      if(match)node.setAttribute(match[1],match[2]);
      document.head.appendChild(node);
    }
    node.setAttribute(attribute,String(value));
  }
  function roSafeExternalUrl(value){
    try{const url=new URL(String(value||''));return url.protocol==='https:'?url.href:'';}catch(_){return '';}
  }
  function roApplyPublicSettings(record){
    if(!record||document.body.classList.contains('admin-body'))return record;
    const appearance=record.appearance_settings&&typeof record.appearance_settings==='object'?record.appearance_settings:{};
    const identity=appearance.identity||{},theme=appearance.theme||{},layout=appearance.layout||{},seo=appearance.seo||{};
    const root=document.documentElement;
    const primary=roSafePublicColor(theme.primary,'#123b65');
    const deep=roSafePublicColor(theme.deep,'#0a2744');
    const accent=roSafePublicColor(theme.accent,'#ed8a2b');
    const background=roSafePublicColor(theme.background,'#f4f6f9');
    const text=roSafePublicColor(theme.text,'#243548');
    const line=roSafePublicColor(theme.line,'#e5eaf0');
    const bodyFont=['DM Sans','Arial','Georgia'].includes(theme.fontBody)?theme.fontBody:'DM Sans';
    const headingFont=['Playfair Display','Georgia','Arial'].includes(theme.fontHeading)?theme.fontHeading:'Playfair Display';
    root.style.setProperty('--navy',primary);
    root.style.setProperty('--navy-deep',deep);
    root.style.setProperty('--orange',accent);
    root.style.setProperty('--ink',text);
    root.style.setProperty('--line',line);
    root.style.setProperty('--paper',background);
    root.style.setProperty('--sans',`'${bodyFont}', sans-serif`);
    root.style.setProperty('--serif',`'${headingFont}', Georgia, serif`);
    let dynamicStyle=document.getElementById('roDynamicPublicTheme');
    if(!dynamicStyle){dynamicStyle=document.createElement('style');dynamicStyle.id='roDynamicPublicTheme';document.head.appendChild(dynamicStyle);}
    dynamicStyle.textContent=`
      body{background:${background};color:${text};font-family:'${bodyFont}',sans-serif}
      .nav,.manifesto{background:${primary}!important}
      .hero-lead,.footer,.topbar{background:${deep}!important}
      .ticker-label,.button-orange,.ro-ad-lightbox-visit{background:${accent}!important}
      .button-navy,.nav-toggle{background:${primary}!important}
      .nav-links a:hover,.nav-links a.is-active{border-color:${accent}!important}
      .eyebrow,.inline-link,.ticker a b,.hero-copy h1 em,.manifesto-mark b{color:${accent}!important}
      .brand,.header-motto strong,.ticker a,.aside-title,.issue-link strong,.section-head h2,.news-card h3,.page-title h1,.article-head h1{color:${primary}}
      .tag{color:${accent};background:${accent}18}
      .participate-card{border-top-color:${accent}}
      .settings-public-contact a{color:${accent}}
    `;
    const siteName=String(record.site_name||'RUANG OPINI');
    const tagline=String(record.tagline||'SUARA PENDIDIKAN INDONESIA');
    document.querySelectorAll('.brand b').forEach(el=>el.textContent=siteName);
    document.querySelectorAll('.brand small').forEach(el=>el.textContent=tagline.toUpperCase());
    document.querySelectorAll('.header-motto strong').forEach(el=>el.textContent=tagline);
    const logo=roSafeExternalUrl(identity.logoUrl);
    if(logo)document.querySelectorAll('.brand img').forEach(img=>{img.src=logo;img.alt=`Logo ${siteName}`;});
    const favicon=roSafeExternalUrl(identity.faviconUrl);
    if(favicon){let icon=document.querySelector('link[rel~="icon"]');if(!icon){icon=document.createElement('link');icon.rel='icon';document.head.appendChild(icon);}icon.href=favicon;}

    const description=String(seo.description||record.site_description||'').trim();
    if(description)roSetMeta('meta[name="description"]','content',description);
    const isHome=['','index.html'].includes(location.pathname.split('/').pop());
    const seoTitle=String(seo.title||'').trim();
    if(isHome&&seoTitle)document.title=seoTitle;
    else if(isHome)document.title=`${siteName} — ${tagline}`;
    roSetMeta('meta[property="og:site_name"]','content',siteName);
    roSetMeta('meta[property="og:title"]','content',document.title);
    if(description)roSetMeta('meta[property="og:description"]','content',description);
    const ogImage=roSafeExternalUrl(seo.ogImageUrl);
    if(ogImage)roSetMeta('meta[property="og:image"]','content',ogImage);
    roSetMeta('meta[name="theme-color"]','content',deep);
    let robots=document.querySelector('meta[name="robots"]');
    if(!robots){robots=document.createElement('meta');robots.name='robots';document.head.appendChild(robots);}
    robots.content=seo.allowIndexing===false?'noindex,nofollow':'index,follow';

    const heroAside=document.querySelector('.hero-aside');
    if(heroAside){heroAside.hidden=layout.showSidebar===false;const hero=document.querySelector('.hero-layout');if(hero)hero.style.gridTemplateColumns=layout.showSidebar===false?'1fr':'';}
    const opinionBlock=document.querySelector('.lower-grid > div:first-child');
    if(opinionBlock)opinionBlock.hidden=layout.showOpinions===false;
    const lowerGrid=document.querySelector('.lower-grid');
    if(lowerGrid)lowerGrid.style.gridTemplateColumns=(layout.showOpinions===false||layout.showParticipation===false)?'1fr':'';
    const manifesto=document.querySelector('.manifesto');if(manifesto)manifesto.hidden=layout.showManifesto===false;
    const participation=document.querySelector('.participate-card');if(participation)participation.hidden=layout.showParticipation===false;
    if(layout.showAds===false){['#adSidebarSlot','#adHomepageSlot','#adMobileSlot','.ad-placeholder'].forEach(selector=>document.querySelectorAll(selector).forEach(el=>{el.hidden=true;}));}

    const footerColumn=document.querySelector('.footer-grid > div:last-child');
    if(footerColumn&&(record.editorial_email||identity.whatsapp||identity.officeAddress||identity.facebookUrl||identity.instagramUrl||identity.youtubeUrl)){
      let contact=footerColumn.querySelector('.settings-public-contact');
      if(!contact){contact=document.createElement('div');contact.className='settings-public-contact';contact.style.cssText='display:grid;gap:6px;margin-top:10px;font-size:10px;';footerColumn.appendChild(contact);}
      contact.replaceChildren();
      if(identity.officeAddress){const address=document.createElement('span');address.textContent=identity.officeAddress;contact.appendChild(address);}
      if(record.editorial_email){const email=document.createElement('a');email.href=`mailto:${String(record.editorial_email).replace(/[\r\n]/g,'')}`;email.textContent=String(record.editorial_email);contact.appendChild(email);}
      const digits=String(identity.whatsapp||'').replace(/\D/g,'');
      if(digits){const link=document.createElement('a');link.href=`https://wa.me/${digits}`;link.target='_blank';link.rel='noopener noreferrer';link.textContent='WhatsApp redaksi';contact.appendChild(link);}
      for(const [label,key] of [['Facebook','facebookUrl'],['Instagram','instagramUrl'],['YouTube','youtubeUrl']]){
        const url=roSafeExternalUrl(identity[key]);if(!url)continue;
        const link=document.createElement('a');link.href=url;link.target='_blank';link.rel='noopener noreferrer';link.textContent=label;contact.appendChild(link);
      }
    }
    return record;
  }
  window.RO_SITE_SETTINGS_PROMISE=client&&!document.body.classList.contains('admin-body')
    ?client.from('site_settings').select('site_name,tagline,site_description,editorial_email,appearance_settings').eq('id',1).maybeSingle()
      .then(({data,error})=>{if(error)throw error;window.RO_SITE_SETTINGS=data||null;window.RO_PAYMENT_SETTINGS=(data?.appearance_settings&&typeof data.appearance_settings==='object'?data.appearance_settings.payment:null)||null;return roApplyPublicSettings(data||null);})
      .catch(error=>{console.warn('Pengaturan tampilan publik belum dapat dimuat:',error?.message||error);window.RO_SITE_SETTINGS=null;window.RO_PAYMENT_SETTINGS=null;return null;})
    :Promise.resolve(null);
  if(client){client.from('nav_items').select('label,href').eq('is_enabled',true).order('sort_order').then(({data})=>{const nav=$('#mainNav');if(!nav||!data?.length)return;nav.replaceChildren();for(const item of data){const href=String(item.href||'');if(!(/^(https:\/\/|[a-zA-Z0-9._/?=&%-]+$)/.test(href))||href.startsWith('//'))continue;const a=document.createElement('a');a.href=href;a.textContent=item.label;const current=location.pathname.split('/').pop()||'index.html';if(href.split('?')[0]===current)a.classList.add('is-active');nav.appendChild(a);}}).catch(()=>{});}
})();
