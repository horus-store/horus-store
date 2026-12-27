-- ============================================================
--  حورس ستور – مخطط قاعدة البيانات على Supabase (PostgreSQL)
--  شغّل هذا الملف مرة واحدة من: Supabase Dashboard → SQL Editor → New query → Run
--  يتوافق مع محوّل Supabase الموجود في assets/js/storage.js (createSupabaseAdapter)
--  آمن لإعادة التشغيل على قاعدة موجودة (يضيف الأعمدة/الجداول الجديدة فقط).
-- ============================================================

-- 1) جدول المنتجات (القطع)
create table if not exists public.products (
  id            text primary key,
  name          text not null,
  category      text not null default 'cpu',
  condition     text not null default 'new' check (condition in ('new', 'used')),
  stock         integer not null default 0 check (stock >= 0),
  availability  text not null default 'available' check (availability in ('available', 'reserved', 'sold_out')),
  warranty      text not null default '',
  price         numeric(12, 2) not null default 0 check (price >= 0),
  old_price     numeric(12, 2),
  shipping_type text not null default 'variable' check (shipping_type in ('variable', 'fixed')),
  shipping_cost numeric(12, 2) not null default 0 check (shipping_cost >= 0),
  image         text not null default '',
  image_fit     text not null default 'contain' check (image_fit in ('contain', 'cover')),
  specs         jsonb not null default '[]'::jsonb,
  created_at    timestamptz not null default now()
);

-- ترقية قواعد البيانات القديمة: إضافة أعمدة الشحن للمنتجات
alter table public.products add column if not exists shipping_type text not null default 'variable';
alter table public.products add column if not exists shipping_cost numeric(12, 2) not null default 0;

create index if not exists products_category_idx on public.products (category);
create index if not exists products_condition_idx on public.products (condition);

-- 2) جدول طلبات الحجز
create table if not exists public.orders (
  id                text primary key,
  customer          jsonb not null default '{}'::jsonb,
  items             jsonb not null default '[]'::jsonb,
  subtotal          numeric(12, 2) not null default 0,
  shipping_enabled  boolean not null default true,
  shipping_cost     numeric(12, 2) not null default 0,   -- للطلبات الجديدة: مجموع الشحن الثابت فقط (المتغير = 0)
  shipping_mode     text not null default 'fixed' check (shipping_mode in ('pickup', 'variable', 'fixed', 'mixed')),
  shipping_variable boolean not null default false,
  total             numeric(12, 2) not null default 0,
  status            text not null default 'pending' check (status in ('pending', 'delivered', 'cancelled')),
  stock_restored    boolean not null default false,
  created_at        timestamptz not null default now()
);

-- ترقية قواعد البيانات القديمة: أعمدة نوع الشحن في الطلبات
alter table public.orders add column if not exists shipping_mode text not null default 'fixed';
alter table public.orders add column if not exists shipping_variable boolean not null default false;

create index if not exists orders_status_idx on public.orders (status);
create index if not exists orders_created_at_idx on public.orders (created_at desc);

-- 3) جدول «بيع بالوسيط» – قطع العملاء المعروضة بالوسيط ومتابعة تأكيدها كل 15 يوم
create table if not exists public.consignments (
  id                text primary key,
  seller_name       text not null default '',
  seller_phone      text not null default '',
  item_name         text not null default '',
  condition         text not null default '',
  price             numeric(12, 2),
  notes             text not null default '',
  status            text not null default 'available',
  source            text not null default 'admin' check (source in ('admin', 'website')),
  created_at        timestamptz not null default now(),
  last_confirmed_at timestamptz not null default now()
);

create index if not exists consignments_last_confirmed_idx on public.consignments (last_confirmed_at);

-- 4) جدول الإعدادات (صف واحد فقط id = 1)
create table if not exists public.settings (
  id          integer primary key default 1 check (id = 1),
  data        jsonb not null default '{}'::jsonb,
  updated_at  timestamptz not null default now()
);

-- ============================================================
--  Row Level Security
--  المتجر يعمل بمفتاح anon فقط (بدون Supabase Auth)، لذلك نسمح للـ anon
--  بالقراءة والكتابة على الجداول الأربعة. مناسبة لمتجر صغير/تجريبي.
--  للإنتاج: فعّل Supabase Auth للمسؤول وقيّد السياسات على authenticated فقط.
-- ============================================================
alter table public.products     enable row level security;
alter table public.orders       enable row level security;
alter table public.consignments enable row level security;
alter table public.settings     enable row level security;

drop policy if exists "products_public_all" on public.products;
create policy "products_public_all" on public.products
  for all to anon, authenticated using (true) with check (true);

drop policy if exists "orders_public_all" on public.orders;
create policy "orders_public_all" on public.orders
  for all to anon, authenticated using (true) with check (true);

drop policy if exists "consignments_public_all" on public.consignments;
create policy "consignments_public_all" on public.consignments
  for all to anon, authenticated using (true) with check (true);

drop policy if exists "settings_public_all" on public.settings;
create policy "settings_public_all" on public.settings
  for all to anon, authenticated using (true) with check (true);

-- ============================================================
--  ملاحظات مهمة
--  • أول مرة يفتح فيها المتجر وهو متصل بـ Supabase سيقوم تلقائياً بإنشاء
--    البيانات التجريبية (6 قطع + قطع وسيط تجريبية + الإعدادات) داخل الجداول.
--  • الصور المرفوعة من لوحة التحكم تُحفظ كـ Data URL داخل عمود image،
--    لذلك يُفضّل استخدام روابط صور (image URL) عند الاعتماد على Supabase.
--  • لا يوجد جدول مستخدمين: كلمة مرور لوحة التحكم تُحفظ كـ SHA-256 داخل
--    settings.data.adminPasswordHash (حماية واجهة فقط وليست بديلاً عن Auth).
--  • تكلفة الشحن: products.shipping_type = 'variable' (افتراضي، تُحدد حسب
--    المحافظة عند التواصل ولا تُضاف للإجمالي) أو 'fixed' مع shipping_cost.
--    orders.shipping_cost تحتوي الشحن الثابت فقط، و orders.shipping_variable
--    توضح وجود قطع بشحن متغير غير مضاف على total.
-- ============================================================
