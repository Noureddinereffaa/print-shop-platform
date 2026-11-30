import NavBar from "@/components/NavBar";

export default function Page() {
  return (
    <div>
      <NavBar />
      <main className="mx-auto max-w-7xl px-3 py-6 sm:px-6">
        <h1 className="mb-2 text-lg font-black">⚙ الإعدادات</h1>
        <p className="mb-6 text-sm text-slate-500">التحكم الكامل: القنوات، الفرق، الكتالوج والوصفات، قواعد الخصم، محرك الأتمتة</p>
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-400">
          تُوصل هذه الصفحة بجداول Supabase (order_lines وغيرها) وفق docs/plan.md — انسخ المنطق من demo/print-shop-demo.tsx
        </div>
      </main>
    </div>
  );
}
