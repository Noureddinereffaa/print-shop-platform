// lib/supabase.ts — عميل Supabase (المتصفح) مع فحص بيئة واضح
// ⚠️ Next.js يمرر للمتصفح فقط المتغيرات المسبوقة بـ NEXT_PUBLIC_
// العميل يُنشأ دائماً (كي لا يفشل البناء)؛ وإن كانت البيئة ناقصة تظهر راية تشخيص في الرئيسية
import { createBrowserClient } from "@supabase/ssr";

export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
export const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";

export const SUPABASE_ENV_MISSING = !SUPABASE_URL || !SUPABASE_ANON_KEY;

export const supabase = createBrowserClient(
  SUPABASE_URL || "https://placeholder.supabase.co",
  SUPABASE_ANON_KEY || "public-anon-key-placeholder"
);
