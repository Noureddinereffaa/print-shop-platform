"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/", label: "الرئيسية" },
  { href: "/impression", label: "Impression" },
  { href: "/serigraphie", label: "Sérigraphie" },
  { href: "/dashboard", label: "المخزون" },
  { href: "/mytasks", label: "مهامي" },
];

export default function NavBar() {
  const path = usePathname();
  return (
    <>
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/90 backdrop-blur">
        <nav className="mx-auto flex max-w-7xl items-center gap-1 overflow-x-auto px-3 py-2 sm:px-6">
          {LINKS.map((l) => (
            <Link key={l.href} href={l.href}
              className={"whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold sm:text-sm " + (path === l.href ? "bg-rose-600 text-white" : "text-slate-600 hover:bg-slate-100")}>
              {l.label}
            </Link>
          ))}
          <Link href="/settings" className="mr-auto rounded-lg px-3 py-1.5 text-sm text-slate-500 hover:bg-slate-100">⚙</Link>
        </nav>
      </header>
      {/* شريط سفلي للجوال */}
      <nav className="fixed inset-x-0 bottom-0 z-40 flex border-t border-slate-200 bg-white sm:hidden">
        {LINKS.map((l) => (
          <Link key={l.href} href={l.href}
            className={"flex-1 py-3 text-center text-[10px] font-bold " + (path === l.href ? "text-rose-600" : "text-slate-400")}>
            {l.label.split(" ")[0]}
          </Link>
        ))}
      </nav>
    </>
  );
}
