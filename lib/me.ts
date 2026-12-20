// lib/me.ts — ربط حساب الدخول (app_accounts + PIN) مع الاسم التنفيذي للعمل
import { supabase } from "@/lib/supabase";
import { AccountPermissions, DEFAULT_PERMISSIONS, SessionAccount } from "@/lib/permissions";

let cachedAccount: SessionAccount | null | undefined = undefined;
let inflightAccount: Promise<SessionAccount | null> | null = null;

export function clearSessionCache() {
  cachedAccount = undefined;
  inflightAccount = null;
}

export async function getSessionAccount(forceRefresh = false): Promise<SessionAccount | null> {
  if (typeof window === "undefined") return null;
  if (!forceRefresh && cachedAccount !== undefined) return cachedAccount;
  if (!forceRefresh && inflightAccount) return inflightAccount;

  inflightAccount = fetch("/api/auth/me", { cache: "no-store" })
    .then(async (r) => {
      if (!r.ok) return null;
      const data = await r.json();
      return (data?.account ?? null) as SessionAccount | null;
    })
    .catch(() => null)
    .finally(() => {
      inflightAccount = null;
    });

  const acc = await inflightAccount;
  cachedAccount = acc;
  return acc;
}

export async function logoutSession() {
  clearSessionCache();
  await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
  if (typeof window !== "undefined") {
    localStorage.removeItem("me_id");
    window.location.href = "/login";
  }
}

export async function getMe(): Promise<any | null> {
  const [acc, { data: users }] = await Promise.all([
    getSessionAccount(),
    supabase.from("users").select("*").eq("active", true),
  ]);

  const list = users ?? [];
  const pref = typeof window !== "undefined" ? localStorage.getItem("me_id") : null;

  let chosenUser: any = null;
  if (acc?.group_type === "other") {
    // الحساب المشترك يسمح باختيار الاسم التنفيذي فقط (دون رفع صلاحيات)
    chosenUser =
      list.find((u: any) => u.id === pref) ??
      list.find((u: any) => u.id === acc.linked_user_id) ??
      list.find((u: any) => u.role === "infographe") ??
      list[0];
  } else if (acc?.linked_user_id) {
    chosenUser = list.find((u: any) => u.id === acc.linked_user_id) ?? list[0];
  } else {
    chosenUser = list.find((u: any) => u.id === pref) ?? list.find((u: any) => u.role === "manager") ?? list[0];
  }

  if (!chosenUser && !acc) return null;

  const permissions: AccountPermissions = acc?.permissions ?? DEFAULT_PERMISSIONS;
  return {
    ...(chosenUser ?? { id: acc?.id, name: acc?.label, role: acc?.group_type }),
    role: acc?.group_type === "admin" ? "manager" : (chosenUser?.role ?? acc?.group_type ?? "commercial"),
    account: acc,
    permissions,
    is_admin: acc?.group_type === "admin" || Boolean(permissions.view_admin),
    allowed_channel_ids: acc?.allowed_channel_ids ?? null,
  };
}

export async function listUsers(): Promise<any[]> {
  const { data } = await supabase.from("users").select("id, name, role, active").eq("active", true);
  return data ?? [];
}

export function setActingUser(id: string) {
  if (typeof window !== "undefined") {
    localStorage.setItem("me_id", id);
  }
}
