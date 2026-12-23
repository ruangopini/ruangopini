-- RUANG OPINI | Database Foundation
-- Jalankan satu kali melalui Supabase Dashboard > SQL Editor.
-- Jangan menaruh service_role key atau AI provider key dalam frontend.

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default 'Pengguna Redaksi',
  role text not null default 'reporter' check (role in ('super_admin','editor','reporter','ad_manager')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  slug text not null unique,
  description text,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.articles (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(trim(title)) between 5 and 220),
  slug text not null unique,
  category text not null default 'Nasional',
  excerpt text,
  body text not null default '',
  cover_image text check (cover_image is null or cover_image like 'https://%' or cover_image like 'assets/%'),
  author_name text not null default 'Redaksi RUANG OPINI',
  author_id uuid references public.profiles(id) on delete set null,
  location text,
  source_urls text[] not null default '{}',
  status text not null default 'draft' check (status in ('draft','review','approved','published','rejected','archived')),
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.submissions (
  id uuid primary key default gen_random_uuid(),
  sender_name text not null check (length(trim(sender_name)) between 2 and 120),
  contact text not null check (length(trim(contact)) between 3 and 160),
  title text not null check (length(trim(title)) between 5 and 180),
  category text not null,
  location text,
  content text not null check (length(trim(content)) between 40 and 20000),
  source_url text,
  status text not null default 'received' check (status in ('received','reviewed','verification','editing','approved','rejected','published')),
  internal_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.comments (
  id uuid primary key default gen_random_uuid(),
  article_id uuid not null references public.articles(id) on delete cascade,
  display_name text not null check (length(trim(display_name)) between 2 and 80),
  body text not null check (length(trim(body)) between 5 and 3000),
  status text not null default 'pending' check (status in ('pending','approved','hidden','rejected')),
  created_at timestamptz not null default now()
);

create table if not exists public.ads (
  id uuid primary key default gen_random_uuid(),
  advertiser_name text not null,
  title text not null,
  placement text not null check (placement in ('homepage_banner','sidebar','in_article','mobile_banner')),
  image_url text not null check (image_url like 'https://%'),
  target_url text check (target_url is null or target_url like 'https://%'),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  price numeric(14,2) not null default 0 check (price >= 0),
  payment_status text not null default 'pending' check (payment_status in ('pending','paid','refunded')),
  status text not null default 'pending' check (status in ('pending','active','paused','expired','rejected')),
  created_at timestamptz not null default now(),
  check (ends_at > starts_at)
);

create table if not exists public.site_pages (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  slug text not null unique,
  body text not null default '',
  status text not null default 'draft' check (status in ('draft','published','archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.nav_items (
  id uuid primary key default gen_random_uuid(),
  label text not null,
  href text not null,
  sort_order integer not null default 0,
  is_enabled boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.ai_employees (
  code text primary key,
  name text not null,
  specialty text not null,
  description text not null,
  system_prompt text not null,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists public.ai_runs (
  id uuid primary key default gen_random_uuid(),
  staff_code text not null references public.ai_employees(code),
  created_by uuid references public.profiles(id) on delete set null,
  topic text not null,
  source_urls text[] not null default '{}',
  status text not null default 'queued' check (status in ('queued','running','completed','failed','quota_blocked')),
  article_id uuid references public.articles(id) on delete set null,
  result_summary text,
  error_message text,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);

create table if not exists public.ai_daily_counters (
  day_key date primary key,
  reserved_count integer not null default 0 check (reserved_count >= 0),
  updated_at timestamptz not null default now()
);

create table if not exists public.site_settings (
  id integer primary key default 1 check (id = 1),
  site_name text not null default 'RUANG OPINI',
  tagline text not null default 'Suara Pendidikan Indonesia',
  editorial_email text,
  site_description text,
  ai_daily_target smallint not null default 2 check (ai_daily_target between 1 and 5),
  ai_daily_max smallint not null default 5 check (ai_daily_max between 1 and 5),
  updated_at timestamptz not null default now(),
  check (ai_daily_target <= ai_daily_max)
);

create table if not exists public.source_feeds (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  feed_url text not null check (feed_url like 'https://%'),
  category text not null default 'Nasional',
  is_active boolean not null default true,
  last_checked_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles(id) on delete set null,
  action text not null,
  entity_type text,
  entity_id text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

insert into public.site_settings (id) values (1) on conflict (id) do nothing;
insert into public.categories (name,slug,sort_order) values
 ('Nasional','nasional',1),('Dana BOS','dana-bos',2),('Guru & Sekolah','guru-sekolah',3),
 ('Kebijakan Pendidikan','kebijakan-pendidikan',4),('Pendidikan Dunia','pendidikan-dunia',5),
 ('Investigasi','investigasi',6),('Opini','opini',7)
on conflict (slug) do nothing;
insert into public.nav_items (label,href,sort_order) values
 ('Beranda','index.html',1),('Nasional','berita.html?category=Nasional',2),
 ('Dana BOS','berita.html?category=Dana%20BOS',3),('Guru & Sekolah','berita.html?category=Guru%20%26%20Sekolah',4),
 ('Kebijakan','berita.html?category=Kebijakan%20Pendidikan',5),('Pendidikan Dunia','berita.html?category=Pendidikan%20Dunia',6),
 ('Investigasi','berita.html?category=Investigasi',7),('Opini','berita.html?category=Opini',8),
 ('Kirim Berita','kirim-berita.html',9),('Tentang Kami','tentang.html',10),('Pasang Iklan','iklan.html',11)
on conflict do nothing;

insert into public.ai_employees (code,name,specialty,description,system_prompt,sort_order) values
('chief_editor','AI Pemimpin Redaksi','Agenda dan prioritas editorial','Menganalisis isu, menentukan sudut pandang, dan menyusun kerangka liputan.','Anda adalah asisten pemimpin redaksi media pendidikan Indonesia. Petakan nilai berita, kepentingan publik, risiko, pihak yang perlu dimintai tanggapan, dan daftar verifikasi. Jangan menyimpulkan tuduhan sebagai fakta. Hasilkan draf yang berimbang dan tandai bagian yang belum terverifikasi.',1),
('national_researcher','AI Peneliti Berita Nasional','Riset isu pendidikan nasional','Menyusun latar belakang, kronologi, dan kebutuhan data isu nasional.','Anda adalah peneliti isu pendidikan nasional. Susun ringkasan riset awal berdasarkan topik dan bahan yang diberikan. Jangan mengarang data, kutipan, tanggal, atau sumber. Bedakan fakta, konteks, dan pertanyaan terbuka.',2),
('bos_watch','AI BOS Watch','Akuntabilitas Dana BOS','Membantu mengurai kebijakan, dokumen, dan isu tata kelola Dana BOS.','Anda adalah analis kebijakan dan tata kelola Dana BOS. Gunakan bahasa hati-hati, jangan menuduh individu/lembaga tanpa bukti kuat. Identifikasi aturan yang perlu diperiksa, dokumen yang dibutuhkan, hak jawab, dan celah informasi.',3),
('national_education','AI Pendidikan Nasional','Sekolah, guru, siswa, dan kebijakan dalam negeri','Mengembangkan laporan pendidikan nasional dan konteks lapangan.','Anda adalah jurnalis riset pendidikan Indonesia. Fokus pada konteks sekolah, guru, peserta didik, akses, mutu, dan kebijakan. Jangan mengarang pernyataan narasumber atau statistik. Tandai kebutuhan wawancara dan konfirmasi.',4),
('global_education','AI Pendidikan Internasional','Tren pendidikan dunia','Membantu menyusun perspektif internasional dan perbandingan kebijakan.','Anda adalah analis pendidikan internasional. Hindari generalisasi lintas negara. Tulis konteks perbandingan dan jelaskan data apa yang harus diverifikasi dari sumber primer resmi.',5),
('writer','AI Jurnalis dan Penulis','Penyusunan naskah berita','Mengubah bahan terverifikasi menjadi draf berita yang runtut dan jelas.','Anda adalah penulis berita pendidikan. Gunakan struktur berita yang jelas, bahasa Indonesia baku, judul akurat, ringkasan informatif, dan isi yang memisahkan fakta dari opini. Jangan menciptakan kutipan atau informasi yang tidak tersedia.',6),
('fact_checker','AI Pemeriksa Fakta dan Editor','Pemeriksaan konsistensi dan kualitas naskah','Menandai klaim, sumber yang kurang, inkonsistensi, dan risiko etik.','Anda adalah pemeriksa fakta dan editor. Tinjau setiap klaim, tanggal, angka, nama, dan atribusi. Jangan memberi label benar jika sumber belum tersedia. Buat daftar klaim yang perlu dicek, kekurangan keberimbangan, risiko hukum/etik, dan saran revisi.',7),
('audience_publisher','AI Penerbit dan Pengelola Pembaca','Metadata, SEO, dan kesiapan publikasi','Menyiapkan metadata publikasi dan ringkasan pembaca setelah naskah disetujui.','Anda adalah asisten penerbit digital. Buat metadata, ringkasan, kata kunci, dan rekomendasi kategori. Jangan menerbitkan artikel. Pastikan judul tidak menyesatkan dan tandai kebutuhan persetujuan editor.',8)
on conflict (code) do nothing;

-- Helper role functions avoid recursive RLS lookups.
create or replace function public.current_user_role() returns text
language sql stable security definer set search_path=public
as $$ select role from public.profiles where id=auth.uid() and is_active=true limit 1 $$;
create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path=public
as $$ select coalesce(public.current_user_role() in ('super_admin','editor','reporter','ad_manager'),false) $$;
create or replace function public.is_editor() returns boolean
language sql stable security definer set search_path=public
as $$ select coalesce(public.current_user_role() in ('super_admin','editor'),false) $$;
create or replace function public.is_super_admin() returns boolean
language sql stable security definer set search_path=public
as $$ select coalesce(public.current_user_role()='super_admin',false) $$;
create or replace function public.is_ad_manager() returns boolean
language sql stable security definer set search_path=public
as $$ select coalesce(public.current_user_role() in ('super_admin','ad_manager'),false) $$;

-- Atomic quota reservation. Edge Function calls this with service-role credentials only.
create or replace function public.reserve_ai_daily_quota(p_day date,p_limit integer)
returns boolean language plpgsql security definer set search_path=public
as $$
declare current_count integer;
begin
  if coalesce(current_setting('request.jwt.claim.role',true),'') <> 'service_role' then
    raise exception 'service role required';
  end if;
  perform pg_advisory_xact_lock(hashtext('ruang_opini_ai_daily_quota_'||p_day::text));
  insert into public.ai_daily_counters(day_key,reserved_count) values(p_day,0) on conflict(day_key) do nothing;
  select reserved_count into current_count from public.ai_daily_counters where day_key=p_day for update;
  if current_count >= greatest(1,least(p_limit,5)) then return false; end if;
  update public.ai_daily_counters set reserved_count=reserved_count+1,updated_at=now() where day_key=p_day;
  return true;
end $$;
revoke all on function public.reserve_ai_daily_quota(date,integer) from public,anon,authenticated;
grant execute on function public.reserve_ai_daily_quota(date,integer) to service_role;

-- RLS on every table.
alter table public.profiles enable row level security;
alter table public.categories enable row level security;
alter table public.articles enable row level security;
alter table public.submissions enable row level security;
alter table public.comments enable row level security;
alter table public.ads enable row level security;
alter table public.site_pages enable row level security;
alter table public.nav_items enable row level security;
alter table public.ai_employees enable row level security;
alter table public.ai_runs enable row level security;
alter table public.ai_daily_counters enable row level security;
alter table public.site_settings enable row level security;
alter table public.source_feeds enable row level security;
alter table public.audit_logs enable row level security;

-- Profiles
create policy "Users can read own profile" on public.profiles for select to authenticated using(id=auth.uid() or public.is_super_admin());
create policy "Super admins manage profiles" on public.profiles for all to authenticated using(public.is_super_admin()) with check(public.is_super_admin());
-- Categories
create policy "Public reads active categories" on public.categories for select to anon,authenticated using(is_active=true or public.is_staff());
create policy "Editors manage categories" on public.categories for all to authenticated using(public.is_editor()) with check(public.is_editor());
-- Articles
create policy "Public reads published articles" on public.articles for select to anon,authenticated using(status='published' or public.is_staff());
create policy "Editors create articles" on public.articles for insert to authenticated with check(public.is_editor());
create policy "Editors update articles" on public.articles for update to authenticated using(public.is_editor()) with check(public.is_editor());
create policy "Editors delete articles" on public.articles for delete to authenticated using(public.is_editor());
-- Public submissions: no anonymous read/update/delete.
create policy "Public can submit verified-length information" on public.submissions for insert to anon,authenticated with check(
  length(trim(sender_name)) between 2 and 120 and length(trim(contact)) between 3 and 160
  and length(trim(title)) between 5 and 180 and length(trim(content)) between 40 and 20000
  and (source_url is null or source_url like 'https://%')
);
create policy "Editorial staff read submissions" on public.submissions for select to authenticated using(public.current_user_role() in ('super_admin','editor','reporter'));
create policy "Editors update submissions" on public.submissions for update to authenticated using(public.is_editor()) with check(public.is_editor());
-- Comments, pending by default; anti-spam challenge requires an additional server-side CAPTCHA function before open launch.
create policy "Public reads approved comments" on public.comments for select to anon,authenticated using(status='approved' or public.is_staff());
create policy "Editors moderate comments" on public.comments for update to authenticated using(public.is_editor()) with check(public.is_editor());
create policy "Editors delete comments" on public.comments for delete to authenticated using(public.is_editor());
-- Ads: paid, active, and within schedule are public; ad managers administer.
create policy "Public sees currently active paid ads" on public.ads for select to anon,authenticated using(status='active' and payment_status='paid' and now() between starts_at and ends_at);
create policy "Ad managers manage ads" on public.ads for all to authenticated using(public.is_ad_manager()) with check(public.is_ad_manager());
-- Pages and nav
create policy "Public reads published pages" on public.site_pages for select to anon,authenticated using(status='published' or public.is_editor());
create policy "Editors manage pages" on public.site_pages for all to authenticated using(public.is_editor()) with check(public.is_editor());
create policy "Public reads enabled menu" on public.nav_items for select to anon,authenticated using(is_enabled=true or public.is_editor());
create policy "Editors manage menu" on public.nav_items for all to authenticated using(public.is_editor()) with check(public.is_editor());
-- AI staff and activity
create policy "Staff read AI employees" on public.ai_employees for select to authenticated using(public.is_staff());
create policy "Super admins configure AI employees" on public.ai_employees for update to authenticated using(public.is_super_admin()) with check(public.is_super_admin());
create policy "Staff read AI runs" on public.ai_runs for select to authenticated using(public.is_staff());
-- Site settings
create policy "Staff read site settings" on public.site_settings for select to authenticated using(public.is_staff());
create policy "Super admins update site settings" on public.site_settings for update to authenticated using(public.is_super_admin()) with check(public.is_super_admin());
-- Source feeds
create policy "Editors manage source feeds" on public.source_feeds for all to authenticated using(public.is_editor()) with check(public.is_editor());
-- Audit is append-only from authenticated staff; no update/delete policy is provided.
create policy "Staff read audit logs" on public.audit_logs for select to authenticated using(public.is_staff());
create policy "Staff insert audit logs" on public.audit_logs for insert to authenticated with check(public.is_staff() and actor_id=auth.uid());

-- Helpful indexes
create index if not exists articles_public_feed_idx on public.articles(status,published_at desc);
create index if not exists articles_category_idx on public.articles(category,status);
create index if not exists submissions_status_date_idx on public.submissions(status,created_at desc);
create index if not exists ai_runs_date_idx on public.ai_runs(created_at desc);
create index if not exists ads_public_schedule_idx on public.ads(status,payment_status,starts_at,ends_at);

-- ADMIN BOOTSTRAP (run after creating the first user in Supabase Auth):
-- 1) Create user in Authentication > Users (do NOT enable public sign-up).
-- 2) Copy that user's UUID, then run the following query with the actual UUID:
-- insert into public.profiles(id,full_name,role,is_active)
-- values ('00000000-0000-0000-0000-000000000000','Master Admin','super_admin',true);
-- Never paste passwords into SQL or chat.


-- Public editorial media bucket: only authenticated editors can upload/manage.
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('ruang-opini-media','ruang-opini-media',true,26214400,array['image/jpeg','image/png','image/webp','video/mp4','application/pdf'])
on conflict (id) do update set public=true,file_size_limit=26214400,allowed_mime_types=excluded.allowed_mime_types;
create policy "Public reads published editorial media" on storage.objects for select to anon,authenticated using(bucket_id='ruang-opini-media');
create policy "Editors upload editorial media" on storage.objects for insert to authenticated with check(bucket_id='ruang-opini-media' and public.is_editor());
create policy "Editors update editorial media" on storage.objects for update to authenticated using(bucket_id='ruang-opini-media' and public.is_editor()) with check(bucket_id='ruang-opini-media' and public.is_editor());
create policy "Editors delete editorial media" on storage.objects for delete to authenticated using(bucket_id='ruang-opini-media' and public.is_editor());


-- Maintain updated_at fields when managed records change.
create or replace function public.set_updated_at()
returns trigger language plpgsql set search_path=public
as $$ begin new.updated_at=now(); return new; end $$;
create trigger profiles_set_updated_at before update on public.profiles for each row execute function public.set_updated_at();
create trigger articles_set_updated_at before update on public.articles for each row execute function public.set_updated_at();
create trigger submissions_set_updated_at before update on public.submissions for each row execute function public.set_updated_at();
create trigger site_pages_set_updated_at before update on public.site_pages for each row execute function public.set_updated_at();
create trigger ai_employees_set_updated_at before update on public.ai_employees for each row execute function public.set_updated_at();
create trigger site_settings_set_updated_at before update on public.site_settings for each row execute function public.set_updated_at();
