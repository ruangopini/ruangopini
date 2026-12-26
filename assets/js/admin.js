/* RUANG OPINI — Master Admin
 * Pengganti lengkap assets/js/admin.js
 * Alur editorial: Reporter AI -> Editor AI -> Persetujuan Pemilik.
 */
(()=>{
  'use strict';

  const $=RO.$,$$=RO.$$;
  const state={
    user:null,profile:null,articles:[],submissions:[],staff:[],ads:[],rejectedAdInquiries:[],
    aiRuns:[],aiTestRuns:[],aiTodayCount:0,aiDailyTarget:1,aiDailyMax:5,
    articlePage:0,articlePageSize:25,articleCount:0,articleLoadRequest:0,
    sitePages:[],navItems:[],mediaItems:[],categories:[],sourceFeeds:[],users:[]
  };

  const loginScreen=$('#loginScreen'),app=$('#adminApp'),alertBox=$('#adminAlert');

  const statusText={
    draft:'Draft',queued:'Antrean',processing:'Diproses',review:'Review',
    approved:'Disetujui',published:'Terbit',rejected:'Ditolak',failed:'Gagal',
    received:'Diterima',reviewed:'Ditelaah',verification:'Verifikasi',
    editing:'Penyuntingan',approved_submission:'Disetujui',
    rejected_submission:'Ditolak',paid:'Lunas',pending:'Menunggu',
    active:'Aktif',paused:'Jeda',expired:'Berakhir',hidden:'Disembunyikan',
    ready_for_owner:'Menunggu persetujuan pemilik',
    owner_approved:'Disetujui pemilik',
    rejected_by_owner:'Ditolak pemilik',
    hold:'Ditahan editor',reject:'Ditolak editor'
  };

  function alertMsg(text,type='success'){
    if(!alertBox)return;
    alertBox.textContent=text;
    alertBox.className='admin-alert '+type;
    alertBox.hidden=false;
    window.setTimeout(()=>{alertBox.hidden=true;},6000);
  }

  function pill(v){
    return `<span class="status-pill ${RO.esc(v)}">${RO.esc(statusText[v]||v||'—')}</span>`;
  }

  function date(v){return v?RO.fmtDate(v):'—';}

  function jakartaDateKey(){
    const parts=new Intl.DateTimeFormat('en-US',{
      timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'
    }).formatToParts(new Date()).reduce((o,p)=>(o[p.type]=p.value,o),{});
    return `${parts.year}-${parts.month}-${parts.day}`;
  }

  function jakartaDayStartIso(){
    return new Date(`${jakartaDateKey()}T00:00:00+07:00`).toISOString();
  }

  function reportError(e){alertMsg(e?.message||String(e),'error');}

  function setMessage(node,text,type=''){
    if(!node)return;
    node.textContent=text;
    node.className='form-message'+(type?' '+type:'');
  }

  async function audit(action,entityType=null,entityId=null,details={}){
    try{
      if(!state.user)return;
      const {error}=await RO.client.from('audit_logs').insert({
        actor_id:state.user.id,
        action,
        entity_type:entityType,
        entity_id:entityId,
        details
      });
      if(error)console.warn('Audit log failed',error.message);
    }catch(e){
      console.warn('Audit log failed',e?.message||e);
    }
  }

  function showView(name){
    $$('.admin-view').forEach(v=>v.classList.toggle('active',v.id===`view-${name}`));
    $$('.side-link').forEach(b=>b.classList.toggle('active',b.dataset.view===name));

    const titles={
      overview:'Ringkasan redaksi',
      articles:'Manajemen berita',
      submissions:'Kiriman masyarakat',
      ai:'Karyawan AI',
      comments:'Moderasi komentar',
      ads:'Manajemen iklan',
      media:'Pustaka media',
      pages:'Halaman & menu',
      taxonomy:'Kategori & sumber berita',
      users:'Pengguna & peran',
      settings:'Pengaturan redaksi',
      audit:'Log aktivitas'
    };

    const title=$('#viewTitle');
    if(title)title.textContent=titles[name]||name;

    $('#sidebar')?.classList.remove('open');

    if(name==='overview')loadOverview();
    if(name==='articles')loadArticles();
    if(name==='submissions')loadSubmissions();
    if(name==='ai')loadAI();
    if(name==='comments')loadComments();
    if(name==='ads'){loadAds();loadAdInquiries();}
    if(name==='media')loadMedia();
    if(name==='pages')loadPages();
    if(name==='taxonomy')loadTaxonomy();
    if(name==='users')loadUsers();
    if(name==='settings')loadSettings();
    if(name==='audit'){loadAudit();loadAuditRetentionSettings();}
  }

  $$('[data-view]').forEach(b=>b.addEventListener('click',()=>showView(b.dataset.view)));
  $$('[data-open-view]').forEach(b=>b.addEventListener('click',()=>showView(b.dataset.openView)));
  $('#sidebarToggle')?.addEventListener('click',()=>$('#sidebar')?.classList.toggle('open'));

  function applyRoleVisibility(role){
    const access={
      super_admin:['overview','articles','submissions','ai','comments','ads','media','pages','taxonomy','users','settings','audit'],
      editor:['overview','articles','submissions','ai','comments','media','pages','taxonomy','audit'],
      reporter:['overview','submissions'],
      ad_manager:['overview','ads']
    };

    const allowed=access[role]||['overview'];

    $$('[data-view]').forEach(b=>{
      b.hidden=!allowed.includes(b.dataset.view);
    });

    $$('.admin-view').forEach(v=>{
      const name=v.id.replace('view-','');
      v.hidden=!allowed.includes(name);
    });
  }

  async function ensureRole(){
    const {data,error}=await RO.client
      .from('profiles')
      .select('id,full_name,role,is_active')
      .eq('id',state.user.id)
      .maybeSingle();

    if(error)throw error;

    if(!data||!data.is_active||
      !['super_admin','editor','reporter','ad_manager'].includes(data.role)){
      throw new Error('Akun belum memiliki profil redaksi yang aktif. Minta Super Admin menambahkan UID akun pada tabel profiles.');
    }

    state.profile=data;
    applyRoleVisibility(data.role);

    $('#adminName').textContent=data.full_name||state.user.email;
    $('#adminRole').textContent=data.role.replace('_',' ');
    $('#welcomeName').textContent=(data.full_name||'Admin').split(' ')[0];
    $('#userInitials').textContent=(data.full_name||'RO')
      .split(' ').slice(0,2).map(x=>x[0]).join('').toUpperCase();
  }

  async function init(){
    if(!RO.client){
      setMessage(
        $('#loginMessage'),
        'Supabase belum dikonfigurasi. Lengkapi assets/js/config.js, jalankan SQL, lalu ubah RO_DEMO_MODE menjadi false.',
        'error'
      );
      return;
    }

    try{
      const {data:{session},error}=await RO.client.auth.getSession();
      if(error)throw error;

      if(session){
        state.user=session.user;

        try{
          await ensureRole();
          loginScreen.hidden=true;
          app.hidden=false;
          showView('overview');
        }catch(e){
          await RO.client.auth.signOut();
          setMessage($('#loginMessage'),e.message,'error');
        }
      }
    }catch(e){
      setMessage($('#loginMessage'),e.message,'error');
    }
  }

  $('#loginForm').addEventListener('submit',async e=>{
    e.preventDefault();

    const f=new FormData(e.currentTarget);
    const msg=$('#loginMessage');
    const btn=$('#loginButton');

    if(!RO.client){
      setMessage(msg,'Supabase belum dikonfigurasi. Periksa assets/js/config.js.','error');
      return;
    }

    btn.disabled=true;
    btn.textContent='Memeriksa akun…';

    try{
      const {data,error}=await RO.client.auth.signInWithPassword({
        email:f.get('email'),
        password:f.get('password')
      });

      if(error)throw error;

      state.user=data.user;
      await ensureRole();

      loginScreen.hidden=true;
      app.hidden=false;

      await audit('login','session',null,{});
      showView('overview');

    }catch(err){
      setMessage(msg,err.message,'error');
    }finally{
      btn.disabled=false;
      btn.textContent='Masuk ke dashboard →';
    }
  });

  $('#logoutButton').addEventListener('click',async()=>{
    await audit('logout','session');
    await RO.client.auth.signOut();
    location.reload();
  });

  // =========================================================
  // RINGKASAN
  // =========================================================

  async function loadOverview(){
    try{
      const editorial=['super_admin','editor','reporter'].includes(state.profile.role);

      const [publishedStat,reviewStat,staff]=await Promise.all([
        RO.client.from('articles').select('id',{count:'exact',head:true})
          .eq('status','published'),
        RO.client.from('articles').select('id',{count:'exact',head:true})
          .in('status',['review','draft','approved']),
        RO.client.from('ai_employees').select('code,name,is_active').order('sort_order')
      ]);

      if(publishedStat.error)throw publishedStat.error;
      if(reviewStat.error)throw reviewStat.error;
      if(staff.error)throw staff.error;

      let sr=[],aiCount=0;

      if(editorial){
        const [s,ai]=await Promise.all([
          RO.client.from('submissions')
            .select('id,status,title,created_at')
            .order('created_at',{ascending:false}).limit(200),

          RO.client.from('ai_runs')
            .select('id',{count:'exact',head:true})
            .gte('created_at',jakartaDayStartIso())
        ]);

        if(s.error)throw s.error;
        if(ai.error)throw ai.error;

        sr=s.data||[];
        aiCount=ai.count||0;
      }

      // Gunakan COUNT dari database agar angka tetap akurat saat arsip melewati
      // batas maksimum baris yang biasa dikembalikan dalam satu respons REST.
      $('#statPublished').textContent=publishedStat.count||0;
      $('#statReview').textContent=reviewStat.count||0;
      $('#statSubmissions').textContent=editorial
        ?sr.filter(x=>!['rejected','published'].includes(x.status)).length:'—';
      $('#statAiToday').textContent=editorial?aiCount:'—';

      $('#submissionBadge').textContent=editorial
        ?sr.filter(x=>x.status==='received').length:0;

      $('#overviewQueue').innerHTML=sr
        .filter(x=>x.status!=='published'&&x.status!=='rejected')
        .slice(0,5)
        .map(x=>`
          <div class="queue-item">
            <i class="queue-dot"></i>
            <div>
              <b>${RO.esc(x.title)}</b>
              <small>${date(x.created_at)}</small>
            </div>
            ${pill(x.status)}
          </div>
        `).join('')||
        '<div class="empty-state">Tidak ada kiriman yang menunggu.</div>';

      $('#overviewAi').innerHTML=(staff.data||[]).map(x=>`
        <div class="mini-ai-item">
          <span class="mini-ai-icon">✳</span>
          <div>
            <b>${RO.esc(x.name)}</b>
            <small>${RO.esc(x.code)}</small>
          </div>
          <span class="${x.is_active?'staff-on':'staff-off'}">
            ${x.is_active?'AKTIF':'NONAKTIF'}
          </span>
        </div>
      `).join('');

    }catch(e){
      reportError(e);
    }
  }

  // =========================================================
  // MANAJEMEN ARTIKEL
  // =========================================================

  async function loadArticles(){
    const host=$('#articleTable');
    if(!host)return;
    host.textContent='Memuat artikel…';

    const requestId=++state.articleLoadRequest;
    try{
      const pageSize=state.articlePageSize;
      const from=state.articlePage*pageSize;
      const to=from+pageSize-1;
      const statusFilter=$('#articleStatusFilter')?.value||'';
      const searchTerm=String($('#articleSearch')?.value||'')
        .trim().replace(/[%_]/g,' ').replace(/\s+/g,' ').slice(0,100);

      let query=RO.client.from('articles')
        .select('id,title,category,status,author_name,created_at,published_at',{count:'exact'})
        .order('created_at',{ascending:false});

      if(statusFilter)query=query.eq('status',statusFilter);
      if(searchTerm)query=query.ilike('title',`%${searchTerm}%`);

      const {data,error,count}=await query.range(from,to);
      if(requestId!==state.articleLoadRequest)return;
      if(error)throw error;

      state.articleCount=Number(count||0);
      const lastPage=Math.max(0,Math.ceil(state.articleCount/pageSize)-1);
      if(state.articlePage>lastPage){
        state.articlePage=lastPage;
        return loadArticles();
      }

      state.articles=data||[];
      renderArticles();
      renderArticlePagination();
    }catch(e){
      if(requestId!==state.articleLoadRequest)return;
      host.textContent=e.message;
      reportError(e);
    }
  }

  function renderArticlePagination(){
    let pager=document.getElementById('articlePagination');
    const host=$('#articleTable');
    if(!host)return;
    if(!pager){
      pager=document.createElement('nav');
      pager.id='articlePagination';
      pager.className='ro-admin-pagination';
      pager.setAttribute('aria-label','Navigasi daftar artikel');
      host.insertAdjacentElement('afterend',pager);
      if(!document.getElementById('roAdminPaginationStyle')){
        const style=document.createElement('style');
        style.id='roAdminPaginationStyle';
        style.textContent=`
          .ro-admin-pagination{display:flex;align-items:center;justify-content:center;gap:10px;flex-wrap:wrap;margin:14px 0 22px}
          .ro-admin-pagination button{border:1px solid #d5dee6;border-radius:6px;padding:8px 13px;background:#fff;color:#153b5b;font-weight:700;cursor:pointer}
          .ro-admin-pagination button:disabled{opacity:.45;cursor:not-allowed}
          .ro-admin-pagination span{font-size:12px;color:#667789}
        `;
        document.head.appendChild(style);
      }
    }

    const pages=Math.max(1,Math.ceil(state.articleCount/state.articlePageSize));
    pager.innerHTML=`
      <button type="button" data-article-prev ${state.articlePage<=0?'disabled':''}>← Sebelumnya</button>
      <span>Halaman ${state.articlePage+1} dari ${pages} · ${state.articleCount.toLocaleString('id-ID')} artikel</span>
      <button type="button" data-article-next ${state.articlePage+1>=pages?'disabled':''}>Berikutnya →</button>
    `;
    pager.hidden=state.articleCount<=state.articlePageSize;

    pager.querySelector('[data-article-prev]')?.addEventListener('click',()=>{
      if(state.articlePage>0){state.articlePage--;loadArticles();}
    });
    pager.querySelector('[data-article-next]')?.addEventListener('click',()=>{
      if((state.articlePage+1)*state.articlePageSize<state.articleCount){
        state.articlePage++;
        loadArticles();
      }
    });
  }

  function renderArticles(){
    const rows=state.articles;
    const isSuperAdmin=state.profile?.role==='super_admin';

    $('#articleTable').innerHTML=`
      <table class="data-table">
        <thead>
          <tr>
            <th>Judul</th>
            <th>Kategori</th>
            <th>Status</th>
            <th>Dibuat</th>
            <th>Tindakan</th>
          </tr>
        </thead>
        <tbody>
          ${rows.map(a=>{
            const id=RO.esc(a.id);
            return `
              <tr>
                <td>
                  <strong>${RO.esc(a.title)}</strong><br>
                  <small>${RO.esc(a.author_name||'Redaksi')}</small>
                </td>
                <td>${RO.esc(a.category||'-')}</td>
                <td>${pill(a.status)}</td>
                <td>${date(a.created_at)}</td>
                <td>
                  <div class="table-actions">
                    <button type="button" class="tiny-button" data-edit-article="${id}">Edit</button>
                    ${a.status==='draft'?`
                      <button type="button" class="tiny-button primary" data-submit-review="${id}">Ajukan review</button>
                    `:''}
                    ${a.status==='review'?`
                      <button type="button" class="tiny-button primary" data-approve-article="${id}">Setujui</button>
                      <button type="button" class="tiny-button" data-return-draft="${id}">Kembalikan ke Draft</button>
                    `:''}
                    ${a.status==='approved'?`
                      <button type="button" class="tiny-button primary" data-publish-article="${id}">Terbitkan</button>
                      <button type="button" class="tiny-button" data-return-draft="${id}">Kembalikan ke Draft</button>
                    `:''}
                    ${a.status==='published'?`
                      <button type="button" class="tiny-button primary" data-unpublish-article="${id}">Tarik Publikasi</button>
                    `:''}
                    ${isSuperAdmin&&a.status!=='published'&&!a.published_at?`
                      <button type="button" class="tiny-button" data-delete-article="${id}">Hapus</button>
                    `:''}
                  </div>
                </td>
              </tr>
            `;
          }).join('')||'<tr><td colspan="5">Belum ada artikel.</td></tr>'}
        </tbody>
      </table>
    `;

    $$('[data-edit-article]').forEach(b=>
      b.addEventListener('click',()=>editArticle(b.dataset.editArticle))
    );
    $$('[data-submit-review]').forEach(b=>
      b.addEventListener('click',()=>setArticleStatus(b.dataset.submitReview,'review'))
    );
    $$('[data-approve-article]').forEach(b=>
      b.addEventListener('click',()=>setArticleStatus(b.dataset.approveArticle,'approved'))
    );
    $$('[data-publish-article]').forEach(b=>
      b.addEventListener('click',()=>setArticleStatus(b.dataset.publishArticle,'published'))
    );
    $$('[data-return-draft]').forEach(b=>
      b.addEventListener('click',()=>setArticleStatus(b.dataset.returnDraft,'draft'))
    );
    $$('[data-unpublish-article]').forEach(b=>
      b.addEventListener('click',()=>setArticleStatus(b.dataset.unpublishArticle,'draft'))
    );
    $$('[data-delete-article]').forEach(b=>
      b.addEventListener('click',()=>deleteArticle(b.dataset.deleteArticle))
    );
  }

  let articleSearchDelay=null;
  $('#articleSearch').addEventListener('input',()=>{
    window.clearTimeout(articleSearchDelay);
    state.articlePage=0;
    articleSearchDelay=window.setTimeout(loadArticles,300);
  });
  $('#articleStatusFilter').addEventListener('change',()=>{
    state.articlePage=0;
    loadArticles();
  });
  $('#refreshArticles').addEventListener('click',loadArticles);


  const articleModal=$('#articleEditor');
  const articleForm=$('#articleForm');

  const coverFileInput=$('#articleCoverFile');
  const coverUrlInput=$('#articleCoverImageUrl');
  const coverPreviewWrap=$('#articleCoverPreviewWrap');
  const coverPreview=$('#articleCoverPreview');

  function showCoverPreview(url){
    if(!coverPreviewWrap||!coverPreview)return;
    if(url){
      coverPreview.src=url;
      coverPreviewWrap.hidden=false;
    }else{
      coverPreview.removeAttribute('src');
      coverPreviewWrap.hidden=true;
    }
  }

  function resetArticleCover(){
    if(coverFileInput)coverFileInput.value='';
    if(coverUrlInput)coverUrlInput.value='';
    showCoverPreview('');
  }

  function renderMediaPicker(){
    const host=$('#mediaPickerGrid');
    const term=($('#mediaPickerSearch')?.value||'').trim().toLowerCase();
    const images=state.mediaItems.filter(file=>mediaTypeOf(file)==='image'&&`${file.name} ${file.path}`.toLowerCase().includes(term));
    host.innerHTML=images.map(file=>{
      const url=RO.client.storage.from(mediaBucket).getPublicUrl(file.path).data.publicUrl;
      return `<button type="button" class="media-picker-card" data-select-media="${RO.esc(file.path)}"><img src="${RO.esc(url)}" alt="${RO.esc(file.name)}" loading="lazy"><span title="${RO.esc(file.name)}">${RO.esc(file.name)}</span></button>`;
    }).join('')||'<p class="helper-note">Belum ada gambar yang cocok. Unggah gambar terlebih dahulu melalui Pustaka Media.</p>';
    $$('[data-select-media]').forEach(b=>b.addEventListener('click',()=>{
      const file=state.mediaItems.find(x=>x.path===b.dataset.selectMedia);if(!file)return;
      const url=RO.client.storage.from(mediaBucket).getPublicUrl(file.path).data.publicUrl;
      if(coverFileInput)coverFileInput.value='';
      if(coverUrlInput)coverUrlInput.value=url;
      showCoverPreview(url);
      $('#mediaPicker').hidden=true;
      setMessage($('#articleFormMessage'),'Gambar sampul dipilih dari Pustaka Media.','success');
    }));
  }

  $('#openMediaPicker').addEventListener('click',async()=>{
    $('#mediaPicker').hidden=false;
    $('#mediaPickerGrid').textContent='Memuat gambar dari Pustaka Media…';
    await loadMedia();
    renderMediaPicker();
  });
  $('#mediaPickerSearch').addEventListener('input',renderMediaPicker);

  coverFileInput?.addEventListener('change',()=>{
    const file=coverFileInput.files?.[0];
    if(!file){
      showCoverPreview(coverUrlInput?.value||'');
      return;
    }
    if(!['image/jpeg','image/png','image/webp'].includes(file.type)){
      coverFileInput.value='';
      setMessage($('#articleFormMessage'),'Format gambar harus JPG, PNG, atau WEBP.','error');
      return;
    }
    if(file.size>10*1024*1024){
      coverFileInput.value='';
      setMessage($('#articleFormMessage'),'Ukuran gambar maksimal 10 MB.','error');
      return;
    }
    showCoverPreview(URL.createObjectURL(file));
    setMessage($('#articleFormMessage'),'Gambar dipilih. Gambar akan diunggah saat artikel disimpan.','success');
  });

  $('#removeArticleCover')?.addEventListener('click',()=>{
    resetArticleCover();
    setMessage($('#articleFormMessage'),'Pilihan gambar sampul dihapus.','');
  });

  $('#newArticleButton').addEventListener('click',()=>{
    articleForm.reset();
    articleForm.elements.id.value='';
    resetArticleCover();
    articleForm.dataset.originalStatus='draft';
    $('#articleFormTitle').textContent='Buat artikel';
    articleModal.hidden=false;
  });

  async function editArticle(id){
    const {data,error}=await RO.client
      .from('articles').select('*').eq('id',id).single();

    if(error){
      reportError(error);
      return;
    }

    articleForm.reset();
    delete articleForm.dataset.sourceAiRunId;
    if(coverFileInput)coverFileInput.value='';
    articleForm.dataset.originalStatus=data.status||'draft';

    for(const k of [
      'id','title','category','author_name','excerpt',
      'location','body'
    ]){
      if(articleForm.elements[k])articleForm.elements[k].value=data[k]||'';
    }

    if(coverUrlInput)coverUrlInput.value=data.cover_image||'';
    showCoverPreview(data.cover_image||'');
    articleForm.elements.source_urls.value=(data.source_urls||[]).join('\n');

    $('#articleFormTitle').textContent='Edit artikel';
    articleModal.hidden=false;
  }

  $$('[data-close-modal]').forEach(b=>
    b.addEventListener('click',()=>b.closest('.modal').hidden=true)
  );

  articleForm.addEventListener('submit',async e=>{
    e.preventDefault();

    const form=articleForm;
    const f=new FormData(form);
    const id=f.get('id');
    const sourceAiRunId=form.dataset.sourceAiRunId||'';
    const file=coverFileInput?.files?.[0]||null;
    const submitButton=form.querySelector('button[type="submit"]');
    const message=$('#articleFormMessage');

    if(file){
      if(!['image/jpeg','image/png','image/webp'].includes(file.type)){
        setMessage(message,'Format gambar harus JPG, PNG, atau WEBP.','error');
        return;
      }
      if(file.size>10*1024*1024){
        setMessage(message,'Ukuran gambar maksimal 10 MB.','error');
        return;
      }
    }

    const payload={
      title:String(f.get('title')||'').trim(),
      slug:RO.slugify(f.get('title'))+'-'+Date.now().toString().slice(-6),
      category:f.get('category'),
      author_name:f.get('author_name')||'Redaksi RUANG OPINI',
      excerpt:f.get('excerpt'),
      cover_image:coverUrlInput?.value||null,
      location:f.get('location')||null,
      body:f.get('body'),
      source_urls:String(f.get('source_urls')||'')
        .split(/\n/).map(x=>x.trim()).filter(x=>/^https:\/\//i.test(x)),
      status:id?(form.dataset.originalStatus||'draft'):'draft'
    };

    if(submitButton){submitButton.disabled=true;submitButton.textContent=file?'Mengunggah gambar…':'Menyimpan…';}
    setMessage(message,file?'Mengunggah gambar sampul ke Supabase Storage…':'Menyimpan artikel…');

    try{
      if(file){
        const safeName=file.name.toLowerCase().replace(/[^a-z0-9._-]/g,'-');
        const path=`covers/${new Date().toISOString().slice(0,7)}/${crypto.randomUUID()}-${safeName}`;
        const {error:uploadError}=await RO.client.storage
          .from('ruang-opini-media')
          .upload(path,file,{upsert:false,contentType:file.type,cacheControl:'3600'});
        if(uploadError)throw new Error(`Upload gambar gagal: ${uploadError.message}`);

        const {data:urlData}=RO.client.storage
          .from('ruang-opini-media').getPublicUrl(path);
        if(!urlData?.publicUrl)throw new Error('Upload berhasil, tetapi URL publik gambar tidak dapat dibuat.');
        payload.cover_image=urlData.publicUrl;
      }

      let result;
      let savedArticleId=id||null;
      if(id){
        delete payload.slug;
        result=await RO.client.from('articles').update(payload).eq('id',id);
      }else{
        result=await RO.client.from('articles').insert(payload).select('id').single();
        if(!result.error)savedArticleId=result.data?.id||null;
      }
      if(result.error)throw result.error;

      // Hubungkan hasil AI ke draft yang baru disimpan agar tidak dapat dikirim dua kali.
      if(sourceAiRunId&&savedArticleId){
        const linked=await RO.client.from('ai_runs')
          .update({article_id:savedArticleId})
          .eq('id',sourceAiRunId)
          .is('article_id',null)
          .select('id')
          .maybeSingle();
        if(linked.error)throw new Error(`Artikel tersimpan sebagai draft, tetapi penanda pengiriman AI gagal diperbarui: ${linked.error.message}. Jangan klik Siapkan artikel lagi; hubungi admin untuk pemeriksaan.`);
        if(!linked.data)throw new Error('Artikel tersimpan sebagai draft, tetapi hasil AI sudah terhubung ke artikel lain. Periksa daftar artikel sebelum mencoba kembali.');
        delete form.dataset.sourceAiRunId;
      }

      if(coverUrlInput)coverUrlInput.value=payload.cover_image||'';
      await audit(id?'article_updated':'article_created','article',id||null,{
        title:payload.title,cover_image_uploaded:Boolean(file)
      });

      articleModal.hidden=true;
      alertMsg(sourceAiRunId
        ?'Berhasil! Hasil AI sudah dikirim ke Manajemen Berita sebagai draft. Tombolnya sekarang berubah menjadi “Artikel sudah dikirim”, sehingga tidak perlu dikirim ulang.'
        :(file?'Artikel tersimpan dan gambar berhasil diunggah.':'Artikel tersimpan.'));
      await loadArticles();
      if(sourceAiRunId)await loadAI();

    }catch(err){
      setMessage(message,err.message||'Gagal menyimpan artikel.','error');
    }finally{
      if(submitButton){submitButton.disabled=false;submitButton.textContent='Simpan sebagai draft';}
    }
  });

  async function deleteArticle(id){
    if(state.profile?.role!=='super_admin'){
      return reportError(new Error('Hanya Super Admin yang dapat menghapus artikel.'));
    }

    const row=state.articles.find(x=>String(x.id)===String(id));
    if(!row)return reportError(new Error('Artikel tidak ditemukan. Muat ulang daftar.'));

    // Arsip yang pernah terbit dilindungi dari penghapusan permanen,
    // termasuk ketika status penayangannya sudah ditarik kembali.
    if(row.status==='published'||row.published_at){
      return reportError(new Error(
        'Artikel yang sudah pernah diterbitkan dilindungi sebagai arsip RUANG OPINI dan tidak dapat dihapus permanen melalui panel ini.'
      ));
    }

    // Periksa juga audit lama, untuk artikel yang mungkin pernah ditarik
    // sebelum published_at mulai dipertahankan oleh versi admin ini.
    const {data:publicationHistory,error:historyError}=await RO.client
      .from('audit_logs')
      .select('details')
      .eq('entity_type','article')
      .eq('entity_id',id)
      .eq('action','article_status_changed')
      .limit(100);

    if(historyError){
      return reportError(new Error(
        'Riwayat publikasi tidak dapat diperiksa. Penghapusan dibatalkan demi keamanan arsip.'
      ));
    }

    const wasPublished=(publicationHistory||[]).some(entry=>
      entry.details&&entry.details.status==='published'
    );
    if(wasPublished){
      return reportError(new Error(
        'Artikel ini tercatat pernah diterbitkan. Artikel dilindungi dan tidak dapat dihapus permanen melalui panel.'
      ));
    }

    if(!confirm(
      `HAPUS ARTIKEL SECARA PERMANEN?\n\nJudul: ${row.title}\nStatus: ${row.status}\n\nTindakan ini tidak dapat dibatalkan.`
    ))return;

    const {error}=await RO.client.from('articles').delete().eq('id',id);
    if(error)return reportError(error);

    await audit('article_deleted','article',id,{
      title:row.title,status:row.status
    });

    alertMsg('Artikel berhasil dihapus.');
    await loadArticles();
  }

  function isInternalAiReport(article){
    const text=[article?.title,article?.excerpt,article?.body]
      .filter(Boolean).join('\n').toLowerCase();

    const blockedMarkers=[
      'status: laporan riset internal',
      'belum layak publikasi',
      'catatan khusus untuk editor',
      'daftar sumber dan status akses masing-masing',
      'draf berita tidak dibuat karena bukti belum memadai',
      'belum dapat ditetapkan — menunggu verifikasi fakta'
    ];

    return blockedMarkers.some(marker=>text.includes(marker));
  }

  async function setArticleStatus(id,status){
    const row=state.articles.find(x=>String(x.id)===String(id));
    if(!row)return reportError(new Error('Artikel tidak ditemukan.'));

    if(status==='published'&&isInternalAiReport(row)){
      return reportError(new Error(
        'Publikasi diblokir: artikel ini masih berupa laporan riset internal atau memuat catatan editor.'
      ));
    }

    if(status==='published'&&!confirm('Terbitkan artikel ini ke website publik?'))return;

    const payload={status};

    if(status==='published')payload.published_at=new Date().toISOString();
    // Saat publikasi ditarik, pertahankan published_at sebagai jejak bahwa
    // artikel pernah terbit. Ini membantu melindungi arsip dari penghapusan.

    const {error}=await RO.client.from('articles').update(payload).eq('id',id);
    if(error){
      reportError(error);
      return;
    }

    await audit('article_status_changed','article',id,{
      status,title:row?.title
    });

    alertMsg(
      status==='published'?'Artikel berhasil diterbitkan.':
      status==='approved'?'Artikel disetujui dan siap diterbitkan.':
      status==='draft'?'Artikel dikembalikan menjadi Draft dan ditarik dari publikasi.':
      'Artikel diajukan ke antrean review.'
    );

    loadArticles();
  }

  // =========================================================
  // KIRIMAN MASYARAKAT
  // =========================================================

  async function loadSubmissions(){
    const host=$('#submissionTable');
    host.textContent='Memuat kiriman…';

    try{
      const {data,error}=await RO.client.from('submissions')
        .select('*').order('created_at',{ascending:false}).limit(150);

      if(error)throw error;

      state.submissions=data||[];

      host.innerHTML=`
        <table class="data-table">
          <thead>
            <tr>
              <th>Informasi</th><th>Pengirim</th><th>Kategori</th>
              <th>Tanggal</th><th>Status</th><th>Ubah status</th>
            </tr>
          </thead>
          <tbody>
            ${state.submissions.map(x=>`
              <tr>
                <td>
                  <strong>${RO.esc(x.title)}</strong><br>
                  <small>${RO.esc(x.location||'Lokasi tidak dicantumkan')}</small>
                  <details>
                    <summary>Lihat kronologi</summary>
                    <p>${RO.esc(x.content)}</p>
                    ${x.source_url?`
                      <a href="${RO.esc(x.source_url)}"
                        target="_blank" rel="noopener">Buka sumber</a>
                    `:''}
                  </details>
                </td>
                <td>
                  ${RO.esc(x.sender_name)}<br>
                  <small>${RO.esc(x.contact)}</small>
                </td>
                <td>${RO.esc(x.category)}</td>
                <td>${date(x.created_at)}</td>
                <td>${pill(x.status)}</td>
                <td>
                  <select class="status-select" data-sub-status="${x.id}">
                    <option value="received">Diterima</option>
                    <option value="reviewed">Ditelaah</option>
                    <option value="verification">Verifikasi</option>
                    <option value="editing">Penyuntingan</option>
                    <option value="approved">Disetujui</option>
                    <option value="rejected">Ditolak</option>
                    <option value="published">Terbit</option>
                  </select>
                </td>
              </tr>
            `).join('')||'<tr><td colspan="6">Belum ada kiriman.</td></tr>'}
          </tbody>
        </table>
      `;

      $$('[data-sub-status]').forEach(sel=>{
        sel.value=state.submissions.find(
          x=>x.id===sel.dataset.subStatus
        )?.status||'received';

        sel.addEventListener('change',()=>
          updateSubmission(sel.dataset.subStatus,sel.value)
        );
      });

    }catch(e){
      host.textContent=e.message;
      reportError(e);
    }
  }

  async function updateSubmission(id,status){
    const {error}=await RO.client.from('submissions')
      .update({status}).eq('id',id);

    if(error){
      reportError(error);
      return;
    }

    await audit('submission_status_changed','submission',id,{status});
    alertMsg('Status kiriman diperbarui.');
    loadSubmissions();
  }

  $('#refreshSubmissions').addEventListener('click',loadSubmissions);

  // =========================================================
  // KARYAWAN AI DAN EDITORIAL
  // =========================================================

  function extractAiSection(text,heading,nextHeadings=[]){
    const lines=String(text||'').split(/\r?\n/);

    const start=lines.findIndex(line=>
      new RegExp(
        '^\\s*(?:\\d+[.)]\\s*)?'+heading+'\\s*:?\\s*$','i'
      ).test(line.trim())
    );

    if(start<0)return '';

    let end=lines.length;

    for(let i=start+1;i<lines.length;i++){
      if(nextHeadings.some(h=>
        new RegExp(
          '^\\s*(?:\\d+[.)]\\s*)?'+h+'\\s*:?\\s*$','i'
        ).test(lines[i].trim())
      )){
        end=i;
        break;
      }
    }

    return lines.slice(start+1,end).join('\n').trim();
  }

  function parseAiDraft(run){
    const raw=String(run.result_summary||'');

    if(!/^\s*STATUS:\s*BAHAN BERITA SIAP DIEDIT\b/i.test(raw)){
      return null;
    }

    const titleBlock=extractAiSection(raw,'Rekomendasi judul',[
      'Inti informasi','Fakta yang terverifikasi',
      'Informasi yang belum terverifikasi','Draf berita'
    ]);

    const excerpt=extractAiSection(raw,'Inti informasi',[
      'Fakta yang terverifikasi','Informasi yang belum terverifikasi',
      'Draf berita'
    ]);

    const body=extractAiSection(raw,'Draf berita',[
      'Daftar sumber','Catatan khusus untuk editor'
    ]);

    const title=titleBlock.split(/\r?\n/)
      .map(x=>x.replace(/^\s*(?:[-*•]|\d+[.)])\s*/,'').trim())
      .find(Boolean)||'';

    if(!title||!body||/^tidak dibuat/i.test(body))return null;

    return {
      title:title.slice(0,240),
      excerpt:excerpt.replace(/^[-*•]\s*/gm,'').trim(),
      body
    };
  }

  /*
   * Hasil Editor AI disimpan sebagai JSON dalam editorial_result.
   * Fungsi ini menerima beberapa nama properti agar tetap toleran
   * terhadap variasi struktur hasil dari Edge Function.
   */
  function getEditorialData(run){
    let data=run?.editorial_result;

    if(typeof data==='string'){
      try{
        data=JSON.parse(data);
      }catch(_){
        return null;
      }
    }

    if(!data||typeof data!=='object')return null;

    const pick=(...keys)=>{
      for(const key of keys){
        if(data[key]!==undefined&&data[key]!==null&&data[key]!==''){
          return data[key];
        }
      }
      return '';
    };

    return {
      title:String(pick('title','headline','judul')||run.topic||''),
      excerpt:String(pick('excerpt','summary','ringkasan','introduction')||''),
      body:String(pick('body','article','content','naskah','article_body')||''),
      category:String(pick('category','kategori')||''),
      location:String(pick('location','lokasi')||''),
      source_urls:Array.isArray(pick('source_urls','sources','references'))
        ?pick('source_urls','sources','references')
          .map(x=>typeof x==='string'?x:(x.url||''))
          .filter(x=>/^https:\/\//i.test(x))
        :(run.source_urls||[]),
      notes:String(run.editorial_notes||pick('editorial_notes','notes','catatan_editor')||'')
    };
  }

  if(!document.getElementById('aiRunsResponsiveStyle')){
    const style=document.createElement('style');
    style.id='aiRunsResponsiveStyle';

    style.textContent=`
      .ai-runs-table-wrap{
        width:100%;
        overflow-x:auto;
        -webkit-overflow-scrolling:touch
      }
      .ai-run-actions{
        display:flex;
        flex-wrap:wrap;
        gap:6px;
        min-width:150px
      }
      .ai-run-actions .tiny-button{white-space:nowrap}
      .editorial-owner-queue{
        margin-bottom:20px;
        display:grid;
        gap:14px
      }
      .editorial-owner-card{
        border:1px solid var(--border,#e5e7eb);
        border-radius:12px;
        padding:16px;
        background:var(--card,#fff)
      }
      .editorial-owner-card h3{
        margin:8px 0;
        line-height:1.45
      }
      .editorial-owner-card p{
        line-height:1.65;
        white-space:pre-wrap
      }
      .editorial-owner-meta{
        display:flex;
        flex-wrap:wrap;
        gap:8px;
        margin:10px 0
      }
      .editorial-owner-actions{
        display:flex;
        flex-wrap:wrap;
        gap:8px;
        margin-top:14px
      }
      .editorial-owner-notes{
        padding:10px 12px;
        border-radius:8px;
        background:#f5f6f8;
        margin-top:10px;
        white-space:pre-wrap
      }
      .editorial-owner-image{
        max-width:220px;
        width:100%;
        border-radius:8px;
        margin-top:10px
      }
    `;

    document.head.appendChild(style);
  }

  function renderEditorialQueue(){
    const host=$('#aiRunTable');
    if(!host)return;

    let queue=document.getElementById('editorialOwnerQueue');

    if(!queue){
      queue=document.createElement('section');
      queue.id='editorialOwnerQueue';
      queue.className='editorial-owner-queue';
      host.parentNode.insertBefore(queue,host);
    }

    const canApprove=state.profile?.role==='super_admin';
    const ready=state.aiRuns.filter(run=>
      run.editorial_status==='ready_for_owner'&&!run.article_id
    );

    if(!canApprove){
      queue.innerHTML='';
      return;
    }

    queue.innerHTML=`
      <div>
        <h2>Antrean Persetujuan Pemilik</h2>
        <p class="helper-note">
          Naskah yang sudah melewati proses reporter AI dan Editor AI.
          Periksa hasil akhir sebelum menyetujui atau menolak.
        </p>
      </div>

      ${ready.map(run=>{
        const item=getEditorialData(run);

        if(!item){
          return `
            <article class="editorial-owner-card">
              <h3>${RO.esc(run.topic||'Naskah AI')}</h3>
              <p>Hasil editorial tidak dapat dibaca. Periksa data editorial_result.</p>
              <div>${pill(run.editorial_status)}</div>
            </article>
          `;
        }

        const image=run.cover_image||'';

        return `
          <article class="editorial-owner-card">
            <div class="editorial-owner-meta">
              ${pill(run.editorial_status)}
              <span class="status-pill">${RO.esc(run.staff_code||'Editor AI')}</span>
              <small>${date(run.editorial_finished_at||run.created_at)}</small>
            </div>

            <h3>${RO.esc(item.title)}</h3>

            <p>${RO.esc(item.excerpt)}</p>

            <div>
              <strong>Naskah hasil penyuntingan</strong>
              <p>${RO.esc(item.body)}</p>
            </div>

            ${image?`
              <div>
                <strong>Gambar pilihan Editor AI</strong><br>
                <img class="editorial-owner-image"
                  src="${RO.esc(image)}"
                  alt="${RO.esc(run.cover_image_alt||item.title)}"
                  loading="lazy">
                <p>
                  ${RO.esc(run.cover_image_caption||'')}
                </p>
                <small>
                  Kredit: ${RO.esc(run.cover_image_credit||'')}
                  <br>
                  Lisensi: ${RO.esc(run.cover_image_license||'')}
                </small>
                ${run.cover_image_source_url?`
                  <p>
                    <a href="${RO.esc(run.cover_image_source_url)}"
                      target="_blank" rel="noopener">
                      Periksa sumber gambar
                    </a>
                  </p>
                `:''}
              </div>
            `:''}

            ${item.notes?`
              <div class="editorial-owner-notes">
                <strong>Catatan pemeriksaan Editor AI</strong>
                <p>${RO.esc(item.notes)}</p>
              </div>
            `:''}

            <div class="editorial-owner-actions">
              <button type="button"
                class="tiny-button primary"
                data-editorial-approve="${RO.esc(run.id)}">
                Setujui dan buat Draft
              </button>

              <button type="button"
                class="tiny-button"
                data-editorial-reject="${RO.esc(run.id)}">
                Tolak naskah
              </button>
            </div>
          </article>
        `;
      }).join('')||`
        <div class="empty-state">
          Belum ada naskah yang menunggu persetujuan pemilik.
        </div>
      `}
    `;
  }

  async function approveEditorialRun(id){
    if(state.profile?.role!=='super_admin'){
      return reportError(new Error('Hanya Super Admin yang dapat menyetujui naskah editorial.'));
    }

    const run=state.aiRuns.find(x=>String(x.id)===String(id));

    if(!run)throw new Error('Data tugas AI tidak ditemukan.');
    if(run.article_id)throw new Error('Naskah ini sudah memiliki artikel.');
    if(run.editorial_status!=='ready_for_owner'){
      throw new Error('Naskah belum berstatus siap untuk persetujuan pemilik.');
    }

    const item=getEditorialData(run);

    if(!item)throw new Error('Hasil Editor AI tidak dapat dibaca.');
    if(!item.title.trim())throw new Error('Judul artikel masih kosong.');
    if(!item.body.trim())throw new Error('Isi artikel masih kosong.');

    if(!confirm(
      `Setujui naskah ini dan simpan sebagai Draft?\n\n${item.title}\n\nArtikel belum diterbitkan ke website publik.`
    ))return;

    const payload={
      title:item.title.trim(),
      slug:RO.slugify(item.title)+'-'+Date.now().toString().slice(-6),
      category:item.category||'Pendidikan',
      author_name:'Redaksi RUANG OPINI',
      excerpt:item.excerpt,
      body:item.body,
      location:item.location||null,
      source_urls:item.source_urls,
      status:'draft',
      editorial_status:'owner_approved',
      editorial_summary:item.excerpt,
      editorial_notes:item.notes,
      cover_image:run.cover_image||null,
      cover_image_alt:run.cover_image_alt||null,
      cover_image_caption:run.cover_image_caption||null,
      cover_image_credit:run.cover_image_credit||null,
      cover_image_license:run.cover_image_license||null,
      cover_image_source_url:run.cover_image_source_url||null
    };

    const {data:article,error:insertError}=await RO.client
      .from('articles')
      .insert(payload)
      .select('id')
      .single();

    if(insertError)throw insertError;

    /*
     * Hubungkan artikel yang dibuat dengan riwayat AI.
     * Jika pembaruan riwayat gagal, coba hapus artikel yang baru dibuat
     * agar tidak meninggalkan artikel tanpa hubungan dengan riwayatnya.
     */
    const {error:updateError}=await RO.client
      .from('ai_runs')
      .update({
        article_id:article.id,
        editorial_status:'owner_approved'
      })
      .eq('id',id)
      .is('article_id',null);

    if(updateError){
      await RO.client.from('articles').delete().eq('id',article.id);
      throw updateError;
    }

    await audit('editorial_owner_approved','ai_run',id,{
      article_id:article.id,
      title:item.title
    });

    alertMsg('Naskah disetujui. Artikel sudah dibuat sebagai Draft.');
    await loadAI();
    await loadArticles();
  }

  async function rejectEditorialRun(id){
    if(state.profile?.role!=='super_admin'){
      return reportError(new Error('Hanya Super Admin yang dapat menolak naskah.'));
    }

    const run=state.aiRuns.find(x=>String(x.id)===String(id));
    if(!run)throw new Error('Data tugas AI tidak ditemukan.');

    const reason=prompt('Alasan penolakan naskah (opsional):');
    if(reason===null)return;

    const {error}=await RO.client.from('ai_runs')
      .update({
        editorial_status:'rejected_by_owner',
        editorial_notes:reason.trim()||run.editorial_notes||'Ditolak oleh pemilik.'
      })
      .eq('id',id)
      .is('article_id',null);

    if(error)throw error;

    await audit('editorial_owner_rejected','ai_run',id,{
      topic:run.topic,
      reason:reason.trim()
    });

    alertMsg('Naskah ditolak oleh pemilik.');
    await loadAI();
  }

  function isQuotaTestRun(run){
    const topic=String(run?.topic||'').trim().toUpperCase();
    return topic.startsWith('UJI SISTEM KUOTA') ||
      topic.startsWith('PENGUJIAN TRANSAKSI KUOTA');
  }

  function renderAiRuns(rows){
    const canManage=state.profile?.role==='super_admin'||
      state.profile?.role==='editor';

    const isSuperAdmin=state.profile?.role==='super_admin';

    const normalizedStatus=value=>
      String(value||'').trim().toLowerCase();

    $('#aiRunTable').innerHTML=`
      ${isSuperAdmin&&rows.length?`
        <div class="table-actions" style="margin-bottom:12px">
          <button class="tiny-button" id="deleteAllAiRuns">
            Hapus semua riwayat yang tampil (${rows.length})
          </button>
        </div>
      `:''}

      <div class="ai-runs-table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Karyawan</th>
              <th>Topik dan hasil</th>
              <th>Status</th>
              <th>Waktu</th>
              <th>Tindakan</th>
            </tr>
          </thead>

          <tbody>
            ${rows.map(r=>{
              const summary=String(r.result_summary||'');
              const short=summary.length>260
                ?summary.slice(0,260)+'…':summary;

              const isReview=normalizedStatus(r.status)==='review';
              const alreadySent=Boolean(r.article_id);
              const canPrepare=isReview&&canManage&&!alreadySent;

              return `
                <tr>
                  <td>${RO.esc(r.staff_code||'-')}</td>

                  <td>
                    <strong>${RO.esc(r.topic||'Tanpa topik')}</strong>

                    ${summary?`
                      <details>
                        <summary>Lihat hasil draf</summary>
                        <div class="ai-result-preview">
                          ${RO.esc(summary)}
                        </div>
                      </details>
                      <small>${RO.esc(short)}</small>
                    `:''}

                    ${r.error_message?`
                      <small class="form-message error">
                        ${RO.esc(r.error_message)}
                      </small>
                    `:''}
                  </td>

                  <td>
                    ${pill(r.status)}
                    ${r.editorial_status?`
                      <br>${pill(r.editorial_status)}
                    `:''}
                  </td>

                  <td>${date(r.created_at)}</td>

                  <td>
                    <div class="table-actions ai-run-actions">
                      ${canPrepare?`
                        <button type="button"
                          class="tiny-button primary"
                          data-ai-to-article="${RO.esc(r.id)}">
                          Siapkan artikel
                        </button>
                      `:''}
                      ${alreadySent?`
                        <button type="button" class="tiny-button" disabled title="Hasil AI ini sudah dikirim dan terhubung ke artikel.">
                          Artikel sudah dikirim
                        </button>
                      `:''}

                      ${isSuperAdmin?`
                        <button type="button"
                          class="tiny-button"
                          data-delete-ai-run="${RO.esc(r.id)}">
                          Hapus
                        </button>
                      `:''}
                    </div>
                  </td>
                </tr>
              `;
            }).join('')||'<tr><td colspan="5">Belum ada aktivitas AI.</td></tr>'}
          </tbody>
        </table>
      </div>
    `;

    let testHost=document.getElementById('aiQuotaTestHistory');
    if(!testHost){
      const mainHost=$('#aiRunTable');
      if(mainHost){
        testHost=document.createElement('div');
        testHost.id='aiQuotaTestHistory';
        mainHost.insertAdjacentElement('afterend',testHost);
      }
    }
    if(testHost){
      testHost.innerHTML=`
        <section class="ai-quota-test-history" style="margin-top:18px;padding:14px;border:1px solid #e5e9ef;border-radius:10px;background:#fafbfd">
          <h3 style="margin:0 0 6px">Riwayat pengujian sistem kuota</h3>
          <p class="helper-note">Catatan uji teknis ditampilkan terpisah dan tidak masuk antrean artikel produksi.</p>
          ${state.aiTestRuns.length?`
            <div class="ai-runs-table-wrap">
              <table class="data-table">
                <thead><tr><th>Topik pengujian</th><th>Status</th><th>Waktu</th><th>Tindakan</th></tr></thead>
                <tbody>${state.aiTestRuns.map(r=>`
                  <tr>
                    <td><strong>${RO.esc(r.topic||'Uji sistem kuota')}</strong>${r.error_message?`<small class="form-message error">${RO.esc(r.error_message)}</small>`:''}</td>
                    <td>${pill(r.status)}</td>
                    <td>${date(r.created_at)}</td>
                    <td><button type="button" class="tiny-button" data-delete-ai-test="${RO.esc(r.id)}">Hapus</button></td>
                  </tr>
                `).join('')}</tbody>
              </table>
            </div>
          `:'<div class="empty-state">Belum ada riwayat pengujian kuota.</div>'}
        </section>
      `;
      testHost.querySelectorAll('[data-delete-ai-test]').forEach(b=>
        b.addEventListener('click',()=>deleteAiRun(b.dataset.deleteAiTest))
      );
    }

    renderEditorialQueue();

    $('#deleteAllAiRuns')?.addEventListener('click',deleteAllAiRuns);

    $$('[data-delete-ai-run]').forEach(b=>
      b.addEventListener('click',()=>deleteAiRun(b.dataset.deleteAiRun))
    );

    const aiHost=$('#aiRunTable');

    if(aiHost&&!aiHost.dataset.prepareArticleBound){
      aiHost.dataset.prepareArticleBound='1';

      aiHost.addEventListener('click',event=>{
        const button=event.target.closest('[data-ai-to-article]');
        if(!button)return;

        event.preventDefault();
        event.stopPropagation();
        if(button.disabled)return;
        button.disabled=true;
        button.textContent='Sedang disiapkan…';
        prepareArticleFromAi(button.getAttribute('data-ai-to-article')).catch(async error=>{
          reportError(error);
          await loadAI();
        });
      });
    }

    const ownerQueue=document.getElementById('editorialOwnerQueue');

    if(ownerQueue&&!ownerQueue.dataset.actionsBound){
      ownerQueue.dataset.actionsBound='1';

      ownerQueue.addEventListener('click',async event=>{
        const approve=event.target.closest('[data-editorial-approve]');
        const reject=event.target.closest('[data-editorial-reject]');

        try{
          if(approve){
            approve.disabled=true;
            await approveEditorialRun(approve.dataset.editorialApprove);
          }

          if(reject){
            reject.disabled=true;
            await rejectEditorialRun(reject.dataset.editorialReject);
          }

        }catch(error){
          reportError(error);
          await loadAI();
        }
      });
    }
  }

  async function deleteAiRun(id){
    if(state.profile?.role!=='super_admin'){
      return reportError(new Error('Hanya Super Admin yang dapat menghapus riwayat AI.'));
    }

    const run=[...state.aiRuns,...state.aiTestRuns].find(r=>String(r.id)===String(id));

    if(!run)return alertMsg('Riwayat tidak ditemukan. Muat ulang daftar.');

    if(!confirm(
      `Hapus riwayat AI ini?\nStatus: ${run.status}\nTopik: ${run.topic}\n\nTindakan ini tidak dapat dibatalkan.`
    ))return;

    const {error}=await RO.client.from('ai_runs').delete().eq('id',id);
    if(error)return reportError(error);

    await audit('ai_run_deleted','ai_run',id,{status:run.status});

    alertMsg('Riwayat AI berhasil dihapus.');
    await loadAI();
  }

  async function deleteAllAiRuns(){
    if(state.profile?.role!=='super_admin'){
      return reportError(new Error('Hanya Super Admin yang dapat menghapus riwayat AI.'));
    }

    const ids=state.aiRuns.map(r=>r.id);
    if(!ids.length)return alertMsg('Tidak ada riwayat AI yang tampil.');

    if(!confirm(
      `Hapus ${ids.length} riwayat AI yang sedang tampil, termasuk status review dan berhasil?\n\nArtikel yang sudah tersimpan di tabel articles tidak ikut dihapus. Tindakan ini tidak dapat dibatalkan.`
    ))return;

    const {error}=await RO.client.from('ai_runs').delete().in('id',ids);
    if(error)return reportError(error);

    await audit('ai_runs_deleted','ai_run',null,{count:ids.length});

    alertMsg(`${ids.length} riwayat AI berhasil dihapus.`);
    await loadAI();
  }

  async function prepareArticleFromAi(id){
    try{
      const run=state.aiRuns.find(x=>String(x.id)===String(id));

      if(!run){
        throw new Error('Riwayat AI tidak ditemukan. Tekan Perbarui pada Aktivitas tim AI lalu coba lagi.');
      }

      if(run.article_id){
        throw new Error('Hasil AI ini sudah dikirim dan terhubung ke artikel. Tidak perlu dikirim ulang.');
      }

      if(String(run.status||'').trim().toLowerCase()!=='review'){
        throw new Error('Hanya hasil AI berstatus Review yang dapat disiapkan menjadi artikel.');
      }

      if(!articleForm||!articleModal){
        throw new Error('Formulir artikel tidak ditemukan.');
      }

      const raw=String(run.result_summary||'').trim();
      if(!raw)throw new Error('Hasil AI kosong.');

      // Hasil terbaru ai-worker tersimpan terstruktur dalam editorial_result.
      // Gunakan data tersebut lebih dahulu; parser teks lama hanya sebagai fallback.
      const structured=getEditorialData(run);
      const legacy=parseAiDraft(run);
      const parsed=structured||legacy;

      const fallbackTitle=String(run.topic||'Draf berita dari AI')
        .replace(/\s+/g,' ').trim().slice(0,240);

      const title=String(parsed?.title||fallbackTitle).trim().slice(0,240);
      const excerpt=String(parsed?.excerpt||'').trim();
      const body=String(parsed?.body||raw).trim();
      const category=String(parsed?.category||'').trim();
      const location=String(parsed?.location||'').trim();

      articleForm.reset();
      articleForm.dataset.sourceAiRunId=String(run.id);

      const idField=articleForm.elements.namedItem('id');
      if(idField)idField.value='';

      articleForm.dataset.originalStatus='draft';

      const setField=(name,value)=>{
        const field=articleForm.elements.namedItem(name);
        if(field)field.value=value??'';
      };

      setField('title',title);
      // Kategori harus cocok dengan opsi yang benar-benar tersedia pada select.
      const categoryField=articleForm.elements.namedItem('category');
      if(categoryField){
        const options=Array.from(categoryField.options||[])
          .filter(option=>option.value && !option.disabled);
        const wanted=category.toLocaleLowerCase('id-ID');
        let matched=options.find(option=>
          option.value.toLocaleLowerCase('id-ID')===wanted ||
          option.textContent.trim().toLocaleLowerCase('id-ID')===wanted
        );

        // Untuk hasil AI lama atau nama kategori yang sedikit berbeda,
        // pilih saran terdekat dari opsi yang memang tersedia. Editor tetap bebas mengubahnya.
        if(!matched){
          const content=`${title} ${body} ${parsed?.editorial_type||''}`.toLocaleLowerCase('id-ID');
          const hints=[
            {keys:['dana bos','bantuan operasional sekolah','bos'], names:['dana bos']},
            {keys:['korupsi','penyelewengan','audit','investigasi'], names:['investigasi']},
            {keys:['kebijakan','kurikulum','peraturan pendidikan','kemendikdasmen'], names:['kebijakan']},
            {keys:['internasional','luar negeri','unesco','pendidikan dunia'], names:['pendidikan dunia','internasional']},
            {keys:['opini','analisis editorial','perspektif'], names:['opini']},
            {keys:['guru','sekolah','siswa','pesantren','madrasah','kampus','pendidikan'], names:['guru','sekolah','pendidikan']}
          ];
          const scores=options.map(option=>{
            const label=`${option.textContent||''} ${option.value||''}`.toLocaleLowerCase('id-ID');
            let score=0;
            for(const hint of hints){
              const contentHits=hint.keys.filter(key=>content.includes(key)).length;
              const labelHit=hint.names.some(name=>label.includes(name));
              if(labelHit)score+=contentHits*3;
            }
            return {option,score};
          }).sort((x,y)=>y.score-x.score);
          if(scores[0]?.score>0)matched=scores[0].option;
        }
        categoryField.value=matched?matched.value:'';
      }
      setField('author_name','Redaksi RUANG OPINI');
      setField('excerpt',excerpt);
      setField('location',location);
      setField('body',body);
      setField(
        'source_urls',
        Array.isArray(run.source_urls)
          ?run.source_urls.join('\n')
          :String(run.source_urls||'')
      );

      const heading=$('#articleFormTitle');
      if(heading)heading.textContent='Periksa draf dari AI';

      articleModal.hidden=false;
      articleModal.removeAttribute('hidden');
      articleModal.style.display='';

      const msg=$('#articleFormMessage');

      if(msg){
        setMessage(
          msg,
          'Hasil AI sudah dipindahkan ke formulir sebagai Draft. Periksa fakta dan sumber, lalu simpan. Artikel belum tampil ke publik.',
          'success'
        );
      }

      articleModal.scrollIntoView({behavior:'smooth',block:'start'});

      const titleInput=articleForm.elements.namedItem('title');
      if(titleInput)titleInput.focus({preventScroll:true});

    }catch(error){
      reportError(error);

      const msg=$('#aiTaskMessage');
      if(msg)setMessage(msg,error.message||'Gagal menyiapkan artikel dari hasil AI.','error');
      // Pulihkan tombol bila proses menyiapkan gagal.
      await loadAI();
    }
  }

  function updateAiQuotaUi(){
    const count=state.aiTodayCount;
    const max=Math.max(1,Math.min(100,Number(state.aiDailyMax)||5));

    $('#aiTodayCount').textContent=count;

    const isAdmin=state.profile?.role==='super_admin';
    const btn=$('#runAiButton');
    const taskForm=$('#aiTaskForm');
    const taskPanel=taskForm?.closest('.task-panel');

    if(!isAdmin){
      if(taskPanel)taskPanel.hidden=true;
      if(btn)btn.disabled=true;
      return;
    }

    if(taskPanel)taskPanel.hidden=false;

    if(btn){
      btn.disabled=count>=max;
      btn.title=count>=max
        ?'Batas harian pada pengaturan dashboard telah tercapai.'
        :'';
    }

    const msg=$('#aiTaskMessage');

    if(count>=max){
      setMessage(
        msg,
        `Batas harian dashboard tercapai (${count}/${max}). Permintaan berikutnya akan ditolak oleh server hingga hari berikutnya.`,
        'error'
      );
    }
  }


  // =========================================================
  // UJI SCOUT — hanya Super Admin, mode dry-run tanpa kuota
  // =========================================================

  function ensureScoutTestPanel(){
    const grid=$('#aiStaffGrid');
    if(!grid||document.getElementById('scoutDryTestPanel'))return;
    if(state.profile?.role!=='super_admin'||state.profile?.is_active!==true)return;

    const panel=document.createElement('section');
    panel.id='scoutDryTestPanel';
    panel.style.cssText='margin:14px 0;padding:16px;border:1px solid var(--border,#dbe2ea);border-radius:12px;background:var(--surface,#fff)';
    panel.innerHTML=`
      <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap">
        <div>
          <h3 style="margin:0 0 6px">Uji RSS Scout</h3>
          <p class="helper-note" style="margin:0">Simulasi pemindaian RSS. Mode ini tidak menjalankan AI, tidak membuat riwayat tugas, dan tidak memakai kuota harian.</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="tiny-button primary" id="runScoutDryTest">UJI SCOUT</button><button type="button" class="tiny-button" id="runScoutProductionOne">UJI PRODUKSI 1 ARTIKEL</button></div>
      </div>
      <p id="scoutDryTestMessage" class="form-message" role="status" aria-live="polite"></p>
      <pre id="scoutDryTestResult" hidden style="white-space:pre-wrap;overflow-wrap:anywhere;max-height:420px;overflow:auto;padding:12px;border-radius:8px;background:var(--surface-muted,#f5f6f8);font-size:12px"></pre>
    `;
    grid.parentElement.insertBefore(panel,grid);
    panel.querySelector('#runScoutDryTest')?.addEventListener('click',runScoutDryTest);
    panel.querySelector('#runScoutProductionOne')?.addEventListener('click',runScoutProductionOne);
  }

  async function runScoutDryTest(){
    const button=$('#runScoutDryTest');
    const message=$('#scoutDryTestMessage');
    const output=$('#scoutDryTestResult');

    if(state.profile?.role!=='super_admin'||state.profile?.is_active!==true){
      setMessage(message,'Uji Scout hanya tersedia untuk Super Admin aktif.','error');
      return;
    }

    if(!button||button.disabled)return;
    button.disabled=true;
    button.textContent='Memindai RSS…';
    if(output){output.hidden=true;output.textContent='';}
    setMessage(message,'Menghubungi RSS Scout dalam mode simulasi…');

    try{
      const {data:sessionData,error:sessionError}=await RO.client.auth.getSession();
      if(sessionError)throw sessionError;

      const accessToken=sessionData.session?.access_token;
      if(!accessToken)throw new Error('Sesi login tidak ditemukan. Silakan login kembali.');

      const {data,error}=await RO.client.functions.invoke('ai-news-scout',{
        body:{dry_run:true},
        headers:{Authorization:`Bearer ${accessToken}`}
      });

      if(error){
        let detail=error.message||'Edge Function gagal dipanggil.';
        try{
          const response=error.context;
          if(response&&typeof response.json==='function'){
            const body=await response.json();
            detail=body.error||body.message||detail;
          }
        }catch(_){}
        throw new Error(detail);
      }

      if(!data||data.success!==true){
        throw new Error(data?.error||'Scout tidak berhasil menyelesaikan simulasi.');
      }

      if(output){
        output.textContent=JSON.stringify(data,null,2);
        output.hidden=false;
      }
      setMessage(message,'Uji Scout selesai. Periksa kandidat dan hasil penyaringan di bawah. Tidak ada tugas AI yang dijalankan.','success');

      await audit('ai_news_scout_dry_run','ai_news_scout',null,{
        feeds_checked:data.feeds_checked??null,
        candidates_found:data.candidates_found??null,
        new_candidates:data.new_candidates??null
      });
    }catch(error){
      setMessage(message,error.message||'Uji Scout gagal dijalankan.','error');
      if(output){
        output.textContent=error.stack||error.message||String(error);
        output.hidden=false;
      }
    }finally{
      button.disabled=false;
      button.textContent='UJI SCOUT';
    }
  }

  async function scoutFunctionError(error,fallback='Edge Function gagal dipanggil.'){
    let detail=error?.message||error?.error_description||error?.error||'';
    const response=error?.context;
    if(response&&typeof response.clone==='function'){
      try{
        const body=await response.clone().json();
        detail=body?.error||body?.message||body?.msg||detail;
      }catch(_){
        try{const raw=await response.clone().text();if(raw)detail=raw.slice(0,1200);}catch(__){}
      }
    }else if(response&&typeof response.json==='function'){
      try{const body=await response.json();detail=body?.error||body?.message||body?.msg||detail;}catch(_){}
    }
    if(!detail&&error&&typeof error==='object'){
      try{detail=JSON.stringify(error);}catch(_){}
    }
    return new Error(detail||fallback);
  }

  async function runScoutProductionOne(){
    const button=$('#runScoutProductionOne');
    const message=$('#scoutDryTestMessage');
    const output=$('#scoutDryTestResult');
    if(state.profile?.role!=='super_admin'||state.profile?.is_active!==true){
      setMessage(message,'Produksi hanya tersedia untuk Super Admin aktif.','error');
      return;
    }
    if(!button||button.disabled)return;
    const approved=window.confirm('Jalankan produksi SATU artikel dari kandidat pendidikan dengan skor tertinggi? Proses ini memakai kuota AI harian dan hasilnya hanya masuk antrean review, tidak dipublikasikan otomatis.');
    if(!approved)return;
    button.disabled=true;button.textContent='Menjalankan 1 artikel…';
    if(output){output.hidden=true;output.textContent='';}
    setMessage(message,'Memeriksa ulang kandidat dan menjalankan satu tugas produksi…');
    try{
      const {data:sessionData,error:sessionError}=await RO.client.auth.getSession();
      if(sessionError)throw sessionError;
      const accessToken=sessionData.session?.access_token;
      if(!accessToken)throw new Error('Sesi login tidak ditemukan. Silakan login kembali.');
      const {data:scan,error:scanError}=await RO.client.functions.invoke('ai-news-scout',{
        body:{dry_run:true},headers:{Authorization:`Bearer ${accessToken}`}
      });
      if(scanError)throw await scoutFunctionError(scanError,'Gagal memeriksa ulang kandidat melalui ai-news-scout.');
      if(!scan?.success||!Array.isArray(scan.preview)||!scan.preview.length)throw new Error('Tidak ada kandidat pendidikan yang lolos pemeriksaan ulang. Tidak ada kuota yang digunakan.');
      const candidate=scan.preview[0];
      if(!candidate?.url)throw new Error('URL kandidat teratas tidak tersedia.');
      const {data,error}=await RO.client.functions.invoke('ai-news-scout',{
        body:{production_one:true,candidate_url:candidate.url},
        headers:{Authorization:`Bearer ${accessToken}`}
      });
      if(error)throw await scoutFunctionError(error,'Gagal menjalankan produksi melalui ai-news-scout.');
      if(output){output.textContent=JSON.stringify({selected_candidate:candidate,production_result:data},null,2);output.hidden=false;}
      if(!data||data.success!==true||Number(data.tasks_succeeded)!==1){
        setMessage(message,data?.error||'Produksi tidak berhasil diselesaikan. Periksa hasil dan log sebelum mencoba ulang.','error');
      }else{
        setMessage(message,'Satu tugas produksi berhasil dikirim. Periksa antrean review; artikel belum dipublikasikan.','success');
      }
      await audit('ai_news_scout_production_one','ai_news_scout',null,{candidate_url:candidate.url,tasks_started:data?.tasks_started??0,tasks_succeeded:data?.tasks_succeeded??0,status:data?.status??null});

      // Sinkronkan kuota dan ringkasan setelah produksi selesai.
      // Fungsi loadAI membaca ulang ai_daily_counters dari Supabase.
      await loadAI();
      await loadOverview();
    }catch(error){
      setMessage(message,error.message||'Uji produksi gagal.','error');
      if(output){output.textContent=error.stack||error.message||String(error);output.hidden=false;}
    }finally{button.disabled=false;button.textContent='UJI PRODUKSI 1 ARTIKEL';}
  }

  async function loadAI(){
    try{
      const [staff,runs,countResult,settings,counterResult]=await Promise.all([
        RO.client.from('ai_employees')
          .select('*').order('sort_order'),

        RO.client.from('ai_runs')
          .select(`
            id,
            staff_code,
            topic,
            status,
            created_at,
            result_summary,
            error_message,
            source_urls,
            article_id,
            editorial_status,
            editorial_result,
            editorial_notes,
            editor_model,
            editorial_finished_at,
            cover_image,
            cover_image_alt,
            cover_image_caption,
            cover_image_credit,
            cover_image_license,
            cover_image_source_url
          `)
          .order('created_at',{ascending:false}).limit(100),

        RO.client.from('ai_runs')
          .select('id',{count:'exact',head:true})
          .gte('created_at',jakartaDayStartIso()),

        RO.client.from('site_settings')
          .select('ai_daily_target,ai_daily_max')
          .eq('id',1).maybeSingle(),

        RO.client.from('ai_daily_counters')
          .select('reserved_count')
          .eq('day_key',jakartaDateKey()).maybeSingle()
      ]);

      if(staff.error)throw staff.error;
      if(runs.error)throw runs.error;
      if(countResult.error)throw countResult.error;
      if(counterResult.error){
        console.error('Gagal membaca ai_daily_counters:',counterResult.error);
      }

      state.staff=staff.data||[];
      const allRuns=runs.data||[];
      state.aiTestRuns=allRuns.filter(isQuotaTestRun);
      state.aiRuns=allRuns.filter(run=>!isQuotaTestRun(run));

      state.aiTodayCount=counterResult.error
        ?(countResult.count||0)
        :Number(counterResult.data?.reserved_count||0);

      if(settings.error)throw settings.error;

      state.aiDailyTarget=Math.max(1,Math.min(100,Number(settings.data?.ai_daily_target)||1));
      state.aiDailyMax=Math.max(state.aiDailyTarget,Math.min(100,Number(settings.data?.ai_daily_max)||5));

      const quotaLabel=$('#aiQuotaLabel');
      if(quotaLabel)quotaLabel.textContent=` / ${state.aiDailyMax} batas harian`;
      const policy=$('.ai-policy-banner');
      if(policy)policy.innerHTML=`<b>Aturan produksi:</b> target ${state.aiDailyTarget} artikel AI/hari, batas maksimal ${state.aiDailyMax} artikel AI/hari. Semua hasil masuk antrean review dan tidak dapat terbit otomatis.`;

      ensureScoutTestPanel();

      $('#aiStaffGrid').innerHTML=state.staff.map(s=>`
        <article class="ai-staff-card">
          <div class="ai-icon">✳</div>
          <h3>${RO.esc(s.name)}</h3>
          <p>${RO.esc(s.description)}</p>
          <small>${RO.esc(s.specialty)}</small>

          <div class="staff-status">
            <span class="${s.is_active?'staff-on':'staff-off'}">
              ${s.is_active?'● AKTIF':'○ NONAKTIF'}
            </span>

            ${state.profile?.role==='super_admin'?`
              <button class="tiny-button"
                data-toggle-staff="${RO.esc(s.code)}"
                data-next="${!s.is_active}">
                ${s.is_active?'Nonaktifkan':'Aktifkan'}
              </button>
            `:''}
          </div>
        </article>
      `).join('')||'<div class="empty-state">Belum ada karyawan AI.</div>';

      $('#aiStaffSelect').innerHTML=state.staff
        .filter(s=>s.is_active)
        .map(s=>`
          <option value="${RO.esc(s.code)}">
            ${RO.esc(s.name)}
          </option>
        `).join('');

      $$('[data-toggle-staff]').forEach(b=>
        b.addEventListener('click',()=>
          toggleStaff(b.dataset.toggleStaff,b.dataset.next==='true')
        )
      );

      renderAiRuns(state.aiRuns);
      updateAiQuotaUi();

    }catch(e){
      reportError(e);
    }
  }

  async function toggleStaff(code,active){
    if(state.profile?.role!=='super_admin'){
      reportError(new Error('Hanya Super Admin yang dapat mengubah status karyawan AI.'));
      return;
    }

    const {error}=await RO.client.from('ai_employees')
      .update({is_active:active}).eq('code',code);

    if(error){
      reportError(error);
      return;
    }

    await audit('ai_staff_toggled','ai_employee',code,{active});
    await loadAI();
  }

  async function invokeAiWorker(payload,accessToken){
    const {data,error}=await RO.client.functions.invoke('ai-worker',{
      body:payload,
      headers:{Authorization:`Bearer ${accessToken}`}
    });

    if(error){
      let detail=error.message||'Edge Function gagal dipanggil.';

      try{
        const response=error.context;

        if(response&&typeof response.json==='function'){
          const body=await response.json();
          detail=body.error||body.message||detail;
        }
      }catch(_){}

      throw new Error(detail);
    }

    return data;
  }

  $('#aiTaskForm').addEventListener('submit',async e=>{
    e.preventDefault();

    const taskForm=e.currentTarget;
    const f=new FormData(taskForm);
    const msg=$('#aiTaskMessage');
    const btn=$('#runAiButton');

    if(state.profile?.role!=='super_admin'){
      setMessage(msg,'Hanya Super Admin yang dapat menjalankan tugas melalui Edge Function ai-worker.','error');
      return;
    }

    if(state.aiTodayCount>=state.aiDailyMax){
      setMessage(
        msg,
        `Batas harian pada dashboard telah tercapai (${state.aiTodayCount}/${state.aiDailyMax}).`,
        'error'
      );
      return;
    }

    const staffCode=String(f.get('staff_code')||'').trim();
    const topic=String(f.get('topic')||'').trim();

    const urls=String(f.get('source_urls')||'')
      .split(/\n/).map(x=>x.trim()).filter(Boolean);

    if(!staffCode||!topic){
      setMessage(msg,'Pilih karyawan AI dan isi topik terlebih dahulu.','error');
      return;
    }

    if(urls.length>10){
      setMessage(msg,'Maksimal 10 URL sumber.','error');
      return;
    }

    for(const url of urls){
      try{
        const parsed=new URL(url);

        if(
          parsed.protocol!=='https:'||
          parsed.hostname==='localhost'||
          parsed.hostname.endsWith('.local')
        )throw new Error();

      }catch(_){
        setMessage(msg,`URL sumber tidak valid: ${url}. Gunakan URL HTTPS publik.`,'error');
        return;
      }
    }

    btn.disabled=true;
    btn.textContent='AI sedang bekerja…';

    setMessage(msg,'Memeriksa sesi dan mengirim tugas ke server AI…');

    try{
      const {data:sessionData,error:sessionError}=await RO.client.auth.getSession();
      if(sessionError)throw sessionError;

      const accessToken=sessionData.session?.access_token;

      if(!accessToken){
        throw new Error('Sesi login tidak ditemukan. Silakan login kembali.');
      }

      const data=await invokeAiWorker({
        staff_code:staffCode,
        topic,
        source_urls:urls
      },accessToken);

      if(!data||data.success!==true){
        throw new Error(data?.error||'AI gagal menghasilkan draf.');
      }

      setMessage(
        msg,
        `${data.message||'Draf AI berhasil dibuat.'} Status: ${data.status||'review'}. Hasil tersimpan di riwayat untuk pemeriksaan editor.`,
        'success'
      );

      await audit('ai_task_requested','ai_run',data.run_id||null,{
        staff_code:staffCode,
        topic,
        status:data.status||'review'
      });

      taskForm.elements.topic.value='';
      taskForm.elements.source_urls.value='';

      await loadAI();
      await loadOverview();

    }catch(err){
      setMessage(msg,err.message||'Terjadi kesalahan saat menjalankan AI.','error');

    }finally{
      btn.textContent='Jalankan tugas AI →';
      updateAiQuotaUi();
    }
  });

  $('#refreshAiRuns').addEventListener('click',loadAI);

  // =========================================================
  // MANAJEMEN IKLAN
  // =========================================================

  // Tarif resmi RUANG OPINI: berlaku untuk masa tayang 30 hari.
  const adPlacementInfo={
    homepage_banner:{label:'Banner Beranda',price:500000},
    sidebar:{label:'Sidebar',price:400000},
    in_article:{label:'Di dalam artikel',price:300000},
    mobile_banner:{label:'Banner Mobile',price:200000}
  };
  function adPlacementLabel(code){
    return adPlacementInfo[code]?.label||'Posisi belum dikenali';
  }
  function adPlacementPrice(code){
    const amount=adPlacementInfo[code]?.price;
    return amount==null?'Tarif belum ditetapkan':`Rp. ${amount.toLocaleString('id-ID')},- / 30 hari`;
  }
  function adPlacementSummary(code){
    return `<strong>${RO.esc(adPlacementLabel(code))}</strong><br><span class="ad-price-tag">${RO.esc(adPlacementPrice(code))}</span>`;
  }

  async function loadAds(){
    const host=$('#adTable');

    try{
      const [{data,error},{data:inquiryData,error:inquiryError}]=await Promise.all([
        RO.client.from('ads').select('*').order('created_at',{ascending:false}),
        RO.client.from('ad_inquiries').select('id').eq('status','rejected')
      ]);

      if(error)throw error;
      if(inquiryError)throw inquiryError;

      state.ads=data||[];
      const rejectedAds=state.ads.filter(a=>a.status==='rejected');
      state.rejectedAdInquiries=inquiryData||[];
      const rejectedTotal=rejectedAds.length+state.rejectedAdInquiries.length;

      host.innerHTML=`
        <div class="ad-table-toolbar">
          <div>
            <strong>Daftar iklan</strong>
            <small>${state.ads.length} iklan terdaftar · ${rejectedAds.length} iklan ditolak · ${state.rejectedAdInquiries.length} permohonan ditolak</small>
          </div>
          <button type="button" class="button button-danger-outline" id="deleteRejectedAdsButton" ${rejectedTotal?'':'disabled'}>
            Hapus semua data ditolak (${rejectedTotal})
          </button>
        </div>
        <div class="table-scroll"><table class="data-table">
          <thead>
            <tr>
              <th>Promosi</th><th>Pengiklan</th><th>Posisi &amp; Tarif</th>
              <th>URL tujuan</th><th>Periode</th><th>Pembayaran</th><th>Status</th>
            </tr>
          </thead>
          <tbody>
            ${state.ads.map(a=>`
              <tr>
                <td><strong>${RO.esc(a.title)}</strong></td>
                <td>${RO.esc(a.advertiser_name)}</td>
                <td>${adPlacementSummary(a.placement)}</td>
                <td>${a.target_url?`<a href="${RO.esc(a.target_url)}" target="_blank" rel="noopener">Buka URL ↗</a>`:'<small>Tanpa tautan</small>'}</td>
                <td>${date(a.starts_at)} – ${date(a.ends_at)}</td>
                <td>
                  <select class="status-select" data-ad-payment="${a.id}">
                    <option value="pending">Menunggu</option>
                    <option value="paid">Lunas</option>
                    <option value="refunded">Dikembalikan</option>
                  </select>
                </td>
                <td>
                  <select class="status-select" data-ad-status="${a.id}">
                    <option value="pending">Menunggu</option>
                    <option value="active">Aktif</option>
                    <option value="paused">Jeda</option>
                    <option value="expired">Berakhir</option>
                    <option value="rejected">Ditolak</option>
                  </select>
                </td>
              </tr>
            `).join('')||'<tr><td colspan="7">Belum ada iklan terdaftar.</td></tr>'}
          </tbody>
        </table></div>
      `;

      $('#deleteRejectedAdsButton')?.addEventListener('click',deleteRejectedAds);

      $$('[data-ad-payment]').forEach(sel=>{
        sel.value=state.ads.find(x=>x.id===sel.dataset.adPayment)?.payment_status||'pending';
        sel.addEventListener('change',()=>updateAd(
          sel.dataset.adPayment,{payment_status:sel.value}
        ));
      });

      $$('[data-ad-status]').forEach(sel=>{
        sel.value=state.ads.find(x=>x.id===sel.dataset.adStatus)?.status||'pending';
        sel.addEventListener('change',()=>updateAd(
          sel.dataset.adStatus,{status:sel.value}
        ));
      });

    }catch(e){
      host.textContent=e.message;
      reportError(e);
    }
  }

  async function deleteRejectedAds(){
    // Ambil ulang data terbaru agar hitungan tidak bergantung pada tampilan lama.
    const [{data:rejectedAds,error:adsReadError},{data:rejectedInquiries,error:inquiriesReadError}]=await Promise.all([
      RO.client.from('ads').select('id').eq('status','rejected'),
      RO.client.from('ad_inquiries').select('id').eq('status','rejected')
    ]);
    if(adsReadError)throw adsReadError;
    if(inquiriesReadError)throw inquiriesReadError;

    const adCount=(rejectedAds||[]).length;
    const inquiryCount=(rejectedInquiries||[]).length;
    const total=adCount+inquiryCount;
    if(!total){
      alertMsg('Tidak ada iklan atau permohonan berstatus ditolak untuk dihapus.');
      await loadAds();
      return;
    }

    const approved=window.confirm(
      `Hapus permanen ${total} data yang ditolak?\n\n`+
      `• ${adCount} iklan ditolak\n• ${inquiryCount} permohonan iklan ditolak\n\n`+
      'Hanya data berstatus ditolak pada tabel ads dan ad_inquiries yang dihapus. Data dengan status lain tidak terpengaruh. Tindakan ini tidak dapat dibatalkan.'
    );
    if(!approved)return;

    const button=$('#deleteRejectedAdsButton');
    if(button){button.disabled=true;button.textContent='Menghapus…';}

    try{
      const results=await Promise.all([
        adCount?RO.client.from('ads').delete().eq('status','rejected'):Promise.resolve({error:null}),
        inquiryCount?RO.client.from('ad_inquiries').delete().eq('status','rejected'):Promise.resolve({error:null})
      ]);
      const failed=results.find(result=>result.error);
      if(failed)throw failed.error;

      if(adCount)await audit('rejected_ads_bulk_deleted','ad',null,{deleted_count:adCount});
      if(inquiryCount)await audit('rejected_ad_inquiries_bulk_deleted','ad_inquiry',null,{deleted_count:inquiryCount});
      alertMsg(`${total} data ditolak berhasil dihapus (${adCount} iklan dan ${inquiryCount} permohonan).`);
      await Promise.all([loadAds(),loadAdInquiries()]);
    }catch(e){
      reportError(e);
      if(button){button.disabled=false;button.textContent=`Hapus semua data ditolak (${total})`;}
    }
  }

  async function loadAdInquiries(){
    const host=$('#adInquiryAdminTable');
    if(!host)return;
    host.textContent='Memuat permohonan…';
    try{
      const {data,error}=await RO.client.from('ad_inquiries')
        .select('id,advertiser_name,organization_name,whatsapp,email,title,placement,requested_start,requested_end,image_url,target_url,status,created_at')
        .order('created_at',{ascending:false});
      if(error)throw error;
      const rows=data||[];
      if(!rows.length){
        host.innerHTML='<p class="helper-note">Belum ada permohonan iklan masuk.</p>';
        return;
      }
      host.innerHTML=`<div class="table-scroll"><table class="data-table">
        <thead><tr><th>Pemesan</th><th>Kontak</th><th>Promosi / Banner</th><th>Posisi &amp; Tarif</th><th>Periode</th><th>Status</th></tr></thead>
        <tbody>${rows.map(x=>`<tr>
          <td><strong>${RO.esc(x.advertiser_name)}</strong><br><small>${RO.esc(x.organization_name||'')}</small></td>
          <td><a href="https://wa.me/${RO.esc(String(x.whatsapp||'').replace(/\D/g,''))}" target="_blank" rel="noopener">WhatsApp ${RO.esc(x.whatsapp||'')} ↗</a><br><small>${RO.esc(x.email||'')}</small></td>
          <td><strong>${RO.esc(x.title)}</strong><br><a href="${RO.esc(x.image_url)}" target="_blank" rel="noopener">Lihat banner ↗</a>${x.target_url?`<br><a href="${RO.esc(x.target_url)}" target="_blank" rel="noopener">URL tujuan ↗</a>`:''}</td>
          <td>${adPlacementSummary(x.placement)}</td>
          <td>${RO.esc(x.requested_start)} – ${RO.esc(x.requested_end)}</td>
          <td><select class="status-select" data-inquiry-status="${RO.esc(x.id)}">
            <option value="pending">Menunggu</option><option value="reviewing">Ditinjau</option>
            <option value="approved">Disetujui</option><option value="rejected">Ditolak</option>
          </select></td>
        </tr>`).join('')}</tbody></table></div>`;
      $$('[data-inquiry-status]').forEach(sel=>{
        const row=rows.find(x=>String(x.id)===sel.dataset.inquiryStatus);
        sel.value=row?.status||'pending';
        sel.addEventListener('change',async()=>{
          sel.disabled=true;
          const {error:updateError}=await RO.client.from('ad_inquiries')
            .update({status:sel.value}).eq('id',sel.dataset.inquiryStatus);
          sel.disabled=false;
          if(updateError){reportError(updateError);sel.value=row?.status||'pending';}
          else{row.status=sel.value;alertMsg('Status permohonan diperbarui.');}
        });
      });
    }catch(e){
      host.innerHTML=`<p class="form-message error">Gagal memuat permohonan iklan: ${RO.esc(e.message||String(e))}</p>`;
      reportError(e);
    }
  }

  $('#refreshAdInquiries')?.addEventListener('click',loadAdInquiries);

  async function updateAd(id,patch){
    const current=state.ads.find(x=>x.id===id);
    const nextPayment=patch.payment_status||current?.payment_status;
    const nextStatus=patch.status||current?.status;

    if(nextStatus==='active'&&nextPayment!=='paid'){
      alertMsg('Iklan hanya dapat diaktifkan setelah pembayaran berstatus lunas.','error');
      loadAds();
      return;
    }

    const {error}=await RO.client.from('ads').update(patch).eq('id',id);

    if(error){
      reportError(error);
      return;
    }

    await audit('ad_updated','ad',id,patch);
    alertMsg('Status iklan diperbarui.');
    loadAds();
  }

  const adForm=$('#adForm');
  const adBannerFile=$('#adBannerFile');
  const adBannerPreviewWrap=$('#adBannerPreviewWrap');
  const adBannerPreview=$('#adBannerPreview');

  function resetAdBanner(){
    if(adBannerFile)adBannerFile.value='';
    if(adBannerPreview)adBannerPreview.removeAttribute('src');
    if(adBannerPreviewWrap)adBannerPreviewWrap.hidden=true;
  }

  adBannerFile?.addEventListener('change',()=>{
    const file=adBannerFile.files?.[0];
    if(!file){resetAdBanner();return;}
    if(!['image/jpeg','image/png','image/webp'].includes(file.type)){
      resetAdBanner();
      setMessage($('#adMessage'),'Format banner harus JPG, PNG, atau WEBP.','error');
      return;
    }
    if(file.size>10*1024*1024){
      resetAdBanner();
      setMessage($('#adMessage'),'Ukuran banner maksimal 10 MB.','error');
      return;
    }
    adBannerPreview.src=URL.createObjectURL(file);
    adBannerPreviewWrap.hidden=false;
    setMessage($('#adMessage'),'Banner dipilih. Gambar akan diunggah saat iklan disimpan.','success');
  });

  $('#newAdButton').addEventListener('click',()=>{
    adForm.reset();
    resetAdBanner();
    setMessage($('#adMessage'),'');
    $('#adEditor').hidden=false;
  });

  adForm.addEventListener('submit',async e=>{
    e.preventDefault();

    const form=e.currentTarget;
    const v=Object.fromEntries(new FormData(form).entries());
    const file=adBannerFile?.files?.[0]||null;
    const submitButton=form.querySelector('button[type="submit"]');
    let uploadedPath=null;

    if(!file){
      setMessage($('#adMessage'),'Pilih gambar banner terlebih dahulu.','error');
      return;
    }
    if(!['image/jpeg','image/png','image/webp'].includes(file.type)){
      setMessage($('#adMessage'),'Format banner harus JPG, PNG, atau WEBP.','error');
      return;
    }
    if(file.size>10*1024*1024){
      setMessage($('#adMessage'),'Ukuran banner maksimal 10 MB.','error');
      return;
    }
    if(new Date(v.ends_at+'T00:00:00')<new Date(v.starts_at+'T00:00:00')){
      setMessage($('#adMessage'),'Tanggal berakhir tidak boleh sebelum tanggal mulai.','error');
      return;
    }

    if(submitButton){submitButton.disabled=true;submitButton.textContent='Mengunggah banner…';}
    setMessage($('#adMessage'),'Mengunggah banner ke Supabase Storage…');

    try{
      const safeName=file.name.toLowerCase().replace(/[^a-z0-9._-]/g,'-');
      uploadedPath=`ads/banners/${new Date().toISOString().slice(0,7)}/${crypto.randomUUID()}-${safeName}`;
      const {error:uploadError}=await RO.client.storage
        .from('ruang-opini-media')
        .upload(uploadedPath,file,{
          upsert:false,
          contentType:file.type,
          cacheControl:'3600'
        });
      if(uploadError)throw new Error(`Upload banner gagal: ${uploadError.message}`);

      const {data:urlData}=RO.client.storage
        .from('ruang-opini-media').getPublicUrl(uploadedPath);
      if(!urlData?.publicUrl)throw new Error('Banner terunggah, tetapi URL publik tidak dapat dibuat.');

      const {banner_file,...adFields}=v;
      // URL tujuan bersifat opsional. Nilai kosong disimpan sebagai NULL.
      const targetUrl=String(v.target_url||'').trim();
      if(targetUrl){
        let parsedTarget;
        try{parsedTarget=new URL(targetUrl);}
        catch(_){throw new Error('URL tujuan tidak valid. Kosongkan jika banner tidak perlu ditautkan.');}
        if(!['http:','https:'].includes(parsedTarget.protocol)){
          throw new Error('URL tujuan harus menggunakan http:// atau https://.');
        }
      }
      adFields.target_url=targetUrl||null;

      const {error}=await RO.client.from('ads').insert({
        ...adFields,
        image_url:urlData.publicUrl,
        starts_at:new Date(v.starts_at+'T00:00:00+07:00').toISOString(),
        ends_at:new Date(v.ends_at+'T23:59:59+07:00').toISOString(),
        status:'pending'
      });
      if(error)throw error;

      await audit('ad_created','ad',null,{
        title:v.title,
        placement:v.placement,
        image_url:urlData.publicUrl,
        storage_path:uploadedPath
      });

      $('#adEditor').hidden=true;
      form.reset();
      resetAdBanner();
      alertMsg('Iklan tersimpan dan banner berhasil diunggah. Iklan hanya dapat tayang setelah status dan pembayaran disetujui.');
      await loadAds();

    }catch(err){
      setMessage($('#adMessage'),err.message||'Gagal menyimpan iklan.','error');
      // Jika penyimpanan data iklan gagal setelah upload, hapus file yatim bila memungkinkan.
      if(uploadedPath){
        const {error:removeError}=await RO.client.storage
          .from('ruang-opini-media').remove([uploadedPath]);
        if(removeError)console.warn('Pembersihan banner gagal:',removeError.message);
      }
    }finally{
      if(submitButton){submitButton.disabled=false;submitButton.textContent='Simpan iklan';}
    }
  });

  // =========================================================
  // HALAMAN DAN MENU
  // =========================================================

  function renderPages(){
    const pageTerm=($('#pageSearch')?.value||'').trim().toLowerCase();
    const menuTerm=($('#menuSearch')?.value||'').trim().toLowerCase();
    const pages=state.sitePages.filter(x=>`${x.title||''} ${x.slug||''}`.toLowerCase().includes(pageTerm));
    const menus=state.navItems.filter(x=>`${x.label||''} ${x.href||''}`.toLowerCase().includes(menuTerm))
      .sort((a,b)=>(Number(a.sort_order)||0)-(Number(b.sort_order)||0));

    $('#pageTable').innerHTML=pages.map(x=>`
      <div class="queue-item page-menu-item">
        <div>
          <b>${RO.esc(x.title)}</b>
          <small>/${RO.esc(x.slug)} · ${pill(x.status)}</small>
        </div>
        <div class="table-actions">
          <button class="tiny-button" data-page-edit="${RO.esc(x.id)}">Edit</button>
          <button class="tiny-button primary" data-page-status="${RO.esc(x.id)}" data-next="${x.status==='published'?'draft':'published'}">
            ${x.status==='published'?'Jadikan draft':'Terbitkan'}
          </button>
        </div>
      </div>
    `).join('')||'<p class="helper-note">Tidak ada halaman yang cocok.</p>';

    $('#menuTable').innerHTML=menus.map(x=>`
      <div class="queue-item page-menu-item">
        <div>
          <b>${RO.esc(x.label)}</b>
          <small>Urutan ${Number(x.sort_order)||0} · ${RO.esc(x.href)}</small>
          ${pill(x.is_enabled?'active':'hidden')}
        </div>
        <div class="table-actions">
          <button class="tiny-button" data-menu-edit="${RO.esc(x.id)}">Edit</button>
          <button class="tiny-button" data-menu-toggle="${RO.esc(x.id)}" data-next="${!x.is_enabled}">${x.is_enabled?'Nonaktifkan':'Aktifkan'}</button>
        </div>
      </div>
    `).join('')||'<p class="helper-note">Tidak ada menu yang cocok.</p>';

    $$('[data-page-edit]').forEach(b=>b.addEventListener('click',()=>{
      const row=state.sitePages.find(x=>String(x.id)===String(b.dataset.pageEdit));
      if(!row)return;
      const f=$('#pageForm');
      f.elements.id.value=row.id;
      f.elements.title.value=row.title||'';
      f.elements.slug.value=row.slug||'';
      f.elements.body.value=row.body||'';
      f.elements.status.value=row.status||'draft';
      $('#pageEditorTitle').textContent='Edit halaman';
      setMessage($('#pageFormMessage'),'');
      $('#pageEditor').hidden=false;
    }));

    $$('[data-page-status]').forEach(b=>b.addEventListener('click',async()=>{
      b.disabled=true;
      const {error}=await RO.client.from('site_pages').update({status:b.dataset.next}).eq('id',b.dataset.pageStatus);
      b.disabled=false;
      if(error){reportError(error);return;}
      await audit('page_status_changed','page',b.dataset.pageStatus,{status:b.dataset.next});
      alertMsg(`Status halaman diubah menjadi ${b.dataset.next==='published'?'Terbit':'Draft'}.`);
      await loadPages();
    }));

    $$('[data-menu-edit]').forEach(b=>b.addEventListener('click',()=>{
      const row=state.navItems.find(x=>String(x.id)===String(b.dataset.menuEdit));
      if(!row)return;
      const f=$('#menuForm');
      f.elements.id.value=row.id;
      f.elements.label.value=row.label||'';
      f.elements.href.value=row.href||'';
      f.elements.sort_order.value=Number(row.sort_order)||0;
      f.elements.is_enabled.value=String(!!row.is_enabled);
      $('#menuEditorTitle').textContent='Edit menu navigasi';
      setMessage($('#menuFormMessage'),'');
      $('#menuEditor').hidden=false;
    }));

    $$('[data-menu-toggle]').forEach(b=>b.addEventListener('click',async()=>{
      b.disabled=true;
      const {error}=await RO.client.from('nav_items').update({is_enabled:b.dataset.next==='true'}).eq('id',b.dataset.menuToggle);
      b.disabled=false;
      if(error){reportError(error);return;}
      await audit('navigation_status_changed','nav_item',b.dataset.menuToggle,{is_enabled:b.dataset.next==='true'});
      alertMsg('Status menu diperbarui.');
      await loadPages();
    }));
  }

  async function loadPages(){
    const [p,m]=await Promise.all([
      RO.client.from('site_pages').select('*').order('title'),
      RO.client.from('nav_items').select('*').order('sort_order')
    ]);
    if(p.error||m.error){reportError(p.error||m.error);return;}
    state.sitePages=p.data||[];
    state.navItems=m.data||[];
    renderPages();
  }

  $('#refreshPages').addEventListener('click',loadPages);
  $('#pageSearch').addEventListener('input',renderPages);
  $('#menuSearch').addEventListener('input',renderPages);
  $('#pageForm').elements.title.addEventListener('input',()=>{
    const slugField=$('#pageForm').elements.slug;
    if(!slugField.dataset.manual)slugField.value=RO.slugify($('#pageForm').elements.title.value);
  });
  $('#pageForm').elements.slug.addEventListener('input',()=>{$('#pageForm').elements.slug.dataset.manual='true';});

  $('#newPageButton').addEventListener('click',()=>{
    const f=$('#pageForm');f.reset();f.elements.id.value='';f.elements.status.value='draft';delete f.elements.slug.dataset.manual;
    $('#pageEditorTitle').textContent='Tambah halaman';
    setMessage($('#pageFormMessage'),'');
    $('#pageEditor').hidden=false;
  });

  $('#pageForm').addEventListener('submit',async e=>{
    e.preventDefault();
    const f=e.currentTarget;
    const title=f.elements.title.value.trim();
    const slug=RO.slugify(f.elements.slug.value.trim());
    const body=f.elements.body.value.trim();
    const status=f.elements.status.value;
    if(!title||!slug||!body){setMessage($('#pageFormMessage'),'Judul, slug, dan isi halaman wajib diisi.','error');return;}
    if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)){setMessage($('#pageFormMessage'),'Slug hanya boleh berisi huruf kecil, angka, dan tanda hubung.','error');return;}
    const id=f.elements.id.value;
    const payload={title,slug,body,status};
    const btn=f.querySelector('button[type="submit"]');btn.disabled=true;
    const result=id
      ?await RO.client.from('site_pages').update(payload).eq('id',id)
      :await RO.client.from('site_pages').insert(payload);
    btn.disabled=false;
    if(result.error){setMessage($('#pageFormMessage'),result.error.message,'error');return;}
    await audit(id?'page_updated':'page_created','page',id||slug,{title,slug,status});
    $('#pageEditor').hidden=true;f.reset();
    alertMsg(id?'Halaman berhasil diperbarui.':'Halaman dibuat sebagai draft.');
    await loadPages();
  });

  $('#newMenuButton').addEventListener('click',()=>{
    const f=$('#menuForm');f.reset();f.elements.id.value='';f.elements.sort_order.value='100';f.elements.is_enabled.value='true';
    $('#menuEditorTitle').textContent='Tambah menu navigasi';
    setMessage($('#menuFormMessage'),'');
    $('#menuEditor').hidden=false;
  });

  $('#menuForm').addEventListener('submit',async e=>{
    e.preventDefault();
    const f=e.currentTarget;
    const label=f.elements.label.value.trim();
    const href=f.elements.href.value.trim();
    const sort_order=Number(f.elements.sort_order.value);
    const is_enabled=f.elements.is_enabled.value==='true';
    if(!label||!href||!Number.isInteger(sort_order)||sort_order<0||sort_order>9999){setMessage($('#menuFormMessage'),'Lengkapi nama, alamat, dan urutan menu yang valid.','error');return;}
    if(href.startsWith('//')||/^(javascript|data):/i.test(href)||(!/^https:\/\//i.test(href)&&/^[a-z][a-z0-9+.-]*:/i.test(href))){setMessage($('#menuFormMessage'),'Alamat menu tidak aman. Gunakan tautan relatif atau HTTPS.','error');return;}
    const id=f.elements.id.value;
    const payload={label,href,sort_order,is_enabled};
    const btn=f.querySelector('button[type="submit"]');btn.disabled=true;
    const result=id
      ?await RO.client.from('nav_items').update(payload).eq('id',id)
      :await RO.client.from('nav_items').insert(payload);
    btn.disabled=false;
    if(result.error){setMessage($('#menuFormMessage'),result.error.message,'error');return;}
    await audit(id?'navigation_item_updated':'navigation_item_created','nav_item',id||href,payload);
    $('#menuEditor').hidden=true;f.reset();
    alertMsg(id?'Menu berhasil diperbarui.':'Menu baru berhasil ditambahkan.');
    await loadPages();
  });

  // =========================================================
  // PENGATURAN REDAKSI — identitas, tema, tampilan, AI, SEO, riwayat
  // =========================================================

  const DEFAULT_APPEARANCE={
    identity:{logoUrl:'',faviconUrl:'',whatsapp:'',officeAddress:'',facebookUrl:'',instagramUrl:'',youtubeUrl:''},
    theme:{preset:'navy',primary:'#123b65',deep:'#0a2744',accent:'#ed8a2b',background:'#f4f6f9',text:'#243548',line:'#e5eaf0',fontBody:'DM Sans',fontHeading:'Playfair Display'},
    layout:{homepageNewsCount:3,showSidebar:true,showOpinions:true,showManifesto:true,showParticipation:true,showAds:true},
    ai:{priorityRegion:'Sumatera Utara',priorityCategories:'Guru & Sekolah, Dana BOS, Kebijakan Pendidikan'},
    seo:{title:'',description:'',ogImageUrl:'',allowIndexing:true}
  };
  let settingsRecord=null;
  let settingsHistory=[];

  function cloneJson(value){return JSON.parse(JSON.stringify(value));}
  function normalizeAppearance(value){
    const v=value&&typeof value==='object'?value:{};
    return {
      identity:{...DEFAULT_APPEARANCE.identity,...(v.identity&&typeof v.identity==='object'?v.identity:{})},
      theme:{...DEFAULT_APPEARANCE.theme,...(v.theme&&typeof v.theme==='object'?v.theme:{})},
      layout:{...DEFAULT_APPEARANCE.layout,...(v.layout&&typeof v.layout==='object'?v.layout:{})},
      ai:{...DEFAULT_APPEARANCE.ai,...(v.ai&&typeof v.ai==='object'?v.ai:{})},
      seo:{...DEFAULT_APPEARANCE.seo,...(v.seo&&typeof v.seo==='object'?v.seo:{})}
    };
  }
  function snapshotFromRecord(record){
    return {
      site_name:record?.site_name||'RUANG OPINI',
      tagline:record?.tagline||'',
      editorial_email:record?.editorial_email||'',
      site_description:record?.site_description||'',
      ai_daily_target:Number(record?.ai_daily_target)||2,
      ai_daily_max:Number(record?.ai_daily_max)||10,
      appearance_settings:normalizeAppearance(record?.appearance_settings)
    };
  }
  function validHex(value){return /^#[0-9a-f]{6}$/i.test(String(value||''));}
  function safeSettingsUrl(value,label){
    const text=String(value||'').trim();
    if(!text)return '';
    let url;
    try{url=new URL(text,window.location.origin);}catch(_){throw new Error(`${label} harus berupa URL yang valid.`);}
    if(!['https:'].includes(url.protocol))throw new Error(`${label} harus menggunakan HTTPS.`);
    return url.href;
  }
  function formSnapshot(){
    const f=$('#settingsForm');
    const target=Number(f.elements.ai_daily_target.value);
    const max=Number(f.elements.ai_daily_max.value);
    const newsCount=Number(f.elements.homepage_news_count.value);
    const colors={
      primary:f.elements.theme_primary.value,deep:f.elements.theme_deep.value,
      accent:f.elements.theme_accent.value,background:f.elements.theme_background.value,
      text:f.elements.theme_text.value,line:f.elements.theme_line.value
    };
    for(const [key,value] of Object.entries(colors))if(!validHex(value))throw new Error(`Warna ${key} tidak valid.`);
    if(!Number.isInteger(target)||!Number.isInteger(max)||target<1||max<1||target>100||max>100||target>max)
      throw new Error('Target dan batas maksimal AI harus bilangan bulat 1–100. Target tidak boleh melebihi batas maksimal.');
    if(!Number.isInteger(newsCount)||newsCount<3||newsCount>12)throw new Error('Jumlah berita beranda harus berupa angka 3–12.');

    const appearance={
      identity:{
        logoUrl:safeSettingsUrl(f.elements.logo_url.value,'URL logo'),
        faviconUrl:safeSettingsUrl(f.elements.favicon_url.value,'URL favicon'),
        whatsapp:String(f.elements.whatsapp.value||'').trim().replace(/[^0-9+]/g,''),
        officeAddress:String(f.elements.office_address.value||'').trim(),
        facebookUrl:safeSettingsUrl(f.elements.facebook_url.value,'URL Facebook'),
        instagramUrl:safeSettingsUrl(f.elements.instagram_url.value,'URL Instagram'),
        youtubeUrl:safeSettingsUrl(f.elements.youtube_url.value,'URL YouTube')
      },
      theme:{
        preset:f.elements.theme_preset.value,...colors,
        fontBody:f.elements.font_body.value,fontHeading:f.elements.font_heading.value
      },
      layout:{
        homepageNewsCount:newsCount,
        showSidebar:f.elements.show_sidebar.checked,
        showOpinions:f.elements.show_opinions.checked,
        showManifesto:f.elements.show_manifesto.checked,
        showParticipation:f.elements.show_participation.checked,
        showAds:f.elements.show_ads.checked
      },
      ai:{
        priorityRegion:String(f.elements.priority_region.value||'').trim(),
        priorityCategories:String(f.elements.priority_categories.value||'').trim()
      },
      seo:{
        title:String(f.elements.seo_title.value||'').trim(),
        description:String(f.elements.seo_description.value||'').trim(),
        ogImageUrl:safeSettingsUrl(f.elements.og_image_url.value,'URL gambar SEO'),
        allowIndexing:f.elements.allow_indexing.checked
      }
    };
    return {
      site_name:String(f.elements.site_name.value||'').trim(),
      tagline:String(f.elements.tagline.value||'').trim(),
      editorial_email:String(f.elements.editorial_email.value||'').trim(),
      site_description:String(f.elements.site_description.value||'').trim(),
      ai_daily_target:target,ai_daily_max:max,appearance_settings:appearance
    };
  }
  function fillSettingsForm(snapshot){
    const f=$('#settingsForm');
    const data=snapshot||{};
    const a=normalizeAppearance(data.appearance_settings);
    const put=(name,value)=>{if(f.elements[name])f.elements[name].value=value??'';};
    put('site_name',data.site_name);put('tagline',data.tagline);put('editorial_email',data.editorial_email);
    put('site_description',data.site_description);put('ai_daily_target',data.ai_daily_target||2);put('ai_daily_max',data.ai_daily_max||10);
    put('logo_url',a.identity.logoUrl);put('favicon_url',a.identity.faviconUrl);put('whatsapp',a.identity.whatsapp);
    put('office_address',a.identity.officeAddress);put('facebook_url',a.identity.facebookUrl);put('instagram_url',a.identity.instagramUrl);put('youtube_url',a.identity.youtubeUrl);
    put('theme_preset',a.theme.preset);put('theme_primary',a.theme.primary);put('theme_deep',a.theme.deep);put('theme_accent',a.theme.accent);
    put('theme_background',a.theme.background);put('theme_text',a.theme.text);put('theme_line',a.theme.line);
    put('font_body',a.theme.fontBody);put('font_heading',a.theme.fontHeading);
    put('homepage_news_count',a.layout.homepageNewsCount);put('priority_region',a.ai.priorityRegion);put('priority_categories',a.ai.priorityCategories);
    put('seo_title',a.seo.title);put('seo_description',a.seo.description);put('og_image_url',a.seo.ogImageUrl);
    for(const [name,value] of Object.entries({show_sidebar:a.layout.showSidebar,show_opinions:a.layout.showOpinions,show_manifesto:a.layout.showManifesto,show_participation:a.layout.showParticipation,show_ads:a.layout.showAds,allow_indexing:a.seo.allowIndexing})){
      if(f.elements[name])f.elements[name].checked=value!==false;
    }
    updateSettingsPreview();
  }
  function stableSettingsJson(value){
    if(Array.isArray(value))return `[${value.map(stableSettingsJson).join(',')}]`;
    if(value&&typeof value==='object')return `{${Object.keys(value).sort().map(key=>`${JSON.stringify(key)}:${stableSettingsJson(value[key])}`).join(',')}}`;
    return JSON.stringify(value);
  }
  function settingsSnapshotEqual(a,b){return stableSettingsJson(a)===stableSettingsJson(b);}

  function switchSettingsTab(name){
    $$('.settings-tab').forEach(btn=>{
      const active=btn.dataset.settingsTab===name;
      btn.classList.toggle('active',active);btn.setAttribute('aria-selected',String(active));
    });
    $$('[data-settings-panel]').forEach(panel=>{
      const active=panel.dataset.settingsPanel===name;
      panel.classList.toggle('active',active);panel.hidden=!active;
    });
  }
  $$('.settings-tab').forEach(btn=>btn.addEventListener('click',()=>switchSettingsTab(btn.dataset.settingsTab)));

  const THEME_PRESETS={
    navy:{primary:'#123b65',deep:'#0a2744',accent:'#ed8a2b',background:'#f4f6f9',text:'#243548',line:'#e5eaf0'},
    green:{primary:'#245545',deep:'#153b31',accent:'#d5a94e',background:'#f3f6f3',text:'#263c34',line:'#dfe8e1'},
    charcoal:{primary:'#343b46',deep:'#1d2229',accent:'#dda15b',background:'#f2f3f5',text:'#292e35',line:'#dfe2e6'},
    light:{primary:'#254a70',deep:'#173653',accent:'#d77e32',background:'#fbfcfd',text:'#2d3d4c',line:'#e6ebf0'}
  };
  function updateSettingsPreview(){
    const f=$('#settingsForm'),box=$('#settingsPreview');if(!f||!box)return;
    const root=box.style;
    root.setProperty('--preview-primary',f.elements.theme_primary.value||'#123b65');
    root.setProperty('--preview-deep',f.elements.theme_deep.value||'#0a2744');
    root.setProperty('--preview-accent',f.elements.theme_accent.value||'#ed8a2b');
    root.setProperty('--preview-bg',f.elements.theme_background.value||'#f4f6f9');
    root.setProperty('--preview-text',f.elements.theme_text.value||'#243548');
    root.setProperty('--preview-font',`'${f.elements.font_body.value||'DM Sans'}'`);
    root.setProperty('--preview-heading',`'${f.elements.font_heading.value||'Playfair Display'}'`);
    $('#settingsPreviewSiteName').textContent=f.elements.site_name.value||'RUANG OPINI';
    $('#settingsPreviewTagline').textContent=(f.elements.tagline.value||'SUARA PENDIDIKAN INDONESIA').toUpperCase();
  }
  $('#settingsForm').addEventListener('input',e=>{
    if(e.target.matches('input[type="color"]'))$('#settingsForm').elements.theme_preset.value='custom';
    if(e.target.matches('input[type="color"],input[name="site_name"],input[name="tagline"],select[name="font_body"],select[name="font_heading"]'))updateSettingsPreview();
  });
  $('#settingsForm').elements.theme_preset.addEventListener('change',e=>{
    const preset=THEME_PRESETS[e.target.value];if(!preset)return;
    const f=$('#settingsForm');
    for(const [key,value] of Object.entries(preset))f.elements[`theme_${key}`].value=value;
    updateSettingsPreview();
  });
  $('#previewSettingsButton').addEventListener('click',()=>{
    updateSettingsPreview();$('#settingsPreview').classList.add('is-previewed');
    setMessage($('#settingsMessage'),'Pratinjau diperbarui. Pengaturan belum disimpan ke website publik.','success');
  });
  $('#resetThemeButton').addEventListener('click',()=>{
    const f=$('#settingsForm');
    f.elements.theme_preset.value='navy';
    for(const [key,value] of Object.entries(THEME_PRESETS.navy))f.elements[`theme_${key}`].value=value;
    f.elements.font_body.value='DM Sans';f.elements.font_heading.value='Playfair Display';
    updateSettingsPreview();setMessage($('#settingsMessage'),'Warna awal dipulihkan pada formulir. Tekan Simpan semua pengaturan untuk menerapkannya.','success');
  });
  $$('[data-clear-field]').forEach(btn=>btn.addEventListener('click',()=>{
    const field=$('#settingsForm').elements[btn.dataset.clearField];if(field){field.value='';updateSettingsPreview();}
  }));

  function renderSettingsHistory(){
    const host=$('#settingsHistoryList');if(!host)return;
    host.replaceChildren();
    if(!settingsHistory.length){const p=document.createElement('p');p.className='helper-note';p.textContent='Belum ada riwayat perubahan. Riwayat akan dibuat setelah konfigurasi pertama kali diubah.';host.appendChild(p);return;}
    settingsHistory.forEach((entry,index)=>{
      const row=document.createElement('article');row.className='settings-history-item';
      const info=document.createElement('div');info.className='settings-history-info';
      const title=document.createElement('strong');title.textContent=entry.note||'Versi pengaturan sebelumnya';
      const detail=document.createElement('small');
      const saved=entry.saved_at?new Date(entry.saved_at):null;
      detail.textContent=`${saved&&!Number.isNaN(saved.getTime())?saved.toLocaleString('id-ID',{dateStyle:'medium',timeStyle:'short'}):'Waktu tidak tersedia'} · ${entry.actor_name||'Super Admin'}`;
      info.append(title,detail);
      const actions=document.createElement('div');actions.className='table-actions';
      const restore=document.createElement('button');restore.type='button';restore.className='tiny-button';restore.textContent='Pulihkan versi';restore.dataset.restoreSettings=String(index);
      const remove=document.createElement('button');remove.type='button';remove.className='tiny-button tiny-button-danger';remove.textContent='Hapus';remove.dataset.deleteSettingsHistory=String(index);
      actions.append(restore,remove);row.append(info,actions);host.appendChild(row);
    });
  }

  async function persistSettingsHistory(nextHistory,actionName='settings_history_updated'){
    const {error}=await RO.client.from('site_settings').update({settings_history:nextHistory}).eq('id',1);
    if(error)throw error;
    settingsHistory=nextHistory;renderSettingsHistory();
    await audit(actionName,'site_settings','1',{history_count:settingsHistory.length});
  }

  async function saveSettingsSnapshot(snapshot=null,note='Pengaturan diperbarui'){
    const msg=$('#settingsMessage');
    let payload;
    try{payload=snapshot?cloneJson(snapshot):formSnapshot();}
    catch(error){setMessage(msg,error.message,'error');return false;}
    if(!payload.site_name){setMessage(msg,'Nama media wajib diisi.','error');switchSettingsTab('identity');return false;}
    if(payload.editorial_email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payload.editorial_email)){setMessage(msg,'Email redaksi tidak valid.','error');switchSettingsTab('identity');return false;}

    const previous=settingsRecord?snapshotFromRecord(settingsRecord):null;
    let nextHistory=[...settingsHistory];
    if(previous&&!settingsSnapshotEqual(previous,payload)){
      nextHistory.unshift({
        saved_at:new Date().toISOString(),actor_id:state.user?.id||null,
        actor_name:state.profile?.full_name||state.user?.email||'Super Admin',
        note,snapshot:previous
      });
      nextHistory=nextHistory.slice(0,20);
    }

    const saveButton=$('#saveSettingsButton');if(saveButton)saveButton.disabled=true;
    const {error}=await RO.client.from('site_settings').update({
      site_name:payload.site_name,tagline:payload.tagline,editorial_email:payload.editorial_email,
      site_description:payload.site_description,ai_daily_target:payload.ai_daily_target,
      ai_daily_max:payload.ai_daily_max,appearance_settings:payload.appearance_settings,
      settings_history:nextHistory
    }).eq('id',1);
    if(saveButton)saveButton.disabled=false;
    if(error){setMessage(msg,error.message,'error');return false;}

    settingsRecord={...payload,id:1};settingsHistory=nextHistory;
    state.aiDailyTarget=payload.ai_daily_target;state.aiDailyMax=payload.ai_daily_max;
    updateAiQuotaUi();
    const quotaLabel=$('#aiQuotaLabel');if(quotaLabel)quotaLabel.textContent=` / ${payload.ai_daily_max} batas harian`;
    const policy=$('.ai-policy-banner');
    if(policy)policy.textContent=`Aturan produksi: target ${payload.ai_daily_target} artikel AI/hari, batas maksimal ${payload.ai_daily_max} artikel AI/hari. Semua hasil masuk antrean review dan tidak dapat terbit otomatis.`;
    const overviewQuota=$('#statAiToday')?.parentElement?.querySelector('small');
    if(overviewQuota)overviewQuota.textContent=`Target ${payload.ai_daily_target} · batas maksimal ${payload.ai_daily_max}`;
    fillSettingsForm(settingsRecord);renderSettingsHistory();
    setMessage(msg,'Semua pengaturan berhasil disimpan. Tampilan publik akan mengikuti konfigurasi baru saat halaman dimuat ulang.','success');
    await audit('site_settings_updated','site_settings','1',{site_name:payload.site_name,ai_daily_target:payload.ai_daily_target,ai_daily_max:payload.ai_daily_max});
    return true;
  }

  async function loadSettings(){
    const {data,error}=await RO.client.from('site_settings').select('*').eq('id',1).single();
    if(error){reportError(error);setMessage($('#settingsMessage'),`Pengaturan tidak dapat dimuat: ${error.message}`,'error');return;}
    settingsRecord=data;settingsHistory=Array.isArray(data.settings_history)?data.settings_history:[];
    fillSettingsForm(snapshotFromRecord(data));renderSettingsHistory();
    state.aiDailyTarget=Math.max(1,Math.min(100,Number(data.ai_daily_target)||1));
    state.aiDailyMax=Math.max(state.aiDailyTarget,Math.min(100,Number(data.ai_daily_max)||5));
    const quotaLabel=$('#aiQuotaLabel');if(quotaLabel)quotaLabel.textContent=` / ${state.aiDailyMax} batas harian`;
    const policy=$('.ai-policy-banner');
    if(policy)policy.textContent=`Aturan produksi: target ${state.aiDailyTarget} artikel AI/hari, batas maksimal ${state.aiDailyMax} artikel AI/hari. Semua hasil masuk antrean review dan tidak dapat terbit otomatis.`;
    const overviewQuota=$('#statAiToday')?.parentElement?.querySelector('small');
    if(overviewQuota)overviewQuota.textContent=`Target ${state.aiDailyTarget} · batas maksimal ${state.aiDailyMax}`;
  }

  $('#settingsForm').addEventListener('submit',async e=>{
    e.preventDefault();await saveSettingsSnapshot();
  });
  $('#reloadSettingsButton').addEventListener('click',loadSettings);
  $('#settingsHistoryList').addEventListener('click',async e=>{
    const restore=e.target.closest('[data-restore-settings]');
    const remove=e.target.closest('[data-delete-settings-history]');
    if(restore){
      const index=Number(restore.dataset.restoreSettings),entry=settingsHistory[index];
      if(!entry?.snapshot)return;
      if(!confirm('Pulihkan pengaturan ke versi ini? Pengaturan saat ini akan disimpan sebagai riwayat baru.'))return;
      fillSettingsForm(entry.snapshot);
      await saveSettingsSnapshot(entry.snapshot,`Sebelum pemulihan versi ${index+1}`);
    }else if(remove){
      const index=Number(remove.dataset.deleteSettingsHistory);
      if(!Number.isInteger(index)||!settingsHistory[index])return;
      if(!confirm('Hapus catatan riwayat ini secara permanen? Pengaturan aktif tidak berubah.'))return;
      try{const next=[...settingsHistory];next.splice(index,1);await persistSettingsHistory(next,'settings_history_entry_deleted');alertMsg('Catatan riwayat berhasil dihapus.');}
      catch(error){reportError(error);}
    }
  });
  $('#clearSettingsHistoryButton').addEventListener('click',async()=>{
    if(!settingsHistory.length){alertMsg('Tidak ada riwayat untuk dihapus.');return;}
    if(!confirm(`Hapus seluruh ${settingsHistory.length} catatan riwayat pengaturan? Pengaturan aktif tidak berubah.`))return;
    try{await persistSettingsHistory([],'settings_history_cleared');alertMsg('Seluruh riwayat pengaturan berhasil dihapus.');}
    catch(error){reportError(error);}
  });

  // =========================================================
  // LOG AKTIVITAS
  // =========================================================

  let auditRows=[];
  let auditTotalCount=0;

  function isImportantAudit(row){
    const action=String(row.action||'').toLowerCase();
    const entity=String(row.entity_type||'').toLowerCase();
    return action.includes('settings')||action==='media_deleted'||
      entity==='site_settings'||entity==='audit_log_retention_settings';
  }

  function auditTimestamp(value){
    if(!value)return '—';
    const d=new Date(value);
    if(Number.isNaN(d.getTime()))return '—';
    return new Intl.DateTimeFormat('id-ID',{
      dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Jakarta'
    }).format(d);
  }

  function renderAudit(){
    const host=$('#auditTable');
    if(!host)return;
    const term=String($('#auditSearch')?.value||'').trim().toLowerCase();
    const category=$('#auditCategoryFilter')?.value||'all';
    const rows=auditRows.filter(row=>{
      const important=isImportantAudit(row);
      if(category==='important'&&!important)return false;
      if(category==='general'&&important)return false;
      if(!term)return true;
      const haystack=[row.actor_id,row.action,row.entity_type,row.entity_id,
        JSON.stringify(row.details||{})].join(' ').toLowerCase();
      return haystack.includes(term);
    });

    const countNode=$('#auditLogCount');
    if(countNode){
      countNode.textContent=`Menampilkan ${rows.length} dari ${auditRows.length} catatan terbaru · Total di database: ${auditTotalCount}`;
    }

    host.innerHTML=`
      <table class="data-table">
        <thead><tr><th>Waktu (WIB)</th><th>Pengguna</th><th>Kategori</th><th>Aksi</th><th>Objek</th><th>Detail</th></tr></thead>
        <tbody>
          ${rows.map(row=>{
            const details=JSON.stringify(row.details||{},null,2);
            const actor=String(row.actor_id||'—');
            return `<tr>
              <td>${RO.esc(auditTimestamp(row.created_at))}</td>
              <td title="${RO.esc(actor)}">${RO.esc(actor==='—'?actor:actor.slice(0,8)+'…')}</td>
              <td><span class="status-pill ${isImportantAudit(row)?'approved':'active'}">${isImportantAudit(row)?'Penting':'Umum'}</span></td>
              <td>${RO.esc(row.action||'—')}</td>
              <td>${RO.esc(row.entity_type||'')}${row.entity_id?`<small class="audit-object-id">${RO.esc(row.entity_id)}</small>`:''}</td>
              <td><details class="audit-detail"><summary>Lihat detail</summary><pre>${RO.esc(details)}</pre></details></td>
            </tr>`;
          }).join('')||'<tr><td colspan="6">Tidak ada aktivitas yang cocok dengan filter.</td></tr>'}
        </tbody>
      </table>
    `;
  }

  async function loadAudit(){
    const host=$('#auditTable');
    if(host)host.textContent='Memuat log…';
    const {data,error,count}=await RO.client.from('audit_logs')
      .select('action,entity_type,entity_id,details,created_at,actor_id',{count:'exact'})
      .order('created_at',{ascending:false}).limit(200);
    if(error){
      if(host)host.textContent=error.message;
      const countNode=$('#auditLogCount');if(countNode)countNode.textContent='Log tidak dapat dimuat.';
      return;
    }
    auditRows=data||[];
    auditTotalCount=Number(count||0);
    renderAudit();
  }

  async function loadAuditRetentionSettings(){
    const form=$('#auditRetentionForm');
    if(!form)return;
    const isSuperAdmin=state.profile?.role==='super_admin'&&state.profile?.is_active===true;
    [...form.elements].forEach(element=>{element.disabled=!isSuperAdmin;});
    if(!isSuperAdmin){
      setMessage($('#auditRetentionMessage'),'Pengaturan retensi dan pembersihan manual hanya dapat dilakukan Super Admin. Anda tetap dapat membaca log.','');
      return;
    }

    const {data,error}=await RO.client.from('audit_log_retention_settings')
      .select('standard_retention_days,important_retention_days,updated_at')
      .eq('id',1).maybeSingle();
    if(error||!data){
      setMessage($('#auditRetentionMessage'),`Pengaturan retensi belum dapat dibaca. Pastikan migrasi retensi log sudah dijalankan di Supabase.${error?.message?` (${error.message})`:''}`,'error');
      return;
    }
    form.elements.standard_retention_days.value=String(data.standard_retention_days||90);
    form.elements.important_retention_days.value=String(data.important_retention_days||180);
    setMessage($('#auditRetentionMessage'),data.updated_at?`Pengaturan terakhir diperbarui ${auditTimestamp(data.updated_at)}.`:'Masa simpan awal aktif.','');
  }

  $('#auditRetentionForm')?.addEventListener('submit',async event=>{
    event.preventDefault();
    if(state.profile?.role!=='super_admin'||state.profile?.is_active!==true){
      reportError(new Error('Hanya Super Admin aktif yang dapat mengubah masa simpan log.'));
      return;
    }
    const form=event.currentTarget;
    const standard=Number(form.elements.standard_retention_days.value);
    const important=Number(form.elements.important_retention_days.value);
    if(![30,60,90,180,365].includes(standard)||![90,180,365,730].includes(important)||important<standard){
      setMessage($('#auditRetentionMessage'),'Pilihan masa simpan tidak valid. Masa simpan pengaturan dan penghapusan media harus sama atau lebih lama daripada log umum.','error');
      return;
    }
    const button=$('#saveAuditRetentionButton');
    button.disabled=true;
    const {data,error}=await RO.client.from('audit_log_retention_settings')
      .update({standard_retention_days:standard,important_retention_days:important,updated_at:new Date().toISOString(),updated_by:state.user.id})
      .eq('id',1).select('id').maybeSingle();
    button.disabled=false;
    if(error||!data){
      setMessage($('#auditRetentionMessage'),error?.message||'Pengaturan tidak tersimpan. Periksa izin RLS dan pastikan baris konfigurasi tersedia.','error');
      return;
    }
    await audit('audit_retention_settings_updated','audit_log_retention_settings','1',{
      standard_retention_days:standard,important_retention_days:important
    });
    setMessage($('#auditRetentionMessage'),'Masa simpan berhasil disimpan. Pembersihan otomatis mengikuti nilai terbaru.','success');
    alertMsg('Pengaturan retensi log berhasil disimpan.');
    await loadAudit();
  });

  $('#cleanupAuditNow')?.addEventListener('click',async event=>{
    if(state.profile?.role!=='super_admin'||state.profile?.is_active!==true){
      reportError(new Error('Hanya Super Admin aktif yang dapat menjalankan pembersihan log.'));
      return;
    }
    if(!confirm(`Bersihkan log aktivitas yang sudah melewati masa simpan sekarang?\n\nHanya baris lama pada tabel audit_logs yang dihapus. Berita, media, komentar, iklan, data pengguna, dan arsip AI tetap aman.`))return;
    const button=event.currentTarget;
    button.disabled=true;button.textContent='Membersihkan…';
    const {data,error}=await RO.client.rpc('admin_run_audit_log_cleanup');
    button.disabled=false;button.textContent='Bersihkan log kedaluwarsa sekarang';
    if(error){
      reportError(new Error(`Pembersihan log gagal. Periksa migrasi, izin Super Admin, dan jadwal Supabase Cron. ${error.message}`));
      return;
    }
    const removed=Number(data||0);
    alertMsg(`Pembersihan selesai. ${removed} catatan log kedaluwarsa dihapus; data berita dan konten publik tidak disentuh.`);
    setMessage($('#auditRetentionMessage'),`Pembersihan manual terakhir: ${auditTimestamp(new Date().toISOString())}. ${removed} catatan log dihapus.`,'success');
    await loadAudit();
  });

  $('#auditSearch')?.addEventListener('input',renderAudit);
  $('#auditCategoryFilter')?.addEventListener('change',renderAudit);
  $('#refreshAudit').addEventListener('click',async()=>{
    await Promise.all([loadAudit(),loadAuditRetentionSettings()]);
  });

  const topDate=$('#topDate');

  if(topDate){
    topDate.textContent=new Intl.DateTimeFormat('id-ID',{
      dateStyle:'medium',
      timeZone:'Asia/Jakarta'
    }).format(new Date());
  }

  // =========================================================
  // MODERASI KOMENTAR
  // =========================================================

  async function loadComments(){
    const host=$('#commentTable');

    const {data,error}=await RO.client.from('comments')
      .select('id,article_id,display_name,body,status,created_at,articles(title)')
      .order('created_at',{ascending:false}).limit(100);

    if(error){
      host.textContent=error.message;
      reportError(error);
      return;
    }

    host.innerHTML=`
      <table class="data-table">
        <thead>
          <tr>
            <th>Komentar</th><th>Artikel</th><th>Nama</th>
            <th>Status</th><th>Moderasi</th>
          </tr>
        </thead>
        <tbody>
          ${(data||[]).map(c=>`
            <tr>
              <td>${RO.esc(c.body)}</td>
              <td>${RO.esc(c.articles?.title||c.article_id)}</td>
              <td>
                ${RO.esc(c.display_name)}
                <br><small>${date(c.created_at)}</small>
              </td>
              <td>${pill(c.status)}</td>
              <td>
                <div class="table-actions">
                  <select class="status-select" data-comment="${c.id}">
                    <option value="pending">Menunggu</option>
                    <option value="approved">Setujui</option>
                    <option value="hidden">Sembunyikan</option>
                    <option value="rejected">Tolak</option>
                  </select>
                  <button type="button" class="tiny-button" data-delete-comment="${c.id}">Hapus</button>
                </div>
              </td>
            </tr>
          `).join('')||'<tr><td colspan="5">Belum ada komentar.</td></tr>'}
        </tbody>
      </table>
    `;

    $$('[data-comment]').forEach(s=>{
      s.value=data.find(x=>x.id===s.dataset.comment)?.status||'pending';

      s.addEventListener('change',async()=>{
        const {error}=await RO.client.from('comments')
          .update({status:s.value}).eq('id',s.dataset.comment);

        if(error)reportError(error);
        else{
          await audit('comment_moderated','comment',s.dataset.comment,{
            status:s.value
          });
          alertMsg('Status komentar diperbarui.');
          loadComments();
        }
      });
    });

    $$('[data-delete-comment]').forEach(button=>{
      button.addEventListener('click',async()=>{
        const id=button.dataset.deleteComment;
        const row=data.find(x=>String(x.id)===String(id));
        if(!confirm(`Hapus komentar dari ${row?.display_name||'pembaca'} secara permanen?`))return;
        button.disabled=true;
        const {error:deleteError}=await RO.client.from('comments').delete().eq('id',id);
        button.disabled=false;
        if(deleteError){reportError(deleteError);return;}
        await audit('comment_deleted','comment',id,{display_name:row?.display_name||null});
        alertMsg('Komentar berhasil dihapus.');
        await loadComments();
      });
    });
  }

  $('#refreshComments').addEventListener('click',loadComments);

  // =========================================================
  // PUSTAKA MEDIA
  // =========================================================

  const mediaBucket='ruang-opini-media';
  const selectedMediaPaths=new Set();
  const mediaTypeOf=file=>{
    const mime=(file.metadata?.mimetype||file.metadata?.contentType||'').toLowerCase();
    const ext=(file.name.split('.').pop()||'').toLowerCase();
    if(mime.startsWith('image/')||['jpg','jpeg','png','webp','gif','avif'].includes(ext))return 'image';
    if(mime.startsWith('video/')||['mp4','webm','mov'].includes(ext))return 'video';
    if(mime==='application/pdf'||ext==='pdf')return 'pdf';
    return 'other';
  };
  const mediaBytes=file=>Number(file.metadata?.size||file.metadata?.contentLength||0);
  const formatBytes=bytes=>{
    if(!bytes)return 'Ukuran tidak tersedia';
    if(bytes<1024)return `${bytes} B`;
    if(bytes<1024*1024)return `${(bytes/1024).toFixed(0)} KB`;
    return `${(bytes/(1024*1024)).toFixed(1)} MB`;
  };

  async function collectMediaFiles(prefix='',depth=0,visited=new Set()){
    if(depth>4||visited.has(prefix))return [];
    visited.add(prefix);
    const all=[];
    let offset=0;
    while(offset<2000){
      const {data,error}=await RO.client.storage.from(mediaBucket).list(prefix,{
        limit:100,offset,sortBy:{column:'created_at',order:'desc'}
      });
      if(error)throw error;
      const rows=data||[];
      for(const item of rows){
        const path=prefix?`${prefix}/${item.name}`:item.name;
        const isFolder=item.id==null&&item.metadata==null;
        if(isFolder){
          if(depth<4){
            const nested=await collectMediaFiles(path,depth+1,visited);
            all.push(...nested);
          }
        }else{
          all.push({...item,path});
        }
      }
      if(rows.length<100)break;
      offset+=100;
    }
    return all;
  }

  function renderMedia(){
    const host=$('#mediaList');
    const term=($('#mediaSearch')?.value||'').trim().toLowerCase();
    const typeFilter=$('#mediaTypeFilter')?.value||'all';
    const folderFilter=$('#mediaFolderFilter')?.value||'all';
    const filtered=state.mediaItems.filter(file=>{
      const type=mediaTypeOf(file);
      const folder=file.path.includes('/')?file.path.split('/')[0]:'Tanpa folder';
      const matchesText=`${file.name} ${file.path}`.toLowerCase().includes(term);
      return matchesText&&(typeFilter==='all'||type===typeFilter)&&(folderFilter==='all'||folder===folderFilter);
    });
    const folders=[...new Set(state.mediaItems.map(f=>f.path.includes('/')?f.path.split('/')[0]:'Tanpa folder'))].sort();
    const folderSelect=$('#mediaFolderFilter');
    const prior=folderSelect.value;
    folderSelect.innerHTML='<option value="all">Semua folder</option>'+folders.map(folder=>`<option value="${RO.esc(folder)}">${RO.esc(folder)}</option>`).join('');
    folderSelect.value=folders.includes(prior)?prior:'all';
    $('#mediaCount').textContent=`${state.mediaItems.length} file tersimpan · ${filtered.length} ditampilkan`;

    host.innerHTML=filtered.map(file=>{
      const type=mediaTypeOf(file);
      const url=RO.client.storage.from(mediaBucket).getPublicUrl(file.path).data.publicUrl;
      const folder=file.path.includes('/')?file.path.split('/')[0]:'Tanpa folder';
      const size=formatBytes(mediaBytes(file));
      const preview=type==='image'
        ?`<img src="${RO.esc(url)}" alt="${RO.esc(file.name)}" loading="lazy">`
        :type==='video'?'<span class="media-file-icon">▶<small>MP4</small></span>'
        :type==='pdf'?'<span class="media-file-icon">PDF</span>'
        :'<span class="media-file-icon">FILE</span>';
      const dateValue=file.created_at?date(file.created_at):'Tanggal tidak tersedia';
      const checked=selectedMediaPaths.has(file.path)?'checked':'';
      return `<article class="media-card">
        <label class="media-select"><input type="checkbox" data-select-media-path="${RO.esc(file.path)}" ${checked}><span>Pilih</span></label>
        <a class="media-preview" href="${RO.esc(url)}" target="_blank" rel="noopener noreferrer" aria-label="Buka ${RO.esc(file.name)}">${preview}</a>
        <div class="media-card-body">
          <b title="${RO.esc(file.name)}">${RO.esc(file.name)}</b>
          <small>${RO.esc(folder)} · ${size}</small>
          <small>${RO.esc(dateValue)}</small>
          <div class="media-card-actions"><a class="tiny-button" href="${RO.esc(url)}" target="_blank" rel="noopener noreferrer">Pratinjau</a><button class="tiny-button" data-copy-media="${RO.esc(url)}">Salin URL</button><button class="tiny-button tiny-button-danger" data-delete-media="${RO.esc(file.path)}" type="button">Hapus</button></div>
        </div>
      </article>`;
    }).join('')||'<div class="empty-state">Tidak ada media yang sesuai dengan pencarian atau filter.</div>';

    $$('[data-select-media-path]').forEach(input=>input.addEventListener('change',()=>{
      if(input.checked)selectedMediaPaths.add(input.dataset.selectMediaPath);
      else selectedMediaPaths.delete(input.dataset.selectMediaPath);
      updateMediaBulkControls();
    }));
    $$('[data-delete-media]').forEach(b=>b.addEventListener('click',()=>deleteMediaFiles([b.dataset.deleteMedia])));
    updateMediaBulkControls();
    $$('[data-copy-media]').forEach(b=>b.addEventListener('click',async()=>{
      try{
        if(navigator.clipboard?.writeText)await navigator.clipboard.writeText(b.dataset.copyMedia);
        else{const temp=document.createElement('textarea');temp.value=b.dataset.copyMedia;document.body.appendChild(temp);temp.select();document.execCommand('copy');temp.remove();}
        alertMsg('URL media berhasil disalin.');
      }catch{alertMsg('Tidak dapat menyalin URL pada browser ini.','error');}
    }));
  }

  async function loadMedia(){
    const host=$('#mediaList');host.textContent='Memuat pustaka media…';
    try{
      state.mediaItems=await collectMediaFiles();
      state.mediaItems.sort((a,b)=>new Date(b.created_at||b.updated_at||0)-new Date(a.created_at||a.updated_at||0));
      renderMedia();
    }catch(error){
      host.textContent=error.message||'Gagal memuat pustaka media.';
      reportError(error);
    }
  }


  function updateMediaBulkControls(){
    const visible=Array.from($$('[data-select-media-path]'));
    const selected=visible.filter(input=>input.checked).length;
    const bulk=$('#deleteSelectedMedia');
    if(bulk){bulk.disabled=selected===0;bulk.textContent=selected?`Hapus terpilih (${selected})`:'Hapus terpilih';}
    const all=$('#selectAllMedia');
    if(all)all.textContent=visible.length&&selected===visible.length?'Batal pilih':'Pilih semua';
  }

  async function findMediaReferences(files){
    // Fail closed: do not delete if the reference check cannot be completed.
    const [{data:articles,error:articleError},{data:ads,error:adsError}]=await Promise.all([
      RO.client.from('articles').select('id,title,cover_image'),
      RO.client.from('ads').select('id,title,image_url')
    ]);
    if(articleError)throw new Error(`Pemeriksaan penggunaan pada berita gagal: ${articleError.message}`);
    if(adsError)throw new Error(`Pemeriksaan penggunaan pada iklan gagal: ${adsError.message}`);
    const references=[];
    for(const file of files){
      const publicUrl=RO.client.storage.from(mediaBucket).getPublicUrl(file.path).data.publicUrl;
      const article=(articles||[]).find(row=>row.cover_image===publicUrl);
      const ad=(ads||[]).find(row=>row.image_url===publicUrl);
      if(article)references.push({path:file.path,where:`berita “${article.title||article.id}”`});
      if(ad)references.push({path:file.path,where:`iklan “${ad.title||ad.id}”`});
    }
    return references;
  }

  async function deleteMediaFiles(paths){
    const unique=[...new Set(paths)].filter(path=>state.mediaItems.some(file=>file.path===path));
    if(!unique.length)return;
    const files=unique.map(path=>state.mediaItems.find(file=>file.path===path));
    if(!confirm(`Hapus ${files.length} file media secara permanen dari Supabase Storage? File yang masih dipakai berita atau iklan akan dilewati. Tindakan ini tidak dapat dibatalkan.`))return;
    const buttons=$$('[data-delete-media], #deleteSelectedMedia');
    buttons.forEach(button=>button.disabled=true);
    try{
      const references=await findMediaReferences(files);
      const blocked=new Set(references.map(item=>item.path));
      const safe=files.filter(file=>!blocked.has(file.path));
      if(safe.length){
        const {error}=await RO.client.storage.from(mediaBucket).remove(safe.map(file=>file.path));
        if(error)throw error;
        for(const file of safe){
          selectedMediaPaths.delete(file.path);
          await audit('media_deleted','storage',file.path,{file_name:file.name,permanent:true});
        }
      }
      const messages=[];
      if(safe.length)messages.push(`${safe.length} file berhasil dihapus dari Supabase Storage`);
      if(references.length)messages.push(`${references.length} file dilewati karena masih digunakan: ${references.map(item=>item.where).join('; ')}`);
      alertMsg(messages.join('. ')||'Tidak ada file yang dihapus.',references.length?'error':'success');
      await loadMedia();
    }catch(error){
      reportError(error);
      alertMsg(`Penghapusan gagal: ${error.message||'Kesalahan tidak diketahui'}`,'error');
    }finally{
      buttons.forEach(button=>button.disabled=false);
      updateMediaBulkControls();
    }
  }

  $('#refreshMedia').addEventListener('click',loadMedia);
  $('#selectAllMedia').addEventListener('click',()=>{
    const visible=Array.from($$('[data-select-media-path]'));
    const shouldSelect=visible.some(input=>!input.checked);
    visible.forEach(input=>{input.checked=shouldSelect;if(shouldSelect)selectedMediaPaths.add(input.dataset.selectMediaPath);else selectedMediaPaths.delete(input.dataset.selectMediaPath);});
    updateMediaBulkControls();
  });
  $('#deleteSelectedMedia').addEventListener('click',()=>deleteMediaFiles(Array.from($$('[data-select-media-path]:checked')).map(input=>input.dataset.selectMediaPath)));
  ['mediaSearch','mediaTypeFilter','mediaFolderFilter'].forEach(id=>$('#'+id).addEventListener(id==='mediaSearch'?'input':'change',renderMedia));
  $('#mediaFile').addEventListener('change',()=>{
    const files=Array.from($('#mediaFile').files||[]);
    $('#mediaSelectionInfo').textContent=files.length?`${files.length} file dipilih · ${formatBytes(files.reduce((n,f)=>n+f.size,0))} total`:'Belum ada file dipilih.';
  });

  $('#mediaForm').addEventListener('submit',async e=>{
    e.preventDefault();
    const files=Array.from($('#mediaFile').files||[]);
    const msg=$('#mediaMessage');
    const btn=$('#uploadMediaButton');
    const folder=$('#mediaFolder').value;
    if(!['editorial','covers','submissions','ad-inquiries','documents'].includes(folder)){setMessage(msg,'Folder penyimpanan tidak valid.','error');return;}
    if(!files.length){setMessage(msg,'Pilih minimal satu file.','error');return;}
    if(files.length>20){setMessage(msg,'Maksimal 20 file dalam satu kali unggah.','error');return;}
    const allowed=['image/jpeg','image/png','image/webp','video/mp4','application/pdf'];
    const invalid=files.find(file=>file.size>25*1024*1024||!allowed.includes(file.type));
    if(invalid){setMessage(msg,invalid.size>25*1024*1024?`${invalid.name}: ukuran maksimal 25 MB.`:`${invalid.name}: jenis file tidak didukung.`,'error');return;}
    btn.disabled=true;btn.textContent='Mengunggah 0/'+files.length+'…';
    const uploaded=[];
    try{
      const month=new Date().toISOString().slice(0,7);
      for(let i=0;i<files.length;i++){
        const file=files[i];
        const safeName=file.name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9._-]/g,'-').replace(/-+/g,'-').slice(-110);
        const path=`${folder}/${month}/${crypto.randomUUID()}-${safeName}`;
        const {error}=await RO.client.storage.from(mediaBucket).upload(path,file,{upsert:false,contentType:file.type});
        if(error)throw new Error(`${file.name}: ${error.message}`);
        uploaded.push({path,file});
        btn.textContent=`Mengunggah ${i+1}/${files.length}…`;
        setMessage(msg,`${i+1} dari ${files.length} file berhasil diunggah.`,'');
      }
      for(const item of uploaded){
        await audit('media_uploaded','storage',item.path,{mime_type:item.file.type,size:item.file.size,folder});
      }
      setMessage(msg,`${uploaded.length} file berhasil diunggah ke folder ${folder}.`,'success');
      $('#mediaForm').reset();$('#mediaSelectionInfo').textContent='Belum ada file dipilih.';
      await loadMedia();
    }catch(err){
      setMessage(msg,`${uploaded.length} file sudah berhasil diunggah. ${err.message||'Unggah berikutnya gagal.'}`,'error');
      await loadMedia();
    }finally{
      btn.disabled=false;btn.textContent='Unggah media';
    }
  });

  // =========================================================
  // KATEGORI DAN SUMBER BERITA
  // =========================================================

  function renderTaxonomy(){
    const catTerm=($('#categorySearch')?.value||'').trim().toLowerCase();
    const sourceTerm=($('#sourceSearch')?.value||'').trim().toLowerCase();
    const categories=state.categories.filter(c=>`${c.name||''} ${c.slug||''}`.toLowerCase().includes(catTerm));
    const sources=state.sourceFeeds.filter(s=>`${s.name||''} ${s.feed_url||''} ${s.category||''}`.toLowerCase().includes(sourceTerm));
    $('#categoryCount').textContent=`${state.categories.length} kategori · ${state.categories.filter(c=>c.is_active).length} aktif`;
    $('#sourceCount').textContent=`${state.sourceFeeds.length} sumber · ${state.sourceFeeds.filter(s=>s.is_active).length} aktif`;
    $('#categoryTable').innerHTML=categories.map(c=>`
      <div class="queue-item taxonomy-item"><div><b>${RO.esc(c.name)}</b><small>${RO.esc(c.slug)} · Urutan ${Number(c.sort_order)||0}</small>${pill(c.is_active?'active':'hidden')}</div>
        <div class="table-actions"><button class="tiny-button" data-category-edit="${RO.esc(c.id)}">Edit</button><button class="tiny-button" data-cat-toggle="${RO.esc(c.id)}" data-next="${!c.is_active}">${c.is_active?'Nonaktifkan':'Aktifkan'}</button></div>
      </div>`).join('')||'<p class="helper-note">Tidak ada kategori yang cocok.</p>';
    $('#sourceTable').innerHTML=sources.map(source=>`
      <div class="queue-item taxonomy-item"><div><b>${RO.esc(source.name)}</b><small>${RO.esc(source.category||'Belum dikategorikan')}</small><a class="source-url" href="${RO.esc(source.feed_url)}" target="_blank" rel="noopener noreferrer">${RO.esc(source.feed_url)}</a>${pill(source.is_active?'active':'hidden')}</div>
        <div class="table-actions"><button class="tiny-button" data-source-edit="${RO.esc(source.id)}">Edit</button><button class="tiny-button" data-source-toggle="${RO.esc(source.id)}" data-next="${!source.is_active}">${source.is_active?'Nonaktifkan':'Aktifkan'}</button></div>
      </div>`).join('')||'<p class="helper-note">Tidak ada sumber yang cocok.</p>';

    const articleCategory=$('#articleForm select[name="category"]');
    if(articleCategory&&state.categories.length){
      const selected=articleCategory.value;
      const activeNames=state.categories.filter(c=>c.is_active).map(c=>c.name);
      if(activeNames.length){
        const displayNames=selected&&!activeNames.includes(selected)?[selected,...activeNames]:activeNames;
        articleCategory.innerHTML=displayNames.map(name=>`<option value="${RO.esc(name)}">${RO.esc(name)}</option>`).join('');
        articleCategory.value=displayNames.includes(selected)?selected:activeNames[0];
      }
    }

    const categorySelect=$('#sourceCategory');
    const current=categorySelect.value;
    categorySelect.innerHTML=[...new Set(['Nasional',...state.categories.map(c=>c.name)])].map(name=>`<option value="${RO.esc(name)}">${RO.esc(name)}</option>`).join('');
    if([...categorySelect.options].some(o=>o.value===current))categorySelect.value=current;

    $$('[data-category-edit]').forEach(b=>b.addEventListener('click',()=>{
      const row=state.categories.find(c=>String(c.id)===String(b.dataset.categoryEdit));if(!row)return;
      const f=$('#categoryForm');f.elements.id.value=row.id;f.elements.name.value=row.name||'';f.elements.slug.value=row.slug||'';f.elements.sort_order.value=Number(row.sort_order)||0;
      $('#categoryEditorTitle').textContent='Edit kategori';setMessage($('#categoryFormMessage'),'');$('#categoryEditor').hidden=false;
    }));
    $$('[data-cat-toggle]').forEach(b=>b.addEventListener('click',async()=>{
      b.disabled=true;const {error}=await RO.client.from('categories').update({is_active:b.dataset.next==='true'}).eq('id',b.dataset.catToggle);b.disabled=false;
      if(error){reportError(error);return;}await audit('category_status_changed','category',b.dataset.catToggle,{is_active:b.dataset.next==='true'});await loadTaxonomy();
    }));
    $$('[data-source-edit]').forEach(b=>b.addEventListener('click',()=>{
      const row=state.sourceFeeds.find(x=>String(x.id)===String(b.dataset.sourceEdit));if(!row)return;
      const f=$('#sourceForm');f.elements.id.value=row.id;f.elements.name.value=row.name||'';f.elements.feed_url.value=row.feed_url||'';f.elements.category.value=row.category||'Nasional';
      if(![...f.elements.category.options].some(o=>o.value===f.elements.category.value)){
        f.elements.category.add(new Option(row.category,row.category));
      }
      $('#sourceEditorTitle').textContent='Edit sumber RSS';setMessage($('#sourceFormMessage'),'');$('#sourceEditor').hidden=false;
    }));
    $$('[data-source-toggle]').forEach(b=>b.addEventListener('click',async()=>{
      b.disabled=true;const {error}=await RO.client.from('source_feeds').update({is_active:b.dataset.next==='true'}).eq('id',b.dataset.sourceToggle);b.disabled=false;
      if(error){reportError(error);return;}await audit('source_feed_status_changed','source_feed',b.dataset.sourceToggle,{is_active:b.dataset.next==='true'});await loadTaxonomy();
    }));
  }

  async function loadTaxonomy(){
    const [cats,sources]=await Promise.all([
      RO.client.from('categories').select('*').order('sort_order'),
      RO.client.from('source_feeds').select('*').order('created_at',{ascending:false})
    ]);
    if(cats.error||sources.error){reportError(cats.error||sources.error);return;}
    state.categories=cats.data||[];state.sourceFeeds=sources.data||[];renderTaxonomy();
  }

  $('#categorySearch').addEventListener('input',renderTaxonomy);
  $('#sourceSearch').addEventListener('input',renderTaxonomy);
  $('#newCategoryButton').addEventListener('click',()=>{
    const f=$('#categoryForm');f.reset();f.elements.id.value='';f.elements.sort_order.value='50';
    $('#categoryEditorTitle').textContent='Tambah kategori';setMessage($('#categoryFormMessage'),'');$('#categoryEditor').hidden=false;
  });
  $('#categoryForm').addEventListener('submit',async e=>{
    e.preventDefault();const f=e.currentTarget;const name=f.elements.name.value.trim();const slug=RO.slugify(f.elements.slug.value.trim());const sort_order=Number(f.elements.sort_order.value);const id=f.elements.id.value;
    if(!name||!slug||!Number.isInteger(sort_order)||sort_order<0||sort_order>9999){setMessage($('#categoryFormMessage'),'Nama, slug, dan urutan kategori harus valid.','error');return;}
    const payload={name,slug,sort_order};const btn=f.querySelector('button[type="submit"]');btn.disabled=true;
    const result=id?await RO.client.from('categories').update(payload).eq('id',id):await RO.client.from('categories').insert(payload);btn.disabled=false;
    if(result.error){setMessage($('#categoryFormMessage'),result.error.message,'error');return;}
    await audit(id?'category_updated':'category_created','category',id||slug,payload);$('#categoryEditor').hidden=true;f.reset();alertMsg(id?'Kategori diperbarui.':'Kategori ditambahkan.');await loadTaxonomy();
  });
  $('#newSourceButton').addEventListener('click',()=>{
    const f=$('#sourceForm');f.reset();f.elements.id.value='';
    if(![...f.elements.category.options].some(o=>o.value==='Nasional'))f.elements.category.add(new Option('Nasional','Nasional'));
    f.elements.category.value='Nasional';$('#sourceEditorTitle').textContent='Tambah sumber RSS';setMessage($('#sourceFormMessage'),'');$('#sourceEditor').hidden=false;
  });
  $('#sourceForm').addEventListener('submit',async e=>{
    e.preventDefault();const f=e.currentTarget;const name=f.elements.name.value.trim();const feed_url=f.elements.feed_url.value.trim();const category=f.elements.category.value;const id=f.elements.id.value;
    let parsed;try{parsed=new URL(feed_url);}catch{setMessage($('#sourceFormMessage'),'Masukkan URL feed yang benar.','error');return;}
    if(parsed.protocol!=='https:'){setMessage($('#sourceFormMessage'),'URL sumber harus menggunakan HTTPS.','error');return;}
    const payload={name,feed_url,category,is_active:true};const btn=f.querySelector('button[type="submit"]');btn.disabled=true;
    const result=id?await RO.client.from('source_feeds').update({name,feed_url,category}).eq('id',id):await RO.client.from('source_feeds').insert(payload);btn.disabled=false;
    if(result.error){setMessage($('#sourceFormMessage'),result.error.message,'error');return;}
    await audit(id?'source_feed_updated':'source_feed_created','source_feed',id||feed_url,{name,feed_url,category});$('#sourceEditor').hidden=true;f.reset();alertMsg(id?'Sumber RSS diperbarui.':'Sumber RSS disimpan.');await loadTaxonomy();
  });

  // =========================================================
  // PENGGUNA DAN PERAN
  // =========================================================

  const roleLabels={super_admin:'Super Admin',editor:'Editor',reporter:'Reporter',ad_manager:'Ad Manager'};
  function renderUsers(){
    const term=($('#userSearch')?.value||'').trim().toLowerCase();
    const roleFilter=$('#userRoleFilter')?.value||'all';
    const statusFilter=$('#userStatusFilter')?.value||'all';
    const filtered=state.users.filter(u=>{
      const matchText=`${u.full_name||''} ${u.id||''} ${u.role||''}`.toLowerCase().includes(term);
      return matchText&&(roleFilter==='all'||u.role===roleFilter)&&(statusFilter==='all'||(statusFilter==='active'?u.is_active:!u.is_active));
    });
    $('#userTotalCount').textContent=state.users.length;
    $('#userActiveCount').textContent=state.users.filter(u=>u.is_active).length;
    $('#userInactiveCount').textContent=state.users.filter(u=>!u.is_active).length;
    $('#userAdminCount').textContent=state.users.filter(u=>u.role==='super_admin'&&u.is_active).length;
    $('#userTable').innerHTML=`<div class="table-scroll"><table class="data-table"><thead><tr><th>Nama / UUID</th><th>Peran</th><th>Status</th><th>Aksi</th></tr></thead><tbody>
      ${filtered.map(u=>`<tr><td><strong>${RO.esc(u.full_name||'Tanpa nama')}</strong><br><small>${RO.esc(u.id)}</small></td><td>${RO.esc(roleLabels[u.role]||u.role)}</td><td>${pill(u.is_active?'active':'hidden')}</td><td><div class="table-actions"><button class="tiny-button" data-user-edit="${RO.esc(u.id)}">Ubah peran</button><button class="tiny-button" data-user-toggle="${RO.esc(u.id)}" data-next="${!u.is_active}" ${String(u.id)===String(state.user?.id)?'disabled title="Profil yang sedang digunakan tidak dapat dinonaktifkan dari sesi ini"':''}>${u.is_active?'Nonaktifkan':'Aktifkan'}</button></div></td></tr>`).join('')||'<tr><td colspan="4">Tidak ada pengguna yang cocok.</td></tr>'}
      </tbody></table></div>`;

    $$('[data-user-edit]').forEach(b=>b.addEventListener('click',()=>{
      const u=state.users.find(x=>String(x.id)===String(b.dataset.userEdit));if(!u)return;
      const f=$('#userProfileForm');f.elements.id.value=u.id;f.elements.full_name.value=u.full_name||'';f.elements.role.value=u.role||'editor';f.elements.is_active.value=String(!!u.is_active);
      if(String(u.id)===String(state.user?.id)){f.elements.role.value=state.profile.role;f.elements.role.disabled=true;setMessage($('#userProfileMessage'),'Peran akun yang sedang digunakan tidak dapat diubah dari sesi ini.','');}
      else{f.elements.role.disabled=false;setMessage($('#userProfileMessage'),'','');}
      f.scrollIntoView({behavior:'smooth',block:'center'});
    }));
    $$('[data-user-toggle]').forEach(b=>b.addEventListener('click',async()=>{
      const row=state.users.find(x=>String(x.id)===String(b.dataset.userToggle));if(!row)return;
      const next=b.dataset.next==='true';
      if(String(row.id)===String(state.user?.id)){alertMsg('Anda tidak dapat menonaktifkan akun yang sedang digunakan.','error');return;}
      if(!confirm(`${next?'Aktifkan':'Nonaktifkan'} akses ${row.full_name||row.id}? Akun Auth tidak dihapus.`))return;
      b.disabled=true;const {error}=await RO.client.from('profiles').update({is_active:next}).eq('id',row.id);b.disabled=false;
      if(error){reportError(error);return;}
      await audit('staff_status_changed','profile',row.id,{is_active:next});alertMsg(`Profil ${next?'diaktifkan':'dinonaktifkan'}.`);await loadUsers();
    }));
  }

  function resetCentralAiForm(){
    const f=$('#centralAiForm');if(!f)return;f.reset();f.elements.original_code.value='';f.elements.sort_order.value=String((state.staff.length+1)*10);f.elements.is_active.value='true';
    setMessage($('#centralAiMessage'),'','');$('#saveCentralAi').textContent='Simpan karyawan AI';
  }

  function renderCentralAi(){
    const host=$('#centralAiList');if(!host)return;
    host.innerHTML=state.staff.map(s=>`<article class="central-ai-row"><div class="central-ai-info"><strong>${RO.esc(s.name)}</strong><small>Kode: ${RO.esc(s.code)} · ${RO.esc(s.specialty||'Tanpa spesialisasi')}</small><p>${RO.esc(s.description||'')}</p><span class="${s.is_active?'staff-on':'staff-off'}">${s.is_active?'● AKTIF':'○ NONAKTIF'}</span></div><div class="table-actions"><button type="button" class="tiny-button" data-central-ai-edit="${RO.esc(s.code)}">Ubah</button><button type="button" class="tiny-button" data-central-ai-toggle="${RO.esc(s.code)}" data-next="${!s.is_active}">${s.is_active?'Nonaktifkan':'Aktifkan'}</button><button type="button" class="tiny-button tiny-button-danger" data-central-ai-delete="${RO.esc(s.code)}">Hapus</button></div></article>`).join('')||'<div class="empty-state">Belum ada karyawan AI terdaftar.</div>';
    $$('[data-central-ai-edit]').forEach(b=>b.addEventListener('click',()=>{const x=state.staff.find(a=>a.code===b.dataset.centralAiEdit);if(!x)return;const f=$('#centralAiForm');f.elements.original_code.value=x.code;f.elements.code.value=x.code;f.elements.code.readOnly=true;f.elements.name.value=x.name||'';f.elements.specialty.value=x.specialty||'';f.elements.description.value=x.description||'';f.elements.system_prompt.value=x.system_prompt||'';f.elements.sort_order.value=x.sort_order??0;f.elements.is_active.value=String(!!x.is_active);$('#saveCentralAi').textContent='Simpan perubahan';setMessage($('#centralAiMessage'),'Mengubah profil karyawan AI: '+x.name,'');f.scrollIntoView({behavior:'smooth',block:'center'});}));
    $$('[data-central-ai-toggle]').forEach(b=>b.addEventListener('click',async()=>{const x=state.staff.find(a=>a.code===b.dataset.centralAiToggle);if(!x)return;const next=b.dataset.next==='true';if(!confirm(`${next?'Aktifkan':'Nonaktifkan'} ${x.name}?`))return;const {error}=await RO.client.from('ai_employees').update({is_active:next}).eq('code',x.code);if(error){reportError(error);return;}await audit('ai_staff_toggled','ai_employee',x.code,{active:next,source:'users_page'});await loadAI();renderCentralAi();}));
    $$('[data-central-ai-delete]').forEach(b=>b.addEventListener('click',async()=>{const x=state.staff.find(a=>a.code===b.dataset.centralAiDelete);if(!x)return;if(!confirm(`Hapus permanen karyawan AI “${x.name}” dari Supabase? Karyawan ini akan hilang dari halaman Karyawan AI dan tidak dapat menerima tugas baru. Riwayat pekerjaan/artikel tidak ikut dihapus. Jika masih terikat relasi database, penghapusan akan ditolak dan perlu penanganan relasi terlebih dahulu.`))return;b.disabled=true;const {error}=await RO.client.from('ai_employees').delete().eq('code',x.code);b.disabled=false;if(error){reportError(new Error(`Karyawan AI belum dapat dihapus: ${error.message}`));return;}await audit('ai_staff_deleted','ai_employee',x.code,{name:x.name,history_preserved:true});resetCentralAiForm();await loadAI();renderCentralAi();alertMsg(`Karyawan AI ${x.name} berhasil dihapus dari daftar Supabase.`);}));
  }

  async function loadCentralAi(){
    const host=$('#centralAiList');if(host)host.textContent='Memuat karyawan AI…';
    const {data,error}=await RO.client.from('ai_employees').select('code,name,specialty,description,system_prompt,is_active,sort_order').order('sort_order');
    if(error){if(host)host.textContent=error.message;reportError(error);return;}state.staff=data||[];renderCentralAi();
  }

  $('#centralAiForm').addEventListener('submit',async e=>{
    e.preventDefault();if(state.profile?.role!=='super_admin'){reportError(new Error('Hanya Super Admin yang dapat mengelola karyawan AI.'));return;}
    const f=e.currentTarget,v=Object.fromEntries(new FormData(f).entries());const original=v.original_code;const payload={code:v.code.trim().toLowerCase().replace(/\s+/g,'_'),name:v.name.trim(),specialty:v.specialty.trim(),description:v.description.trim(),system_prompt:v.system_prompt.trim(),sort_order:Number(v.sort_order)||0,is_active:v.is_active==='true'};
    if(!payload.code||!payload.system_prompt){setMessage($('#centralAiMessage'),'Kode dan instruksi kerja AI wajib diisi.','error');return;}
    const result=original?await RO.client.from('ai_employees').update(payload).eq('code',original):await RO.client.from('ai_employees').insert(payload);
    if(result.error){setMessage($('#centralAiMessage'),result.error.message,'error');return;}
    await audit(original?'ai_staff_updated':'ai_staff_created','ai_employee',payload.code,{name:payload.name,is_active:payload.is_active});setMessage($('#centralAiMessage'),original?'Perubahan karyawan AI berhasil disimpan.':'Karyawan AI baru berhasil ditambahkan.','success');resetCentralAiForm();await loadAI();renderCentralAi();
  });
  $('#resetCentralAi').addEventListener('click',()=>resetCentralAiForm());
  $('#refreshCentralAi').addEventListener('click',async()=>{await loadAI();renderCentralAi();});

  async function loadUsers(){
    const host=$('#userTable');host.textContent='Memuat pengguna…';
    const {data,error}=await RO.client.from('profiles').select('id,full_name,role,is_active,created_at').order('created_at',{ascending:false});
    if(error){host.textContent=error.message;reportError(error);return;}
    state.users=data||[];renderUsers();await loadCentralAi();
  }

  $('#refreshUsers').addEventListener('click',loadUsers);
  ['userSearch','userRoleFilter','userStatusFilter'].forEach(id=>$('#'+id).addEventListener(id==='userSearch'?'input':'change',renderUsers));
  $('#newStaffProfileButton').addEventListener('click',()=>{
    const f=$('#userProfileForm');f.reset();f.elements.id.value='';f.elements.role.disabled=false;f.elements.role.value='editor';f.elements.is_active.value='true';setMessage($('#userProfileMessage'),'','');
  });
  $('#userProfileForm').addEventListener('submit',async e=>{
    e.preventDefault();
    if(state.profile.role!=='super_admin'){reportError(new Error('Hanya Super Admin yang dapat mengelola profil.'));return;}
    const f=e.currentTarget;const v=Object.fromEntries(new FormData(f).entries());
    if(!v.role)v.role=(String(v.id)===String(state.user?.id)?state.profile.role:(f.elements.role.value||'editor'));
    const current=state.users.find(u=>String(u.id)===String(v.id));
    if(current&&String(v.id)===String(state.user?.id)&&v.role!==state.profile.role){setMessage($('#userProfileMessage'),'Peran akun yang sedang digunakan tidak dapat diubah dari sesi ini.','error');return;}
    if(current&&String(v.id)===String(state.user?.id)&&v.is_active!=='true'){setMessage($('#userProfileMessage'),'Akun yang sedang digunakan tidak dapat dinonaktifkan dari sesi ini.','error');return;}
    if(current&&((v.role!==current.role)||(String(current.is_active)!==String(v.is_active==='true')))){
      const before=`${roleLabels[current.role]||current.role} · ${current.is_active?'Aktif':'Nonaktif'}`;
      const after=`${roleLabels[v.role]||v.role} · ${v.is_active==='true'?'Aktif':'Nonaktif'}`;
      if(!confirm(`Simpan perubahan profil ${current.full_name||current.id}?\nSebelum: ${before}\nSesudah: ${after}`))return;
    }
    const {error}=await RO.client.from('profiles').upsert({id:v.id,full_name:v.full_name.trim(),role:v.role,is_active:v.is_active==='true'});
    if(error){setMessage($('#userProfileMessage'),error.message,'error');return;}
    setMessage($('#userProfileMessage'),'Profil peran berhasil disimpan. Akun Auth harus sudah dibuat sebelumnya.','success');
    await audit(current?'staff_profile_updated':'staff_profile_created','profile',v.id,{role:v.role,is_active:v.is_active==='true'});
    if(String(v.id)===String(state.user?.id)){
      state.profile.full_name=v.full_name.trim();$('#adminName').textContent=state.profile.full_name;$('#welcomeName').textContent=state.profile.full_name.split(' ')[0];
    }
    await loadUsers();
  });

  // =========================================================
  // MULAI APLIKASI
  // =========================================================

  init();

})();
