/* RUANG OPINI — Formulir kiriman masyarakat + foto */
(()=>{
  'use strict';
  const form=document.getElementById('submissionForm');
  if(!form)return;

  const $=window.RO?.$||((s)=>document.querySelector(s));
  const message=$('#submissionMessage');
  const button=$('#sendSubmission');
  const photoInput=$('#submissionPhoto');
  const preview=$('#submissionPhotoPreview');
  const BUCKET='ruang-opini-media';
  const MAX_SIZE=5*1024*1024;
  const ALLOWED=['image/jpeg','image/png','image/webp'];

  function show(text,type=''){
    if(!message)return;
    message.textContent=text;
    message.className='form-message'+(type?' '+type:'');
  }

  function validatePhoto(file){
    if(!file)return;
    if(!ALLOWED.includes(file.type))throw new Error('Foto harus berformat JPG, PNG, atau WebP.');
    if(file.size>MAX_SIZE)throw new Error('Ukuran foto maksimal 5 MB.');
  }

  photoInput?.addEventListener('change',()=>{
    const file=photoInput.files?.[0];
    try{
      validatePhoto(file);
      if(!file){preview.style.display='none';preview.removeAttribute('src');return;}
      const url=URL.createObjectURL(file);
      preview.src=url;
      preview.style.display='block';
    }catch(e){
      photoInput.value='';
      preview.style.display='none';
      show(e.message,'error');
    }
  });

  function safeFileName(name){
    return String(name||'foto').toLowerCase().replace(/[^a-z0-9._-]/g,'-').slice(-80);
  }

  form.addEventListener('submit',async event=>{
    event.preventDefault();
    const client=window.RO?.client;
    if(!client){
      show('Koneksi Supabase belum tersedia. Muat ulang halaman atau hubungi redaksi.','error');
      return;
    }

    const fd=new FormData(form);
    const photo=photoInput?.files?.[0]||null;

    try{
      validatePhoto(photo);

      const sourceUrl=String(fd.get('source_url')||'').trim();
      if(sourceUrl){
        const parsed=new URL(sourceUrl);
        if(parsed.protocol!=='https:')throw new Error('Tautan sumber harus menggunakan HTTPS.');
      }

      button.disabled=true;
      button.textContent='Mengirim kiriman…';
      show('Sedang mengirim informasi ke redaksi. Mohon jangan tutup halaman.');

      let photoUrl=null;
      let photoPath=null;

      if(photo){
        photoPath=`submissions/${crypto.randomUUID()}-${safeFileName(photo.name)}`;
        const {error:uploadError}=await client.storage.from(BUCKET).upload(
          photoPath,photo,{upsert:false,contentType:photo.type,cacheControl:'3600'}
        );
        if(uploadError)throw new Error('Foto gagal diunggah: '+uploadError.message);

        const {data}=client.storage.from(BUCKET).getPublicUrl(photoPath);
        photoUrl=data?.publicUrl||null;
        if(!photoUrl)throw new Error('Alamat foto tidak berhasil dibuat.');
      }

      const payload={
        sender_name:String(fd.get('sender_name')||'').trim(),
        contact:String(fd.get('contact')||'').trim(),
        title:String(fd.get('title')||'').trim(),
        category:String(fd.get('category')||'').trim(),
        location:String(fd.get('location')||'').trim()||null,
        content:String(fd.get('content')||'').trim(),
        source_url:sourceUrl||null,
        photo_url:photoUrl,
        status:'received'
      };

      const {error:insertError}=await client.from('submissions').insert(payload);
      if(insertError){
        if(photoPath){
          await client.storage.from(BUCKET).remove([photoPath]).catch(()=>{});
        }
        throw insertError;
      }

      form.reset();
      if(preview){preview.style.display='none';preview.removeAttribute('src');}
      show('Terima kasih. Kiriman berhasil diterima redaksi RUANG OPINI dan akan melalui proses pemeriksaan.','success');

    }catch(error){
      show(error?.message||'Kiriman gagal dikirim. Silakan coba kembali.','error');
    }finally{
      button.disabled=false;
      button.innerHTML='Kirim ke redaksi <span>→</span>';
    }
  });

  const dateNode=document.getElementById('dateNow');
  if(dateNode){
    dateNode.textContent=new Intl.DateTimeFormat('id-ID',{
      dateStyle:'full',timeZone:'Asia/Jakarta'
    }).format(new Date());
  }
  document.querySelectorAll('[data-year]').forEach(n=>n.textContent=new Date().getFullYear());
})();