"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api, json } from "@/lib/api";
import { type Approval, type Leave, decisionLabels, decisionTone } from "@/lib/types";
import { dateTime, dayRange } from "@/lib/format";
import Icon from "@/components/Icon";

/** Everything waiting for the admin: employees' requests to delete an order, and leave requests. */
export default function ApprovalsPage() {
  const [showDecided, setShowDecided] = useState(false);
  const [deletes, setDeletes] = useState<Approval[] | null>(null);
  const [leave, setLeave] = useState<Leave[] | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");

  const load = useCallback(async () => {
    const q = showDecided ? "" : "?status=PENDING";
    try {
      const [d, l] = await Promise.all([api<Approval[]>(`admin/approvals${q}`), api<Leave[]>(`admin/leave${q}`)]);
      setDeletes(d); setLeave(l);
    } catch (e) { setError((e as Error).message); }
  }, [showDecided]);
  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);

  async function decide(kind: "order" | "leave", id: number, approve: boolean) {
    if (kind === "order" && approve && !confirm("الموافقة تحذف الطلب وتعيد قطعه إلى المخزون. متابعة؟")) return;
    setBusy(true); setError(""); setMsg("");
    try {
      const path = kind === "order" ? `admin/approvals/${id}/decision` : `admin/leave/${id}/decision`;
      await api(path, { method: "POST", ...json({ approve, note: notes[`${kind}${id}`] ?? "" }) });
      setMsg(approve ? "تمت الموافقة" : "تم الرفض");
      await load();
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }

  const noteBox = (key: string) => (
    <input className="input decision-note" placeholder="ملاحظة للموظف (اختياري)" value={notes[key] ?? ""}
           onChange={(e) => setNotes({ ...notes, [key]: e.target.value })} />
  );

  const pendingCount = (deletes?.filter((d) => d.status === "PENDING").length ?? 0) + (leave?.filter((l) => l.status === "PENDING").length ?? 0);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>الموافقات</h1>
          {deletes && leave && <div className="muted">{pendingCount === 0 ? "لا شيء بانتظار قرارك" : `${pendingCount} بانتظار قرارك`}</div>}
        </div>
        <label className="check">
          <input type="checkbox" checked={showDecided} onChange={(e) => setShowDecided(e.target.checked)} />
          عرض القرارات السابقة
        </label>
      </div>

      {error && <div className="error flash" role="alert">{error}</div>}
      {msg && <div className="notice flash" role="status"><Icon name="check" size={18} />{msg}</div>}

      <section className="card">
        <div className="card-head"><h2>حذف طلبات</h2></div>
        {!deletes ? <div className="loading">جارٍ التحميل...</div> : deletes.length === 0 ? (
          <p className="muted">لا توجد طلبات حذف{showDecided ? "" : " بانتظار الموافقة"}.</p>
        ) : (
          <div className="decision-list">
            {deletes.map((a) => (
              <article key={a.id} className="decision">
                <div className="decision-main">
                  <div>
                    {a.orderId ? <Link href={`/admin/orders/${a.orderId}`} className="order-no">{a.orderNo}</Link> : <b>{a.orderNo}</b>}
                    <span className="muted"> · طلبه {a.requestedByName ?? "—"} · {dateTime(a.createdAt)}</span>
                  </div>
                  <p className="decision-reason">{a.reason ?? <span className="muted">بلا سبب</span>}</p>
                  {a.status !== "PENDING" && (
                    <div className="sub muted">
                      <span className={`pill ${decisionTone[a.status]}`}>{decisionLabels[a.status]}</span>
                      {a.decidedByName && <> · {a.decidedByName}</>}{a.decisionNote && <> · {a.decisionNote}</>}
                    </div>
                  )}
                </div>
                {a.status === "PENDING" && (
                  <div className="decision-actions">
                    {noteBox(`order${a.id}`)}
                    <button className="btn btn-primary btn-small" disabled={busy} onClick={() => decide("order", a.id, true)}>موافقة وحذف</button>
                    <button className="btn btn-small" disabled={busy} onClick={() => decide("order", a.id, false)}>رفض</button>
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="card">
        <div className="card-head"><h2>طلبات الإجازة</h2></div>
        {!leave ? <div className="loading">جارٍ التحميل...</div> : leave.length === 0 ? (
          <p className="muted">لا توجد طلبات إجازة{showDecided ? "" : " بانتظار الموافقة"}.</p>
        ) : (
          <div className="decision-list">
            {leave.map((l) => (
              <article key={l.id} className="decision">
                <div className="decision-main">
                  <div>
                    <Link href={`/admin/employees/${l.employeeId}`} className="name">{l.employeeName}</Link>
                    <span className="muted"> · {dayRange(l.fromDate, l.toDate)} · {l.days} {l.days === 1 ? "يوم" : "أيام"}</span>
                  </div>
                  <p className="decision-reason">{l.reason ?? <span className="muted">بلا سبب</span>}</p>
                  {l.status !== "PENDING" && (
                    <div className="sub muted">
                      <span className={`pill ${decisionTone[l.status]}`}>{decisionLabels[l.status]}</span>
                      {l.decidedByName && <> · {l.decidedByName}</>}{l.decisionNote && <> · {l.decisionNote}</>}
                    </div>
                  )}
                </div>
                {l.status === "PENDING" && (
                  <div className="decision-actions">
                    {noteBox(`leave${l.id}`)}
                    <button className="btn btn-primary btn-small" disabled={busy} onClick={() => decide("leave", l.id, true)}>موافقة</button>
                    <button className="btn btn-small" disabled={busy} onClick={() => decide("leave", l.id, false)}>رفض</button>
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </section>
    </>
  );
}
