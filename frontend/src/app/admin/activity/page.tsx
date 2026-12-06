"use client";

import Link from "next/link";
import { Fragment, useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import {
  type ActivityActor, type ActivityGroup, type ActivityPage,
  actorText, describe, entityHref, groupLabels,
} from "@/lib/activity";
import { dateOnly } from "@/lib/format";
import Icon from "@/components/Icon";

const SIZE = 50;
const TZ = "Asia/Amman";
const time = (iso: string) => new Date(iso).toLocaleTimeString("ar-JO", { timeZone: TZ, hour: "numeric", minute: "2-digit" });
const day = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date(iso));

export default function ActivityLogPage() {
  const [data, setData] = useState<ActivityPage | null>(null);
  const [actors, setActors] = useState<ActivityActor[]>([]);
  const [q, setQ] = useState("");
  const [group, setGroup] = useState("");
  const [actor, setActor] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(0);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const p = new URLSearchParams({ page: String(page), size: String(SIZE) });
      if (q.trim()) p.set("q", q.trim());
      if (group) p.set("group", group);
      if (actor) p.set("actor", actor);
      if (from) p.set("from", from);
      if (to) p.set("to", to);
      setData(await api<ActivityPage>(`admin/activity?${p}`));
      setError("");
    } catch (e) { setError((e as Error).message); }
  }, [q, group, actor, from, to, page]);
  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [load]);
  useEffect(() => {
    api<ActivityActor[]>("admin/activity/actors").then(setActors).catch(() => {});
  }, []);

  const filter = <T,>(setter: (v: T) => void) => (v: T) => { setter(v); setPage(0); };
  const filtered = Boolean(q.trim() || group || actor || from || to);
  const pages = data ? Math.max(1, Math.ceil(data.total / SIZE)) : 1;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>سجل العمليات</h1>
          {data && <div className="muted">{data.total} عملية{filtered ? " مطابقة" : ""}</div>}
        </div>
      </div>
      <p className="section-note" style={{ marginTop: 0 }}>
        مين عمل شو ومتى: الطلبات وحالاتها، الموديلات والأسعار والمخزون، المال، الفريق، الزبائن والإعدادات.
        السجل للقراءة فقط، ولا يمكن تعديله أو حذفه.
      </p>

      <div className="filters">
        <label className="search">
          <Icon name="search" size={18} />
          <input className="input" placeholder="رقم طلب، اسم موديل، رقم هاتف..." aria-label="بحث في السجل"
                 value={q} onChange={(e) => filter(setQ)(e.target.value)} />
        </label>
        <select className="input" value={group} onChange={(e) => filter(setGroup)(e.target.value)} aria-label="النوع">
          <option value="">كل الأنواع</option>
          {(Object.keys(groupLabels) as ActivityGroup[]).map((g) => <option key={g} value={g}>{groupLabels[g]}</option>)}
        </select>
        <select className="input" value={actor} onChange={(e) => filter(setActor)(e.target.value)} aria-label="مين">
          <option value="">كل الأشخاص</option>
          {actors.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}{a.role === "ADMIN" ? " (مدير)" : ""}{a.deleted ? " (محذوف)" : ""}
            </option>
          ))}
          <option value="0">الموقع والنظام</option>
        </select>
      </div>
      <div className="filters">
        <label className="date-filter">من<input className="input" type="date" value={from} onChange={(e) => filter(setFrom)(e.target.value)} dir="ltr" /></label>
        <label className="date-filter">إلى<input className="input" type="date" value={to} onChange={(e) => filter(setTo)(e.target.value)} dir="ltr" /></label>
        {filtered && (
          <button className="btn btn-small" onClick={() => {
            setQ(""); setGroup(""); setActor(""); setFrom(""); setTo(""); setPage(0);
          }}>مسح الفلاتر</button>
        )}
      </div>

      {error && <div className="error" role="alert">{error}</div>}

      <div className="card card-flush">
        {!data ? <div className="loading">جارٍ التحميل...</div> : data.items.length === 0 ? (
          <div className="empty">
            <h2>{filtered ? "لا توجد عمليات مطابقة" : "لا توجد عمليات بعد"}</h2>
            {filtered && <p className="muted">غيّر البحث أو الفلاتر.</p>}
          </div>
        ) : (
          <div className="table-wrap">
            <table className="table stack">
              <thead><tr><th>الوقت</th><th>مين</th><th>شو صار</th></tr></thead>
              <tbody>
                {data.items.map((e, i) => {
                  const { title, detail } = describe(e);
                  const href = entityHref(e);
                  const newDay = i === 0 || day(data.items[i - 1].at) !== day(e.at);
                  return (
                    <Fragment key={e.key}>
                      {newDay && (
                        <tr className="day-row">
                          <td colSpan={3}><strong>{dateOnly(day(e.at))}</strong></td>
                        </tr>
                      )}
                      <tr className="row">
                        <td data-label="الوقت"><span className="nowrap num">{time(e.at)}</span></td>
                        <td data-label="مين">
                          {actorText(e)}
                          {e.actorRole === "ADMIN" && <div className="sub muted">مدير</div>}
                        </td>
                        <td className="full">
                          {href ? <Link href={href}>{title}</Link> : title}
                          {detail && <div className="sub muted">{detail}</div>}
                        </td>
                      </tr>
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {data && pages > 1 && (
        <div className="pager">
          <button className="btn btn-small" disabled={page === 0} onClick={() => setPage(page - 1)}>الأحدث</button>
          <span className="muted">صفحة {page + 1} من {pages}</span>
          <button className="btn btn-small" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>الأقدم</button>
        </div>
      )}
    </>
  );
}
