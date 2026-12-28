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

-- ══════════════════════════════════════════════════════════════
-- نسخة 1.9: المنيو الأونلاين + طلبات الزباين من غير حساب
-- • menu_links: لكل محل توكن عشوائي خاص بيه (مش معرّف الحساب).
-- • online_orders: طلبات الزباين. الزائر المجهول (anon) مالوش أي
--   صلاحية على الجداول خالص — لا قراية ولا كتابة — هو بينادي
--   دالتين بس: public_menu (تقرا المنيو) و place_online_order
--   (تعمل طلب واحد). الدالتين بيتحققوا من التوكن ومن الأسعار على
--   السيرفر، فمستحيل الزائر يغيّر سعر أو يكتب في أي حاجة تانية.
-- ══════════════════════════════════════════════════════════════

create or replace function public.safe_jsonb(t text) returns jsonb
language plpgsql immutable set search_path = public as $$
begin
  return coalesce(t, '{}')::jsonb;
exception when others then
  return '{}'::jsonb;
end $$;

create table if not exists public.menu_links (
  user_id uuid primary key references auth.users(id) on delete cascade,
  token text not null unique,
  enabled boolean not null default false,
  created_ms bigint not null default 0,
  updated_ms bigint not null default 0
);

create table if not exists public.online_orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  code text not null default '',
  created_at timestamptz not null default now(),
  status text not null default 'new',      -- new | imported | accepted | canceled
  otype text not null default 'dine',      -- dine | takeaway | delivery
  table_no text not null default '',
  customer_name text not null default '',
  customer_phone text not null default '',
  customer_address text not null default '',
  note text not null default '',
  items jsonb not null default '[]'::jsonb,
  total numeric not null default 0,
  sale_id text not null default '',
  ip_hash text not null default ''
);

create index if not exists online_orders_shop_idx on public.online_orders (user_id, created_at desc);
create index if not exists online_orders_ip_idx on public.online_orders (ip_hash, created_at desc);

alter table public.menu_links enable row level security;
alter table public.online_orders enable row level security;

drop policy if exists menu_links_owner on public.menu_links;
create policy menu_links_owner on public.menu_links for all
  using (auth.uid() = user_id or public.is_admin())
  with check (auth.uid() = user_id or public.is_admin());

drop policy if exists online_orders_read on public.online_orders;
create policy online_orders_read on public.online_orders for select
  using (auth.uid() = user_id or public.is_admin());

drop policy if exists online_orders_update on public.online_orders;
create policy online_orders_update on public.online_orders for update
  using (auth.uid() = user_id or public.is_admin())
  with check (auth.uid() = user_id or public.is_admin());

-- الزائر المجهول: مفيش أي صلاحية على الجداول
revoke all on public.menu_links from anon;
revoke all on public.online_orders from anon;
grant select, insert, update, delete on public.menu_links to authenticated;
grant select, update on public.online_orders to authenticated;

