import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const SESSION_COOKIE_NAME = "ps_session";

function base64UrlToUint8Array(b64url: string): Uint8Array {
  const b64 = b64url.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (b64url.length % 4)) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function uint8ArrayToBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function getSessionSecret(): string | null {
  // إلزامي: لا سرّ افتراضي بعد الآن — بدونه يُمنح الدخول لأي توقيع مزوّر
  return process.env.SESSION_SECRET || null;
}

async function verifyEdgeToken(token: string | undefined): Promise<boolean> {
  const secret = getSessionSecret();
  if (!secret || !token) return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [payloadB64, sigB64] = parts;
  try {
    const enc = new TextEncoder();
    const key = await crypto.subtle.importKey(
      "raw",
      enc.encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"]
    );
    const mac = await crypto.subtle.sign("HMAC", key, enc.encode(payloadB64));
    const expectedSig = uint8ArrayToBase64Url(new Uint8Array(mac));
    if (!constantTimeEqual(sigB64, expectedSig)) return false;
    const payloadJson = new TextDecoder().decode(base64UrlToUint8Array(payloadB64));
    const parsed = JSON.parse(payloadJson);
    return Boolean(parsed?.id && parsed?.exp && parsed.exp >= Math.floor(Date.now() / 1000));
  } catch (err) {
    console.error("[mw-auth] error:", err);
    return false;
  }
}

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // إعداد ناقص: لا تعمل الجلسة إطلاقاً بدون SESSION_SECRET
  if (!getSessionSecret()) {
    console.error("[mw-auth] SESSION_SECRET غير مضبوط — ارفض كل الطلبات");
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "خطأ إعداد الخادم: SESSION_SECRET مفقود" }, { status: 500 });
    }
    const errUrl = req.nextUrl.clone();
    errUrl.pathname = "/login";
    errUrl.searchParams.set("err", "config");
    return NextResponse.redirect(errUrl);
  }

  // السماح بالملفات الثابتة ومسارات النظام والدخول/الخروج وجلب بطاقات الدخول
  // (auth/me محمية بالجلسة، وnotify وcron/reminders محمية داخلياً بـ NOTIFY_SECRET)
  if (
    pathname.startsWith("/_next") ||
    pathname === "/api/auth/login" ||
    pathname === "/api/auth/logout" ||
    pathname === "/api/auth/accounts" ||
    pathname === "/api/cron/reminders" ||
    pathname === "/api/notify" ||
    pathname === "/api/health" ||
    pathname === "/login" ||
    pathname === "/sw.js" ||
    pathname === "/manifest.json" ||
    pathname.startsWith("/icon-") ||
    pathname === "/favicon.ico"
  ) {
    return NextResponse.next();
  }

  const token = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  const valid = await verifyEdgeToken(token);

  if (!valid) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "غير مصرح — يرجى تسجيل الدخول" }, { status: 401 });
    }
    const loginUrl = req.nextUrl.clone();
    loginUrl.pathname = "/login";
    if (pathname !== "/") loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image).*)"],
};
