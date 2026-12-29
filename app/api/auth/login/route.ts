import { NextResponse } from "next/server";
import { getServiceSupabase } from "@/lib/pushServer";
import { SESSION_COOKIE_NAME, signSessionToken, verifyPin } from "@/lib/authServer";
import { DEFAULT_PERMISSIONS_BY_GROUP, firstAllowedRoute } from "@/lib/permissions";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const { accountId, pin } = await req.json();
    const cleanPin = String(pin ?? "").trim();

    if (!accountId || !/^\d{4}(\d{2})?$/.test(cleanPin)) {
      return NextResponse.json({ error: "أدخل رمز PIN صحيحاً (4 أو 6 أرقام)" }, { status: 400 });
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

    if (acc.locked_until && new Date(acc.locked_until).getTime() > Date.now()) {
      const sec = Math.ceil((new Date(acc.locked_until).getTime() - Date.now()) / 1000);
      return NextResponse.json({ error: `الحساب مقفل مؤقتاً (${sec} ثانية) بعد محاولات خاطئة` }, { status: 429 });
    }

    const ok = verifyPin(cleanPin, acc.pin_hash);
    if (!ok) {
      const nextFails = Number(acc.failed_attempts ?? 0) + 1;
      const lockedUntil = nextFails >= 5 ? new Date(Date.now() + 2 * 60 * 1000).toISOString() : null;
      await db
        .from("app_accounts")
        .update({
          failed_attempts: nextFails >= 5 ? 0 : nextFails,
          locked_until: lockedUntil,
          updated_at: new Date().toISOString(),
        })
        .eq("id", acc.id);
      return NextResponse.json(
        {
          error: lockedUntil
            ? "تم قفل الحساب لمدة دقيقتين بعد 5 محاولات خاطئة"
            : `رمز PIN غير صحيح (المحاولة ${nextFails}/5)`,
        },
        { status: 401 }
      );
    }

    const nowIso = new Date().toISOString();
    await db
      .from("app_accounts")
      .update({
        failed_attempts: 0,
        locked_until: null,
        last_login_at: nowIso,
        updated_at: nowIso,
      })
      .eq("id", acc.id);

    const defaults =
      DEFAULT_PERMISSIONS_BY_GROUP[acc.group_type as keyof typeof DEFAULT_PERMISSIONS_BY_GROUP] ??
      DEFAULT_PERMISSIONS_BY_GROUP.other;
    const permissions = { ...defaults, ...(acc.permissions ?? {}) };

    const sessionAccount = {
      id: acc.id,
      username: acc.username,
      label: acc.label,
      group_type: acc.group_type,
      pin_length: acc.pin_length,
      permissions,
      allowed_channel_ids: acc.allowed_channel_ids ?? [],
      linked_user_id: acc.linked_user_id,
      active: acc.active,
      last_login_at: nowIso,
    };

    const token = signSessionToken(acc.id);
    const isHttps = req.headers.get("x-forwarded-proto") === "https" || req.url.startsWith("https://");

    const res = NextResponse.json(
      {
        ok: true,
        account: sessionAccount,
        redirectTo: firstAllowedRoute(permissions),
      },
      { headers: { "Cache-Control": "no-store, no-cache, must-revalidate" } }
    );

    res.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: isHttps,
      path: "/",
      maxAge: 60 * 60 * 24 * 30,
    });

    return res;
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
