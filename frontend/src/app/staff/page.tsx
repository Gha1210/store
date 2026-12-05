"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { type Approval, type StaffHome, WEEK, decisionLabels, decisionTone } from "@/lib/types";
import { dateOnly, dateTime, dayRange, shiftRange } from "@/lib/format";
import { ammanToday, num } from "@/lib/dashboard";
import StatCard from "@/components/StatCard";
import Icon from "@/components/Icon";

export default function StaffHomePage() {
  const [home, setHome] = useState<StaffHome | null>(null);
  const [requests, setRequests] = useState<Approval[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    api<StaffHome>("staff/home").then(setHome).catch((e) => setError((e as Error).message));
    api<Approval[]>("staff/requests").then(setRequests).catch(() => {});
  }, []);

  if (!home) return error ? <div className="error" role="alert">{error}</div> : <div className="loading">جارٍ التحميل...</div>;

  const today = ammanToday();
  const leave = home.currentLeave;
  const onLeaveToday = leave && leave.fromDate <= today && leave.toDate >= today;
  const w = home.workload;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>أهلاً {home.fullName.split(" ")[0]}</h1>
          <div className="muted">{WEEK.find((d) => d.day === home.todayWeekday)?.label}، {dateOnly(today)}</div>
        </div>
        <div className="toolbar">
          <a href="/print/orders/batch" target="_blank" rel="noreferrer" className="btn">
            <Icon name="printer" size={18} />طباعة الطلبات الجديدة
          </a>
          <Link href="/staff/orders/new" className="btn btn-primary"><Icon name="plus" size={18} />طلب جديد</Link>
        </div>
      </div>

      <div className="ledger">
        <StatCard label="قيد التجهيز" value={num(w.preparing)} hint="جاهزة للتغليف والشحن" highlight={w.preparing > 0} />
        <StatCard label="بانتظار الدفع" value={num(w.pendingPayment)} hint="طلبات كليك قبل التحويل" />
        <StatCard label="تم الشحن" value={num(w.shipped)} hint="عند المندوب الآن" />
        <StatCard label="طلباتي اليوم" value={num(w.myOrdersToday)} hint="أدخلتها أنت اليوم" />
      </div>

      <div className="grid2">
        <section className="card">
          <div className="card-head"><h2>ملاحظات من الإدارة</h2></div>
          {home.notes.length === 0 ? <p className="muted" style={{ margin: 0 }}>لا توجد ملاحظات حالياً.</p> : (
            <ul className="staff-notes">
              {home.notes.map((x) => (
                <li key={x.id}>
                  <p className="pre">{x.body}</p>
                  <div className="muted">{x.authorName} · {dateTime(x.createdAt)}</div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card">
          <div className="card-head"><h2>دوامي</h2><Link className="link" href="/staff/leave">الأسبوع والإجازات</Link></div>
          <dl className="facts">
            <div><dt>اليوم</dt><dd>
              {onLeaveToday ? <span className="pill pill-green">إجازة</span>
                : home.todayShift ? <b className="nowrap">{shiftRange(home.todayShift.startTime, home.todayShift.endTime)}</b>
                : <span className="muted">يوم عطلة</span>}
            </dd></div>
            {leave && !onLeaveToday && (
              <div><dt>إجازتك القادمة</dt><dd>{dayRange(leave.fromDate, leave.toDate)}</dd></div>
            )}
            {onLeaveToday && leave && <div><dt>الإجازة</dt><dd>{dayRange(leave.fromDate, leave.toDate)}</dd></div>}
          </dl>
        </section>
      </div>

      {requests.length > 0 && (
        <section className="card">
          <div className="card-head"><h2>طلبات الحذف التي أرسلتها</h2></div>
          <div className="decision-list">
            {requests.slice(0, 5).map((r) => (
              <div key={r.id} className="decision">
                <div className="decision-main">
                  {r.orderId && r.status !== "APPROVED"
                    ? <Link className="order-no" href={`/staff/orders/${r.orderId}`}>{r.orderNo}</Link>
                    : <b className="order-no">{r.orderNo}</b>}
                  <span className="muted"> · {dateTime(r.createdAt)}</span>
                  {r.reason && <p className="decision-reason">{r.reason}</p>}
                  {r.decisionNote && <p className="decision-reason muted">رد المدير: {r.decisionNote}</p>}
                </div>
                <span className={`pill ${decisionTone[r.status]}`}>{decisionLabels[r.status]}</span>
              </div>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
