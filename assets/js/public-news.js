/* RUANG OPINI — Arsip berita publik dengan pagination server-side. */
(async()=>{
  const form=RO.$('#newsSearch');
  const search=RO.$('#searchText');
  const filter=RO.$('#categoryFilter');
  const host=RO.$('#newsList');
  const empty=RO.$('#noNews');
  const count=RO.$('#archiveCount');

  if(!host||!count||!RO.client){
    if(host)RO.showConfigMessage(host);
    if(count)count.textContent='Database belum terhubung';
    return;
  }

  const params=new URLSearchParams(location.search);
  if(filter&&params.get('category'))filter.value=params.get('category');

  const PAGE_SIZE=12;
  let page=0;
  let total=0;
  let requestVersion=0;
  let searchTimer=null;

  // Filter tahun menggunakan batas waktu WIB (Asia/Jakarta).
  let yearSelect=document.getElementById('archiveYear');
  if(!yearSelect){
    yearSelect=document.createElement('select');
    yearSelect.id='archiveYear';
    yearSelect.name='year';
    yearSelect.setAttribute('aria-label','Filter tahun berita');
    yearSelect.className='archive-year-select';
    const yearWrap=document.createElement('label');
    yearWrap.className='archive-year-wrap';
    yearWrap.appendChild(yearSelect);
    if(filter){
      filter.insertAdjacentElement('afterend',yearWrap);
    }else if(form){
      form.appendChild(yearWrap);
    }
  }

  const currentYear=new Date().getFullYear();
  yearSelect.innerHTML='<option value="">Semua tahun</option>';
  for(let year=currentYear;year>=2000;year--){
    const option=document.createElement('option');
    option.value=String(year);
    option.textContent=String(year);
    yearSelect.appendChild(option);
  }
  const requestedYear=Number(params.get('year')||'');
  if(Number.isInteger(requestedYear)&&requestedYear>=2000&&requestedYear<=currentYear){
    yearSelect.value=String(requestedYear);
  }

  // Arsip bulanan aktif setelah pembaca memilih tahun.
  let monthSelect=document.getElementById('archiveMonth');
  if(!monthSelect){
    monthSelect=document.createElement('select');
    monthSelect.id='archiveMonth';
    monthSelect.name='month';
    monthSelect.setAttribute('aria-label','Filter bulan berita');
    monthSelect.className='archive-month-select';
    const monthWrap=document.createElement('label');
    monthWrap.className='archive-month-wrap';
    monthWrap.appendChild(monthSelect);
    if(yearSelect.parentElement){
      yearSelect.parentElement.insertAdjacentElement('afterend',monthWrap);
    }else if(form){
      form.appendChild(monthWrap);
    }
  }
  const monthNames=[
    'Januari','Februari','Maret','April','Mei','Juni',
    'Juli','Agustus','September','Oktober','November','Desember'
  ];
  monthSelect.innerHTML='<option value="">Semua bulan</option>';
  monthNames.forEach((name,index)=>{
    const option=document.createElement('option');
    option.value=String(index+1);
    option.textContent=name;
    monthSelect.appendChild(option);
  });
  const requestedMonth=Number(params.get('month')||'');
  if(Number.isInteger(requestedMonth)&&requestedMonth>=1&&requestedMonth<=12&&yearSelect.value){
    monthSelect.value=String(requestedMonth);
  }
  monthSelect.disabled=!yearSelect.value;

  // Pagination ditempatkan setelah daftar, tanpa perlu mengubah HTML berita.html.
  let pagination=document.getElementById('newsPagination');
  if(!pagination){
    pagination=document.createElement('nav');
    pagination.id='newsPagination';
    pagination.className='ro-archive-pagination';
    pagination.setAttribute('aria-label','Navigasi halaman arsip');
    host.insertAdjacentElement('afterend',pagination);
  }

  if(!document.getElementById('roArchiveUiStyle')){
    const style=document.createElement('style');
    style.id='roArchiveUiStyle';
    style.textContent=`
      .archive-year-wrap,.archive-month-wrap{display:inline-flex;align-items:center;gap:7px;margin:0 0 0 8px}
      .archive-year-select,.archive-month-select{min-height:38px;padding:8px 10px;border:1px solid #dce3e9;border-radius:5px;background:#fff;color:#183b59;font:inherit}
      .archive-month-select:disabled{background:#f3f5f7;color:#8b96a1}
      .ro-archive-pagination{display:flex;justify-content:center;align-items:center;gap:12px;flex-wrap:wrap;margin:24px 0 10px}
      .ro-archive-pagination button{border:1px solid #d5dee6;border-radius:6px;padding:9px 14px;background:#fff;color:#153b5b;font:inherit;font-weight:700;cursor:pointer}
      .ro-archive-pagination button:disabled{opacity:.45;cursor:not-allowed}
      .ro-archive-pagination span{color:#667789;font-size:13px}
      @media(max-width:600px){.archive-year-wrap,.archive-month-wrap{display:flex;margin:8px 0 0;width:100%}.archive-year-select,.archive-month-select{width:100%}.ro-archive-pagination{gap:8px}.ro-archive-pagination button{padding:9px 12px}}
    `;
    document.head.appendChild(style);
  }

  function safeSearchTerm(value){
    // Buang karakter sintaks filter PostgREST. Kata biasa dan tanda hubung tetap diterima.
    return String(value||'')
      .replace(/[^a-zA-Z0-9À-ÿ\s'-]/g,' ')
      .replace(/\s+/g,' ')
      .trim()
      .slice(0,80);
  }

  function updatePagination(){
    const pages=Math.max(1,Math.ceil(total/PAGE_SIZE));
    const current=Math.min(page+1,pages);
    pagination.innerHTML=`
      <button type="button" data-page-prev ${page<=0?'disabled':''}>← Sebelumnya</button>
      <span>Halaman ${current} dari ${pages} · ${total.toLocaleString('id-ID')} berita</span>
      <button type="button" data-page-next ${page+1>=pages?'disabled':''}>Berikutnya →</button>
    `;
    pagination.querySelector('[data-page-prev]')?.addEventListener('click',()=>{
      if(page>0){page--;loadPage();}
    });
    pagination.querySelector('[data-page-next]')?.addEventListener('click',()=>{
      if((page+1)*PAGE_SIZE<total){page++;loadPage();}
    });
    pagination.hidden=total<=PAGE_SIZE;
  }

  async function loadPage(){
    const thisRequest=++requestVersion;
    host.setAttribute('aria-busy','true');
    host.innerHTML='<div class="loading-state">Memuat arsip berita…</div>';
    if(empty)empty.hidden=true;

    const category=String(filter?.value||'').trim();
    const year=String(yearSelect.value||'').trim();
    const month=String(monthSelect.value||'').trim();
    const term=safeSearchTerm(search?.value||'');
    const from=page*PAGE_SIZE;
    const to=from+PAGE_SIZE-1;

    try{
      let query=RO.client.from('articles')
        .select('*',{count:'exact'})
        .eq('status','published')
        .order('published_at',{ascending:false,nullsFirst:false})
        .order('created_at',{ascending:false});

      if(category)query=query.eq('category',category);

      if(year&&month){
        const monthNumber=Number(month);
        const start=new Date(`${year}-${String(monthNumber).padStart(2,'0')}-01T00:00:00+07:00`).toISOString();
        const nextMonth=monthNumber===12
          ?`${Number(year)+1}-01-01T00:00:00+07:00`
          :`${year}-${String(monthNumber+1).padStart(2,'0')}-01T00:00:00+07:00`;
        const end=new Date(nextMonth).toISOString();
        query=query.gte('published_at',start).lt('published_at',end);
      }else if(year){
        const start=new Date(`${year}-01-01T00:00:00+07:00`).toISOString();
        const end=new Date(`${Number(year)+1}-01-01T00:00:00+07:00`).toISOString();
        query=query.gte('published_at',start).lt('published_at',end);
      }

      if(term){
        const pattern=`"%${term.replace(/\\/g,'\\\\').replace(/"/g,'\\"')}%"`;
        query=query.or([
          `title.ilike.${pattern}`,
          `excerpt.ilike.${pattern}`,
          `body.ilike.${pattern}`,
          `author_name.ilike.${pattern}`
        ].join(','));
      }

      const {data,error,resultCount}=await (async()=>{
        const result=await query.range(from,to);
        return {data:result.data,error:result.error,resultCount:result.count};
      })();

      if(thisRequest!==requestVersion)return;
      if(error)throw error;

      const rows=data||[];
      total=Number(resultCount||0);

      // Bila hasil berkurang setelah filter berubah, pindah ke halaman terakhir yang valid.
      const lastPage=Math.max(0,Math.ceil(total/PAGE_SIZE)-1);
      if(page>lastPage){
        page=lastPage;
        host.removeAttribute('aria-busy');
        return loadPage();
      }

      host.innerHTML=rows.map(RO.card).join('');
      if(count)count.textContent=`${total.toLocaleString('id-ID')} artikel ditemukan`;
      if(empty){
        empty.hidden=rows.length>0;
        if(!rows.length)empty.textContent='Tidak ada berita yang sesuai dengan pencarian atau filter.';
      }
      if(!rows.length){
        host.innerHTML='';
      }
      updatePagination();
    }catch(error){
      if(thisRequest!==requestVersion)return;
      console.error('Gagal memuat arsip berita:',error);
      host.innerHTML='';
      if(empty){
        empty.hidden=false;
        empty.textContent='Arsip berita belum dapat dimuat. Silakan muat ulang halaman.';
      }else{
        RO.showConfigMessage(host);
      }
      if(count)count.textContent='Gagal memuat arsip';
      pagination.hidden=true;
    }finally{
      if(thisRequest===requestVersion)host.removeAttribute('aria-busy');
    }
  }

  if(form){
    form.addEventListener('submit',event=>{
      event.preventDefault();
      window.clearTimeout(searchTimer);
      page=0;
      loadPage();
    });
  }
  search?.addEventListener('input',()=>{
    window.clearTimeout(searchTimer);
    searchTimer=window.setTimeout(()=>{
      page=0;
      loadPage();
    },350);
  });
  filter?.addEventListener('change',()=>{
    page=0;
    loadPage();
  });
  yearSelect.addEventListener('change',()=>{
    if(!yearSelect.value){
      monthSelect.value='';
      monthSelect.disabled=true;
    }else{
      monthSelect.disabled=false;
    }
    page=0;
    loadPage();
  });
  monthSelect.addEventListener('change',()=>{
    page=0;
    loadPage();
  });

  await loadPage();
})();
