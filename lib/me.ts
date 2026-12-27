// lib/me.ts — جلسة الحساب (PIN) + تحديد العامل التنفيذي للتسجيل
import { supabase } from "@/lib/supabase";
import { AccountPermissions, AppAccountSession, DEFAULT_PERMISSIONS_BY_GROUP } from "@/lib/permissions";

let cachedAccount: { data: AppAccountSession | null; at: number } | null = null;

export function clearAccountCache() {
  cachedAccount = null;
}

export async function getAccountSession(force = false): Promise<AppAccountSession | null> {
  if (typeof window === "undefined") return null;
  if (!force && cachedAccount && Date.now() - cachedAccount.at < 5000) {
    return cachedAccount.data;
  }
  try {
    const res = await fetch("/api/auth/me", { cache: "no-store" });
    if (!res.ok) {
      cachedAccount = { data: null, at: Date.now() };
      return null;
    }
    const json = await res.json();
    const acc = (json?.account ?? null) as AppAccountSession | null;
    cachedAccount = { data: acc, at: Date.now() };
    return acc;
  } catch {
    return null;
  }
}

export async function logoutAccount() {
  clearAccountCache();
  await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
  if (typeof window !== "undefined") {
    localStorage.removeItem("me_id");
    window.location.href = "/login";
  }
}

export const logoutSession = logoutAccount;

export async function getMe(): Promise<any | null> {
  const acc = await getAccountSession();
  const [{ data }] = await Promise.all([
    supabase.from("users").select("*").eq("active", true),
  ]);
  if (!data?.length) return null;

  // إصلاح: اختيار "المنفّذ" (me_id) من localStorage مسموح للأدمن فقط —
  // سابقاً أي حساب كان يستطيع نسب الحركات لعامل آخر عبر localStorage
  const perms: AccountPermissions = acc?.permissions ?? DEFAULT_PERMISSIONS_BY_GROUP.other;
  const canPickUser = Boolean(acc && (acc.group_type === "admin" || perms.view_admin || perms.override_stock));
  const pref = canPickUser && typeof window !== "undefined" ? localStorage.getItem("me_id") : null;

  const picked =
    (pref ? data.find((u: any) => u.id === pref) : null) ??
    (acc?.linked_user_id ? data.find((u: any) => u.id === acc.linked_user_id) : null) ??
    data.find((u: any) => u.role === "manager") ??
    data[0];

  const effectiveRole =
    acc?.group_type === "admin" || perms.view_admin || perms.override_stock
      ? "manager"
      : acc?.group_type === "serigraphe"
      ? "serigraphe"
      : acc?.group_type === "commercial"
      ? "commercial"
      : picked.role;

  return {
    ...picked,
    role: effectiveRole,
    account: acc,
    permissions: perms,
    allowed_channel_ids:
      Array.isArray(acc?.allowed_channel_ids) && acc.allowed_channel_ids.length > 0
        ? acc.allowed_channel_ids
        : null,
  };
}

export async function listUsers(): Promise<any[]> {
  const { data } = await supabase.from("users").select("id, name, role, active").eq("active", true);
  return data ?? [];
}

export function setActingUser(id: string) {
  localStorage.setItem("me_id", id);
}
