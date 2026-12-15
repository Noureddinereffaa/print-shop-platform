// lib/me.ts — "المستخدم الفاعل" في الوضع المفتوح (بلا تسجيل دخول)
// يُخترى من الإعدادات ويُحفظ في الجهاز؛ كل حركة وتسجيل يُنسب إليه
import { supabase } from "@/lib/supabase";

export async function getMe(): Promise<any | null> {
  const pref = typeof window !== "undefined" ? localStorage.getItem("me_id") : null;
  const { data } = await supabase.from("users").select("*").eq("active", true);
  if (!data?.length) return null;
  return data.find((u: any) => u.id === pref) ?? data.find((u: any) => u.role === "manager") ?? data[0];
}

export async function listUsers(): Promise<any[]> {
  const { data } = await supabase.from("users").select("id, name, role, active").eq("active", true);
  return data ?? [];
}

export function setActingUser(id: string) {
  localStorage.setItem("me_id", id);
}
