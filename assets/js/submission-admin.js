
/* RUANG OPINI — Kiriman Masyarakat
   Preview foto, konversi artikel, dan publikasi langsung.
   Wajib dimuat setelah admin.js.
*/
(()=>{
  'use strict';

  const client=window.RO?.client;
  const host=document.getElementById('submissionTable');

  if(!client||!host)return;

  const roleNode=document.getElementById('adminRole');
  const isSuperAdmin=()=>String(roleNode?.textContent||'')
    .toLowerCase().includes('super admin');

  let submissionRows=[];

  async function loadSubmissionExtras(){
    const {data,error}=await client.from('submissions')
      .select('id,photo_url,article_id')
      .order('created_at',{ascending:false})
      .limit(150);

    if(error){
      console.error('Data foto kiriman:',error.message);
      return;
    }

    submissionRows=data||[];
    addActions();
  }

  function showImage(row,id,url){
    if(!url)return;

    const info=row.cells?.[0];
    if(!info||info.querySelector('[data-sub-photo]'))return;

    const wrap=document.createElement('div');
    wrap.dataset.subPhoto='1';
    wrap.style.cssText='margin-top:12px';

    const img=document.createElement('img');
    img.src=url;
    img.alt='Foto kiriman masyarakat';
    img.loading='lazy';
    img.style.cssText=[
      'display:block',
      'width:100%',
      'max-width:240px',
      'max-height:180px',
      'object-fit:cover',
      'border-radius:9px',
      'border:1px solid #ddd'
    ].join(';');

    img.onerror=()=>{
      img.style.display='none';
      const warning=document.createElement('p');
      warning.textContent='Foto gagal dimuat. Periksa URL dan izin Storage.';
      wrap.appendChild(warning);
    };

    const link=document.createElement('a');
    link.href=url;
    link.target='_blank';
    link.rel='noopener';
    link.textContent='Lihat foto ukuran penuh';
    link.style.cssText='display:inline-block;margin-top:6px;font-size:12px';

    wrap.append(img,link);
    info.appendChild(wrap);
  }

  function addActions(){
    const table=host.querySelector('table');
    const head=table?.querySelector('thead tr');

    if(head&&!head.querySelector('[data-sub-action-head]')){
      const th=document.createElement('th');
      th.dataset.subActionHead='1';
      th.textContent='Tindakan';
      head.appendChild(th);
    }

    host.querySelectorAll('tbody tr').forEach(row=>{
      const select=row.querySelector('[data-sub-status]');
      if(!select)return;

      const id=select.dataset.subStatus;
      const submission=submissionRows.find(
        x=>String(x.id)===String(id)
      );

      if(submission?.photo_url){
        showImage(row,id,submission.photo_url);
      }

      if(row.querySelector('[data-sub-actions]'))return;

      const cell=document.createElement('td');
      cell.dataset.subActions='1';
      cell.style.minWidth='140px';

      const wrap=document.createElement('div');
      wrap.style.cssText='display:flex;flex-wrap:wrap;gap:6px';

      if(select.value==='approved'&&!submission?.article_id){
        const draft=document.createElement('button');
        draft.type='button';
        draft.className='tiny-button';
        draft.textContent='Jadikan Draft';
        draft.dataset.convertSubmission=id;
        wrap.appendChild(draft);
      }

      if(submission?.article_id){
        const note=document.createElement('small');
        note.textContent='Artikel terhubung';
        wrap.appendChild(note);
      }

      if(isSuperAdmin()){
        const del=document.createElement('button');
        del.type='button';
        del.className='tiny-button';
        del.textContent='Hapus';
        del.dataset.deleteSubmission=id;
        wrap.appendChild(del);
      }

      if(wrap.children.length){
        cell.appendChild(wrap);
        row.appendChild(cell);
      }
    });
  }

  async function getSubmission(id){
    const {data,error}=await client.from('submissions')
      .select('*').eq('id',id).single();

    if(error)throw error;
    if(!data)throw new Error('Kiriman tidak ditemukan.');

    return data;
  }

  function makeArticlePayload(s,status){
    const title=String(s.title||'').trim();
    const body=String(s.content||'').trim();

    if(!title||!body){
      throw new Error('Judul atau isi kiriman kosong.');
    }

    const sourceUrls=/^https:\/\//i.test(String(s.source_url||''))
      ?[String(s.source_url).trim()]
      :[];

    const slug=(RO.slugify
      ?RO.slugify(title)
      :title.toLowerCase().replace(/[^a-z0-9]+/g,'-'))
      +'-'+String(s.id).replace(/-/g,'').slice(0,8);

    return {
      title,
      slug,
      category:s.category||'Nasional',
      author_name:'Kontributor RUANG OPINI',
      excerpt:body.slice(0,300),
      body,
      location:s.location||null,
      source_urls:sourceUrls,

      // Foto kiriman menjadi foto sampul berita publik.
      cover_image:s.photo_url||null,

      status,
      published_at:status==='published'
        ?new Date().toISOString()
        :null
    };
  }

  async function convertSubmission(id,button,publish=false){
    if(!isSuperAdmin()){
      throw new Error('Hanya Super Admin yang dapat menerbitkan kiriman.');
    }

    const s=await getSubmission(id);

    if(publish&&!['approved','published'].includes(s.status)){
      throw new Error('Setujui kiriman terlebih dahulu sebelum menerbitkan.');
    }

    const payload=makeArticlePayload(
      s,
      publish?'published':'draft'
    );

    if(s.article_id){
      // Jika artikel sudah pernah dibuat, perbarui artikel tersebut.
      const {error}=await client.from('articles')
        .update(payload)
        .eq('id',s.article_id);

      if(error)throw error;

    }else{
      // Buat artikel baru.
      const {data:article,error}=await client.from('articles')
        .insert(payload)
        .select('id')
        .single();

      if(error)throw error;

      // Hubungkan artikel dengan kiriman masyarakat.
      const {error:updateError}=await client.from('submissions')
        .update({
          article_id:article.id,
          converted_at:new Date().toISOString(),
          status:publish?'published':'approved'
        })
        .eq('id',id)
        .is('article_id',null);

      if(updateError){
        await client.from('articles').delete().eq('id',article.id);
        throw updateError;
      }
    }

    if(s.article_id&&publish){
      const {error}=await client.from('submissions')
        .update({status:'published'})
        .eq('id',id);

      if(error)throw error;
    }

    alert(publish
      ?'BERHASIL! Berita dan foto sampul sudah diterbitkan ke website publik.'
      :'Kiriman berhasil dijadikan Draft. Periksa melalui Manajemen Berita.'
    );

    location.reload();
  }

  async function deleteSubmission(id,button){
    if(!isSuperAdmin()){
      throw new Error('Hanya Super Admin yang dapat menghapus kiriman.');
    }

    const s=await getSubmission(id);

    if(!confirm(
      'Hapus kiriman masyarakat ini secara permanen? '+
      'Artikel yang sudah terhubung tidak ikut dihapus.'
    ))return;

    button.disabled=true;
    button.textContent='Menghapus…';

    const {error}=await client.from('submissions')
      .delete().eq('id',id);

    if(error)throw error;

    // Jangan hapus foto jika sudah digunakan artikel publik.
    if(s.photo_url&&!s.article_id){
      try{
        const url=new URL(s.photo_url);
        const marker='/storage/v1/object/public/ruang-opini-media/';
        const index=url.pathname.indexOf(marker);

        if(index>=0){
          const path=decodeURIComponent(
            url.pathname.slice(index+marker.length)
          );

          await client.storage.from('ruang-opini-media').remove([path]);
        }
      }catch(e){
        console.warn('Foto tidak dapat dihapus:',e);
      }
    }

    alert('Kiriman berhasil dihapus.');
    location.reload();
  }

  // Tangkap pilihan Terbit sebelum admin.js mengubah status kiriman saja.
  host.addEventListener('change',async event=>{
    const select=event.target.closest('[data-sub-status]');

    if(!select||select.value!=='published')return;

    event.stopImmediatePropagation();
    event.preventDefault();

    const id=select.dataset.subStatus;
    const oldValue=select.dataset.previousValue||'approved';

    if(!isSuperAdmin()){
      alert('Hanya Super Admin yang dapat menerbitkan berita kiriman.');
      select.value=oldValue;
      return;
    }

    if(!confirm(
      'Terbitkan berita ini ke website publik sekarang? '+
      'Foto kiriman akan digunakan sebagai foto sampul.'
    )){
      select.value=oldValue;
      return;
    }

    select.disabled=true;

    try{
      await convertSubmission(id,select,true);
    }catch(error){
      alert(error?.message||String(error));
      select.disabled=false;
      select.value=oldValue;
    }
  },true);

  host.addEventListener('click',async event=>{
    const draft=event.target.closest('[data-convert-submission]');
    const del=event.target.closest('[data-delete-submission]');

    try{
      if(draft){
        await convertSubmission(
          draft.dataset.convertSubmission,
          draft,
          false
        );
      }

      if(del){
        await deleteSubmission(
          del.dataset.deleteSubmission,
          del
        );
      }
    }catch(error){
      alert(error?.message||String(error));

      if(draft){
        draft.disabled=false;
        draft.textContent='Jadikan Draft';
      }

      if(del){
        del.disabled=false;
        del.textContent='Hapus';
      }
    }
  });

  const observer=new MutationObserver(()=>addActions());

  observer.observe(host,{
    childList:true,
    subtree:true
  });

  loadSubmissionExtras();

  document.getElementById('refreshSubmissions')
    ?.addEventListener('click',()=>{
      setTimeout(loadSubmissionExtras,700);
    });

})();