-- ── منيو المحل للزائر: بالتوكن بس، وبيرجّع بيانات المنيو فقط ──
create or replace function public.public_menu(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid;
  v_on boolean;
  v_name text := '';
  v_phone text := '';
  v_addr text := '';
  v_logo text := '';
  v_track boolean := true;
  v_shop jsonb := '{}'::jsonb;
  v_items jsonb := '[]'::jsonb;
begin
  if p_token is null or length(p_token) < 12 then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;

  select m.user_id, m.enabled into v_uid, v_on
    from public.menu_links m where m.token = p_token limit 1;
  if v_uid is null or not coalesce(v_on, false) then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;

  select coalesce(nullif(p.shop_name, ''), ''), public.safe_jsonb(p.meta)
    into v_name, v_shop
    from public.profiles p where p.id = v_uid;
  if v_shop ? 'shop' then v_shop := v_shop->'shop'; else v_shop := '{}'::jsonb; end if;
  v_phone := coalesce(v_shop->>'phone', '');
  v_addr := coalesce(v_shop->>'address', '');
  v_logo := coalesce(v_shop->>'logo', '');
  v_track := coalesce((v_shop->>'trackStock')::boolean, true);

  select coalesce(jsonb_agg(x.it order by x.cat, x.nm), '[]'::jsonb) into v_items
  from (
    select
      coalesce(r.j->>'cat', '') as cat,
      coalesce(r.j->>'name', '') as nm,
      jsonb_build_object(
        'pid', r.id,
        'name', coalesce(r.j->>'name', ''),
        'cat', coalesce(r.j->>'cat', ''),
        'price', coalesce((r.j->>'price')::numeric, 0),
        'unit', coalesce(r.j->>'unit', ''),
        'photo', coalesce(r.j->>'photo', ''),
        'variants', case when jsonb_typeof(r.j->'variants') = 'array' then r.j->'variants' else '[]'::jsonb end,
        'soldOut', (v_track and coalesce((r.j->>'stock')::numeric, 0) <= 0)
      ) as it
    from (
      select id, public.safe_jsonb(json) as j
      from public.records
      where user_id = v_uid and kind = 'products' and not deleted
    ) r
    where coalesce((r.j->>'active')::int, 1) <> 0
      and coalesce(r.j->>'name', '') <> ''
  ) x;

  return jsonb_build_object(
    'ok', true,
    'shop', jsonb_build_object('name', v_name, 'phone', v_phone, 'address', v_addr, 'logo', v_logo,
                               'kind', coalesce(nullif(v_shop->>'preset', ''), 'restaurant')),
    'items', v_items
  );
end $$;

-- ── استلام طلب من زائر: بيعيد حساب السعر من السيرفر، وبيعمل صف واحد بس ──
create or replace function public.place_online_order(p_token text, p_order jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid;
  v_on boolean;
  v_otype text;
  v_table text := '';
  v_name text := '';
  v_phone text := '';
  v_addr text := '';
  v_note text := '';
  v_items jsonb;
  v_lines jsonb := '[]'::jsonb;
  v_total numeric := 0;
  v_it jsonb;
  v_pid text;
  v_qty numeric;
  v_var text := '';
  v_price numeric;
  v_vprice numeric;
  v_rec jsonb;
  v_ip text;
  v_hash text;
  v_cnt int;
  v_id uuid;
  v_code text;
begin
  select m.user_id, m.enabled into v_uid, v_on
    from public.menu_links m where m.token = p_token limit 1;
  if v_uid is null or not coalesce(v_on, false) then
    return jsonb_build_object('ok', false, 'error', 'menu_off');
  end if;

  v_otype := coalesce(p_order->>'otype', '');
  if v_otype not in ('dine', 'takeaway', 'delivery') then
    return jsonb_build_object('ok', false, 'error', 'bad_type');
  end if;
  v_table := left(btrim(coalesce(p_order->>'table', '')), 12);
  v_name := left(btrim(coalesce(p_order->>'name', '')), 60);
  v_phone := left(btrim(coalesce(p_order->>'phone', '')), 20);
  v_addr := left(btrim(coalesce(p_order->>'address', '')), 200);
  v_note := left(btrim(coalesce(p_order->>'note', '')), 300);

  if v_otype = 'dine' and v_table = '' then
    return jsonb_build_object('ok', false, 'error', 'need_table');
  end if;
  if v_otype = 'delivery' and (v_name = '' or length(v_phone) < 6 or v_addr = '') then
    return jsonb_build_object('ok', false, 'error', 'need_info');
  end if;

  v_items := p_order->'items';
  if v_items is null or jsonb_typeof(v_items) <> 'array' or jsonb_array_length(v_items) = 0 then
    return jsonb_build_object('ok', false, 'error', 'empty');
  end if;
  if jsonb_array_length(v_items) > 40 then
    return jsonb_build_object('ok', false, 'error', 'too_many');
  end if;

  for v_it in select * from jsonb_array_elements(v_items) loop
    v_pid := v_it->>'pid';
    v_qty := coalesce((v_it->>'qty')::numeric, 0);
    v_var := left(btrim(coalesce(v_it->>'var', '')), 60);
    if v_pid is null or v_qty <= 0 or v_qty > 99 then
      return jsonb_build_object('ok', false, 'error', 'bad_qty');
    end if;
    select public.safe_jsonb(r.json) into v_rec
      from public.records r
      where r.user_id = v_uid and r.kind = 'products' and r.id = v_pid and not r.deleted
      limit 1;
    if v_rec is null or coalesce((v_rec->>'active')::int, 1) = 0 then
      return jsonb_build_object('ok', false, 'error', 'bad_item');
    end if;
    v_price := coalesce((v_rec->>'price')::numeric, 0);
    if v_var <> '' then
      if jsonb_typeof(v_rec->'variants') = 'array' then
        select (vv->>'price')::numeric into v_vprice
          from jsonb_array_elements(v_rec->'variants') vv
          where vv->>'label' = v_var limit 1;
        if v_vprice is not null and v_vprice > 0 then v_price := v_vprice; end if;
        if v_vprice is null then v_var := ''; end if;
      else
        v_var := '';
      end if;
    end if;
    v_total := v_total + v_price * v_qty;
    v_lines := v_lines || jsonb_build_object(
      'pid', v_pid,
      'name', coalesce(v_rec->>'name', ''),
      'unit', coalesce(v_rec->>'unit', ''),
      'qty', v_qty,
      'price', v_price,
      'cost', coalesce((v_rec->>'cost')::numeric, 0),
      'var', v_var
    );
  end loop;

  -- حدود بسيطة: لكل IP، ولكل محل في الدقيقة، وعدد الطلبات المفتوحة
  v_ip := coalesce((current_setting('request.headers', true)::json->>'x-forwarded-for'), '');
  v_hash := left(md5(coalesce(nullif(btrim(v_ip), ''), 'noip')), 16);
  select count(*) into v_cnt from public.online_orders o
    where o.ip_hash = v_hash and o.created_at > now() - interval '10 minutes';
  if v_cnt >= 30 then return jsonb_build_object('ok', false, 'error', 'rate'); end if;
  select count(*) into v_cnt from public.online_orders o
    where o.user_id = v_uid and o.created_at > now() - interval '1 minute';
  if v_cnt >= 30 then return jsonb_build_object('ok', false, 'error', 'busy'); end if;
  select count(*) into v_cnt from public.online_orders o
    where o.user_id = v_uid and o.status = 'new' and o.created_at > now() - interval '6 hours';
  if v_cnt >= 80 then return jsonb_build_object('ok', false, 'error', 'busy'); end if;

  v_code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 5));

  insert into public.online_orders
    (user_id, code, otype, table_no, customer_name, customer_phone, customer_address, note, items, total, ip_hash)
  values
    (v_uid, v_code, v_otype, v_table, v_name, v_phone, v_addr, v_note, v_lines, round(v_total, 2), v_hash)
  returning id into v_id;

  return jsonb_build_object('ok', true, 'id', v_id, 'code', v_code, 'total', round(v_total, 2));
end $$;

revoke all on function public.public_menu(text) from public;
revoke all on function public.place_online_order(text, jsonb) from public;
grant execute on function public.public_menu(text) to anon, authenticated;
grant execute on function public.place_online_order(text, jsonb) to anon, authenticated;
