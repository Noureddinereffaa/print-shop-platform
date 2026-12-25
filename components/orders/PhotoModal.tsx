"use client";
import { OrderSheetController } from "@/components/orders/useOrderSheet";

export default function PhotoModal({ sheet }: { sheet: OrderSheetController }) {
  const { photoModal, setPhotoModal, triggerPhotoUpload } = sheet;
  if (!photoModal) return null;
  return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={() => setPhotoModal(null)}>
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-4" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-2">
              <div>
                <div className="text-sm font-extrabold">{photoModal.orders?.customers?.name} — {photoModal.article_text}</div>
                <div className="text-xs text-slate-400">مرفقات الطلب ({photoModal.assets?.length ?? 0})</div>
              </div>
              <div className="flex items-center gap-2">
                <button onClick={() => triggerPhotoUpload(photoModal.id)} className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white">
                  + رفع صورة
                </button>
                <button onClick={() => setPhotoModal(null)} className="rounded-lg px-2 py-1 text-sm text-slate-400">✕</button>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {(photoModal.assets ?? []).map((a: any) => {
                const isVideo = a.kind === "video" || /\.(mp4|webm|mov)$/i.test(a.file_url);
                const isPdf = a.kind === "bat" && /\.pdf$/i.test(a.file_url);
                return (
                  <div key={a.id} className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50 p-1.5">
                    {isVideo ? (
                      <video src={a.file_url} controls className="h-56 w-full rounded-lg bg-black object-contain" />
                    ) : isPdf ? (
                      <a href={a.file_url} target="_blank" rel="noreferrer" className="flex h-56 flex-col items-center justify-center gap-2 text-xs font-bold text-rose-700 hover:underline">
                        <span className="text-3xl">📄</span>
                        <span>فتح ملف BAT / PDF</span>
                      </a>
                    ) : (
                      <a href={a.file_url} target="_blank" rel="noreferrer" className="block">
                        <img src={a.file_url} alt="مرفق الطلب" className="h-56 w-full object-contain" />
                      </a>
                    )}
                    <div className="mt-1 flex items-center justify-between px-1 text-[10px] text-slate-500">
                      <span className="font-mono uppercase">{a.kind}</span>
                      <a href={a.file_url} target="_blank" rel="noreferrer" className="font-bold text-indigo-600 hover:underline">
                        فتح ↗
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
  );
}
