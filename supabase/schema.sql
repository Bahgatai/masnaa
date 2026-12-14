-- مصنع (masnaa) — schema + seed
-- كل الوصول للجداول عن طريق الـedge function بمفتاح service_role، فمفيش سياسات للمستخدمين العاديين.

create extension if not exists pgcrypto;

create table if not exists public.masnaa_costs (
  id uuid primary key default gen_random_uuid(),
  route text not null check (route in ('print','workshop','factory')),
  key text not null,
  label_ar text not null,
  value numeric not null,
  unit text,
  source text,
  source_kind text not null default 'assumption' check (source_kind in ('published','assumption')),
  note_ar text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (route, key)
);

create table if not exists public.masnaa_estimates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  created_at timestamptz not null default now(),
  object_ar text,
  route text,
  payload jsonb,
  image_b64 text,
  file_name text,
  model text
);
create index if not exists masnaa_estimates_user_idx on public.masnaa_estimates (user_id, created_at desc);

create table if not exists public.masnaa_orders (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  user_id uuid not null,
  estimate_id uuid references public.masnaa_estimates(id) on delete set null,
  customer_name text not null,
  phone text not null,
  email text,
  notes text,
  quantity int not null default 1,
  tier text not null,
  tier_name text,
  route text,
  price_min numeric,
  price_max numeric,
  status text not null default 'pending_workshop',
  payload jsonb
);
create index if not exists masnaa_orders_user_idx on public.masnaa_orders (user_id, created_at desc);
create index if not exists masnaa_orders_created_idx on public.masnaa_orders (created_at desc);

alter table public.masnaa_costs enable row level security;
alter table public.masnaa_estimates enable row level security;
alter table public.masnaa_orders enable row level security;

-- ===== seed: جدول التكلفة =====
insert into public.masnaa_costs (route,key,label_ar,value,unit,source,source_kind,note_ar) values
('print','material_per_g','سعر جرام الطباعة (PLA/PETG)',3,'ج.م/جرام','Baseet 3D — baseet3d.com، «3 EGP a gram»، اتشاف 14 ديسمبر 2026','published','سعر البيع للجرام شامل الطباعة'),
('print','material_premium_per_g','سعر جرام الطباعة (خامة أفضل)',4,'ج.م/جرام','Creo 3D — creo-3d.com/ar/custom، «4 ج.م/جرام»، اتشاف 14 ديسمبر 2026','published',null),
('print','min_order','الحد الأدنى للطلب',50,'ج.م','Baseet 3D — baseet3d.com، «Minimum 50 EGP per order»','published',null),
('print','finishing_sanding','صنفرة للقطعة',40,'ج.م/قطعة','Creo 3D — صفحة الأسعار، «Sanding 40 ج.م»','published',null),
('print','finishing_paint','دهان للقطعة',120,'ج.م/قطعة','Creo 3D — صفحة الأسعار، «Painting 120 ج.م»','published',null),
('print','qty5_discount','خصم الكمية (5 قطع أو أكتر)',0.10,'نسبة','Creo 3D — «اطلب 5 قطع أو أكتر ووفّر 10%»','published',null),
('workshop','hour_rate','سعر ساعة تشغيل (CNC/ليزر)',250,'ج.م/ساعة','تقدير داخلي — محتاج عرض سعر من ورشة','assumption','بيتغير حسب الماكينة والمدينة'),
('workshop','setup_fee','تجهيز وتشغيل',150,'ج.م/طلب','تقدير داخلي — محتاج عرض سعر من ورشة','assumption',null),
('workshop','sheet_m2','خامة (أكريليك 3 مم)',900,'ج.م/م²','تقدير داخلي — محتاج عرض سعر من مورد','assumption','الخامة بتختلف جدًا حسب النوع والسماكة'),
('workshop','finishing_paint','تشطيب/دهان',200,'ج.م/قطعة','تقدير داخلي — محتاج عرض سعر من ورشة','assumption',null),
('workshop','small_piece_market','سعر سوق لقطعة أكريليك صغيرة (مرجع)',160,'ج.م/قطعة','cncfalcon.com — مقال 2026: «متوسط سعر قص قطعة أكريليك صغيرة من 120 إلى 200 جنيه»','published','مرجع للتحقق من معقولية الرقم'),
('factory','mold_cost','اسطمبة حقن (قطعة صغيرة، تجويف واحد)',65000,'ج.م','تقدير داخلي — محتاج عرض سعر من مصنع','assumption','المدى واسع جدًا حسب التعقيد'),
('factory','unit_cost','سعر القطعة خام (كمية كبيرة)',11,'ج.م/قطعة','تقدير داخلي — محتاج عرض سعر من مصنع','assumption',null),
('factory','moq','أقل كمية اقتصادية',3000,'قطعة','تقدير داخلي — محتاج عرض سعر من مصنع','assumption',null)
on conflict (route,key) do nothing;
