// components/NavBar.tsx — شريط التنقل الرئيسي (الأدوار تُمرر من الجلسة في الإنتاج)
"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/impression", label: "Impression Numérique" },
  { href: "/serigraphie", label: "Sérigraphie" },
  { href: "/dashboard", label: "الملخص والمخزون" },
  { href: "/mytasks", label: "مهامي" },
  { href: "/settings", label: "⚙ الإعدادات" },
];

export default function NavBar() {
  const path = usePathname();
  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/90 backdrop-blur">
      <nav className="mx-auto flex max-w-7xl items-center gap-1 px-3 py-2 sm:px-6">
        {LINKS.map((l) => (
          <Link key={l.href} href={l.href}
            className={"rounded-lg px-3 py-1.5 text-xs font-semibold sm:text-sm " + (path === l.href ? "bg-rose-600 text-white" : "text-slate-600 hover:bg-slate-100")}>
            {l.label}
          </Link>
        ))}
      </nav>
    </header>
  );
}
