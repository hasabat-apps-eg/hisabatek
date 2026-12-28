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
