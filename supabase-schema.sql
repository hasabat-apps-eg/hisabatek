-- حساباتك: جداول الحسابات والبيانات + قواعد الأمان (RLS)
-- كل مستخدم بيقرأ ويكتب صفوفه بس، وصاحب التطبيق (بالإيميل) بيشوف الكل.

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  shop_name text default '',
  blocked boolean not null default false,
  updated_at timestamptz not null default now()
);

create table if not exists public.data_chunks (
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null,
  idx int not null,
  json text not null,
  n int not null default 0,
  primary key (user_id, kind, idx)
);

alter table public.profiles enable row level security;
alter table public.data_chunks enable row level security;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(auth.jwt() ->> 'email', '') = 'gamalabdalrhman71@gmail.com';
$$;

drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select
  using (auth.uid() = id or public.is_admin());

drop policy if exists profiles_insert on public.profiles;
create policy profiles_insert on public.profiles for insert
  with check (auth.uid() = id and blocked = false);

drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update
  using (auth.uid() = id or public.is_admin())
  with check (auth.uid() = id or public.is_admin());

create or replace function public.protect_blocked() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.blocked is distinct from old.blocked and not public.is_admin() then
    new.blocked := old.blocked;
  end if;
  return new;
end $$;

drop trigger if exists profiles_protect_blocked on public.profiles;
create trigger profiles_protect_blocked before update on public.profiles
for each row execute function public.protect_blocked();

drop policy if exists chunks_all on public.data_chunks;
create policy chunks_all on public.data_chunks for all
  using (auth.uid() = user_id or public.is_admin())
  with check (auth.uid() = user_id or public.is_admin());

create or replace function public.on_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email) values (new.id, new.email)
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute function public.on_new_user();

-- أعمدة إضافية بيستخدمها التطبيق
alter table public.profiles add column if not exists meta text default '{}';
alter table public.profiles add column if not exists updated_ms bigint not null default 0;

-- ══════════════════════════════════════════════════════════════
-- نسخة 1.7: مزامنة على مستوى السجل (records)
-- كل صنف/فاتورة/عميل/مصروف/دفعة صف لوحده بمعرّف مولّد على الجهاز،
-- فوقت التعديل بيحدد مين يكسب، والحذف بيتسجّل شاهدة (deleted).
-- server_ms وقت السيرفر: عليه بيتحدد «الجديد» اللي الجهاز ينزّله.
-- ══════════════════════════════════════════════════════════════

create table if not exists public.records (
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null,
  id text not null,
  json text not null default '{}',
  updated_ms bigint not null default 0,
  deleted boolean not null default false,
  deleted_ms bigint not null default 0,
  server_ms timestamptz not null default now(),
  primary key (user_id, kind, id)
);

create index if not exists records_pull_idx on public.records (user_id, server_ms);

alter table public.records enable row level security;

drop policy if exists records_all on public.records;
create policy records_all on public.records for all
  using (auth.uid() = user_id or public.is_admin())
  with check (auth.uid() = user_id or public.is_admin());

-- وقت السيرفر بيتكتب لوحده مع كل كتابة (مش ساعة الجهاز)،
-- والنسخة الأقدم من نفس السجل ما بتكتبش فوق الأحدث
create or replace function public.records_touch() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.updated_ms < old.updated_ms then
    return null;
  end if;
  new.server_ms := now();
  return new;
end $$;

drop trigger if exists records_touch_trg on public.records;
create trigger records_touch_trg before insert or update on public.records
for each row execute function public.records_touch();

alter table public.profiles add column if not exists reset_ms bigint not null default 0;
alter table public.profiles add column if not exists shop_ms bigint not null default 0;
alter table public.profiles add column if not exists server_touch timestamptz not null default now();

create or replace function public.profiles_touch() returns trigger
language plpgsql set search_path = public as $$
begin
  new.server_touch := now();
  return new;
end $$;

drop trigger if exists profiles_touch_trg on public.profiles;
create trigger profiles_touch_trg before insert or update on public.profiles
for each row execute function public.profiles_touch();

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.records to authenticated;
grant select, insert, update, delete on public.data_chunks to authenticated;

-- حذف حساب نهائي (صاحب التطبيق بس): البيانات + حساب الدخول
create or replace function public.delete_account(target uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'not allowed';
  end if;
  if target = auth.uid() then
    raise exception 'cannot delete self';
  end if;
  delete from public.records where user_id = target;
  delete from public.data_chunks where user_id = target;
  delete from public.profiles where id = target;
  delete from auth.users where id = target;
end $$;

revoke all on function public.delete_account(uuid) from public;
grant execute on function public.delete_account(uuid) to authenticated;
