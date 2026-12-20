import { NextResponse } from "next/server";
import { getServiceSupabase } from "@/lib/pushServer";
import {
  isValidPin,
  sessionCookieOptions,
  signSessionToken,
  verifyPin,
} from "@/lib/authServer";
import { getHomeRouteForAccount, normalizePermissions } from "@/lib/permissions";

export const dynamic = "force-dynamic";

const MAX_FAILED = 5;
const LOCK_MINUTES = 2;

export async function POST(req: Request) {
  try {
    const { accountId, pin } = await req.json();
    const cleanPin = String(pin ?? "").trim();

    if (!accountId || !isValidPin(cleanPin)) {
      return NextResponse.json(
        { error: "أدخل رمز PIN صحيحاً مكوّناً من 4 أو 6 أرقام" },
        { status: 400 }
      );
    }

    const db = getServiceSupabase();
    const { data: acc, error } = await db
      .from("app_accounts")
      .select("*")
      .eq("id", accountId)
      .eq("active", true)
      .maybeSingle();

    if (error || !acc) {
      return NextResponse.json({ error: "الحساب غير موجود أو معطّل" }, { status: 404 });
    }

    // التحقق من القفل المؤقت بعد المحاولات الفاشلة
    if (acc.locked_until && new Date(acc.locked_until).getTime() > Date.now()) {
      const secs = Math.ceil((new Date(acc.locked_until).getTime() - Date.now()) / 1000);
      return NextResponse.json(
        { error: `الحساب مقفل مؤقتاً بسبب محاولات خاطئة — حاول بعد ${secs} ثانية` },
        { status: 429 }
      );
    }

    const ok = verifyPin(cleanPin, acc.pin_hash);
    if (!ok) {
      const fails = Number(acc.failed_attempts ?? 0) + 1;
      const lockedUntil =
        fails >= MAX_FAILED
          ? new Date(Date.now() + LOCK_MINUTES * 60 * 1000).toISOString()
          : null;

      await db
        .from("app_accounts")
        .update({ failed_attempts: lockedUntil ? 0 : fails, locked_until: lockedUntil })
        .eq("id", acc.id);

      await db.from("audit_log").insert({
        table_name: "app_accounts",
        record_id: acc.id,
        field: "login_failed",
        old_value: String(fails - 1),
        new_value: lockedUntil ? "locked_2m" : String(fails),
      });

      return NextResponse.json(
        {
          error: lockedUntil
            ? `تم قفل الحساب مؤقتاً لمدة ${LOCK_MINUTES} دقائق بعد ${MAX_FAILED} محاولات خاطئة`
            : `رمز PIN غير صحيح (محاولة ${fails}/${MAX_FAILED})`,
        },
        { status: 401 }
      );
    }

    // دخول ناجح
    await db
      .from("app_accounts")
      .update({
        failed_attempts: 0,
        locked_until: null,
        last_login_at: new Date().toISOString(),
      })
      .eq("id", acc.id);

    await db.from("audit_log").insert({
      table_name: "app_accounts",
      record_id: acc.id,
      field: "login_ok",
      new_value: acc.username,
    });

    const permissions = normalizePermissions(acc.permissions, acc.group_type);
    const sessionAcc = {
      id: acc.id,
      username: acc.username,
      label: acc.label,
      group_type: acc.group_type,
      pin_length: acc.pin_length,
      permissions,
      allowed_channel_ids:
        Array.isArray(acc.allowed_channel_ids) && acc.allowed_channel_ids.length > 0
          ? acc.allowed_channel_ids
          : null,
      linked_user_id: acc.linked_user_id ?? null,
      active: acc.active,
      last_login_at: new Date().toISOString(),
    };

    const token = signSessionToken({ aid: acc.id, grp: acc.group_type });
    const homeRoute = getHomeRouteForAccount(sessionAcc);

    const res = NextResponse.json({ ok: true, account: sessionAcc, homeRoute });
    res.cookies.set({ ...sessionCookieOptions(req), value: token });
    return res;
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
