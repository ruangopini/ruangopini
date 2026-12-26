(()=>{
const form=document.querySelector('#adInquiryForm');if(!form)return;
const msg=document.querySelector('#adInquiryMessage'),fileInput=document.querySelector('#adInquiryBanner');
const preview=document.querySelector('#adInquiryPreview'),previewImg=document.querySelector('#adInquiryPreviewImage');
const placementSelect=document.querySelector('#adPlacement');
const placementPreview=document.querySelector('#adPlacementPreview');
const placementTitle=document.querySelector('#adPlacementTitle');
const placementPrice=document.querySelector('#adPlacementPrice');
const placementDescription=document.querySelector('#adPlacementDescription');
const siteMock=document.querySelector('#adSiteMock');
const startDate=document.querySelector('#adRequestedStart');
const endDate=document.querySelector('#adRequestedEnd');
const placements={
 homepage_banner:{title:'Banner Beranda',price:'Rp. 500.000,-',description:'Iklan ditampilkan pada area promosi halaman utama RUANG OPINI.'},
 sidebar:{title:'Sidebar',price:'Rp. 400.000,-',description:'Iklan ditampilkan pada kolom sisi halaman website; ketersediaannya paling sesuai untuk tampilan desktop.'},
 in_article:{title:'Di dalam artikel',price:'Rp. 300.000,-',description:'Iklan ditampilkan di area isi halaman artikel.'},
 mobile_banner:{title:'Banner Mobile',price:'Rp. 200.000,-',description:'Iklan ditampilkan pada area promosi khusus tampilan perangkat seluler.'}
};
const updatePlacement=()=>{
 const item=placements[placementSelect?.value];
 if(!item){placementPreview.hidden=true;siteMock.dataset.placement='';return;}
 placementPreview.hidden=false;placementTitle.textContent=item.title;
 placementPrice.textContent=item.price+' / 30 hari';
 placementDescription.textContent=item.description+' Ilustrasi posisi, bukan tangkapan layar aktual.';
 siteMock.dataset.placement=placementSelect.value;
};
const formatDateLocal=d=>{const y=d.getFullYear(),m=String(d.getMonth()+1).padStart(2,'0'),day=String(d.getDate()).padStart(2,'0');return `${y}-${m}-${day}`;};
const updateEndDate=()=>{
 if(!startDate?.value||!endDate)return;
 const [y,m,d]=startDate.value.split('-').map(Number);
 const start=new Date(y,m-1,d,12,0,0);
 start.setDate(start.getDate()+29);
 endDate.value=formatDateLocal(start);
};
placementSelect?.addEventListener('change',updatePlacement);
startDate?.addEventListener('change',updateEndDate);

const say=(s,ok=false)=>{msg.textContent=s;msg.style.color=ok?'#167044':'#b42318';};
const normalize=v=>{let n=String(v||'').replace(/\D/g,'');if(n.startsWith('0'))n='62'+n.slice(1);else if(n.startsWith('8'))n='62'+n;return n;};
updatePlacement();updateEndDate();
fileInput.addEventListener('change',()=>{const f=fileInput.files?.[0];if(!f){preview.hidden=true;return;}if(!['image/jpeg','image/png','image/webp'].includes(f.type)||f.size>10*1024*1024){fileInput.value='';preview.hidden=true;say('Pilih JPG, PNG, atau WEBP maksimal 10 MB.');return;}previewImg.src=URL.createObjectURL(f);preview.hidden=false;});
form.addEventListener('submit',async e=>{
 e.preventDefault();const client=window.RO?.client;if(!client){say('Koneksi Supabase belum siap. Muat ulang halaman atau hubungi redaksi.');return;}
 const v=Object.fromEntries(new FormData(form).entries()),file=fileInput.files?.[0],wa=normalize(v.whatsapp);
 if(!file){say('Pilih gambar banner terlebih dahulu.');return;}if(wa.length<9||wa.length>15){say('Nomor WhatsApp tidak valid.');return;}
 if(!v.requested_start){say('Pilih tanggal mulai pemasangan.');return;}
 updateEndDate();v.requested_end=endDate.value;
 if(!v.requested_end){say('Tanggal akhir pemasangan belum dapat dihitung.');return;}
 if(v.target_url){try{const u=new URL(v.target_url);if(!['http:','https:'].includes(u.protocol))throw 0;}catch(_){say('URL tujuan harus berupa alamat HTTP atau HTTPS.');return;}}
 const btn=form.querySelector('button[type=submit]');btn.disabled=true;btn.textContent='Mengirim permohonan…';
 let path=null;
 try{
  const safe=file.name.toLowerCase().replace(/[^a-z0-9._-]/g,'-');
  path=`ad-inquiries/${new Date().toISOString().slice(0,7)}/${crypto.randomUUID()}-${safe}`;
  const {error:upErr}=await client.storage.from('ruang-opini-media').upload(path,file,{contentType:file.type,cacheControl:'3600'});
  if(upErr)throw upErr;
  const {data:pub}=client.storage.from('ruang-opini-media').getPublicUrl(path);
  const {error}=await client.from('ad_inquiries').insert({
   advertiser_name:v.advertiser_name.trim(),organization_name:v.organization_name.trim()||null,
   whatsapp:wa,email:v.email.trim()||null,title:v.title.trim(),placement:v.placement,
   requested_start:v.requested_start,requested_end:v.requested_end,
   image_url:pub.publicUrl,storage_path:path,target_url:v.target_url.trim()||null,
   notes:v.notes.trim()||null,status:'pending'
  });
  if(error)throw error;
  form.reset();preview.hidden=true;updatePlacement();endDate.value='';say('Permohonan berhasil dikirim. Redaksi akan menghubungi Anda melalui WhatsApp setelah meninjau permohonan.',true);
 }catch(err){say('Gagal mengirim permohonan: '+(err.message||'Periksa koneksi dan izin Supabase.'));if(path)await client.storage.from('ruang-opini-media').remove([path]).catch(()=>{});}
 finally{btn.disabled=false;btn.textContent='Kirim Permohonan Iklan →';}
});
})();