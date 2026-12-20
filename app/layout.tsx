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
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `if(typeof crypto!=="undefined"&&typeof crypto.randomUUID!=="function"){crypto.randomUUID=function(){return"10000000-1000-4000-8000-100000000000".replace(/[018]/g,function(c){return(c^crypto.getRandomValues(new Uint8Array(1))[0]&15>>c/4).toString(16)})}}`,
          }}
        />
      </head>
      <body className="min-h-screen bg-slate-50 pb-16 text-slate-900 sm:pb-0">
        <NavBar />
        {children}
      </body>
    </html>
  );
}
