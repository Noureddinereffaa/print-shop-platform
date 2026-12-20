import { NextRequest, NextResponse } from "next/server";

const SESSION_COOKIE_NAME = "ps_session";

function base64UrlToUint8Array(b64u: string): Uint8Array {
  const pad = "=".repeat((4 - (b64u.length % 4)) % 4);
  const b64 = (b64u + pad).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(b64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function uint8ArrayToBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function verifyTokenEdge(token: string | undefined): Promise<{ aid: string; grp: string; exp: number } | null> {
  if (!token || !token.includes(".")) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;

  try {
    const secret = process.env.SESSION_SECRET || "dev_printshop_session_secret_change_in_prod";
    const enc = new TextEncoder();
    const key = await crypto.subtle.importKey(
      "raw",
      enc.encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"]
    );
    const mac = await crypto.subtle.sign("HMAC", key, enc.encode(body));
    const expected = uint8ArrayToBase64Url(new Uint8Array(mac));
    if (sig !== expected) return null;

    const jsonStr = new TextDecoder().decode(base64UrlToUint8Array(body));
    const payload = JSON.parse(jsonStr);
    if (!payload?.aid || !payload?.exp || payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // السماح بالملفات الثابتة، PWA، ومسارات الفحص/المصادقة/التذكيرات المحمية بمفتاح سري
  if (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/api/health") ||
    pathname.startsWith("/api/auth") ||
    pathname.startsWith("/api/cron/reminders") ||
    pathname.startsWith("/api/notify") ||
    pathname === "/sw.js" ||
    pathname === "/manifest.json" ||
    pathname.startsWith("/icon-") ||
    pathname === "/favicon.ico"
  ) {
    return NextResponse.next();
  }

  const token = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = await verifyTokenEdge(token);

  // صفحة الدخول
  if (pathname === "/login") {
    return NextResponse.next();
  }

  // حماية مسارات API الأخرى
  if (pathname.startsWith("/api/")) {
    if (!session) {
      return NextResponse.json({ error: "غير مصرح — يرجى تسجيل الدخول" }, { status: 401 });
    }
    if (pathname.startsWith("/api/admin/") && session.grp !== "admin") {
      return NextResponse.json({ error: "صلاحية المدير مطلوبة" }, { status: 403 });
    }
    return NextResponse.next();
  }

  // إعادة توجيه أي صفحة بدون جلسة صالحة إلى /login
  if (!session) {
    const loginUrl = req.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.search = "";
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image).*)"],
};
