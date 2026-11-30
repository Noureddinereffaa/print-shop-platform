# منصة إدارة طلبات المطبعة

نظام واحد مترابط يستبدل ملفَّي Excel (Impression 2026 وSérigraphie 2026): إدخال ذكي، مخزون ديناميكي بوصفات استهلاك (BOM)، ربط تلقائي بين الصفحتين، إشعارات تلقائية، محرك أتمتة، وأدوار وصلاحيات.

## بنية المشروع

| المسار | الوصف |
|---|---|
| docs/plan.md | خطة البناء الكاملة (13 قسماً) |
| docs/build-prompt.md | البرومبت الرئيسي لأدوات البناء |
| supabase/schema.sql | مخطط قاعدة البيانات الكامل: جداول، أنواع، Views لدفتر الحركات، فهارس، RLS |
| src/ | وحدات المنطق المستمدة من النموذج الحي: types, lib (utils, bom), data (seed), components |
| demo/print-shop-demo.tsx | النموذج الحي الموحّد (مرجع المنطق والواجهة) |
| app/ | تطبيق Next.js الإنتاجي (App Router, RTL, PWA) |
| lib/supabase.ts | عميل Supabase |

## التشغيل

```bash
npm install
cp .env.example .env.local   # ثم املأ مفاتيح Supabase
npm run dev
```

وقاعدة البيانات: نفّذ supabase/schema.sql في SQL Editor داخل مشروع Supabase.

## حالة المشروع

- [x] تحليل ملفي Excel (من لقطات الشاشة وتأكيد المدير)
- [x] نموذج حي تفاعلي كامل
- [x] إعادة هيكلة الكود إلى وحدات src + مخطط Supabase
- [x] هيكل مشروع Next.js الإنتاجي (App Router + PWA manifest)
- [ ] توصيل الصفحات بSupabase (مراحل البناء 1-6 في docs/plan.md)
- [ ] استكمال بيانات ورقة Stock من الملفين الأصليين
