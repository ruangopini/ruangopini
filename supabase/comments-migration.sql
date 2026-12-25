begin;

-- Tabel komentar. Jika tabel sudah ada, data yang lama dipertahankan.
create table if not exists public.comments (
  id uuid primary key default gen_random_uuid(),
  article_id uuid not null references public.articles(id) on delete cascade,
  display_name text not null,
  body text not null,
  status text not null default 'pending',
  created_at timestamptz not null default now(),
  constraint comments_status_check check (status in ('pending','approved','hidden','rejected')),
  constraint comments_name_length_check check (char_length(btrim(display_name)) between 1 and 80),
  constraint comments_body_length_check check (char_length(btrim(body)) between 5 and 2000)
);

alter table public.comments add column if not exists display_name text;
alter table public.comments add column if not exists body text;
alter table public.comments add column if not exists status text default 'pending';
alter table public.comments add column if not exists created_at timestamptz default now();

create index if not exists comments_article_status_created_idx
  on public.comments(article_id,status,created_at);

alter table public.comments enable row level security;

drop policy if exists "Public can read approved comments" on public.comments;
create policy "Public can read approved comments"
  on public.comments for select to anon, authenticated
  using (status='approved');

drop policy if exists "Editors manage comments" on public.comments;
create policy "Editors manage comments"
  on public.comments for all to authenticated
  using (public.is_editor()) with check (public.is_editor());

-- Komentar publik hanya boleh dimasukkan melalui Edge Function (service role).
revoke insert on public.comments from anon, authenticated;
grant select on public.comments to anon, authenticated;
grant select, update, delete on public.comments to authenticated;

-- Tantangan CAPTCHA: jawaban hanya disimpan dalam bentuk hash, bukan teks asli.
create table if not exists public.comment_challenges (
  id uuid primary key,
  ip_hash text not null,
  answer_hash text not null,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists comment_challenges_expiry_idx
  on public.comment_challenges(expires_at);
alter table public.comment_challenges enable row level security;
revoke all on public.comment_challenges from anon, authenticated;
grant select, insert, update, delete on public.comment_challenges to service_role;

-- Penyimpanan batas kiriman; alamat IP hanya disimpan sebagai hash oleh Edge Function.
create table if not exists public.comment_rate_limits (
  ip_hash text not null,
  action text not null,
  window_started_at timestamptz not null default now(),
  request_count integer not null default 0,
  primary key(ip_hash,action)
);
alter table public.comment_rate_limits enable row level security;
revoke all on public.comment_rate_limits from anon, authenticated;
grant select, insert, update, delete on public.comment_rate_limits to service_role;
grant insert on public.comments to service_role;

-- Atomic rate limiter agar permintaan serentak tidak melewati ambang batas.
create or replace function public.check_comment_rate_limit(
  p_ip_hash text,
  p_action text,
  p_limit integer,
  p_window_seconds integer
) returns boolean
language plpgsql
security definer
set search_path=public
as $$
declare v_count integer;
begin
  insert into public.comment_rate_limits(ip_hash,action,window_started_at,request_count)
  values(p_ip_hash,p_action,now(),1)
  on conflict(ip_hash,action) do update set
    window_started_at = case
      when public.comment_rate_limits.window_started_at + make_interval(secs=>p_window_seconds) <= now()
      then now() else public.comment_rate_limits.window_started_at end,
    request_count = case
      when public.comment_rate_limits.window_started_at + make_interval(secs=>p_window_seconds) <= now()
      then 1 else public.comment_rate_limits.request_count + 1 end
  returning request_count into v_count;
  return v_count <= p_limit;
end;
$$;
revoke all on function public.check_comment_rate_limit(text,text,integer,integer) from public, anon, authenticated;
grant execute on function public.check_comment_rate_limit(text,text,integer,integer) to service_role;

commit;
