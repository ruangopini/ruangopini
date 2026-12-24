/* RUANG OPINI — Master Admin
 * Pengganti lengkap assets/js/admin.js
 * Memerlukan window.RO dari assets/js/client.js dan struktur HTML Master Admin yang sudah ada.
 */
(()=>{
  'use strict';

  const $=RO.$,$$=RO.$$;
  const state={user:null,profile:null,articles:[],submissions:[],staff:[],ads:[],aiRuns:[],aiTodayCount:0,aiDailyMax:5};
  const loginScreen=$('#loginScreen'),app=$('#adminApp'),alertBox=$('#adminAlert');

  const statusText={
    draft:'Draft',queued:'Antrean',processing:'Diproses',review:'Review',approved:'Disetujui',published:'Terbit',rejected:'Ditolak',failed:'Gagal',
    received:'Diterima',reviewed:'Ditelaah',verification:'Verifikasi',editing:'Penyuntingan',approved_submission:'Disetujui',rejected_submission:'Ditolak',
    paid:'Lunas',pending:'Menunggu',active:'Aktif',paused:'Jeda',expired:'Berakhir',hidden:'Disembunyikan'
  };

  function alertMsg(text,type='success'){
    if(!alertBox)return;
    alertBox.textContent=text;
    alertBox.className='admin-alert '+type;
    alertBox.hidden=false;
    window.setTimeout(()=>{alertBox.hidden=true;},6000);
  }
  function pill(v){return `<span class="status-pill ${RO.esc(v)}">${RO.esc(statusText[v]||v||'—')}</span>`;}
  function date(v){return v?RO.fmtDate(v):'—';}
  function jakartaDateKey(){
    const parts=new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).reduce((o,p)=>(o[p.type]=p.value,o),{});
    return `${parts.year}-${parts.month}-${parts.day}`;
  }
  function jakartaDayStartIso(){return new Date(`${jakartaDateKey()}T00:00:00+07:00`).toISOString();}
  function reportError(e){alertMsg(e?.message||String(e),'error');}
  function setMessage(node,text,type=''){
    if(!node)return;
    node.textContent=text;
    node.className='form-message'+(type?' '+type:'');
  }
  async function audit(action,entityType=null,entityId=null,details={}){
    try{
      if(!state.user)return;
      const {error}=await RO.client.from('audit_logs').insert({actor_id:state.user.id,action,entity_type:entityType,entity_id:entityId,details});
      if(error)console.warn('Audit log failed',error.message);
    }catch(e){console.warn('Audit log failed',e?.message||e);}
  }

  function showView(name){
    $$('.admin-view').forEach(v=>v.classList.toggle('active',v.id===`view-${name}`));
    $$('.side-link').forEach(b=>b.classList.toggle('active',b.dataset.view===name));
    const titles={overview:'Ringkasan redaksi',articles:'Manajemen berita',submissions:'Kiriman masyarakat',ai:'Karyawan AI',comments:'Moderasi komentar',ads:'Manajemen iklan',media:'Pustaka media',pages:'Halaman & menu',taxonomy:'Kategori & sumber berita',users:'Pengguna & peran',settings:'Pengaturan redaksi',audit:'Log aktivitas'};
    const title=$('#viewTitle');if(title)title.textContent=titles[name]||name;
    $('#sidebar')?.classList.remove('open');
    if(name==='overview')loadOverview();
    if(name==='articles')loadArticles();
    if(name==='submissions')loadSubmissions();
    if(name==='ai')loadAI();
    if(name==='comments')loadComments();
    if(name==='ads')loadAds();
    if(name==='media')loadMedia();
    if(name==='pages')loadPages();
    if(name==='taxonomy')loadTaxonomy();
    if(name==='users')loadUsers();
    if(name==='settings')loadSettings();
    if(name==='audit')loadAudit();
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
    $$('[data-view]').forEach(b=>{b.hidden=!allowed.includes(b.dataset.view);});
    $$('.admin-view').forEach(v=>{const name=v.id.replace('view-','');v.hidden=!allowed.includes(name);});
  }

  async function ensureRole(){
    const {data,error}=await RO.client.from('profiles').select('id,full_name,role,is_active').eq('id',state.user.id).maybeSingle();
    if(error)throw error;
    if(!data||!data.is_active||!['super_admin','editor','reporter','ad_manager'].includes(data.role)){
      throw new Error('Akun belum memiliki profil redaksi yang aktif. Minta Super Admin menambahkan UID akun pada tabel profiles.');
    }
    state.profile=data;
    applyRoleVisibility(data.role);
    $('#adminName').textContent=data.full_name||state.user.email;
    $('#adminRole').textContent=data.role.replace('_',' ');
    $('#welcomeName').textContent=(data.full_name||'Admin').split(' ')[0];
    $('#userInitials').textContent=(data.full_name||'RO').split(' ').slice(0,2).map(x=>x[0]).join('').toUpperCase();
  }

  async function init(){
    if(!RO.client){
      setMessage($('#loginMessage'),'Supabase belum dikonfigurasi. Lengkapi assets/js/config.js, jalankan SQL, lalu ubah RO_DEMO_MODE menjadi false.','error');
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
    }catch(e){setMessage($('#loginMessage'),e.message,'error');}
  }

  $('#loginForm').addEventListener('submit',async e=>{
    e.preventDefault();
    const f=new FormData(e.currentTarget),msg=$('#loginMessage'),btn=$('#loginButton');
    if(!RO.client){setMessage(msg,'Supabase belum dikonfigurasi. Periksa assets/js/config.js.','error');return;}
    btn.disabled=true;btn.textContent='Memeriksa akun…';
    try{
      const {data,error}=await RO.client.auth.signInWithPassword({email:f.get('email'),password:f.get('password')});
      if(error)throw error;
      state.user=data.user;
      await ensureRole();
      loginScreen.hidden=true;app.hidden=false;
      await audit('login','session',null,{});
      showView('overview');
    }catch(err){setMessage(msg,err.message,'error');}
    finally{btn.disabled=false;btn.textContent='Masuk ke dashboard →';}
  });
  $('#logoutButton').addEventListener('click',async()=>{
    await audit('logout','session');
    await RO.client.auth.signOut();
    location.reload();
  });

  async function loadOverview(){
    try{
      const editorial=['super_admin','editor','reporter'].includes(state.profile.role);
      const [a,staff]=await Promise.all([
        RO.client.from('articles').select('id,status,title,created_at',{count:'exact'}),
        RO.client.from('ai_employees').select('code,name,is_active').order('sort_order')
      ]);
      if(a.error)throw a.error;
      if(staff.error)throw staff.error;
      let sr=[],aiCount=0;
      if(editorial){
        const [s,ai]=await Promise.all([
          RO.client.from('submissions').select('id,status,title,created_at').order('created_at',{ascending:false}).limit(200),
          RO.client.from('ai_runs').select('id',{count:'exact',head:true}).gte('created_at',jakartaDayStartIso())
        ]);
        if(s.error)throw s.error;if(ai.error)throw ai.error;
        sr=s.data||[];aiCount=ai.count||0;
      }
      const ar=a.data||[];
      $('#statPublished').textContent=ar.filter(x=>x.status==='published').length;
      $('#statReview').textContent=ar.filter(x=>['review','draft','approved'].includes(x.status)).length;
      $('#statSubmissions').textContent=editorial?sr.filter(x=>!['rejected','published'].includes(x.status)).length:'—';
      $('#statAiToday').textContent=editorial?aiCount:'—';
      $('#submissionBadge').textContent=editorial?sr.filter(x=>x.status==='received').length:0;
      $('#overviewQueue').innerHTML=sr.filter(x=>x.status!=='published'&&x.status!=='rejected').slice(0,5).map(x=>`<div class="queue-item"><i class="queue-dot"></i><div><b>${RO.esc(x.title)}</b><small>${date(x.created_at)}</small></div>${pill(x.status)}</div>`).join('')||'<div class="empty-state">Tidak ada kiriman yang menunggu.</div>';
      $('#overviewAi').innerHTML=(staff.data||[]).map(x=>`<div class="mini-ai-item"><span class="mini-ai-icon">✳</span><div><b>${RO.esc(x.name)}</b><small>${RO.esc(x.code)}</small></div><span class="${x.is_active?'staff-on':'staff-off'}">${x.is_active?'AKTIF':'NONAKTIF'}</span></div>`).join('');
    }catch(e){reportError(e);}
  }

  async function loadArticles(){
    const host=$('#articleTable');host.textContent='Memuat artikel…';
    try{
      let q=RO.client.from('articles').select('id,title,category,status,author_name,created_at,published_at').order('created_at',{ascending:false}).limit(100);
      const sf=$('#articleStatusFilter').value;if(sf)q=q.eq('status',sf);
      const {data,error}=await q;if(error)throw error;
      state.articles=data||[];renderArticles();
    }catch(e){host.textContent=e.message;reportError(e);}
  }
  function renderArticles(){
    const q=$('#articleSearch').value.toLowerCase();
    const rows=state.articles.filter(a=>String(a.title||'').toLowerCase().includes(q));
    const isSuperAdmin=state.profile?.role==='super_admin';
    $('#articleTable').innerHTML=`<table class="data-table"><thead><tr><th>Judul</th><th>Kategori</th><th>Status</th><th>Dibuat</th><th>Tindakan</th></tr></thead><tbody>${rows.map(a=>{
      const id=RO.esc(a.id);
      return `<tr><td><strong>${RO.esc(a.title)}</strong><br><small>${RO.esc(a.author_name||'Redaksi')}</small></td><td>${RO.esc(a.category||'-')}</td><td>${pill(a.status)}</td><td>${date(a.created_at)}</td><td><div class="table-actions">
        <button type="button" class="tiny-button" data-edit-article="${id}">Edit</button>
        ${a.status==='draft'?`<button type="button" class="tiny-button primary" data-submit-review="${id}">Ajukan review</button>`:''}
        ${a.status==='review'?`<button type="button" class="tiny-button primary" data-approve-article="${id}">Setujui</button><button type="button" class="tiny-button" data-return-draft="${id}">Kembalikan ke Draft</button>`:''}
        ${a.status==='approved'?`<button type="button" class="tiny-button primary" data-publish-article="${id}">Terbitkan</button><button type="button" class="tiny-button" data-return-draft="${id}">Kembalikan ke Draft</button>`:''}
        ${a.status==='published'?`<button type="button" class="tiny-button primary" data-unpublish-article="${id}">Tarik Publikasi</button>`:''}
        ${isSuperAdmin?`<button type="button" class="tiny-button" data-delete-article="${id}">Hapus</button>`:''}
      </div></td></tr>`;
    }).join('')||'<tr><td colspan="5">Belum ada artikel.</td></tr>'}</tbody></table>`;
    $$('[data-edit-article]').forEach(b=>b.addEventListener('click',()=>editArticle(b.dataset.editArticle)));
    $$('[data-submit-review]').forEach(b=>b.addEventListener('click',()=>setArticleStatus(b.dataset.submitReview,'review')));
    $$('[data-approve-article]').forEach(b=>b.addEventListener('click',()=>setArticleStatus(b.dataset.approveArticle,'approved')));
    $$('[data-publish-article]').forEach(b=>b.addEventListener('click',()=>setArticleStatus(b.dataset.publishArticle,'published')));
    $$('[data-return-draft]').forEach(b=>b.addEventListener('click',()=>setArticleStatus(b.dataset.returnDraft,'draft')));
    $$('[data-unpublish-article]').forEach(b=>b.addEventListener('click',()=>setArticleStatus(b.dataset.unpublishArticle,'draft')));
    $$('[data-delete-article]').forEach(b=>b.addEventListener('click',()=>deleteArticle(b.dataset.deleteArticle)));
  }
  $('#articleSearch').addEventListener('input',renderArticles);
  $('#articleStatusFilter').addEventListener('change',loadArticles);
  $('#refreshArticles').addEventListener('click',loadArticles);

  const articleModal=$('#articleEditor'),articleForm=$('#articleForm');
  $('#newArticleButton').addEventListener('click',()=>{
    articleForm.reset();articleForm.elements.id.value='';articleForm.dataset.originalStatus='draft';
    $('#articleFormTitle').textContent='Buat artikel';articleModal.hidden=false;
  });
  async function editArticle(id){
    const {data,error}=await RO.client.from('articles').select('*').eq('id',id).single();
    if(error){reportError(error);return;}
    articleForm.reset();articleForm.dataset.originalStatus=data.status||'draft';
    for(const k of ['id','title','category','author_name','excerpt','cover_image','location','body'])if(articleForm.elements[k])articleForm.elements[k].value=data[k]||'';
    articleForm.elements.source_urls.value=(data.source_urls||[]).join('\n');
    $('#articleFormTitle').textContent='Edit artikel';articleModal.hidden=false;
  }
  $$('[data-close-modal]').forEach(b=>b.addEventListener('click',()=>b.closest('.modal').hidden=true));
  articleForm.addEventListener('submit',async e=>{
    e.preventDefault();
    const f=new FormData(articleForm),id=f.get('id');
    const payload={title:f.get('title').trim(),slug:RO.slugify(f.get('title'))+'-'+Date.now().toString().slice(-6),category:f.get('category'),author_name:f.get('author_name')||'Redaksi RUANG OPINI',excerpt:f.get('excerpt'),cover_image:f.get('cover_image')||null,location:f.get('location')||null,body:f.get('body'),source_urls:String(f.get('source_urls')||'').split(/\n/).map(x=>x.trim()).filter(x=>/^https:\/\//i.test(x)),status:id?(articleForm.dataset.originalStatus||'draft'):'draft'};
    try{
      let result;
      if(id){delete payload.slug;result=await RO.client.from('articles').update(payload).eq('id',id);}
      else result=await RO.client.from('articles').insert(payload);
      if(result.error)throw result.error;
      await audit(id?'article_updated':'article_created','article',id||null,{title:payload.title});
      articleModal.hidden=true;alertMsg('Artikel tersimpan.');loadArticles();
    }catch(err){setMessage($('#articleFormMessage'),err.message,'error');}
  });
  async function deleteArticle(id){
    if(state.profile?.role!=='super_admin')return reportError(new Error('Hanya Super Admin yang dapat menghapus artikel.'));
    const row=state.articles.find(x=>String(x.id)===String(id));
    if(!row)return reportError(new Error('Artikel tidak ditemukan. Muat ulang daftar.'));
    if(!confirm(`HAPUS ARTIKEL SECARA PERMANEN?\n\nJudul: ${row.title}\nStatus: ${row.status}\n\nTindakan ini tidak dapat dibatalkan.`))return;
    const {error}=await RO.client.from('articles').delete().eq('id',id);
    if(error)return reportError(error);
    await audit('article_deleted','article',id,{title:row.title,status:row.status});
    alertMsg('Artikel berhasil dihapus.');
    await loadArticles();
  }

  function isInternalAiReport(article){
    const text=[article?.title,article?.excerpt,article?.body].filter(Boolean).join('\n').toLowerCase();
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
    if(!row)return reportError(new Error('Artikel tidak ditemukan. Muat ulang daftar.'));
    if(status==='published'&&isInternalAiReport(row)){
      return reportError(new Error('Publikasi diblokir: artikel ini masih berupa laporan riset internal atau memuat catatan editor. Ubah menjadi naskah berita yang sudah diverifikasi, hapus catatan internal, simpan, lalu ajukan kembali untuk persetujuan.'));
    }
    if(status==='published'&&!confirm('Terbitkan artikel ini ke website publik?'))return;
    const payload={status};if(status==='published')payload.published_at=new Date().toISOString();else if(status==='draft')payload.published_at=null;
    const {error}=await RO.client.from('articles').update(payload).eq('id',id);
    if(error){reportError(error);return;}
    await audit('article_status_changed','article',id,{status,title:row?.title});
    alertMsg(status==='published'?'Artikel berhasil diterbitkan.':status==='approved'?'Artikel disetujui dan siap diterbitkan.':status==='draft'?'Artikel dikembalikan menjadi Draft dan ditarik dari publikasi.':'Artikel diajukan ke antrean review.');
    loadArticles();
  }

  async function loadSubmissions(){
    const host=$('#submissionTable');host.textContent='Memuat kiriman…';
    try{
      const {data,error}=await RO.client.from('submissions').select('*').order('created_at',{ascending:false}).limit(150);
      if(error)throw error;state.submissions=data||[];
      host.innerHTML=`<table class="data-table"><thead><tr><th>Informasi</th><th>Pengirim</th><th>Kategori</th><th>Tanggal</th><th>Status</th><th>Ubah status</th></tr></thead><tbody>${state.submissions.map(x=>`<tr><td><strong>${RO.esc(x.title)}</strong><br><small>${RO.esc(x.location||'Lokasi tidak dicantumkan')}</small><details><summary>Lihat kronologi</summary><p>${RO.esc(x.content)}</p>${x.source_url?`<a href="${RO.esc(x.source_url)}" target="_blank" rel="noopener">Buka sumber</a>`:''}</details></td><td>${RO.esc(x.sender_name)}<br><small>${RO.esc(x.contact)}</small></td><td>${RO.esc(x.category)}</td><td>${date(x.created_at)}</td><td>${pill(x.status)}</td><td><select class="status-select" data-sub-status="${x.id}"><option value="received">Diterima</option><option value="reviewed">Ditelaah</option><option value="verification">Verifikasi</option><option value="editing">Penyuntingan</option><option value="approved">Disetujui</option><option value="rejected">Ditolak</option><option value="published">Terbit</option></select></td></tr>`).join('')||'<tr><td colspan="6">Belum ada kiriman.</td></tr>'}</tbody></table>`;
      $$('[data-sub-status]').forEach(sel=>{
        sel.value=state.submissions.find(x=>x.id===sel.dataset.subStatus)?.status||'received';
        sel.addEventListener('change',()=>updateSubmission(sel.dataset.subStatus,sel.value));
      });
    }catch(e){host.textContent=e.message;reportError(e);}
  }
  async function updateSubmission(id,status){
    const {error}=await RO.client.from('submissions').update({status}).eq('id',id);
    if(error){reportError(error);return;}
    await audit('submission_status_changed','submission',id,{status});
    alertMsg('Status kiriman diperbarui.');loadSubmissions();
  }
  $('#refreshSubmissions').addEventListener('click',loadSubmissions);

  // KARYAWAN AI
  function extractAiSection(text, heading, nextHeadings=[]){
    const lines=String(text||'').split(/\r?\n/);
    const start=lines.findIndex(line=>new RegExp('^\\s*(?:\\d+[.)]\\s*)?'+heading+'\\s*:?\\s*$','i').test(line.trim()));
    if(start<0)return '';
    let end=lines.length;
    for(let i=start+1;i<lines.length;i++){
      if(nextHeadings.some(h=>new RegExp('^\\s*(?:\\d+[.)]\\s*)?'+h+'\\s*:?\\s*$','i').test(lines[i].trim()))){end=i;break;}
    }
    return lines.slice(start+1,end).join('\n').trim();
  }
  function parseAiDraft(run){
    const raw=String(run.result_summary||'');
    if(!/^\s*STATUS:\s*BAHAN BERITA SIAP DIEDIT\b/i.test(raw))return null;
    const titleBlock=extractAiSection(raw,'Rekomendasi judul',['Inti informasi','Fakta yang terverifikasi','Informasi yang belum terverifikasi','Draf berita']);
    const excerpt=extractAiSection(raw,'Inti informasi',['Fakta yang terverifikasi','Informasi yang belum terverifikasi','Draf berita']);
    const body=extractAiSection(raw,'Draf berita',['Daftar sumber','Catatan khusus untuk editor']);
    const title=titleBlock.split(/\r?\n/).map(x=>x.replace(/^\s*(?:[-*•]|\d+[.)])\s*/,'').trim()).find(Boolean)||'';
    if(!title||!body||/^tidak dibuat/i.test(body))return null;
    return {title:title.slice(0,240),excerpt:excerpt.replace(/^[-*•]\s*/gm,'').trim(),body};
  }
  if(!document.getElementById('aiRunsResponsiveStyle')){
    const style=document.createElement('style');
    style.id='aiRunsResponsiveStyle';
    style.textContent='.ai-runs-table-wrap{width:100%;overflow-x:auto;-webkit-overflow-scrolling:touch}.ai-run-actions{display:flex;flex-wrap:wrap;gap:6px;min-width:150px}.ai-run-actions .tiny-button{white-space:nowrap}';
    document.head.appendChild(style);
  }
  function renderAiRuns(rows){
    const canManage=state.profile?.role==='super_admin'||state.profile?.role==='editor';
    const isSuperAdmin=state.profile?.role==='super_admin';
    const normalizedStatus=value=>String(value||'').trim().toLowerCase();
    $('#aiRunTable').innerHTML=`${isSuperAdmin&&rows.length?`<div class="table-actions" style="margin-bottom:12px"><button class="tiny-button" id="deleteAllAiRuns">Hapus semua riwayat yang tampil (${rows.length})</button></div>`:''}<div class="ai-runs-table-wrap"><table class="data-table"><thead><tr><th>Karyawan</th><th>Topik dan hasil</th><th>Status</th><th>Waktu</th><th>Tindakan</th></tr></thead><tbody>${rows.map(r=>{
      const summary=String(r.result_summary||'');
      const short=summary.length>260?summary.slice(0,260)+'…':summary;
      const isReview=normalizedStatus(r.status)==='review';
      const canPrepare=isReview&&canManage;
      return `<tr><td>${RO.esc(r.staff_code||'-')}</td><td><strong>${RO.esc(r.topic||'Tanpa topik')}</strong>${summary?`<details><summary>Lihat hasil draf</summary><div class="ai-result-preview">${RO.esc(summary)}</div></details><small>${RO.esc(short)}</small>`:''}${r.error_message?`<small class="form-message error">${RO.esc(r.error_message)}</small>`:''}</td><td>${pill(r.status)}</td><td>${date(r.created_at)}</td><td><div class="table-actions ai-run-actions">${canPrepare?`<button type="button" class="tiny-button primary" data-ai-to-article="${RO.esc(r.id)}">Siapkan artikel</button>`:''}${isSuperAdmin?`<button type="button" class="tiny-button" data-delete-ai-run="${RO.esc(r.id)}">Hapus</button>`:''}</div></td></tr>`;
    }).join('')||'<tr><td colspan="5">Belum ada aktivitas AI.</td></tr>'}</tbody></table></div>`;
    $('#deleteAllAiRuns')?.addEventListener('click',deleteAllAiRuns);
    $$('[data-delete-ai-run]').forEach(b=>b.addEventListener('click',()=>deleteAiRun(b.dataset.deleteAiRun)));
    const aiHost=$('#aiRunTable');
    if(aiHost&&!aiHost.dataset.prepareArticleBound){
      aiHost.dataset.prepareArticleBound='1';
      aiHost.addEventListener('click',event=>{
        const button=event.target.closest('[data-ai-to-article]');
        if(!button)return;
        event.preventDefault();
        event.stopPropagation();
        prepareArticleFromAi(button.getAttribute('data-ai-to-article'));
      });
    }
  }
  async function deleteAiRun(id){
    if(state.profile?.role!=='super_admin')return reportError(new Error('Hanya Super Admin yang dapat menghapus riwayat AI.'));
    const run=state.aiRuns.find(r=>String(r.id)===String(id));
    if(!run)return alertMsg('Riwayat tidak ditemukan. Muat ulang daftar.');
    if(!confirm(`Hapus riwayat AI ini?\nStatus: ${run.status}\nTopik: ${run.topic}\n\nTindakan ini tidak dapat dibatalkan.`))return;
    const {error}=await RO.client.from('ai_runs').delete().eq('id',id);
    if(error)return reportError(error);
    await audit('ai_run_deleted','ai_run',id,{status:run.status});alertMsg('Riwayat AI berhasil dihapus.');await loadAI();
  }
  async function deleteAllAiRuns(){
    if(state.profile?.role!=='super_admin')return reportError(new Error('Hanya Super Admin yang dapat menghapus riwayat AI.'));
    const ids=state.aiRuns.map(r=>r.id);
    if(!ids.length)return alertMsg('Tidak ada riwayat AI yang tampil.');
    if(!confirm(`Hapus ${ids.length} riwayat AI yang sedang tampil, termasuk status review dan berhasil?\n\nArtikel yang sudah tersimpan di tabel articles tidak ikut dihapus. Tindakan ini tidak dapat dibatalkan.`))return;
    const {error}=await RO.client.from('ai_runs').delete().in('id',ids);
    if(error)return reportError(error);
    await audit('ai_runs_deleted','ai_run',null,{count:ids.length});alertMsg(`${ids.length} riwayat AI berhasil dihapus.`);await loadAI();
  }
  async function prepareArticleFromAi(id){
    try{
      const run=state.aiRuns.find(x=>String(x.id)===String(id));
      if(!run)throw new Error('Riwayat AI tidak ditemukan. Tekan Perbarui pada Aktivitas tim AI lalu coba lagi.');
      if(String(run.status||'').trim().toLowerCase()!=='review')throw new Error('Hanya hasil AI berstatus Review yang dapat disiapkan menjadi artikel.');
      if(!articleForm||!articleModal)throw new Error('Formulir artikel tidak ditemukan. Pastikan elemen #articleForm dan #articleEditor tersedia pada halaman admin.');
      const raw=String(run.result_summary||'').trim();
      if(!raw)throw new Error('Hasil AI kosong. Tidak ada isi yang dapat dipindahkan.');
      const parsed=parseAiDraft(run);
      const fallbackTitle=String(run.topic||'Draf berita dari AI').replace(/\s+/g,' ').trim().slice(0,240);
      const title=parsed?.title||fallbackTitle;
      const excerpt=parsed?.excerpt||'Draf hasil kerja Karyawan AI. Periksa fakta, kelengkapan informasi, dan sumber sebelum diterbitkan.';
      const body=parsed?.body||raw;

      articleForm.reset();
      const idField=articleForm.elements.namedItem('id');
      if(idField)idField.value='';
      articleForm.dataset.originalStatus='draft';
      const setField=(name,value)=>{
        const field=articleForm.elements.namedItem(name);
        if(field)field.value=value??'';
      };
      setField('title',title);
      setField('category','Pendidikan');
      setField('author_name','Redaksi RUANG OPINI');
      setField('excerpt',excerpt);
      setField('body',body);
      setField('source_urls',Array.isArray(run.source_urls)?run.source_urls.join('\n'):String(run.source_urls||''));

      const heading=$('#articleFormTitle');
      if(heading)heading.textContent='Periksa draf dari AI';
      articleModal.hidden=false;
      articleModal.removeAttribute('hidden');
      articleModal.style.display='';
      const msg=$('#articleFormMessage');
      if(msg)setMessage(msg,'Hasil AI sudah dipindahkan ke formulir sebagai Draft. Periksa fakta dan sumber, lalu simpan. Artikel belum tampil ke publik.','success');
      articleModal.scrollIntoView({behavior:'smooth',block:'start'});
      const titleInput=articleForm.elements.namedItem('title');
      if(titleInput)titleInput.focus({preventScroll:true});
    }catch(error){
      reportError(error);
      const msg=$('#aiTaskMessage');
      if(msg)setMessage(msg,error.message||'Gagal menyiapkan artikel dari hasil AI.','error');
    }
  }
  function updateAiQuotaUi(){
    const count=state.aiTodayCount;
    const max=Math.max(1,Math.min(5,Number(state.aiDailyMax)||5));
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
      btn.title=count>=max?'Batas harian pada pengaturan dashboard telah tercapai.':' ';
    }
    const msg=$('#aiTaskMessage');
    if(count>=max)setMessage(msg,`Batas harian dashboard tercapai (${count}/${max}). Permintaan berikutnya akan ditolak oleh server hingga hari berikutnya.`,'error');
  }
  async function loadAI(){
    try{
      const [staff,runs,countResult,settings,counterResult]=await Promise.all([
        RO.client.from('ai_employees').select('*').order('sort_order'),
        RO.client.from('ai_runs').select('id,staff_code,topic,status,created_at,result_summary,error_message,source_urls').order('created_at',{ascending:false}).limit(25),
        RO.client.from('ai_runs').select('id',{count:'exact',head:true}).gte('created_at',jakartaDayStartIso()),
        RO.client.from('site_settings').select('ai_daily_target,ai_daily_max').eq('id',1).maybeSingle(),
        RO.client.from('ai_daily_counters').select('reserved_count').eq('day_key',jakartaDateKey()).maybeSingle()
      ]);
      if(staff.error)throw staff.error;
      if(runs.error)throw runs.error;
      if(countResult.error)throw countResult.error;
      state.staff=staff.data||[];
      state.aiRuns=runs.data||[];
      state.aiTodayCount=counterResult.error?(countResult.count||0):Number(counterResult.data?.reserved_count||0);
      state.aiDailyMax=Math.max(1,Math.min(5,Number(settings.data?.ai_daily_max)||5));

      $('#aiStaffGrid').innerHTML=state.staff.map(s=>`<article class="ai-staff-card"><div class="ai-icon">✳</div><h3>${RO.esc(s.name)}</h3><p>${RO.esc(s.description)}</p><small>${RO.esc(s.specialty)}</small><div class="staff-status"><span class="${s.is_active?'staff-on':'staff-off'}">${s.is_active?'● AKTIF':'○ NONAKTIF'}</span>${state.profile?.role==='super_admin'?`<button class="tiny-button" data-toggle-staff="${RO.esc(s.code)}" data-next="${!s.is_active}">${s.is_active?'Nonaktifkan':'Aktifkan'}</button>`:''}</div></article>`).join('')||'<div class="empty-state">Belum ada karyawan AI.</div>';
      $('#aiStaffSelect').innerHTML=state.staff.filter(s=>s.is_active).map(s=>`<option value="${RO.esc(s.code)}">${RO.esc(s.name)}</option>`).join('');
      $$('[data-toggle-staff]').forEach(b=>b.addEventListener('click',()=>toggleStaff(b.dataset.toggleStaff,b.dataset.next==='true')));
      renderAiRuns(state.aiRuns);
      updateAiQuotaUi();
    }catch(e){reportError(e);}
  }
  async function toggleStaff(code,active){
    if(state.profile?.role!=='super_admin'){reportError(new Error('Hanya Super Admin yang dapat mengubah status karyawan AI.'));return;}
    const {error}=await RO.client.from('ai_employees').update({is_active:active}).eq('code',code);
    if(error){reportError(error);return;}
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
      }catch(_){/* respons mungkin sudah dibaca SDK */}
      throw new Error(detail);
    }
    return data;
  }

  $('#aiTaskForm').addEventListener('submit',async e=>{
    e.preventDefault();
    const f=new FormData(e.currentTarget),msg=$('#aiTaskMessage'),btn=$('#runAiButton');
    if(state.profile?.role!=='super_admin'){
      setMessage(msg,'Hanya Super Admin yang dapat menjalankan tugas melalui Edge Function ai-worker.','error');return;
    }
    if(state.aiTodayCount>=state.aiDailyMax){
      setMessage(msg,`Batas harian pada dashboard telah tercapai (${state.aiTodayCount}/${state.aiDailyMax}).`,'error');return;
    }
    const staffCode=String(f.get('staff_code')||'').trim();
    const topic=String(f.get('topic')||'').trim();
    const urls=String(f.get('source_urls')||'').split(/\n/).map(x=>x.trim()).filter(Boolean);
    if(!staffCode||!topic){setMessage(msg,'Pilih karyawan AI dan isi topik terlebih dahulu.','error');return;}
    if(urls.length>10){setMessage(msg,'Maksimal 10 URL sumber.','error');return;}
    for(const url of urls){
      try{const parsed=new URL(url);if(parsed.protocol!=='https:'||parsed.hostname==='localhost'||parsed.hostname.endsWith('.local'))throw new Error();}
      catch(_){setMessage(msg,`URL sumber tidak valid: ${url}. Gunakan URL HTTPS publik.`,'error');return;}
    }
    btn.disabled=true;btn.textContent='AI sedang bekerja…';
    setMessage(msg,'Memeriksa sesi dan mengirim tugas ke server AI…');
    try{
      const {data:sessionData,error:sessionError}=await RO.client.auth.getSession();
      if(sessionError)throw sessionError;
      const accessToken=sessionData.session?.access_token;
      if(!accessToken)throw new Error('Sesi login tidak ditemukan. Silakan login kembali.');

      const data=await invokeAiWorker({staff_code:staffCode,topic,source_urls:urls},accessToken);
      if(!data||data.success!==true){throw new Error(data?.error||'AI gagal menghasilkan draf.');}

      setMessage(msg,`${data.message||'Draf AI berhasil dibuat.'} Status: ${data.status||'review'}. Hasil tersimpan di riwayat untuk pemeriksaan editor.`,'success');
      await audit('ai_task_requested','ai_run',data.run_id||null,{staff_code:staffCode,topic,status:data.status||'review'});
      e.currentTarget.elements.topic.value='';
      e.currentTarget.elements.source_urls.value='';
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

  async function loadAds(){
    const host=$('#adTable');
    try{
      const {data,error}=await RO.client.from('ads').select('*').order('created_at',{ascending:false});
      if(error)throw error;state.ads=data||[];
      host.innerHTML=`<table class="data-table"><thead><tr><th>Promosi</th><th>Pengiklan</th><th>Penempatan</th><th>Periode</th><th>Pembayaran</th><th>Status</th></tr></thead><tbody>${state.ads.map(a=>`<tr><td><strong>${RO.esc(a.title)}</strong></td><td>${RO.esc(a.advertiser_name)}</td><td>${RO.esc(a.placement)}</td><td>${date(a.starts_at)} – ${date(a.ends_at)}</td><td><select class="status-select" data-ad-payment="${a.id}"><option value="pending">Menunggu</option><option value="paid">Lunas</option><option value="refunded">Dikembalikan</option></select></td><td><select class="status-select" data-ad-status="${a.id}"><option value="pending">Menunggu</option><option value="active">Aktif</option><option value="paused">Jeda</option><option value="expired">Berakhir</option><option value="rejected">Ditolak</option></select></td></tr>`).join('')||'<tr><td colspan="6">Belum ada iklan terdaftar.</td></tr>'}</tbody></table>`;
      $$('[data-ad-payment]').forEach(sel=>{sel.value=state.ads.find(x=>x.id===sel.dataset.adPayment)?.payment_status||'pending';sel.addEventListener('change',()=>updateAd(sel.dataset.adPayment,{payment_status:sel.value}));});
      $$('[data-ad-status]').forEach(sel=>{sel.value=state.ads.find(x=>x.id===sel.dataset.adStatus)?.status||'pending';sel.addEventListener('change',()=>updateAd(sel.dataset.adStatus,{status:sel.value}));});
    }catch(e){host.textContent=e.message;reportError(e);}
  }
  async function updateAd(id,patch){
    const current=state.ads.find(x=>x.id===id);
    const nextPayment=patch.payment_status||current?.payment_status;
    const nextStatus=patch.status||current?.status;
    if(nextStatus==='active'&&nextPayment!=='paid'){alertMsg('Iklan hanya dapat diaktifkan setelah pembayaran berstatus lunas.','error');loadAds();return;}
    const {error}=await RO.client.from('ads').update(patch).eq('id',id);
    if(error){reportError(error);return;}
    await audit('ad_updated','ad',id,patch);alertMsg('Status iklan diperbarui.');loadAds();
  }
  $('#newAdButton').addEventListener('click',()=>$('#adEditor').hidden=false);
  $('#adForm').addEventListener('submit',async e=>{
    e.preventDefault();const v=Object.fromEntries(new FormData(e.currentTarget).entries());
    try{
      const {error}=await RO.client.from('ads').insert({...v,starts_at:new Date(v.starts_at+'T00:00:00+07:00').toISOString(),ends_at:new Date(v.ends_at+'T23:59:59+07:00').toISOString(),status:'pending'});
      if(error)throw error;$('#adEditor').hidden=true;e.currentTarget.reset();alertMsg('Iklan disimpan. Iklan hanya dapat tayang setelah status dan pembayaran disetujui.');loadAds();
    }catch(err){setMessage($('#adMessage'),err.message,'error');}
  });

  async function loadPages(){
    const [p,m]=await Promise.all([RO.client.from('site_pages').select('*').order('title'),RO.client.from('nav_items').select('*').order('sort_order')]);
    if(p.error||m.error){reportError(p.error||m.error);return;}
    $('#pageTable').innerHTML=(p.data||[]).map(x=>`<div class="queue-item"><div><b>${RO.esc(x.title)}</b><small>/${RO.esc(x.slug)} · ${RO.esc(x.status)}</small></div><div class="table-actions"><button class="tiny-button" data-page-edit="${x.id}">Edit</button><button class="tiny-button primary" data-page-status="${x.id}" data-next="${x.status==='published'?'draft':'published'}">${x.status==='published'?'Jadikan draft':'Terbitkan'}</button></div></div>`).join('')||'<p class="helper-note">Belum ada halaman dinamis.</p>';
    $('#menuTable').innerHTML=(m.data||[]).map(x=>`<div class="queue-item"><div><b>${RO.esc(x.label)}</b><small>${RO.esc(x.href)}</small></div><button class="tiny-button" data-menu-toggle="${x.id}" data-next="${!x.is_enabled}">${x.is_enabled?'Nonaktifkan':'Aktifkan'}</button></div>`).join('')||'<p class="helper-note">Belum ada item menu.</p>';
    $$('[data-page-status]').forEach(b=>b.addEventListener('click',async()=>{
      const {error}=await RO.client.from('site_pages').update({status:b.dataset.next}).eq('id',b.dataset.pageStatus);
      if(error)reportError(error);else{await audit('page_status_changed','page',b.dataset.pageStatus,{status:b.dataset.next});loadPages();}
    }));
    $$('[data-page-edit]').forEach(b=>b.addEventListener('click',async()=>{
      const row=p.data.find(x=>x.id===b.dataset.pageEdit);if(!row)return;
      const title=prompt('Judul halaman:',row.title);if(title===null)return;
      const body=prompt('Isi halaman (teks biasa):',row.body||'');if(body===null)return;
      const {error}=await RO.client.from('site_pages').update({title,body}).eq('id',row.id);
      if(error)reportError(error);else{alertMsg('Halaman diperbarui.');loadPages();}
    }));
    $$('[data-menu-toggle]').forEach(b=>b.addEventListener('click',async()=>{
      const {error}=await RO.client.from('nav_items').update({is_enabled:b.dataset.next==='true'}).eq('id',b.dataset.menuToggle);
      if(error)reportError(error);else{alertMsg('Status menu diperbarui.');loadPages();}
    }));
  }
  $('#refreshPages').addEventListener('click',loadPages);
  $('#newPageButton').addEventListener('click',async()=>{
    const title=prompt('Judul halaman baru:');if(!title)return;
    const body=prompt('Isi halaman (teks biasa):','Tulis konten halaman di sini.');if(body===null)return;
    const slug=RO.slugify(title);const {error}=await RO.client.from('site_pages').insert({title,slug,body,status:'draft'});
    if(error)reportError(error);else{alertMsg('Halaman dibuat sebagai draft.');loadPages();}
  });
  $('#newMenuButton').addEventListener('click',async()=>{
    const label=prompt('Nama menu:');if(!label)return;
    const href=prompt('Alamat tujuan (contoh: berita.html):');if(!href)return;
    const {error}=await RO.client.from('nav_items').insert({label,href,sort_order:100,is_enabled:true});
    if(error)reportError(error);else{alertMsg('Item menu ditambahkan ke database.');loadPages();}
  });

  async function loadSettings(){
    const {data,error}=await RO.client.from('site_settings').select('*').eq('id',1).single();
    if(error){reportError(error);return;}
    const f=$('#settingsForm');
    for(const k of ['site_name','tagline','editorial_email','site_description','ai_daily_target','ai_daily_max'])if(f.elements[k])f.elements[k].value=data[k]??'';
  }
  $('#settingsForm').addEventListener('submit',async e=>{
    e.preventDefault();
    const f=new FormData(e.currentTarget),target=Math.max(1,Math.min(5,Number(f.get('ai_daily_target')))),max=Math.max(target,Math.min(5,Number(f.get('ai_daily_max'))));
    const payload={site_name:f.get('site_name'),tagline:f.get('tagline'),editorial_email:f.get('editorial_email'),site_description:f.get('site_description'),ai_daily_target:target,ai_daily_max:max};
    const {error}=await RO.client.from('site_settings').update(payload).eq('id',1);
    const msg=$('#settingsMessage');
    if(error)setMessage(msg,error.message,'error');
    else{setMessage(msg,'Pengaturan berhasil disimpan.','success');await audit('site_settings_updated','site_settings','1',payload);}
  });

  async function loadAudit(){
    const host=$('#auditTable');
    const {data,error}=await RO.client.from('audit_logs').select('action,entity_type,entity_id,details,created_at,actor_id').order('created_at',{ascending:false}).limit(100);
    if(error){host.textContent=error.message;return;}
    host.innerHTML=`<table class="data-table"><thead><tr><th>Waktu</th><th>Pengguna</th><th>Aksi</th><th>Objek</th><th>Detail</th></tr></thead><tbody>${(data||[]).map(x=>`<tr><td>${date(x.created_at)}</td><td>${RO.esc(x.actor_id)}</td><td>${RO.esc(x.action)}</td><td>${RO.esc(x.entity_type||'')} ${RO.esc(x.entity_id||'')}</td><td>${RO.esc(JSON.stringify(x.details||{}))}</td></tr>`).join('')||'<tr><td colspan="5">Belum ada aktivitas.</td></tr>'}</tbody></table>`;
  }
  $('#refreshAudit').addEventListener('click',loadAudit);

  const topDate=$('#topDate');
  if(topDate)topDate.textContent=new Intl.DateTimeFormat('id-ID',{dateStyle:'medium',timeZone:'Asia/Jakarta'}).format(new Date());

  async function loadComments(){
    const host=$('#commentTable');
    const {data,error}=await RO.client.from('comments').select('id,article_id,display_name,body,status,created_at,articles(title)').order('created_at',{ascending:false}).limit(100);
    if(error){host.textContent=error.message;reportError(error);return;}
    host.innerHTML=`<table class="data-table"><thead><tr><th>Komentar</th><th>Artikel</th><th>Nama</th><th>Status</th><th>Moderasi</th></tr></thead><tbody>${(data||[]).map(c=>`<tr><td>${RO.esc(c.body)}</td><td>${RO.esc(c.articles?.title||c.article_id)}</td><td>${RO.esc(c.display_name)}<br><small>${date(c.created_at)}</small></td><td>${pill(c.status)}</td><td><select class="status-select" data-comment="${c.id}"><option value="pending">Pending</option><option value="approved">Setujui</option><option value="hidden">Sembunyikan</option><option value="rejected">Tolak</option></select></td></tr>`).join('')||'<tr><td colspan="5">Belum ada komentar.</td></tr>'}</tbody></table>`;
    $$('[data-comment]').forEach(s=>{
      s.value=data.find(x=>x.id===s.dataset.comment)?.status||'pending';
      s.addEventListener('change',async()=>{
        const {error}=await RO.client.from('comments').update({status:s.value}).eq('id',s.dataset.comment);
        if(error)reportError(error);else{await audit('comment_moderated','comment',s.dataset.comment,{status:s.value});alertMsg('Status komentar diperbarui.');loadComments();}
      });
    });
  }
  $('#refreshComments').addEventListener('click',loadComments);

  async function loadMedia(){
    const host=$('#mediaList');
    const {data,error}=await RO.client.storage.from('ruang-opini-media').list('',{limit:60,sortBy:{column:'created_at',order:'desc'}});
    if(error){host.textContent=error.message;return;}
    host.innerHTML=(data||[]).map(f=>{
      const url=RO.client.storage.from('ruang-opini-media').getPublicUrl(f.name).data.publicUrl;
      return `<div class="media-item"><span class="media-thumb">▧</span><div><b>${RO.esc(f.name)}</b><small>${Math.round((f.metadata?.size||0)/1024)} KB</small></div><button class="tiny-button" data-copy-media="${RO.esc(url)}">Salin URL</button></div>`;
    }).join('')||'<p class="helper-note">Belum ada media.</p>';
    $$('[data-copy-media]').forEach(b=>b.addEventListener('click',async()=>{
      try{await navigator.clipboard.writeText(b.dataset.copyMedia);alertMsg('URL media disalin.');}
      catch{alertMsg(b.dataset.copyMedia,'success');}
    }));
  }
  $('#refreshMedia').addEventListener('click',loadMedia);
  $('#mediaForm').addEventListener('submit',async e=>{
    e.preventDefault();
    const file=$('#mediaFile').files[0],msg=$('#mediaMessage'),btn=$('#uploadMediaButton');
    if(!file)return;
    if(file.size>25*1024*1024){setMessage(msg,'Ukuran file maksimal 25 MB.','error');return;}
    const allowed=['image/jpeg','image/png','image/webp','video/mp4','application/pdf'];
    if(!allowed.includes(file.type)){setMessage(msg,'Jenis file tidak didukung.','error');return;}
    btn.disabled=true;btn.textContent='Mengunggah…';
    try{
      const safeName=file.name.toLowerCase().replace(/[^a-z0-9._-]/g,'-');
      const path=`${new Date().toISOString().slice(0,7)}/${crypto.randomUUID()}-${safeName}`;
      const {error}=await RO.client.storage.from('ruang-opini-media').upload(path,file,{upsert:false,contentType:file.type});
      if(error)throw error;
      setMessage(msg,'Media berhasil diunggah. Salin URL melalui daftar file.','success');
      await audit('media_uploaded','storage',path,{mime_type:file.type,size:file.size});
      e.currentTarget.reset();loadMedia();
    }catch(err){setMessage(msg,err.message,'error');}
    finally{btn.disabled=false;btn.textContent='Unggah media →';}
  });

  async function loadTaxonomy(){
    const [cats,sources]=await Promise.all([
      RO.client.from('categories').select('*').order('sort_order'),
      RO.client.from('source_feeds').select('*').order('created_at',{ascending:false})
    ]);
    if(cats.error||sources.error){reportError(cats.error||sources.error);return;}
    $('#categoryTable').innerHTML=(cats.data||[]).map(c=>`<div class="queue-item"><div><b>${RO.esc(c.name)}</b><small>${RO.esc(c.slug)} · ${c.is_active?'Aktif':'Nonaktif'}</small></div><button class="tiny-button" data-cat-toggle="${c.id}" data-next="${!c.is_active}">${c.is_active?'Nonaktifkan':'Aktifkan'}</button></div>`).join('')||'<p class="helper-note">Belum ada kategori.</p>';
    $('#sourceTable').innerHTML=(sources.data||[]).map(s=>`<div class="queue-item"><div><b>${RO.esc(s.name)}</b><small>${RO.esc(s.feed_url)}</small></div><button class="tiny-button" data-source-toggle="${s.id}" data-next="${!s.is_active}">${s.is_active?'Nonaktifkan':'Aktifkan'}</button></div>`).join('')||'<p class="helper-note">Belum ada sumber.</p>';
    $$('[data-cat-toggle]').forEach(b=>b.addEventListener('click',async()=>{
      const {error}=await RO.client.from('categories').update({is_active:b.dataset.next==='true'}).eq('id',b.dataset.catToggle);
      if(error)reportError(error);else loadTaxonomy();
    }));
    $$('[data-source-toggle]').forEach(b=>b.addEventListener('click',async()=>{
      const {error}=await RO.client.from('source_feeds').update({is_active:b.dataset.next==='true'}).eq('id',b.dataset.sourceToggle);
      if(error)reportError(error);else loadTaxonomy();
    }));
  }
  $('#newCategoryButton').addEventListener('click',async()=>{
    const name=prompt('Nama kategori:');if(!name)return;
    const slug=RO.slugify(name);const {error}=await RO.client.from('categories').insert({name,slug,sort_order:50});
    if(error)reportError(error);else{alertMsg('Kategori ditambahkan.');loadTaxonomy();}
  });
  $('#newSourceButton').addEventListener('click',async()=>{
    const name=prompt('Nama sumber:');if(!name)return;
    const feed_url=prompt('URL RSS HTTPS:');if(!feed_url)return;
    if(!/^https:\/\//i.test(feed_url)){alertMsg('URL sumber harus menggunakan HTTPS.','error');return;}
    const {error}=await RO.client.from('source_feeds').insert({name,feed_url,category:'Nasional',is_active:true});
    if(error)reportError(error);else{alertMsg('Sumber ditambahkan. Pemantauan otomatis belum dijalankan.');loadTaxonomy();}
  });

  async function loadUsers(){
    const host=$('#userTable');
    const {data,error}=await RO.client.from('profiles').select('id,full_name,role,is_active,created_at').order('created_at',{ascending:false});
    if(error){host.textContent=error.message;reportError(error);return;}
    host.innerHTML=`<table class="data-table"><thead><tr><th>Nama / UUID</th><th>Peran</th><th>Status</th></tr></thead><tbody>${(data||[]).map(u=>`<tr><td><strong>${RO.esc(u.full_name)}</strong><br><small>${RO.esc(u.id)}</small></td><td>${RO.esc(u.role)}</td><td>${u.is_active?'Aktif':'Nonaktif'}</td></tr>`).join('')||'<tr><td colspan="3">Belum ada profil staf.</td></tr>'}</tbody></table>`;
  }
  $('#refreshUsers').addEventListener('click',loadUsers);
  $('#userProfileForm').addEventListener('submit',async e=>{
    e.preventDefault();
    if(state.profile.role!=='super_admin'){reportError(new Error('Hanya Super Admin yang dapat mengelola profil.'));return;}
    const v=Object.fromEntries(new FormData(e.currentTarget).entries());
    const {error}=await RO.client.from('profiles').upsert({id:v.id,full_name:v.full_name,role:v.role,is_active:v.is_active==='true'});
    const msg=$('#userProfileMessage');
    if(error)setMessage(msg,error.message,'error');
    else{setMessage(msg,'Profil peran berhasil disimpan. Akun Auth harus sudah dibuat sebelumnya.','success');await audit('staff_profile_upserted','profile',v.id,{role:v.role});loadUsers();}
  });

  init();
})();
