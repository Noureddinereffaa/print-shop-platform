"use client";
import { supabase } from "@/lib/supabase";
import { AdminPanelController } from "@/components/admin/useAdminPanel";
import { ROLES } from "@/components/admin/adminConstants";

export default function AdminTeamSection({ ap }: { ap: AdminPanelController }) {
  const {
    users, onFlash, onReload,
    editUserId, setEditUserId, editUserForm, setEditUserForm,
    newUser, setNewUser,
  } = ap;

  return (
    <>
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm lg:col-span-2">
            <div className="mb-3 text-sm font-extrabold text-slate-800">إدارة أعضاء الفريق ({users.length})</div>
            <div className="space-y-1.5">
              {users.map((u) => (
                <div key={u.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs">
                  {editUserId === u.id ? (
                    <div className="flex flex-1 flex-wrap items-center gap-1.5">
                      <input value={editUserForm.name} onChange={(e) => setEditUserForm({ ...editUserForm, name: e.target.value })} className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-bold" />
                      <select value={editUserForm.role} onChange={(e) => setEditUserForm({ ...editUserForm, role: e.target.value })} className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs">
                        {ROLES.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
                      </select>
                      <input value={editUserForm.phone} onChange={(e) => setEditUserForm({ ...editUserForm, phone: e.target.value })} placeholder="هاتف واتساب" className="w-32 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs" />
                      <button
                        onClick={async () => {
                          await supabase.from("users").update({
                            name: editUserForm.name.trim(),
                            role: editUserForm.role,
                            phone: editUserForm.phone.trim() || null,
                          }).eq("id", u.id);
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
                        <span className="rounded bg-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                          {ROLES.find((r) => r.id === u.role)?.label ?? u.role}
                        </span>
                        {u.phone && <span className="font-mono text-[11px] text-slate-500">📱 {u.phone}</span>}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() => {
                            setEditUserId(u.id);
                            setEditUserForm({ name: u.name, role: u.role, phone: u.phone ?? "" });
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
              ))}
            </div>
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!newUser.name.trim()) return;
              const { error } = await supabase.from("users").insert({
                name: newUser.name.trim(),
                role: newUser.role,
                phone: newUser.phone.trim() || null,
                active: true,
              });
              if (error) onFlash("خطأ: " + error.message);
              else {
                setNewUser({ name: "", role: "infographe", phone: "" });
                onFlash("تمت إضافة عضو الفريق ✓");
                onReload();
              }
            }}
            className="h-fit space-y-2.5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
          >
            <div className="text-sm font-extrabold text-slate-800">+ إضافة عامل جديد</div>
            <input required value={newUser.name} onChange={(e) => setNewUser({ ...newUser, name: e.target.value })} placeholder="الاسم..." className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs" />
            <select value={newUser.role} onChange={(e) => setNewUser({ ...newUser, role: e.target.value })} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs">
              {ROLES.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
            </select>
            <input value={newUser.phone} onChange={(e) => setNewUser({ ...newUser, phone: e.target.value })} placeholder="رقم الهاتف (اختياري)" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs" />
            <button className="w-full rounded-xl bg-rose-600 py-2 text-xs font-extrabold text-white">إضافة للفريق</button>
          </form>
        </div>
    </>
  );
}
