import type { Metadata, Viewport } from "next";
import NavBar from "@/components/NavBar";
import "./globals.css";

export const metadata: Metadata = {
  title: "منصة إدارة طلبات المطبعة",
  description: "Impression Numérique + Sérigraphie + المخزون والملخص",
  manifest: "/manifest.json",
};

export const viewport: Viewport = { themeColor: "#e11d48" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl">
      <body className="min-h-screen bg-slate-50 pb-16 text-slate-900 sm:pb-0">
        <NavBar />
        {children}
      </body>
    </html>
  );
}
