// lib/authServer.ts — تشفير PIN (scrypt) وتوقيع/قراءة جلسة HttpOnly (HMAC-SHA256)
import crypto from "crypto";
import { cookies } from "next/headers";
import { getServiceSupabase } from "@/lib/pushServer";
import { normalizePermissions, SessionAccount } from "@/lib/permissions";

export const SESSION_COOKIE_NAME = "ps_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 14; // 14 يوماً

export function getSessionSecret(): string {
  return process.env.SESSION_SECRET || "dev_printshop_session_secret_change_in_prod";
}

export function isValidPin(pin: string): boolean {
  return /^\d{4}$/.test(pin) || /^\d{6}$/.test(pin);
}

export function hashPin(pin: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(pin, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyPin(pin: string, storedHash: string): boolean {
  if (!storedHash || !storedHash.includes(":")) return false;
  const [salt, keyHex] = storedHash.split(":");
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(pin, salt, 64);
  const keyBuf = Buffer.from(keyHex, "hex");
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export interface SessionPayload {
  aid: string; // app_accounts.id
  grp: string; // group_type
  exp: number; // unix timestamp (seconds)
}

function base64UrlEncode(input: string): string {
  return Buffer.from(input, "utf8").toString("base64url");
}

function base64UrlDecode(input: string): string {
  return Buffer.from(input, "base64url").toString("utf8");
}

export function signSessionToken(payload: Omit<SessionPayload, "exp">): string {
  const full: SessionPayload = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
  };
  const body = base64UrlEncode(JSON.stringify(full));
  const sig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(body)
    .digest("base64url");
  return `${body}.${sig}`;
}

export function verifySessionToken(token: string | undefined | null): SessionPayload | null {
  if (!token || !token.includes(".")) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const expected = crypto
    .createHmac("sha256", getSessionSecret())
    .update(body)
    .digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(base64UrlDecode(body)) as SessionPayload;
    if (!parsed.aid || !parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function getSessionAccountFromToken(token: string | undefined | null): Promise<SessionAccount | null> {
  const payload = verifySessionToken(token);
  if (!payload) return null;
  const db = getServiceSupabase();
  const { data } = await db
    .from("app_accounts")
    .select("id, username, label, group_type, pin_length, permissions, allowed_channel_ids, linked_user_id, active, last_login_at")
    .eq("id", payload.aid)
    .eq("active", true)
    .maybeSingle();
  if (!data) return null;
  return {
    ...data,
    permissions: normalizePermissions(data.permissions, data.group_type),
    allowed_channel_ids: Array.isArray(data.allowed_channel_ids) && data.allowed_channel_ids.length > 0 ? data.allowed_channel_ids : null,
  };
}

export async function getCurrentSessionAccount(): Promise<SessionAccount | null> {
  const token = cookies().get(SESSION_COOKIE_NAME)?.value;
  return getSessionAccountFromToken(token);
}

export function sessionCookieOptions(req: Request) {
  const proto = req.headers.get("x-forwarded-proto") || new URL(req.url).protocol.replace(":", "");
  return {
    name: SESSION_COOKIE_NAME,
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
    secure: proto === "https",
  };
}
