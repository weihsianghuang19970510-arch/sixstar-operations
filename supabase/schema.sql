-- 六星便當｜營運管理
-- Supabase production schema
-- Run once in Supabase SQL Editor.

create extension if not exists pgcrypto;

create table if not exists public.stores (
  id text primary key,
  code text not null unique,
  name text not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.products (
  id text primary key,
  name text not null,
  category text not null check (category in ('main','side','ingredient','packaging','other')),
  reference_cost numeric(14,2) not null default 0,
  unit text not null default '份',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  role text not null default 'employee' check (role in ('super_admin','admin','manager','employee')),
  employee_id text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.user_store_access (
  user_id uuid not null references public.profiles(id) on delete cascade,
  store_id text not null references public.stores(id) on delete cascade,
  primary key (user_id, store_id)
);

create table if not exists public.app_settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id)
);

create table if not exists public.suppliers (
  id text primary key default gen_random_uuid()::text,
  name text not null unique,
  category text check (category in ('packaging','company','vegetable','frozen','other')),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.business_records (
  id text primary key default gen_random_uuid()::text,
  business_date date not null,
  store_id text not null references public.stores(id),
  revenue numeric(14,2) not null default 0,
  cash_amount numeric(14,2) not null default 0,
  electronic_payment_amount numeric(14,2) not null default 0,
  delivery_platform_amount numeric(14,2) not null default 0,
  employee_meal_card_amount numeric(14,2) not null default 0 check (employee_meal_card_amount >= 0),
  monthly_customer_amount numeric(14,2) not null default 0 check (monthly_customer_amount >= 0),
  pending_settlement_amount numeric(14,2) not null default 0 check (pending_settlement_amount >= 0),
  note text not null default '',
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint business_payment_match check (abs((cash_amount + electronic_payment_amount) - revenue) < 0.01)
);
create unique index if not exists business_records_store_date_unique_active
  on public.business_records(store_id, business_date)
  where deleted_at is null;

create table if not exists public.purchases (
  id text primary key default gen_random_uuid()::text,
  purchase_date date not null,
  store_id text not null references public.stores(id),
  category text not null check (category in ('packaging','company','vegetable','frozen','other')),
  supplier_name text not null,
  amount numeric(14,2) not null check (amount >= 0),
  note text not null default '',
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table if not exists public.waste_records (
  id text primary key default gen_random_uuid()::text,
  waste_date date not null,
  store_id text not null references public.stores(id),
  product_id text not null references public.products(id),
  product_name text not null,
  quantity numeric(14,3) not null check (quantity > 0),
  unit text not null,
  unit_cost numeric(14,2) not null check (unit_cost >= 0),
  total_cost numeric(14,2) not null check (total_cost >= 0),
  note text not null default '',
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table if not exists public.fixed_costs (
  id text primary key default gen_random_uuid()::text,
  month text not null check (month ~ '^\\d{4}-\\d{2}$'),
  store_id text not null references public.stores(id),
  rent numeric(14,2) not null default 0,
  water numeric(14,2) not null default 0,
  electricity numeric(14,2) not null default 0,
  gas numeric(14,2) not null default 0,
  internet numeric(14,2) not null default 0,
  telephone numeric(14,2) not null default 0,
  other numeric(14,2) not null default 0,
  other_description text not null default '',
  note text not null default '',
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique(store_id, month)
);

create table if not exists public.employees (
  id text primary key default gen_random_uuid()::text,
  name text not null,
  employee_type text not null check (employee_type in ('full_time','part_time')),
  position text not null check (position in ('staff','manager','admin')),
  status text not null default 'active' check (status in ('active','inactive')),
  primary_store_id text references public.stores(id),
  support_store_ids text[] not null default '{}',
  monthly_salary numeric(14,2),
  hourly_rate numeric(14,2),
  cost_multiplier_override numeric(8,4),
  email text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

alter table public.profiles
  add constraint profiles_employee_fk foreign key (employee_id) references public.employees(id) on delete set null;

create table if not exists public.schedules (
  id text primary key default gen_random_uuid()::text,
  schedule_date date not null,
  store_id text not null references public.stores(id),
  employee_id text not null references public.employees(id),
  shift_name text not null default '一般班',
  start_time time,
  end_time time,
  is_leave boolean not null default false,
  leave_type text,
  note text not null default '',
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create unique index if not exists schedules_employee_date_unique_active
  on public.schedules(employee_id, schedule_date)
  where deleted_at is null;

create table if not exists public.audit_logs (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users(id),
  action text not null,
  table_name text not null,
  record_id text,
  old_data jsonb,
  new_data jsonb,
  created_at timestamptz not null default now()
);

-- Helpers
create or replace function public.current_role()
returns text language sql stable security definer set search_path = public as $$
  select coalesce((select role from public.profiles where id = auth.uid() and active = true), 'employee');
$$;

create or replace function public.can_access_store(p_store_id text)
returns boolean language sql stable security definer set search_path = public as $$
  select
    public.current_role() in ('super_admin','admin')
    or exists (
      select 1 from public.user_store_access usa
      where usa.user_id = auth.uid() and usa.store_id = p_store_id
    );
$$;

create or replace function public.current_employee_id()
returns text language sql stable security definer set search_path = public as $$
  select employee_id from public.profiles where id = auth.uid() and active = true;
$$;

-- New auth user profile
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles(id, email, role)
  values (new.id, new.email, 'employee')
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute procedure public.handle_new_user();

-- Audit trigger
create or replace function public.audit_row_change()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.audit_logs(user_id, action, table_name, record_id, old_data, new_data)
  values (
    auth.uid(),
    tg_op,
    tg_table_name,
    coalesce((case when tg_op = 'DELETE' then old.id else new.id end)::text, null),
    case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) else null end,
    case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) else null end
  );
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

-- Seed stores
insert into public.stores(id, code, name, active) values
('S001','S001','南投集賢店',true),
('S002','S002','南投草屯店',true),
('S003','S003','南投平山團膳',true),
('S004','S004','台中大業店',true),
('S005','S005','中科台積電 A',true),
('S006','S006','中科台積電 B',true),
('S007','S007','台中后里美光',true),
('S008','S008','竹科台積一店',true)
on conflict (id) do nothing;

insert into public.products(id,name,category,reference_cost,unit,active) values
('P001','炸雞腿','main',45,'份',true),
('P002','滷雞腿','main',42,'份',true),
('P003','炸排骨','main',38,'份',true),
('P004','白飯','ingredient',8,'份',true),
('P005','餐盒','packaging',5,'個',true)
on conflict (id) do nothing;

insert into public.app_settings(key,value)
values ('system','{}'::jsonb)
on conflict (key) do nothing;

-- RLS
alter table public.stores enable row level security;
alter table public.products enable row level security;
alter table public.profiles enable row level security;
alter table public.user_store_access enable row level security;
alter table public.app_settings enable row level security;
alter table public.suppliers enable row level security;
alter table public.business_records enable row level security;
alter table public.purchases enable row level security;
alter table public.waste_records enable row level security;
alter table public.fixed_costs enable row level security;
alter table public.employees enable row level security;
alter table public.schedules enable row level security;
alter table public.audit_logs enable row level security;

-- Read shared reference data
create policy "stores authenticated read" on public.stores for select to authenticated using (true);
create policy "products authenticated read" on public.products for select to authenticated using (true);
create policy "suppliers authenticated read" on public.suppliers for select to authenticated using (true);
create policy "settings authenticated read" on public.app_settings for select to authenticated using (true);

-- Super admin writes settings/reference data
create policy "stores superadmin write" on public.stores for all to authenticated using (public.current_role()='super_admin') with check (public.current_role()='super_admin');
create policy "products superadmin write" on public.products for all to authenticated using (public.current_role()='super_admin') with check (public.current_role()='super_admin');
create policy "settings superadmin write" on public.app_settings for all to authenticated using (public.current_role()='super_admin') with check (public.current_role()='super_admin');
create policy "suppliers managers write" on public.suppliers for all to authenticated using (public.current_role() in ('super_admin','admin','manager')) with check (public.current_role() in ('super_admin','admin','manager'));

-- Profiles / access
create policy "profile own read" on public.profiles for select to authenticated using (id=auth.uid() or public.current_role() in ('super_admin','admin'));
create policy "profile superadmin manage" on public.profiles for all to authenticated using (public.current_role()='super_admin') with check (public.current_role()='super_admin');
create policy "store access own read" on public.user_store_access for select to authenticated using (user_id=auth.uid() or public.current_role() in ('super_admin','admin'));
create policy "store access superadmin manage" on public.user_store_access for all to authenticated using (public.current_role()='super_admin') with check (public.current_role()='super_admin');

-- Store-scoped operating data
create policy "business store read" on public.business_records for select to authenticated using (public.can_access_store(store_id));
create policy "business store insert" on public.business_records for insert to authenticated with check (public.can_access_store(store_id));
create policy "business store update" on public.business_records for update to authenticated using (public.can_access_store(store_id)) with check (public.can_access_store(store_id));

create policy "purchases store read" on public.purchases for select to authenticated using (public.can_access_store(store_id));
create policy "purchases store insert" on public.purchases for insert to authenticated with check (public.can_access_store(store_id));
create policy "purchases store update" on public.purchases for update to authenticated using (public.can_access_store(store_id)) with check (public.can_access_store(store_id));

create policy "waste store read" on public.waste_records for select to authenticated using (public.can_access_store(store_id));
create policy "waste store insert" on public.waste_records for insert to authenticated with check (public.can_access_store(store_id));
create policy "waste store update" on public.waste_records for update to authenticated using (public.can_access_store(store_id)) with check (public.can_access_store(store_id));

create policy "fixed store read" on public.fixed_costs for select to authenticated using (public.can_access_store(store_id));
create policy "fixed store insert" on public.fixed_costs for insert to authenticated with check (public.can_access_store(store_id));
create policy "fixed store update" on public.fixed_costs for update to authenticated using (public.can_access_store(store_id)) with check (public.can_access_store(store_id));

-- Employees / schedules
create policy "employees scoped read" on public.employees for select to authenticated using (
  public.current_role() in ('super_admin','admin')
  or public.can_access_store(primary_store_id)
  or id = public.current_employee_id()
);
create policy "employees admin write" on public.employees for all to authenticated using (public.current_role() in ('super_admin','admin')) with check (public.current_role() in ('super_admin','admin'));

create policy "schedules scoped read" on public.schedules for select to authenticated using (
  public.can_access_store(store_id) or employee_id = public.current_employee_id()
);
create policy "schedules managers write" on public.schedules for insert to authenticated with check (public.current_role() in ('super_admin','admin','manager') and public.can_access_store(store_id));
create policy "schedules managers update" on public.schedules for update to authenticated using (public.current_role() in ('super_admin','admin','manager') and public.can_access_store(store_id)) with check (public.current_role() in ('super_admin','admin','manager') and public.can_access_store(store_id));

create policy "audit superadmin read" on public.audit_logs for select to authenticated using (public.current_role()='super_admin');

-- Auditing for important tables
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['business_records','purchases','waste_records','fixed_costs','employees','schedules','app_settings']
  LOOP
    EXECUTE format('drop trigger if exists audit_%I on public.%I', t, t);
    EXECUTE format('create trigger audit_%I after insert or update or delete on public.%I for each row execute procedure public.audit_row_change()', t, t);
  END LOOP;
END $$;

-- IMPORTANT: After running this script, manually set the first owner profile to super_admin:
-- update public.profiles set role='super_admin' where email='YOUR_EMAIL@example.com';

-- ============================================================
-- V3: daily-profit dashboard, variable costs, company item master
-- ============================================================

alter table public.products add column if not exists code text;
alter table public.products add column if not exists packaging_spec text not null default '';
alter table public.products add column if not exists calculation_mode text not null default 'piece';
alter table public.products add column if not exists packages_per_case numeric(14,3);
alter table public.products add column if not exists units_per_package numeric(14,3);
alter table public.products add column if not exists grams_per_package numeric(14,3);
alter table public.products add column if not exists grams_per_portion numeric(14,3);
alter table public.products add column if not exists cost_confirmed boolean not null default false;
update public.products set code = id where code is null or code = '';
create unique index if not exists products_code_unique on public.products(code);

alter table public.purchases add column if not exists product_id text references public.products(id);
alter table public.purchases add column if not exists product_code text;
alter table public.purchases add column if not exists product_name text;
alter table public.purchases add column if not exists quantity numeric(14,3);
alter table public.purchases add column if not exists unit text;
alter table public.purchases add column if not exists unit_cost numeric(18,7);

alter table public.waste_records add column if not exists product_code text;

create table if not exists public.variable_costs (
  id text primary key default gen_random_uuid()::text,
  cost_date date not null,
  store_id text not null references public.stores(id),
  category_id text not null,
  description text not null default '',
  amount numeric(14,2) not null check (amount >= 0),
  note text not null default '',
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
alter table public.variable_costs enable row level security;

drop policy if exists "variable store read" on public.variable_costs;
drop policy if exists "variable store insert" on public.variable_costs;
drop policy if exists "variable store update" on public.variable_costs;
create policy "variable store read" on public.variable_costs for select to authenticated using (public.can_access_store(store_id));
create policy "variable store insert" on public.variable_costs for insert to authenticated with check (public.can_access_store(store_id));
create policy "variable store update" on public.variable_costs for update to authenticated using (public.can_access_store(store_id)) with check (public.can_access_store(store_id));

drop trigger if exists audit_variable_costs on public.variable_costs;
create trigger audit_variable_costs after insert or update or delete on public.variable_costs
for each row execute procedure public.audit_row_change();

insert into public.products(id,code,name,category,packaging_spec,calculation_mode,packages_per_case,units_per_package,grams_per_package,grams_per_portion,reference_cost,unit,cost_confirmed,active) values
('P001','P001','六星-裹粉預炸骨腿','main','10支/5包/箱','piece',5,10,null,null,35.38,'支',true,true),
('P002','P002','六星-裹粉預炸香雞排','main','5片/4包/箱','piece',4,5,null,null,35.59,'片',true,true),
('P003','P003','六星-全熟排骨(古早味)','main','10片/4包/箱','piece',4,10,null,null,21.51,'片',true,true),
('P004','P004','六星-加州田園雞腿排','main','10片/4包/箱','piece',4,10,null,null,34.2,'片',true,true),
('P005','P005','六星滷雞腿','main','10支/4包/箱','piece',5,10,null,null,32,'支',true,true),
('P006','P006','六星-日式豬排','main','10片/6包/箱','piece',6,10,null,null,20.8,'片',true,true),
('P007','P007','六星-濃厚日式咖哩雞(1KG)','ingredient','1KG/5包/箱','weight_to_portion',5,null,1000,null,0,'份',false,true),
('P008','P008','六星-泰式椒麻雞(雞腿肉)','main','5片/8包/箱','piece',8,5,null,null,34.32,'片',true,true),
('P009','P009','六星-泰式椒麻雞(醬汁)','ingredient','60g/100包/箱','weight_to_portion',100,null,60,50,6.3417375,'份',true,true),
('P010','P010','卜蜂泰式打拋豬肉醬','ingredient','1KG/12包/箱','weight_to_portion',12,null,1000,120,18.01,'份',true,true),
('P011','P011','泰式綠咖哩雞','main','150g/25包/箱','weight_to_portion',25,null,150,120,28.34,'份',true,true),
('P012','P012','白飯','ingredient','','weight_to_portion',null,null,null,200,5,'份',false,true),
('P013','P013','蒲燒鯛','main','10kg/55片/箱','piece',1,55,null,null,46.36,'片',true,true),
('P014','P014','鹽漬鮭魚','main','60片/箱','piece',15,4,null,null,38.75,'片',true,true)
on conflict (id) do update set
  code=excluded.code,
  name=excluded.name,
  category=excluded.category,
  packaging_spec=excluded.packaging_spec,
  calculation_mode=excluded.calculation_mode,
  packages_per_case=excluded.packages_per_case,
  units_per_package=excluded.units_per_package,
  grams_per_package=excluded.grams_per_package,
  grams_per_portion=excluded.grams_per_portion,
  reference_cost=excluded.reference_cost,
  unit=excluded.unit,
  cost_confirmed=excluded.cost_confirmed,
  active=excluded.active;

-- ============================================================
-- V4.6: simplified brand-cost master + company purchase snapshots
-- ============================================================

alter table public.products add column if not exists units_per_box numeric(14,3);
alter table public.products add column if not exists units_per_pack numeric(14,3);
alter table public.products add column if not exists units_per_serving numeric(14,3);
alter table public.products alter column reference_cost type numeric(18,7) using reference_cost::numeric(18,7);

alter table public.purchases add column if not exists purchase_unit_id text;
alter table public.purchases add column if not exists cost_unit text;
alter table public.purchases add column if not exists cost_unit_id text;
alter table public.purchases add column if not exists conversion_factor numeric(18,7);
alter table public.purchases add column if not exists converted_quantity numeric(18,7);
alter table public.purchases add column if not exists calculated_amount numeric(18,7);
alter table public.purchases alter column unit_cost type numeric(18,7) using unit_cost::numeric(18,7);

insert into public.products(id,code,name,category,packaging_spec,units_per_box,units_per_pack,units_per_serving,reference_cost,unit,active) values
('P001','P001','六星-裹粉預炸骨腿','main','10支/5包/箱',5,10,null,35.38,'支',true),
('P002','P002','六星-裹粉預炸香雞排','main','5片/4包/箱',4,5,null,35.59,'片',true),
('P003','P003','六星-全熟排骨(古早味)','main','10片/4包/箱',4,10,null,21.51,'片',true),
('P004','P004','六星-加州田園雞腿排','main','10片/4包/箱',4,10,null,34.2,'片',true),
('P005','P005','六星滷雞腿','main','10支/4包/箱',4,10,null,32,'支',true),
('P006','P006','六星-日式豬排','main','10片/6包/箱',6,10,null,20.8,'片',true),
('P007','P007','六星-濃厚日式咖哩雞(1KG)','ingredient','1KG/5包/箱',5,1000,null,0,'份',true),
('P008','P008','六星-泰式椒麻雞(雞腿肉)','main','5片/8包/箱',8,5,null,34.32,'片',true),
('P009','P009','六星-泰式椒麻雞(醬汁)','ingredient','60g/100包/箱',100,60,50,6.3417375,'份',true),
('P010','P010','卜蜂泰式打拋豬肉醬','ingredient','1KG/12包/箱',12,1000,120,18.01,'份',true),
('P011','P011','泰式綠咖哩雞','main','150g/25包/箱',25,150,120,28.34,'份',true),
('P012','P012','白飯','ingredient','200g/份',null,null,200,5,'份',true),
('P013','P013','蒲燒鯛','main','10kg/55片/箱',1,55,null,46.36,'片',true),
('P014','P014','鹽漬鮭魚','main','60片/箱',15,4,null,38.75,'片',true)
on conflict (id) do update set
  code=excluded.code,
  name=excluded.name,
  category=excluded.category,
  packaging_spec=excluded.packaging_spec,
  units_per_box=excluded.units_per_box,
  units_per_pack=excluded.units_per_pack,
  units_per_serving=excluded.units_per_serving,
  reference_cost=excluded.reference_cost,
  unit=excluded.unit,
  active=excluded.active;
