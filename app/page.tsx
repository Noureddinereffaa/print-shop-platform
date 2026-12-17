"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function HomePage() {
  const router = useRouter();
  useEffect(() => {
    router.replace("/impression");
  }, [router]);

  return (
    <main className="flex min-h-[60vh] items-center justify-center text-sm text-slate-400">
      جارٍ التوجيه إلى صفحة الطلبات…
    </main>
  );
}
