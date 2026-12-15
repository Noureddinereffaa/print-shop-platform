// lib/supabase.ts — عميل Supabase (المتصفح) مع فحص بيئة واضح
// ⚠️ Next.js يمرر للمتصفح فقط المتغيرات المسبوقة بـ NEXT_PUBLIC_
// لو كانت ناقصة في Vercel: كل الشاشات تظهر فارغة بصمت — والراية في الرئيسية توضح السبب
import { createBrowserClient } from "@supabase/ssr";

export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
export const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";

export const SUPABASE_ENV_MISSING = !SUPABASE_URL || !SUPABASE_ANON_KEY;

export const supabase = SUPABASE_ENV_MISSING
  ? (undefined as unknown as ReturnType<typeof createBrowserClient>)
  : createBrowserClient(SUPABASE_URL, SUPABASE_ANON_KEY);
