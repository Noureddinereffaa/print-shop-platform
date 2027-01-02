import { NextResponse } from "next/server";
import { getServiceSupabase } from "@/lib/pushServer";
import { getSessionAccount, hashPin } from "@/lib/authServer";
import { AccountGroup, DEFAULT_PERMISSIONS_BY_GROUP } from "@/lib/permissions";

export const dynamic = "force-dynamic";

async function requireAdmin() {
  const me = await getSessionAccount();
  if (!me || (!me.permissions.view_admin && me.group_type !== "admin")) {
    return null;
  }
  return me;
}

export async function GET() {
  const me = await requireAdmin();
  if (!me) return NextResponse.json({ error: "غير مصرح — للأدمن فقط" }, { status: 403 });

  const db = getServiceSupabase();
  const { data, error } = await db
    .from("app_accounts")
    .select("id, username, label, group_type, pin_length, permissions, allowed_channel_ids, linked_user_id, active, failed_attempts, locked_until, last_login_at, sort_order, created_at")
    .order("sort_order", { ascending: true });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json(
    { accounts: data ?? [] },
    { headers: { "Cache-Control": "no-store, no-cache, must-revalidate" } }
  );
}

export async function PATCH(req: Request) {
  const me = await requireAdmin();
  if (!me) return NextResponse.json({ error: "غير مصرح — للأدمن فقط" }, { status: 403 });

  try {
    const body = await req.json();
    const { id, label, group_type, permissions, allowed_channel_ids, linked_user_id, active, unlock } = body;
    const rawNewPin = body.new_pin !== undefined ? body.new_pin : body.pin;
    if (!id) return NextResponse.json({ error: "id مطلوب" }, { status: 400 });

    const patch: any = { updated_at: new Date().toISOString() };
    if (typeof label === "string" && label.trim()) patch.label = label.trim();
    if (group_type && ["admin", "commercial", "serigraphe", "other"].includes(group_type)) patch.group_type = group_type;
    if (permissions && typeof permissions === "object") patch.permissions = permissions;
    if (allowed_channel_ids === null) patch.allowed_channel_ids = [];
    else if (Array.isArray(allowed_channel_ids)) patch.allowed_channel_ids = allowed_channel_ids;
    if (linked_user_id !== undefined) patch.linked_user_id = linked_user_id || null;
    if (typeof active === "boolean") {
      // منع تعطيل حساب الأدمن نفسه عن طريق الخطأ
      if (id === me.id && !active) {
        return NextResponse.json({ error: "لا يمكنك تعطيل حسابك الحالي" }, { status: 400 });
      }
      patch.active = active;
    }

    if (unlock === true) {
      patch.failed_attempts = 0;
      patch.locked_until = null;
    }

    if (rawNewPin !== undefined && String(rawNewPin).trim() !== "") {
      const cleanPin = String(rawNewPin).trim();
      if (!/^\d{4}(\d{2})?$/.test(cleanPin)) {
        return NextResponse.json({ error: "رمز PIN يجب أن يكون 4 أو 6 أرقام بالضبط" }, { status: 400 });
      }
      patch.pin_hash = hashPin(cleanPin);
      patch.pin_length = cleanPin.length;
      patch.failed_attempts = 0;
      patch.locked_until = null;
    }

    const db = getServiceSupabase();
    const { data, error } = await db
      .from("app_accounts")
      .update(patch)
      .eq("id", id)
      .select("id, username, label, group_type, pin_length, permissions, allowed_channel_ids, linked_user_id, active, last_login_at, sort_order")
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true, account: data });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const me = await requireAdmin();
  if (!me) return NextResponse.json({ error: "غير مصرح — للأدمن فقط" }, { status: 403 });

  try {
    const body = await req.json();
    const label = String(body.label ?? "").trim();
    const group_type: AccountGroup = ["admin", "commercial", "serigraphe", "other"].includes(body.group_type)
      ? body.group_type
      : "other";
    const cleanPin = String(body.pin ?? "").trim();
    if (!label || !/^\d{4}(\d{2})?$/.test(cleanPin)) {
      return NextResponse.json({ error: "الاسم ورمز PIN (4 أو 6 أرقام) مطلوبان" }, { status: 400 });
    }

    const username =
      String(body.username ?? "").trim().toLowerCase().replace(/[^a-z0-9_-]/g, "") ||
      `${group_type}_${Date.now().toString().slice(-4)}`;

    const db = getServiceSupabase();
    const { data, error } = await db
      .from("app_accounts")
      .insert({
        username,
        label,
        group_type,
        pin_hash: hashPin(cleanPin),
        pin_length: cleanPin.length,
        permissions: body.permissions ?? DEFAULT_PERMISSIONS_BY_GROUP[group_type],
        allowed_channel_ids: Array.isArray(body.allowed_channel_ids) ? body.allowed_channel_ids : [],
        linked_user_id: body.linked_user_id || null,
        active: true,
        sort_order: Number(body.sort_order ?? 50),
      })
      .select("id, username, label, group_type, pin_length, permissions, allowed_channel_ids, linked_user_id, active, sort_order")
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true, account: data });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const me = await requireAdmin();
  if (!me) return NextResponse.json({ error: "غير مصرح — للأدمن فقط" }, { status: 403 });

  try {
    const url = new URL(req.url);
    const id = url.searchParams.get("id")?.trim();
    if (!id) return NextResponse.json({ error: "id مطلوب" }, { status: 400 });
    if (id === me.id) {
      return NextResponse.json({ error: "لا يمكنك حذف حسابك الحالي أثناء تسجيل الدخول به" }, { status: 400 });
    }

    const db = getServiceSupabase();
    await db.from("orders").update({ created_by_account_id: null }).eq("created_by_account_id", id);

    const { error } = await db.from("app_accounts").delete().eq("id", id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    return NextResponse.json({ ok: true });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
