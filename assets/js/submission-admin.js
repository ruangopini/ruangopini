/* RUANG OPINI — Ekstensi Kiriman Masyarakat
 * Muat setelah admin.js pada halaman Master Admin.
 * Menambah tombol Jadikan Artikel dan Hapus Kiriman tanpa mengganti admin.js.
 */
(()=>{
  'use strict';
  const client=window.RO?.client;
  const host=document.getElementById('submissionTable');
  if(!client||!host)return;

  const roleNode=document.getElementById('adminRole');
  const isSuperAdmin=()=>String(roleNode?.textContent||'').toLowerCase().includes('super admin');

  function addActions(){
    host.querySelectorAll('tr').forEach(row=>{
      const select=row.querySelector('[data-sub-status]');
      if(!select||row.querySelector('[data-sub-actions]'))return;

      const cell=document.createElement('td');
      cell.dataset.subActions='1';
      cell.style.minWidth='160px';

      const status=select.value;
      const actionWrap=document.createElement('div');
      actionWrap.style.display='flex';
      actionWrap.style.flexWrap='wrap';
      actionWrap.style.gap='6px';

      if(status==='approved'){
        const convert=document.createElement('button');
        convert.type='button';
        convert.className='tiny-button primary';
        convert.textContent='Jadikan Artikel';
        convert.dataset.convertSubmission=select.dataset.subStatus;
        actionWrap.appendChild(convert);
      }

      if(isSuperAdmin()){
        const del=document.createElement('button');
        del.type='button';
        del.className='tiny-button';
        del.textContent='Hapus';
        del.dataset.deleteSubmission=select.dataset.subStatus;
        actionWrap.appendChild(del);
      }

      if(actionWrap.children.length){
        cell.appendChild(actionWrap);
        row.appendChild(cell);
      }
    });
  }

  async function convertSubmission(id,button){
    if(!isSuperAdmin()){
      throw new Error('Hanya Super Admin yang dapat menjadikan kiriman sebagai artikel.');
    }

    const {data:submission,error:readError}=await client
      .from('submissions').select('*').eq('id',id).single();
    if(readError)throw readError;
    if(!submission)throw new Error('Kiriman tidak ditemukan.');
    if(submission.status!=='approved')throw new Error('Setujui kiriman terlebih dahulu.');
    if(submission.article_id)throw new Error('Kiriman ini sudah pernah dijadikan artikel.');

    const title=String(submission.title||'').trim();
    const body=String(submission.content||'').trim();
    if(!title||!body)throw new Error('Judul atau isi kiriman kosong.');

    if(!confirm(`Jadikan kiriman ini sebagai artikel Draft?\n\n${title}\n\nArtikel tidak langsung terbit.`))return;

    button.disabled=true;
    button.textContent='Memproses…';

    const sourceUrls=[];
    if(/^https:\/\//i.test(String(submission.source_url||''))){
      sourceUrls.push(String(submission.source_url).trim());
    }

    const articlePayload={
      title,
      slug:(window.RO?.slugify?RO.slugify(title):title.toLowerCase().replace(/[^a-z0-9]+/g,'-'))+'-'+Date.now().toString().slice(-6),
      category:submission.category||'Nasional',
      author_name:'Redaksi RUANG OPINI',
      excerpt:body.slice(0,300),
      body,
      location:submission.location||null,
      source_urls:sourceUrls,
      cover_image:submission.photo_url||null,
      status:'draft'
    };

    const {data:article,error:insertError}=await client
      .from('articles').insert(articlePayload).select('id').single();
    if(insertError)throw insertError;

    const {error:updateError}=await client.from('submissions')
      .update({article_id:article.id,converted_at:new Date().toISOString()})
      .eq('id',id).is('article_id',null);

    if(updateError){
      await client.from('articles').delete().eq('id',article.id);
      throw updateError;
    }

    alert('Kiriman berhasil dijadikan artikel Draft. Buka Manajemen Berita untuk memeriksa dan menerbitkannya.');
    window.dispatchEvent(new CustomEvent('ruangopini:submission-converted',{detail:{submissionId:id,articleId:article.id}}));
    location.reload();
  }

  async function deleteSubmission(id,button){
    if(!isSuperAdmin()){
      throw new Error('Hanya Super Admin yang dapat menghapus kiriman.');
    }

    const {data:submission,error:readError}=await client
      .from('submissions').select('id,title,photo_url,article_id')
      .eq('id',id).single();
    if(readError)throw readError;
    if(!submission)throw new Error('Kiriman tidak ditemukan.');

    if(!confirm(`Hapus kiriman ini secara permanen?\n\n${submission.title}\n\nArtikel yang sudah dibuat tidak ikut dihapus.`))return;

    button.disabled=true;
    button.textContent='Menghapus…';

    const {error}=await client.from('submissions').delete().eq('id',id);
    if(error)throw error;

    // Foto dihapus dari Storage bila berada di bucket media milik situs.
    if(submission.photo_url){
      try{
        const url=new URL(submission.photo_url);
        const marker='/storage/v1/object/public/ruang-opini-media/';
        const index=url.pathname.indexOf(marker);
        if(index>=0){
          const path=decodeURIComponent(url.pathname.slice(index+marker.length));
          await client.storage.from('ruang-opini-media').remove([path]);
        }
      }catch(_){}
    }

    alert('Kiriman berhasil dihapus.');
    location.reload();
  }

  host.addEventListener('click',async event=>{
    const convert=event.target.closest('[data-convert-submission]');
    const del=event.target.closest('[data-delete-submission]');
    try{
      if(convert)await convertSubmission(convert.dataset.convertSubmission,convert);
      if(del)await deleteSubmission(del.dataset.deleteSubmission,del);
    }catch(error){
      alert(error?.message||String(error));
      if(convert){convert.disabled=false;convert.textContent='Jadikan Artikel';}
      if(del){del.disabled=false;del.textContent='Hapus';}
    }
  });

  const observer=new MutationObserver(addActions);
  observer.observe(host,{childList:true,subtree:true});
  addActions();
})();