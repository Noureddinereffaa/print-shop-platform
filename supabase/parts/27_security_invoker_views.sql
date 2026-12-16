-- ============================================================
-- 27_security_invoker_views.sql — إصلاح لتحذير Linter: security_definer_view
-- الـViews تُنفَّذ افتراضياً بصلاحية المالك (postgres) فتتجاوز RLS.
-- security_invoker = on يجعلها تفرض RLS على المستخدم المستعلم —
-- في الوضع المفتوح (الجزء 23) يرى anon كل شيء، وعند تفعيل المصادقة
-- ستُحترم الصلاحيات تلقائياً دون تعديل الـViews.
-- آمن لإعادة التنفيذ (idempotent).
-- ============================================================

-- 1) فرض RLS على الـViews الثلاثة المعلَّمة من الـLinter
alter view if exists public.stock_balances set (security_invoker = on);
alter view if exists public.stock_reserved set (security_invoker = on);
alter view if exists public.product_price_for_qty set (security_invoker = on);

-- 2) منح القراءة صراحة (بعض الـViews أُنشئت بعد الجزء 26 فقد لا تشملها
--    Default Privileges حسب من نفّذ الملفات)
grant select on public.stock_balances, public.stock_reserved,
                public.product_price_for_qty
  to anon, authenticated;
