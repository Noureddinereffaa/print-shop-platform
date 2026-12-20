import { NextResponse } from "next/server";
import { getCurrentSessionAccount, hashPin, isValidPin } from "@/lib/authServer";
import { getServiceSupabase } from "@/lib/pushServer";
import { AccountGroup, normalizePermissions } from "@/lib/permissions";

export const dynamic = "force-dynamic";

async function requireAdmin() {
  const acc = await getCurrentSessionAccount();
  if (!acc) return { error: NextResponse.json({ error: "غير مصرح" }, { status: 401 }) };
  if (acc.group_type !== "admin" && !acc.permissions.view_admin) {
    return { error: NextResponse.json({ error: "صلاحية الأدمن مطلوبة" }, { status: 403 }) };
  }
  return { acc };
}

export async function GET() {
  const check = await requireAdmin();
  if (check.error) return check.error;

  const db = getServiceSupabase();
  const { data, error } = await db
    .from("app_accounts")
    .select("id, username, label, group_type, pin_length, permissions, allowed_channel_ids, linked_user_id, active, failed_attempts, locked_until, last_login_at, sort_order, created_at")
    .order("sort_order", { ascending: true });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({
    accounts: (data ?? []).map((a: any) => ({
      ...a,
      permissions: normalizePermissions(a.permissions, a.group_type),
    })),
  });
}

export async function PATCH(req: Request) {
  const check = await requireAdmin();
  if (check.error) return check.error;

  try {
    const body = await req.json();
    const { id, label, pin, permissions, allowed_channel_ids, linked_user_id, active, unlock } = body;
    if (!id) return NextResponse.json({ error: "معرّف الحساب مطلوب" }, { status: 400 });

    const db = getServiceSupabase();
    const { data: existing } = await db.from("app_accounts").select("*").eq("id", id).maybeSingle();
    if (!existing) return NextResponse.json({ error: "الحساب غير موجود" }, { status: 404 });

    const patch: any = { updated_at: new Date().toISOString() };
    if (typeof label === "string" && label.trim()) patch.label = label.trim();
    if (typeof active === "boolean") {
      // منع تعطيل حساب الأدمن الوحيد
      if (existing.group_type === "admin" && !active) {
        return NextResponse.json({ error: "لا يمكن تعطيل حساب الأدمن الرئيسي" }, { status: 400 });
      }
      patch.active = active;
    }
    if (permissions && typeof permissions === "object") {
      patch.permissions = normalizePermissions(permissions, existing.group_type as AccountGroup);
    }
    if (allowed_channel_ids !== undefined) {
      patch.allowed_channel_ids =
        Array.isArray(allowed_channel_ids) && allowed_channel_ids.length > 0 ? allowed_channel_ids : null;
    }
    if (linked_user_id !== undefined) {
      patch.linked_user_id = linked_user_id || null;
    }
    if (unlock) {
      patch.failed_attempts = 0;
      patch.locked_until = null;
    }
    if (typeof pin === "string" && pin.trim().length > 0) {
      const cleanPin = pin.trim();
      if (!isValidPin(cleanPin)) {
        return NextResponse.json({ error: "يجب أن يتكوّن رمز PIN من 4 أو 6 أرقام فقط" }, { status: 400 });
      }
      patch.pin_hash = hashPin(cleanPin);
      patch.pin_length = cleanPin.length;
      patch.failed_attempts = 0;
      patch.locked_until = null;
    }

    const { data: updated, error } = await db
      .from("app_accounts")
      .update(patch)
      .eq("id", id)
      .select("id, username, label, group_type, pin_length, permissions, allowed_channel_ids, linked_user_id, active, failed_attempts, locked_until, last_login_at, sort_order")
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    await db.from("audit_log").insert({
      table_name: "app_accounts",
      record_id: id,
      field: pin ? "pin_and_settings_updated" : "settings_updated",
      old_value: existing.label,
      new_value: updated.label,
    });

    return NextResponse.json({
      ok: true,
      account: {
        ...updated,
        permissions: normalizePermissions(updated.permissions, updated.group_type),
      },
    });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const check = await requireAdmin();
  if (check.error) return check.error;

  try {
    const { label, group_type, pin, linked_user_id, permissions } = await req.json();
    const cleanPin = String(pin ?? "").trim();
    if (!label?.trim() || !["commercial", "serigraphe", "other"].includes(group_type)) {
      return NextResponse.json({ error: "الاسم ونوع الحساب مطلوبان" }, { status: 400 });
    }
    if (!isValidPin(cleanPin)) {
      return NextResponse.json({ error: "يجب أن يتكوّن رمز PIN من 4 أو 6 أرقام فقط" }, { status: 400 });
    }

    const username = `${group_type}_${Date.now().toString(36)}`;
    const db = getServiceSupabase();
    const { data, error } = await db
      .from("app_accounts")
      .insert({
        username,
        label: label.trim(),
        group_type,
        pin_hash: hashPin(cleanPin),
        pin_length: cleanPin.length,
        permissions: normalizePermissions(permissions, group_type as AccountGroup),
        linked_user_id: linked_user_id || null,
        active: true,
        sort_order: 50,
      })
      .select("id, username, label, group_type, pin_length, permissions, allowed_channel_ids, linked_user_id, active, sort_order")
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true, account: data });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
