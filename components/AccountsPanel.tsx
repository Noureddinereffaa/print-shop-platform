"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  AccountGroup,
  AccountPermissions,
  DEFAULT_PERMISSIONS_BY_GROUP,
  GROUP_BADGE,
  GROUP_LABEL,
  PERMISSION_META,
} from "@/lib/permissions";

export default function AccountsPanel({
  channels,
  users,
  userSpecialties = {},
  onFlash,
}: {
  channels: any[];
  users: any[];
  userSpecialties?: Record<string, string>;
  onFlash: (msg: string) => void;
}) {
  const [accounts, setAccounts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<any | null>(null);
  const [newPin, setNewPin] = useState("");
  const [saving, setSaving] = useState(false);

  // إضافة حساب جديد
  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState({
    label: "",
    group_type: "commercial" as AccountGroup,
    pin: "",
    linked_user_id: "",
  });

  const flashRef = useRef(onFlash);
  flashRef.current = onFlash;

  const loadAccounts = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await fetch("/api/admin/accounts", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) flashRef.current("خطأ: " + (data.error ?? "تعذّر تحميل الحسابات"));
      else setAccounts(data.accounts ?? []);
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAccounts(false);
  }, [loadAccounts]);

  const togglePermission = (key: keyof AccountPermissions) => {
    if (!editing || editing.group_type === "admin") return;
    setEditing({
      ...editing,
      permissions: { ...editing.permissions, [key]: !editing.permissions[key] },
    });
  };

  const toggleChannel = (channelId: string) => {
    if (!editing) return;
    const cur = new Set<string>(editing.allowed_channel_ids ?? []);
    if (cur.has(channelId)) cur.delete(channelId);
    else cur.add(channelId);
    const arr = Array.from(cur);
    setEditing({ ...editing, allowed_channel_ids: arr.length ? arr : null });
  };

  const saveEdit = async () => {
    if (!editing) return;
    if (newPin.trim() && !/^\d{4}$|^\d{6}$/.test(newPin.trim())) {
      onFlash("رمز PIN يجب أن يكون 4 أو 6 أرقام فقط");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/admin/accounts", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editing.id,
          label: editing.label,
          group_type: editing.group_type,
          new_pin: newPin.trim() || undefined,
          permissions: editing.permissions,
          allowed_channel_ids: editing.allowed_channel_ids ?? [],
          linked_user_id: editing.linked_user_id || null,
          active: editing.active,
        }),
      });
      const data = await res.json();
      if (!res.ok) onFlash("خطأ: " + data.error);
      else {
        onFlash("تم حفظ إعدادات الحساب ورمز PIN بنجاح ✓");
        setEditing(null);
        setNewPin("");
        loadAccounts();
      }
    } finally {
      setSaving(false);
    }
  };

  const createAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{4}$|^\d{6}$/.test(createForm.pin.trim())) {
      onFlash("رمز PIN يجب أن يكون 4 أو 6 أرقام فقط");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/admin/accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(createForm),
      });
      const data = await res.json();
      if (!res.ok) onFlash("خطأ: " + data.error);
      else {
        onFlash("تم إنشاء الحساب بنجاح ✓");
        setCreateOpen(false);
        setCreateForm({ label: "", group_type: "commercial", pin: "", linked_user_id: "" });
        loadAccounts();
      }
    } finally {
      setSaving(false);
    }
  };

  const unlockAccount = async (acc: any) => {
    const res = await fetch("/api/admin/accounts", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: acc.id, unlock: true }),
    });
    if (res.ok) {
      onFlash(`تم فك قفل الحساب "${acc.label}" ✓`);
      loadAccounts();
    }
  };

  const deleteAccount = async (acc: any) => {
    if (!confirm(`هل أنت متأكد من حذف الحساب "${acc.label}" نهائياً؟`)) return;
    const res = await fetch(`/api/admin/accounts?id=${encodeURIComponent(acc.id)}`, { method: "DELETE" });
    const data = await res.json();
    if (!res.ok) onFlash("خطأ: " + (data.error || "تعذر حذف الحساب"));
    else {
      onFlash(`تم حذف الحساب "${acc.label}" ✓`);
      loadAccounts();
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div>
          <div className="text-sm font-extrabold text-slate-900">
            🔐 إدارة حسابات الدخول (PIN) والصلاحيات ({accounts.length})
          </div>
          <div className="text-[11px] text-slate-500">
            تحكم كامل بأكواد الدخول (4 أو 6 أرقام)، صلاحيات كل صفحة وزر، وتخصيص القنوات لكل حساب كومرسيال
          </div>
        </div>
        <button
          onClick={() => setCreateOpen(true)}
          className="rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-extrabold text-white hover:bg-rose-700"
        >
          + إضافة حساب جديد
        </button>
      </div>

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-400">
          جارٍ تحميل الحسابات…
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {accounts.map((acc) => {
            const p = acc.permissions as AccountPermissions;
            const locked = acc.locked_until && new Date(acc.locked_until).getTime() > Date.now();
            const linked = users.find((u) => u.id === acc.linked_user_id);
            const activePages = PERMISSION_META.filter((m) => m.section === "pages" && p?.[m.key]).length;
            const activeActions = PERMISSION_META.filter((m) => m.section === "actions" && p?.[m.key]).length;

            return (
              <div
                key={acc.id}
                className={
                  "flex flex-col justify-between gap-3 rounded-2xl border bg-white p-4 shadow-sm transition " +
                  (!acc.active ? "border-slate-200 opacity-60" : locked ? "border-red-300 bg-red-50/30" : "border-slate-200")
                }
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-extrabold text-slate-900">{acc.label}</div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${GROUP_BADGE[acc.group_type as AccountGroup]}`}>
                          {GROUP_LABEL[acc.group_type as AccountGroup]}
                        </span>
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-bold text-slate-600">
                          PIN: {acc.pin_length} أرقام
                        </span>
                      </div>
                    </div>
                    <span
                      className={
                        "rounded-lg px-2 py-0.5 text-[10px] font-bold " +
                        (acc.active ? "bg-emerald-100 text-emerald-800" : "bg-slate-200 text-slate-600")
                      }
                    >
                      {acc.active ? "نشط" : "معطّل"}
                    </span>
                  </div>

                  <div className="rounded-xl bg-slate-50 px-3 py-2 text-[11px] text-slate-600 space-y-1">
                    <div>الصفحات المسموحة: <b>{activePages}/5</b> • الصلاحيات الحساسة: <b>{activeActions}/11</b></div>
                    <div>
                      القنوات: <b>{acc.allowed_channel_ids?.length ? `${acc.allowed_channel_ids.length} قنوات محددة` : "جميع القنوات"}</b>
                    </div>
                    {linked && <div>الاسم التنفيذي المرتبط: <b>{linked.name}</b></div>}
                    <div className="text-[10px] text-slate-400">
                      آخر دخول: {acc.last_login_at ? new Date(acc.last_login_at).toLocaleString("fr-FR") : "لم يدخل بعد"}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  <button
                    onClick={() => {
                      const defaults = DEFAULT_PERMISSIONS_BY_GROUP[acc.group_type as AccountGroup] ?? DEFAULT_PERMISSIONS_BY_GROUP.other;
                      setEditing({ ...acc, permissions: { ...defaults, ...(acc.permissions ?? {}) } });
                      setNewPin("");
                    }}
                    className="flex-1 rounded-xl bg-slate-900 py-2 text-xs font-extrabold text-white hover:bg-slate-800"
                  >
                    ⚙ تعديل PIN والصلاحيات
                  </button>
                  {locked && (
                    <button
                      onClick={() => unlockAccount(acc)}
                      className="rounded-xl bg-amber-500 px-3 py-2 text-xs font-bold text-white"
                    >
                      فك القفل
                    </button>
                  )}
                  <button
                    onClick={() => deleteAccount(acc)}
                    className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-600 hover:bg-rose-100"
                    title="حذف الحساب نهائياً"
                  >
                    🗑
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* مودال تعديل الحساب + PIN + الصلاحيات */}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3" onClick={() => setEditing(null)}>
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
              <div>
                <div className="text-sm font-extrabold text-slate-900">تعديل الحساب: {editing.label}</div>
                <div className="text-[11px] text-slate-400">{GROUP_LABEL[editing.group_type as AccountGroup]} • {editing.username}</div>
              </div>
              <button onClick={() => setEditing(null)} className="rounded-lg px-2 py-1 text-sm text-slate-400 hover:bg-slate-100">✕</button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
              {/* الاسم + PIN جديد + الحالة */}
              <div className="grid gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-bold text-slate-600">اسم الحساب الظاهر في شاشة الدخول</label>
                  <input
                    value={editing.label}
                    onChange={(e) => setEditing({ ...editing, label: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-bold text-slate-600">تغيير رمز PIN (4 أو 6 أرقام — اتركه فارغاً للإبقاء)</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    dir="ltr"
                    value={newPin}
                    onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ""))}
                    placeholder={`الحالي: ${editing.pin_length} أرقام`}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-center font-mono text-sm font-black tracking-widest"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-bold text-slate-600">الاسم التنفيذي المرتبط (لاختيار «مهامي»)</label>
                  <select
                    value={editing.linked_user_id ?? ""}
                    onChange={(e) => setEditing({ ...editing, linked_user_id: e.target.value || null })}
                    className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs"
                  >
                    <option value="">— اختيار حر من الفريق —</option>
                    {users.map((u) => (
                      <option key={u.id} value={u.id}>{u.name} ({userSpecialties[u.id] || u.role})</option>
                    ))}
                  </select>
                </div>
                {editing.group_type !== "admin" && (
                  <label className="flex items-center gap-2 pt-5 font-bold text-slate-700">
                    <input
                      type="checkbox"
                      checked={Boolean(editing.active)}
                      onChange={(e) => setEditing({ ...editing, active: e.target.checked })}
                      className="h-4 w-4 accent-emerald-600"
                    />
                    الحساب نشط ويُسمح له بالدخول
                  </label>
                )}
              </div>

              {/* صلاحيات الصفحات */}
              <div className="space-y-2">
                <div className="font-extrabold text-slate-800">1. صلاحيات الصفحات</div>
                <div className="grid gap-2 sm:grid-cols-2">
                  {PERMISSION_META.filter((m) => m.section === "pages").map((m) => {
                    const checked = Boolean(editing.permissions?.[m.key]);
                    return (
                      <label
                        key={m.key}
                        className={
                          "flex cursor-pointer items-center justify-between rounded-xl border px-3 py-2 font-bold transition " +
                          (checked ? "border-emerald-300 bg-emerald-50/70 text-emerald-900" : "border-slate-200 bg-white text-slate-500")
                        }
                      >
                        <span>{m.label}</span>
                        <input
                          type="checkbox"
                          disabled={editing.group_type === "admin"}
                          checked={checked}
                          onChange={() => togglePermission(m.key)}
                          className="h-4 w-4 accent-emerald-600"
                        />
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* صلاحيات العمليات الحساسة */}
              <div className="space-y-2">
                <div className="font-extrabold text-slate-800">2. صلاحيات العمليات الحساسة</div>
                <div className="grid gap-2 sm:grid-cols-2">
                  {PERMISSION_META.filter((m) => m.section === "actions").map((m) => {
                    const checked = Boolean(editing.permissions?.[m.key]);
                    return (
                      <label
                        key={m.key}
                        className={
                          "flex cursor-pointer items-center justify-between rounded-xl border px-3 py-2 font-bold transition " +
                          (checked ? "border-indigo-300 bg-indigo-50/70 text-indigo-900" : "border-slate-200 bg-white text-slate-500")
                        }
                      >
                        <span>{m.label}</span>
                        <input
                          type="checkbox"
                          disabled={editing.group_type === "admin"}
                          checked={checked}
                          onChange={() => togglePermission(m.key)}
                          className="h-4 w-4 accent-indigo-600"
                        />
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* تقييد القنوات المسموحة */}
              {editing.group_type !== "admin" && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-extrabold text-slate-800">3. تقييد القنوات (اختياري)</span>
                    {editing.allowed_channel_ids && (
                      <button
                        type="button"
                        onClick={() => setEditing({ ...editing, allowed_channel_ids: null })}
                        className="text-[11px] font-bold text-rose-600 hover:underline"
                      >
                        السماح بكل القنوات
                      </button>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    إذا لم تختر أي قناة، يرى الحساب جميع القنوات. اختر قنوات معينة لحصر عرض الطلبات بها.
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {channels.filter((c) => c.active).map((c) => {
                      const active = (editing.allowed_channel_ids ?? []).includes(c.id);
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => toggleChannel(c.id)}
                          className={
                            "rounded-full border px-3 py-1 text-[11px] font-bold transition " +
                            (active ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100")
                          }
                        >
                          {active ? "✓ " : ""}{c.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <div className="flex gap-2 border-t border-slate-100 px-5 py-3.5">
              <button
                disabled={saving}
                onClick={saveEdit}
                className="flex-1 rounded-xl bg-rose-600 py-2.5 text-xs font-extrabold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {saving ? "جارٍ الحفظ…" : "حفظ التغييرات"}
              </button>
              <button
                onClick={() => setEditing(null)}
                className="rounded-xl border border-slate-200 px-5 py-2.5 text-xs font-bold text-slate-600"
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}

      {/* مودال إضافة حساب جديد */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setCreateOpen(false)}>
          <form onSubmit={createAccount} onClick={(e) => e.stopPropagation()} className="w-full max-w-md space-y-3 rounded-2xl bg-white p-5 shadow-xl text-xs">
            <div className="text-sm font-extrabold text-slate-900">+ إنشاء حساب دخول جديد</div>
            <div>
              <label className="mb-1 block font-bold text-slate-600">اسم الحساب</label>
              <input
                required
                value={createForm.label}
                onChange={(e) => setCreateForm({ ...createForm, label: e.target.value })}
                placeholder="مثال: Commercial 5"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-bold"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block font-bold text-slate-600">المجموعة</label>
                <select
                  value={createForm.group_type}
                  onChange={(e) => setCreateForm({ ...createForm, group_type: e.target.value as AccountGroup })}
                  className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs"
                >
                  <option value="commercial">كومرسيال</option>
                  <option value="serigraphe">سيريغرافي</option>
                  <option value="other">عاملون آخرون</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block font-bold text-slate-600">رمز PIN (4 أو 6 أرقام)</label>
                <input
                  required
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  dir="ltr"
                  value={createForm.pin}
                  onChange={(e) => setCreateForm({ ...createForm, pin: e.target.value.replace(/\D/g, "") })}
                  placeholder="1234"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-center font-mono text-sm font-black"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block font-bold text-slate-600">ربط باسم تنفيذي (اختياري)</label>
              <select
                value={createForm.linked_user_id}
                onChange={(e) => setCreateForm({ ...createForm, linked_user_id: e.target.value })}
                className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs"
              >
                <option value="">— اختيار حر —</option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>{u.name} ({userSpecialties[u.id] || u.role})</option>
                ))}
              </select>
            </div>
            <div className="flex gap-2 pt-2">
              <button disabled={saving} className="flex-1 rounded-xl bg-rose-600 py-2.5 text-xs font-extrabold text-white">
                إنشاء الحساب
              </button>
              <button type="button" onClick={() => setCreateOpen(false)} className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold">
                إلغاء
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
