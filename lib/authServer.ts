import crypto from "crypto";
import { cookies } from "next/headers";
import { getServiceSupabase } from "@/lib/pushServer";
import { AppAccountSession, DEFAULT_PERMISSIONS_BY_GROUP } from "@/lib/permissions";

export const SESSION_COOKIE_NAME = "ps_session";
const SESSION_TTL_SEC = 60 * 60 * 24 * 30; // 30 يوماً

function getSessionSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret) {
    // لا سرّ افتراضي: التوقيع بسرّ معروف = تزوير جلسات ممكن
    throw new Error("SESSION_SECRET غير مضبوط — لا يمكن إصدار جلسة");
  }
  return secret;
}

export function hashPin(pin: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(pin, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPin(pin: string, storedHash: string): boolean {
  const [salt, expectedHex] = (storedHash || "").split(":");
  if (!salt || !expectedHex) return false;
  const expectedBuf = Buffer.from(expectedHex, "hex");
  const actualBuf = crypto.scryptSync(pin, salt, expectedBuf.length);
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

export function signSessionToken(accountId: string): string {
  const exp = Math.floor(Date.now() / 1000) + SESSION_TTL_SEC;
  const payload = Buffer.from(JSON.stringify({ id: accountId, exp })).toString("base64url");
  const sig = crypto.createHmac("sha256", getSessionSecret()).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

export function verifySessionToken(token: string | undefined | null): { id: string; exp: number } | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  let expectedSig: string;
  try {
    expectedSig = crypto.createHmac("sha256", getSessionSecret()).update(payload).digest("base64url");
  } catch {
    return null;
  }
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!parsed?.id || !parsed?.exp || parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function getSessionAccount(): Promise<AppAccountSession | null> {
  const cookieStore = cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const parsed = verifySessionToken(token);
  if (!parsed) return null;

  const db = getServiceSupabase();
  const { data } = await db
    .from("app_accounts")
    .select("id, username, label, group_type, pin_length, permissions, allowed_channel_ids, linked_user_id, active, last_login_at")
    .eq("id", parsed.id)
    .eq("active", true)
    .maybeSingle();

  if (!data) return null;
  const defaults = DEFAULT_PERMISSIONS_BY_GROUP[data.group_type as keyof typeof DEFAULT_PERMISSIONS_BY_GROUP] ?? DEFAULT_PERMISSIONS_BY_GROUP.other;
  return {
    ...data,
    permissions: { ...defaults, ...(data.permissions ?? {}) },
    allowed_channel_ids: data.allowed_channel_ids ?? [],
  } as AppAccountSession;
}

// حماية بسيطة ضد التخمين في الذاكرة (5 محاولات فاشلة = قفل دقيقتين)
// ملاحظة: لا تعمل عبر عدة نسخ serverless — القفل الفعلي في DB (locked_until)
const attempts = new Map<string, { count: number; lockedUntil: number }>();

export function checkPinRateLimit(key: string): { allowed: boolean; waitSec: number } {
  const now = Date.now();
  const rec = attempts.get(key);
  if (rec && rec.lockedUntil > now) {
    return { allowed: false, waitSec: Math.ceil((rec.lockedUntil - now) / 1000) };
  }
  return { allowed: true, waitSec: 0 };
}

export function recordPinFailure(key: string) {
  const now = Date.now();
  const rec = attempts.get(key);
  const count = rec && rec.lockedUntil <= now ? rec.count + 1 : (rec?.count ?? 0) + 1;
  if (count >= 5) {
    attempts.set(key, { count: 0, lockedUntil: now + 2 * 60 * 1000 });
  } else {
    attempts.set(key, { count, lockedUntil: 0 });
  }
}

export function clearPinFailures(key: string) {
  attempts.delete(key);
}
