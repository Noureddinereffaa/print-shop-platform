"use client";
import { useState } from "react";
import { supabase } from "@/lib/supabase";
import { AdminPanelController } from "@/components/admin/useAdminPanel";
import { ROLES } from "@/components/admin/adminConstants";

export default function AdminTeamSection({ ap }: { ap: AdminPanelController }) {
  const {
    users, onFlash, onReload,
    editUserId, setEditUserId, editUserForm, setEditUserForm,
    newUser, setNewUser,
    customRoles, setCustomRoles, userSpecialties, setUserSpecialties,
  } = ap;

  const [newRoleOpen, setNewRoleOpen] = useState(false);
  const [newRoleLabel, setNewRoleLabel] = useState("");
  const [newRoleBase, setNewRoleBase] = useState("serigraphe");
  const [savingRole, setSavingRole] = useState(false);
  const [newSpecialtyLabel, setNewSpecialtyLabel] = useState("");
  const [editSpecialtyLabel, setEditSpecialtyLabel] = useState("");

  // قيمة القائمة الموحدة: "base:infographe" أو "custom:<id>"
  const [selectedRoleKey, setSelectedRoleKey] = useState<string>("base:infographe");
  const [editRoleKey, setEditRoleKey] = useState<string>("base:infographe");

  const resolveRoleChoice = (key: string): { role: string; specialty: string | null } => {
    if (key.startsWith("custom:")) {
      const id = key.slice(7);
      const found = customRoles.find((r) => r.id === id);
      if (found) return { role: found.baseRole, specialty: found.label };
    }
    if (key.startsWith("base:")) {
      return { role: key.slice(5), specialty: null };
    }
    return { role: key, specialty: null };
  };

  const saveNewCustomRole = async () => {
    const label = newRoleLabel.trim();
    if (!label || savingRole) return;
    setSavingRole(true);
    try {
      const id = `role_${Date.now().toString(36)}`;
      const next = [...customRoles, { id, label, baseRole: newRoleBase }];
      const { error } = await supabase
        .from("settings")
        .upsert({ key: "custom_roles", value: { options: next } }, { onConflict: "key" });
      if (error) {
        onFlash("خطأ: " + error.message);
        return;
      }
      setCustomRoles(next);
      setSelectedRoleKey(`custom:${id}`);
      setNewUser({ ...newUser, role: newRoleBase });
      setNewSpecialtyLabel(label);
      setNewRoleLabel("");
      setNewRoleOpen(false);
      onFlash(`تمت إضافة التخصص "${label}" وربطه بالنظام ✓`);
    } finally {
      setSavingRole(false);
    }
  };

  const persistUserSpecialty = async (userId: string, specialty: string | null) => {
    const next = { ...userSpecialties };
    if (specialty) next[userId] = specialty;
    else delete next[userId];
    setUserSpecialties(next);
    await supabase.from("settings").upsert({ key: "user_specialties", value: next }, { onConflict: "key" });
  };

  return (
    <>
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm lg:col-span-2">
            <div className="mb-3 text-sm font-extrabold text-slate-800">إدارة أعضاء الفريق ({users.length})</div>
            <div className="space-y-1.5">
              {users.map((u) => {
                const customSpec = userSpecialties[u.id];
                const baseLabel = ROLES.find((r) => r.id === u.role)?.label ?? u.role;
                return (
                <div key={u.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs">
                  {editUserId === u.id ? (
                    <div className="flex flex-1 flex-wrap items-center gap-1.5">
                      <input value={editUserForm.name} onChange={(e) => setEditUserForm({ ...editUserForm, name: e.target.value })} className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-bold" />
                      <select
                        value={editRoleKey}
                        onChange={(e) => {
                          const k = e.target.value;
                          setEditRoleKey(k);
                          const res = resolveRoleChoice(k);
                          setEditUserForm({ ...editUserForm, role: res.role });
                          setEditSpecialtyLabel(res.specialty ?? "");
                        }}
                        className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs"
                      >
                        <optgroup label="الأدوار الأساسية">
                          {ROLES.map((r) => <option key={r.id} value={`base:${r.id}`}>{r.label}</option>)}
                        </optgroup>
                        {customRoles.length > 0 && (
                          <optgroup label="تخصصات مخصصة">
                            {customRoles.map((cr) => (
                              <option key={cr.id} value={`custom:${cr.id}`}>
                                {cr.label} ({ROLES.find((r) => r.id === cr.baseRole)?.label ?? cr.baseRole})
                              </option>
                            ))}
                          </optgroup>
                        )}
                      </select>
                      <input value={editUserForm.phone} onChange={(e) => setEditUserForm({ ...editUserForm, phone: e.target.value })} placeholder="هاتف واتساب" className="w-32 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs" />
                      <button
                        onClick={async () => {
                          const resolved = resolveRoleChoice(editRoleKey);
                          await supabase.from("users").update({
                            name: editUserForm.name.trim(),
                            role: resolved.role,
                            phone: editUserForm.phone.trim() || null,
                          }).eq("id", u.id);
                          await persistUserSpecialty(u.id, resolved.specialty ?? (editSpecialtyLabel.trim() || null));
                          setEditUserId(null);
                          onFlash("تم تحديث العضو ✓");
                          onReload();
                        }}
                        className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white"
                      >
                        حفظ
                      </button>
                      <button onClick={() => setEditUserId(null)} className="text-slate-400">إلغاء</button>
                    </div>
                  ) : (
                    <>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-extrabold text-slate-800">{u.name}</span>
                        {customSpec ? (
                          <span className="rounded bg-indigo-100 px-2 py-0.5 text-[10px] font-bold text-indigo-800">
                            {customSpec} • {baseLabel}
                          </span>
                        ) : (
                          <span className="rounded bg-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                            {baseLabel}
                          </span>
                        )}
                        {u.phone && <span className="font-mono text-[11px] text-slate-500">📱 {u.phone}</span>}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() => {
                            setEditUserId(u.id);
                            setEditUserForm({ name: u.name, role: u.role, phone: u.phone ?? "" });
                            const matchedCustom = customSpec
                              ? customRoles.find((cr) => cr.label === customSpec)
                              : null;
                            setEditRoleKey(matchedCustom ? `custom:${matchedCustom.id}` : `base:${u.role}`);
                            setEditSpecialtyLabel(customSpec ?? "");
                          }}
                          className="rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-bold text-slate-600 hover:border-rose-400"
                        >
                          تعديل
                        </button>
                        <button
                          onClick={async () => {
                            await supabase.from("users").update({ active: !u.active }).eq("id", u.id);
                            onReload();
                          }}
                          className={"rounded-lg px-2 py-0.5 text-[10px] font-bold " + (u.active ? "bg-emerald-100 text-emerald-800" : "bg-slate-200 text-slate-500")}
                        >
                          {u.active ? "نشط" : "معطل"}
                        </button>
                        <button
                          onClick={async () => {
                            if (!confirm(`هل أنت متأكد من حذف العضو "${u.name}" نهائياً؟`)) return;
                            const res = await fetch(`/api/admin/team?id=${encodeURIComponent(u.id)}`, { method: "DELETE" });
                            const data = await res.json();
                            if (!res.ok) {
                              onFlash("خطأ: " + (data.error || "تعذر الحذف"));
                            } else {
                              await persistUserSpecialty(u.id, null);
                              onFlash(`تم حذف العضو "${u.name}" ✓`);
                              onReload();
                            }
                          }}
                          className="rounded-lg border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-600 hover:bg-rose-100"
                          title="حذف العضو نهائياً"
                        >
                          🗑 حذف
                        </button>
                      </div>
                    </>
                  )}
                </div>
                );
              })}
            </div>
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!newUser.name.trim()) return;
              const resolved = resolveRoleChoice(selectedRoleKey);
              const { data: inserted, error } = await supabase
                .from("users")
                .insert({
                  name: newUser.name.trim(),
                  role: resolved.role,
                  phone: newUser.phone.trim() || null,
                  active: true,
                })
                .select("id")
                .single();
              if (error) onFlash("خطأ: " + error.message);
              else {
                if (inserted?.id && (resolved.specialty || newSpecialtyLabel.trim())) {
                  await persistUserSpecialty(inserted.id, resolved.specialty ?? newSpecialtyLabel.trim());
                }
                setNewUser({ name: "", role: "infographe", phone: "" });
                setSelectedRoleKey("base:infographe");
                setNewSpecialtyLabel("");
                onFlash("تمت إضافة عضو الفريق ✓");
                onReload();
              }
            }}
            className="h-fit space-y-2.5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
          >
            <div className="text-sm font-extrabold text-slate-800">+ إضافة عامل جديد</div>
            <input required value={newUser.name} onChange={(e) => setNewUser({ ...newUser, name: e.target.value })} placeholder="الاسم..." className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs" />

            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5">
                <select
                  value={selectedRoleKey}
                  onChange={(e) => {
                    const k = e.target.value;
                    setSelectedRoleKey(k);
                    const res = resolveRoleChoice(k);
                    setNewUser({ ...newUser, role: res.role });
                    setNewSpecialtyLabel(res.specialty ?? "");
                  }}
                  className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
                >
                  <optgroup label="الأدوار الأساسية">
                    {ROLES.map((r) => <option key={r.id} value={`base:${r.id}`}>{r.label}</option>)}
                  </optgroup>
                  {customRoles.length > 0 && (
                    <optgroup label="تخصصات مخصصة">
                      {customRoles.map((cr) => (
                        <option key={cr.id} value={`custom:${cr.id}`}>
                          {cr.label} ({ROLES.find((r) => r.id === cr.baseRole)?.label ?? cr.baseRole})
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
                <button
                  type="button"
                  onClick={() => setNewRoleOpen((v) => !v)}
                  className="shrink-0 rounded-xl border border-indigo-200 bg-indigo-50 px-2.5 py-2 text-[11px] font-extrabold text-indigo-700 hover:bg-indigo-100"
                  title="إضافة تخصص جديد للقائمة"
                >
                  + تخصص جديد
                </button>
              </div>

              {newRoleOpen && (
                <div className="space-y-2 rounded-xl border border-indigo-200 bg-indigo-50/70 p-2.5 text-[11px]">
                  <div className="font-extrabold text-indigo-900">إضافة تخصص جديد وربطه بالنظام</div>
                  <input
                    value={newRoleLabel}
                    onChange={(e) => setNewRoleLabel(e.target.value)}
                    placeholder="اسم التخصص (مثال: تغليف، خياطة، تشطيب...)"
                    className="w-full rounded-lg border border-indigo-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-indigo-500"
                  />
                  <div>
                    <label className="mb-1 block text-[10px] font-bold text-indigo-800">الربط الوظيفي في المشروع:</label>
                    <select
                      value={newRoleBase}
                      onChange={(e) => setNewRoleBase(e.target.value)}
                      className="w-full rounded-lg border border-indigo-200 bg-white px-2 py-1.5 text-xs"
                    >
                      {ROLES.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
                    </select>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={savingRole || !newRoleLabel.trim()}
                      onClick={saveNewCustomRole}
                      className="flex-1 rounded-lg bg-indigo-600 py-1.5 text-[11px] font-extrabold text-white hover:bg-indigo-700 disabled:opacity-50"
                    >
                      {savingRole ? "جارٍ الحفظ..." : "حفظ التخصص"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setNewRoleOpen(false)}
                      className="rounded-lg px-2.5 py-1.5 text-[11px] font-bold text-slate-500 hover:bg-white"
                    >
                      إلغاء
                    </button>
                  </div>
                </div>
              )}
            </div>

            <input value={newUser.phone} onChange={(e) => setNewUser({ ...newUser, phone: e.target.value })} placeholder="رقم الهاتف (اختياري)" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs" />
            <button className="w-full rounded-xl bg-rose-600 py-2 text-xs font-extrabold text-white hover:bg-rose-700">إضافة للفريق</button>
          </form>
        </div>
    </>
  );
}
