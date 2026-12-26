/* RUANG OPINI — Pemesanan iklan, QRIS Statis, token 3 digit, dan bukti pembayaran. */
(()=>{
  'use strict';
  const form=document.querySelector('#adInquiryForm');
  if(!form)return;

  const $=(selector,root=document)=>root.querySelector(selector);
  const msg=$('#adInquiryMessage');
  const bannerInput=$('#adInquiryBanner');
  const bannerPreview=$('#adInquiryPreview');
  const bannerPreviewImage=$('#adInquiryPreviewImage');
  const placementSelect=$('#adPlacement');
  const placementPreview=$('#adPlacementPreview');
  const placementTitle=$('#adPlacementTitle');
  const placementPrice=$('#adPlacementPrice');
  const placementDescription=$('#adPlacementDescription');
  const siteMock=$('#adSiteMock');
  const startDate=$('#adRequestedStart');
  const endDate=$('#adRequestedEnd');

  const checkout=$('#adPaymentCheckout');
  const orderText=$('#roPaymentOrderText');
  const amountText=$('#roPaymentAmount');
  const tokenText=$('#roPaymentToken');
  const instructionText=$('#roPaymentInstruction');
  const qrisImage=$('#roPaymentQrisImage');
  const merchantText=$('#roPaymentMerchant');
  const proofForm=$('#roPaymentProofForm');
  const proofInput=$('#roPaymentProofFile');
  const proofMessage=$('#roPaymentProofMessage');

  const placements={
    homepage_banner:{title:'Banner Beranda',price:500000,description:'Iklan ditampilkan pada area promosi halaman utama RUANG OPINI.'},
    sidebar:{title:'Sidebar',price:400000,description:'Iklan ditampilkan pada kolom sisi halaman website; ketersediaannya paling sesuai untuk tampilan desktop.'},
    in_article:{title:'Di dalam artikel',price:300000,description:'Iklan ditampilkan di area isi halaman artikel.'},
    mobile_banner:{title:'Banner Mobile',price:200000,description:'Iklan ditampilkan pada area promosi khusus tampilan perangkat seluler.'}
  };

  let currentOrder=null;
  let currentQris=null;

  const say=(text,success=false)=>{
    if(!msg)return;
    msg.textContent=text;
    msg.style.color=success?'#167044':'#b42318';
  };
  const proofSay=(text,success=false)=>{
    if(!proofMessage)return;
    proofMessage.textContent=text;
    proofMessage.style.color=success?'#167044':'#b42318';
  };
  const normalizeWhatsApp=value=>{
    let number=String(value||'').replace(/\D/g,'');
    if(number.startsWith('0'))number='62'+number.slice(1);
    else if(number.startsWith('8'))number='62'+number;
    return number;
  };
  const formatMoney=value=>`Rp. ${Number(value||0).toLocaleString('id-ID')},-`;
  const safeFileName=value=>String(value||'banner').toLowerCase().replace(/[^a-z0-9._-]/g,'-').slice(-90);
  const formatDateLocal=date=>{
    const year=date.getFullYear();
    const month=String(date.getMonth()+1).padStart(2,'0');
    const day=String(date.getDate()).padStart(2,'0');
    return `${year}-${month}-${day}`;
  };
  const getTodayLocal=()=>{
    const now=new Date();
    return formatDateLocal(now);
  };
  const addDaysToDate=(value,days)=>{
    const [year,month,day]=String(value).split('-').map(Number);
    const date=new Date(year,month-1,day,12,0,0);
    date.setDate(date.getDate()+days);
    return formatDateLocal(date);
  };

  function updatePlacement(){
    const item=placements[placementSelect?.value];
    if(!item){
      if(placementPreview)placementPreview.hidden=true;
      if(siteMock)siteMock.dataset.placement='';
      return;
    }
    if(placementPreview)placementPreview.hidden=false;
    if(placementTitle)placementTitle.textContent=item.title;
    if(placementPrice)placementPrice.textContent=`${formatMoney(item.price)} / 30 hari`;
    if(placementDescription)placementDescription.textContent=`${item.description} Ilustrasi posisi, bukan tangkapan layar aktual.`;
    if(siteMock)siteMock.dataset.placement=placementSelect.value;
  }

  function updateEndDate(){
    if(!startDate?.value||!endDate)return;
    endDate.value=addDaysToDate(startDate.value,29);
  }

  function validateHttpsUrl(value){
    if(!value)return true;
    try{
      const url=new URL(value);
      return ['https:','http:'].includes(url.protocol)&&!url.username&&!url.password;
    }catch(_){return false;}
  }

  async function loadPaymentSettings(){
    if(window.RO_SITE_SETTINGS_PROMISE)await window.RO_SITE_SETTINGS_PROMISE;
    const payment=window.RO_PAYMENT_SETTINGS||window.RO_SITE_SETTINGS?.appearance_settings?.payment||{};
    const imageUrl=String(payment.qrisImageUrl||'').trim();
    let validImage=false;
    try{const parsed=new URL(imageUrl);validImage=parsed.protocol==='https:';}catch(_){validImage=false;}
    if(payment.qrisEnabled!==true||!validImage){
      throw new Error('Pembayaran iklan sedang belum tersedia. QRIS Statis belum diaktifkan oleh pengelola. Silakan hubungi redaksi.');
    }
    currentQris={
      imageUrl,
      merchantName:String(payment.qrisMerchantName||'RUANG OPINI').trim()||'RUANG OPINI',
      instructions:String(payment.qrisInstructions||'Pindai QRIS Statis, lalu masukkan nominal total sesuai tagihan termasuk kode pembayaran tiga digit.').trim()
    };
    return currentQris;
  }

  function showCheckout(order,qris){
    currentOrder=order;
    if(!checkout)return;
    orderText.textContent=`Nomor permohonan: ${String(order.id||'').slice(0,8).toUpperCase()}. Simpan nomor ini sampai pembayaran selesai.`;
    amountText.textContent=formatMoney(order.payment_amount);
    tokenText.textContent=String(order.payment_token||'').padStart(3,'0');
    instructionText.textContent=qris.instructions;
    qrisImage.src=qris.imageUrl;
    merchantText.textContent=qris.merchantName;
    checkout.hidden=false;
    checkout.scrollIntoView({behavior:'smooth',block:'start'});
  }

  function getRpcOrder(data){
    const row=Array.isArray(data)?data[0]:data;
    if(!row)throw new Error('Permohonan tersimpan tetapi nomor pembayaran tidak diterima. Hubungi redaksi sebelum mengirim ulang.');
    const order={
      id:row.inquiry_id||row.id,
      payment_token:row.payment_token,
      base_price:Number(row.base_price),
      payment_amount:Number(row.payment_amount)
    };
    if(!order.id||!/^\d{3}$/.test(String(order.payment_token))||!Number.isFinite(order.payment_amount)){
      throw new Error('Data tagihan dari server tidak lengkap. Hubungi redaksi dan jangan membuat pembayaran kedua.');
    }
    return order;
  }

  placementSelect?.addEventListener('change',updatePlacement);
  startDate?.addEventListener('change',updateEndDate);
  if(startDate){startDate.min=getTodayLocal();}
  updatePlacement();

  bannerInput?.addEventListener('change',()=>{
    const file=bannerInput.files?.[0];
    if(!file){bannerPreview.hidden=true;return;}
    if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>10*1024*1024){
      bannerInput.value='';bannerPreview.hidden=true;say('Pilih JPG, PNG, atau WEBP maksimal 10 MB.');return;
    }
    bannerPreviewImage.src=URL.createObjectURL(file);
    bannerPreview.hidden=false;
  });

  form.addEventListener('submit',async event=>{
    event.preventDefault();
    const client=window.RO?.client;
    if(!client){say('Koneksi Supabase belum siap. Muat ulang halaman atau hubungi redaksi.');return;}
    if(currentOrder){say('Selesaikan atau simpan instruksi pembayaran pesanan sebelumnya terlebih dahulu.');return;}

    const values=Object.fromEntries(new FormData(form).entries());
    const banner=bannerInput?.files?.[0]||null;
    const whatsapp=normalizeWhatsApp(values.whatsapp);
    const selected=placements[values.placement];
    if(!selected){say('Pilih posisi iklan yang tersedia.');return;}
    if(!banner){say('Pilih gambar banner terlebih dahulu.');return;}
    if(whatsapp.length<9||whatsapp.length>15){say('Nomor WhatsApp tidak valid.');return;}
    if(!values.requested_start){say('Pilih tanggal mulai pemasangan.');return;}
    if(values.requested_start<getTodayLocal()){say('Tanggal mulai tidak boleh berada di masa lalu.');return;}
    updateEndDate();
    values.requested_end=endDate?.value||'';
    if(values.requested_end!==addDaysToDate(values.requested_start,29)){
      say('Tanggal akhir harus tepat 30 hari kalender setelah tanggal mulai.');return;
    }
    if(!validateHttpsUrl(String(values.target_url||'').trim())){say('URL tujuan harus menggunakan HTTP atau HTTPS yang valid.');return;}

    const button=form.querySelector('button[type="submit"]');
    button.disabled=true;button.textContent='Menyiapkan tagihan…';
    let uploadedBannerPath=null;
    try{
      const qris=await loadPaymentSettings();
      const extension=banner.type==='image/png'?'png':banner.type==='image/webp'?'webp':'jpg';
      uploadedBannerPath=`ad-inquiries/${new Date().toISOString().slice(0,7)}/${crypto.randomUUID()}-${safeFileName(banner.name)}`;
      const {error:uploadError}=await client.storage.from('ruang-opini-media').upload(uploadedBannerPath,banner,{
        upsert:false,contentType:banner.type,cacheControl:'3600'
      });
      if(uploadError)throw new Error(`Upload banner gagal: ${uploadError.message}`);
      const {data:publicData}=client.storage.from('ruang-opini-media').getPublicUrl(uploadedBannerPath);
      if(!publicData?.publicUrl)throw new Error('Banner terunggah tetapi URL publik tidak dapat dibuat.');

      button.textContent='Membuat tagihan…';
      const {data,error}=await client.rpc('create_ad_inquiry',{
        p_advertiser_name:String(values.advertiser_name||'').trim(),
        p_organization_name:String(values.organization_name||'').trim()||null,
        p_whatsapp:whatsapp,
        p_email:String(values.email||'').trim()||null,
        p_title:String(values.title||'').trim(),
        p_placement:values.placement,
        p_requested_start:values.requested_start,
        p_requested_end:values.requested_end,
        p_image_url:publicData.publicUrl,
        p_storage_path:uploadedBannerPath,
        p_target_url:String(values.target_url||'').trim()||null,
        p_notes:String(values.notes||'').trim()||null,
        p_qris_image_url:qris.imageUrl,
        p_qris_merchant_name:qris.merchantName,
        p_payment_instructions:qris.instructions
      });
      if(error)throw new Error(`Gagal membuat tagihan: ${error.message}`);
      const order=getRpcOrder(data);
      form.reset();
      if(bannerPreview)bannerPreview.hidden=true;
      if(endDate)endDate.value='';
      updatePlacement();
      showCheckout(order,qris);
      say('Permohonan berhasil dibuat. Silakan bayar sesuai nominal dan unggah bukti pembayaran di bawah QRIS.',true);
    }catch(error){
      say(error?.message||'Permohonan belum dapat diproses. Periksa koneksi dan coba kembali.');
      if(uploadedBannerPath){
        const {error:removeError}=await client.storage.from('ruang-opini-media').remove([uploadedBannerPath]);
        if(removeError)console.warn('Banner yang belum terhubung ke permohonan perlu dibersihkan dari Storage:',removeError.message);
      }
    }finally{
      button.disabled=false;button.textContent='Lanjutkan ke pembayaran →';
    }
  });

  proofForm?.addEventListener('submit',async event=>{
    event.preventDefault();
    const client=window.RO?.client;
    if(!client||!currentOrder){proofSay('Nomor tagihan tidak ditemukan. Buat permohonan iklan terlebih dahulu.');return;}
    const file=proofInput?.files?.[0];
    if(!file){proofSay('Pilih bukti pembayaran terlebih dahulu.');return;}
    const allowed=['image/jpeg','image/png','image/webp','application/pdf'];
    if(!allowed.includes(file.type)||file.size>8*1024*1024){proofSay('Bukti harus JPG, PNG, WEBP, atau PDF maksimal 8 MB.');return;}
    const button=proofForm.querySelector('button[type="submit"]');
    button.disabled=true;button.textContent='Mengunggah bukti…';
    let path=null;
    try{
      const ext=file.type==='application/pdf'?'pdf':file.type==='image/png'?'png':file.type==='image/webp'?'webp':'jpg';
      path=`inquiries/${currentOrder.id}/${crypto.randomUUID()}.${ext}`;
      const {error:uploadError}=await client.storage.from('ad-payment-proofs').upload(path,file,{
        upsert:false,contentType:file.type,cacheControl:'0'
      });
      if(uploadError)throw new Error(`Upload bukti pembayaran gagal: ${uploadError.message}`);
      const {error}=await client.rpc('submit_ad_payment_proof',{
        p_inquiry_id:currentOrder.id,
        p_proof_path:path
      });
      if(error)throw new Error(`Bukti terunggah tetapi belum tercatat pada tagihan: ${error.message}. Simpan nomor permohonan dan hubungi redaksi.`);
      proofInput.value='';
      proofSay('Bukti pembayaran berhasil dikirim. Status: Menunggu Verifikasi. Pembayaran akan diperiksa oleh pengelola sebelum iklan diproses.',true);
      button.textContent='Bukti berhasil dikirim';
      button.disabled=true;
      if(proofInput)proofInput.disabled=true;
    }catch(error){
      proofSay(error?.message||'Bukti pembayaran belum dapat dikirim.');
      button.disabled=false;button.textContent='Kirim bukti pembayaran';
    }
  });
})();
