"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { api, json } from "@/lib/api";
import {
  type Area, type OrderDetail, type OrderMeta, type OrderStatus, type PaymentStatus,
  methodLabels, paymentLabels, paymentTone, sourceLabels, statusActions, statusLabels, statusTone,
} from "@/lib/types";
import { dateOnly, dateTime, money, toNum, whatsapp } from "@/lib/format";
import { waTemplates } from "@/lib/waTemplates";
import { uploadImage } from "@/lib/upload";
import OrderForm, { type Line, type OrderValues } from "@/components/OrderForm";
import Icon from "@/components/Icon";
import { ColorName, Price, SizeTag } from "@/components/Garment";

// The happy path, drawn as steps. Cancelled/returned/refused show as a pill instead.
const FLOW: OrderStatus[] = ["PENDING_PAYMENT", "PREPARING", "SHIPPED", "DELIVERED"];
const STOCK_BACK: OrderStatus[] = ["CANCELLED", "RETURNED", "REFUSED"];

/**
 * One order. The admin sees everything; staff (owner's rules) get the same screen without costs or margin,
 * a delete that becomes a request, no undoing a confirmed payment, and no courier-cost field.
 */
export default function OrderView({ area }: { area: Area }) {
  const admin = area === "admin";
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [o, setO] = useState<OrderDetail | null>(null);
  const [meta, setMeta] = useState<OrderMeta | null>(null);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);

  const [statusNote, setStatusNote] = useState("");
  const [proof, setProof] = useState("");
  const [uploading, setUploading] = useState(false);
  const [deliveryNotes, setDeliveryNotes] = useState("");
  const [deliveryCost, setDeliveryCost] = useState("");
  const [decisionNote, setDecisionNote] = useState("");

  const show = useCallback((d: OrderDetail) => {
    setO(d);
    setProof(d.paymentProofUrl ?? "");
    setDeliveryNotes(d.deliveryNotes ?? "");
    setDeliveryCost(d.deliveryCost == null ? "" : String(d.deliveryCost));
  }, []);

  useEffect(() => {
    let active = true;
    api<OrderDetail>(`${area}/orders/${id}`)
      .then((d) => { if (active) show(d); })
      .catch((e) => { if (active) setError((e as Error).message); });
    api<OrderMeta>(`${area}/orders/meta`).then((m) => { if (active) setMeta(m); }).catch(() => {});
    return () => { active = false; };
  }, [area, id, show]);

  /** Runs one change; every order endpoint answers with the fresh order. */
  async function run(fn: () => Promise<OrderDetail>, ok: string) {
    setError(""); setMsg(""); setBusy(true);
    try { show(await fn()); setMsg(ok); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }

  const post = (path: string, body: unknown) => api<OrderDetail>(`${area}/orders/${id}/${path}`, { method: "POST", ...json(body) });

  function move(to: OrderStatus) {
    if (STOCK_BACK.includes(to) && !confirm(`${statusActions[to]}؟ القطع ستعود إلى المخزون ولا يمكن التراجع.`)) return;
    run(() => post("status", { status: to, note: statusNote }), `الحالة الآن: ${statusLabels[to]}`).then(() => setStatusNote(""));
  }

  const setPayment = (p: PaymentStatus) => run(() => post("payment", { paymentStatus: p, proofUrl: proof }), `الدفع: ${paymentLabels[p]}`);

  async function uploadProof(file: File | undefined) {
    if (!file) return;
    setUploading(true); setError("");
    try {
      const url = await uploadImage(file, area);
      setProof(url);
      await run(() => post("payment", { paymentStatus: o!.paymentStatus, proofUrl: url }), "تم حفظ صورة التحويل");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setUploading(false);
    }
  }

  async function remove() {
    const reason = prompt(admin
      ? "سبب حذف الطلب (يُحفظ في السجل). القطع غير المرتجعة ستعود إلى المخزون."
      : "سبب حذف الطلب. يصل الطلب للمدير، ولا يُحذف شيء قبل موافقته.");
    if (reason === null) return;
    setBusy(true); setError(""); setMsg("");
    try {
      const r = await api<{ deleted: boolean }>(`${area}/orders/${id}/delete`, { method: "POST", ...json({ reason }) });
      if (r.deleted) { router.push(`/${area}/orders`); return; }
      show(await api<OrderDetail>(`${area}/orders/${id}`));
      setMsg("تم إرسال طلب الحذف للمدير");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  /** Website orders only: stop this phone ordering on the site again (fake or repeat-refused orders). */
  async function blockPhone() {
    if (!o) return;
    const reason = prompt(`حظر الرقم ${o.phone} من الطلب عبر الموقع؟\nاكتب السبب (اختياري). يمكن إلغاء الحظر من الإعدادات.`);
    if (reason === null) return;
    setBusy(true); setError(""); setMsg("");
    try {
      await api("admin/blocked-phones", { method: "POST", ...json({ phone: o.phone, reason }) });
      setMsg("تم حظر الرقم من الطلب عبر الموقع. الطلب نفسه لم يتغير.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function decide(approve: boolean) {
    if (!o?.pendingDelete) return;
    if (approve && !confirm("الموافقة تحذف الطلب وتعيد قطعه إلى المخزون. متابعة؟")) return;
    setBusy(true); setError("");
    try {
      await api(`admin/approvals/${o.pendingDelete.id}/decision`, { method: "POST", ...json({ approve, note: decisionNote }) });
      if (approve) { router.push("/admin/orders"); return; }
      show(await api<OrderDetail>(`admin/orders/${id}`));
      setMsg("تم رفض طلب الحذف"); setDecisionNote("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!o) return error ? (
    <>
      <Link href={`/${area}/orders`} className="back"><Icon name="back" size={16} />الطلبات</Link>
      <div className="error" role="alert">{error}</div>
    </>
  ) : <div className="loading">جارٍ التحميل...</div>;

  const header = (
    <div>
      <Link href={`/${area}/orders`} className="back"><Icon name="back" size={16} />الطلبات</Link>
      <div className="page-head">
        <div>
          <h1 dir="ltr" className="order-title">{o.orderNo}</h1>
          <div className="toolbar" style={{ marginTop: 6 }}>
            <span className={`pill ${statusTone[o.status]}`}>{statusLabels[o.status]}</span>
            <span className={`pill ${paymentTone[o.paymentStatus]}`}>{paymentLabels[o.paymentStatus]}</span>
            <span className="muted">{dateTime(o.createdAt)} · {o.createdByName ?? sourceLabels[o.source]}</span>
          </div>
        </div>
        {!editing && (
          <div className="toolbar">
            <a className="btn btn-primary" href={`/print/orders/${o.id}`} target="_blank" rel="noreferrer">
              <Icon name="printer" size={18} />طباعة الملصق
            </a>
            {admin && o.source === "WEBSITE" && (
              <button className="btn" onClick={blockPhone} disabled={busy}>حظر الرقم</button>
            )}
            {admin
              ? <button className="btn btn-danger" onClick={remove} disabled={busy}>حذف الطلب</button>
              : <button className="btn btn-danger" onClick={remove} disabled={busy || Boolean(o.pendingDelete)}>طلب حذف</button>}
          </div>
        )}
      </div>
    </div>
  );

  if (editing && meta) {
    const values: OrderValues = {
      customerName: o.customerName, phone: o.phone, governorate: o.governorate, address: o.address,
      deliveryDate: o.deliveryDate ?? "", paymentMethod: o.paymentMethod,
      adCampaignId: o.adCampaignId ? String(o.adCampaignId) : "", notes: o.notes ?? "",
      deliveryFee: String(o.deliveryFee),
    };
    const lines: Line[] = o.items.map((i) => ({
      variantId: i.variantId, productName: i.productName, color: i.color, size: i.size,
      imageUrl: i.imageUrl, unitPrice: i.unitSalePrice, qty: i.qty,
    }));
    return (
      <>
        {header}
        <p className="section-note" style={{ margin: 0 }}>القطع الموجودة تحتفظ بسعرها الأصلي، والقطع الجديدة تأخذ السعر الحالي. فرق الكمية فقط يُخصم من المخزون أو يُعاد إليه.</p>
        <OrderForm
          area={area}
          initialValues={values}
          initialLines={lines}
          deliveryFee={o.deliveryFee}
          campaigns={meta.campaigns}
          submitLabel="حفظ التعديلات"
          onCancel={() => setEditing(false)}
          onSubmit={async (body) => {
            show(await api<OrderDetail>(`${area}/orders/${id}`, { method: "PUT", ...json(body) }));
            setEditing(false); setMsg("تم حفظ التعديلات"); setError("");
          }}
        />
      </>
    );
  }

  const flow = o.paymentMethod === "CLIQ" || o.history.some((h) => h.toStatus === "PENDING_PAYMENT") ? FLOW : FLOW.slice(1);
  const reached = flow.indexOf(o.status);
  const lastFlow = Math.max(...o.history.map((h) => flow.indexOf(h.toStatus)), reached);
  const pieces = o.items.reduce((s, i) => s + i.qty, 0);
  const itemsCost = o.itemsCost ?? 0;
  const margin = o.itemsTotal - itemsCost;

  return (
    <>
      {header}
      {error && <div className="error flash" role="alert">{error}</div>}
      {msg && <div className="notice flash" role="status"><Icon name="check" size={18} />{msg}</div>}

      {o.pendingDelete && !admin && (
        <section className="card attention" aria-label="طلب حذف">
          <div className="card-head">
            <h2>طلب حذف بانتظار موافقة المدير</h2>
            <span className="muted">{o.pendingDelete.requestedByName} · {dateTime(o.pendingDelete.createdAt)}</span>
          </div>
          {o.pendingDelete.reason && <p style={{ margin: 0 }}>السبب: {o.pendingDelete.reason}</p>}
        </section>
      )}

      {o.pendingDelete && admin && (
        <section className="card attention" aria-label="طلب حذف">
          <div className="card-head">
            <h2>طلب حذف بانتظار موافقتك</h2>
            <span className="muted">{o.pendingDelete.requestedByName} · {dateTime(o.pendingDelete.createdAt)}</span>
          </div>
          {o.pendingDelete.reason && <p style={{ margin: "0 0 14px" }}>السبب: {o.pendingDelete.reason}</p>}
          <div className="toolbar">
            <input className="input" style={{ flex: "1 1 220px" }} placeholder="ملاحظة على القرار (اختياري)" aria-label="ملاحظة على القرار"
                   value={decisionNote} onChange={(e) => setDecisionNote(e.target.value)} />
            <button className="btn btn-danger" onClick={() => decide(true)} disabled={busy}>موافقة وحذف</button>
            <button className="btn" onClick={() => decide(false)} disabled={busy}>رفض</button>
          </div>
        </section>
      )}

      <section className="card">
        <div className="card-head"><h2>الحالة</h2></div>
        {reached >= 0 || !STOCK_BACK.includes(o.status) ? (
          <ol className="steps">
            {flow.map((s, i) => (
              <li key={s} className={i < reached ? "done" : i === reached ? "current" : ""}>
                <span className="dot">{i < reached ? <Icon name="check" size={14} /> : i + 1}</span>
                {statusLabels[s]}
              </li>
            ))}
          </ol>
        ) : (
          <ol className="steps">
            {flow.slice(0, lastFlow + 1).map((s) => (
              <li key={s} className="done"><span className="dot"><Icon name="check" size={14} /></span>{statusLabels[s]}</li>
            ))}
            <li className="stopped"><span className="dot">✕</span>{statusLabels[o.status]}</li>
          </ol>
        )}
        {o.nextStatuses.length > 0 ? (
          <div className="toolbar" style={{ marginTop: 18 }}>
            <input className="input" style={{ flex: "1 1 220px" }} placeholder="ملاحظة مع تغيير الحالة (اختياري)" aria-label="ملاحظة مع تغيير الحالة"
                   value={statusNote} onChange={(e) => setStatusNote(e.target.value)} />
            {o.nextStatuses.map((s) => (
              <button key={s} disabled={busy} onClick={() => move(s)}
                      className={STOCK_BACK.includes(s) ? "btn btn-danger" : "btn btn-primary"}>{statusActions[s]}</button>
            ))}
          </div>
        ) : (
          <p className="muted" style={{ margin: "14px 0 0" }}>
            {STOCK_BACK.includes(o.status) ? "انتهى الطلب وعادت قطعه إلى المخزون." : "انتهى الطلب."}
          </p>
        )}
      </section>

      <div className="grid2">
        <section className="card">
          <div className="card-head"><h2>القطع</h2><span className="muted">{pieces} قطعة</span></div>
          <div className="table-wrap">
            <table className="table stack">
              <thead><tr><th>الموديل</th><th>اللون</th><th>المقاس</th><th>الكمية</th><th>السعر</th></tr></thead>
              <tbody>
                {o.items.map((i) => (
                  <tr key={i.id} className="row">
                    <td className="full">
                      {admin ? (
                        <Link className="product-cell" href={`/admin/products/${i.productId}`}>
                          {i.imageUrl ? <img className="thumb" src={i.imageUrl} alt="" /> : <div className="thumb-empty" />}
                          <span className="name">{i.productName}</span>
                        </Link>
                      ) : (
                        <span className="product-cell">
                          {i.imageUrl ? <img className="thumb" src={i.imageUrl} alt="" /> : <div className="thumb-empty" />}
                          <span className="name">{i.productName}</span>
                        </span>
                      )}
                    </td>
                    <td><ColorName name={i.color} /></td>
                    <td><SizeTag size={i.size} /></td>
                    <td className="num" data-label="الكمية">× {i.qty}</td>
                    <td data-label="السعر"><Price value={i.unitSalePrice} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <dl className="totals">
            <div><dt>مجموع القطع</dt><dd>{money(o.itemsTotal)} <small>د.أ</small></dd></div>
            <div><dt>التوصيل</dt><dd>{money(o.deliveryFee)} <small>د.أ</small></dd></div>
            <div className="grand"><dt>المطلوب من الزبونة</dt><dd>{money(o.grandTotal)} <small>د.أ</small></dd></div>
            {admin && <div className="admin-only"><dt>تكلفة القطع (جملة)</dt><dd>{money(itemsCost)} <small>د.أ</small></dd></div>}
            {admin && <div className="admin-only"><dt>هامش القطع</dt><dd className={margin >= 0 ? "pos" : "neg"}>{money(margin)} <small>د.أ</small></dd></div>}
          </dl>
        </section>

        <section className="card">
          <div className="card-head">
            <h2>الزبونة</h2>
            {o.editable
              ? <button className="btn btn-small" onClick={() => { setEditing(true); setMsg(""); setError(""); }} disabled={!meta}>تعديل الطلب</button>
              : <span className="muted">مقفل بعد الشحن</span>}
          </div>
          <dl className="facts">
            <div><dt>الاسم</dt><dd>{o.customerName}{o.customerId && <span className="pill pill-accent" style={{ marginInlineStart: 6 }}>لها حساب</span>}</dd></div>
            <div><dt>الهاتف</dt><dd>
              <a className="link" href={`tel:${o.phone}`} dir="ltr">{o.phone}</a>
              {" · "}
              <details className="wa-menu">
                <summary className="link">واتساب</summary>
                <div className="wa-list" role="menu">
                  {waTemplates(o, meta?.cliqAlias).map((t) => (
                    <a key={t.key} role="menuitem" href={whatsapp(o.phone, t.text)} target="_blank" rel="noreferrer">{t.label}</a>
                  ))}
                </div>
              </details>
            </dd></div>
            <div><dt>العنوان</dt><dd>{o.governorate} — {o.address}</dd></div>
            {o.deliveryDate && <div><dt>موعد التوصيل</dt><dd>{dateOnly(o.deliveryDate)}</dd></div>}
            {o.adCampaignName && <div><dt>الحملة</dt><dd>{o.adCampaignName}</dd></div>}
            {o.notes && <div><dt>ملاحظات</dt><dd className="pre">{o.notes}</dd></div>}
          </dl>
        </section>
      </div>

      <div className="grid2">
        <section className="card">
          <div className="card-head"><h2>الدفع</h2><span className="muted">{methodLabels[o.paymentMethod]}</span></div>
          {o.paymentMethod === "CLIQ" && meta?.cliqAlias && <p className="muted" style={{ marginTop: -8 }}>اسم كليك للمتجر: <b dir="ltr">{meta.cliqAlias}</b></p>}
          <div className="toolbar">
            {o.paymentMethod === "CLIQ" ? (
              o.paymentStatus === "PAID"
                ? (admin ? <button className="btn" disabled={busy} onClick={() => setPayment("AWAITING_TRANSFER")}>إرجاع إلى «بانتظار التحويل»</button> : <span className="muted">تم تأكيد التحويل. التراجع للمدير فقط.</span>)
                : <button className="btn btn-primary" disabled={busy} onClick={() => setPayment("PAID")}>تأكيد وصول التحويل</button>
            ) : (
              o.paymentStatus === "PAID"
                ? (admin ? <button className="btn" disabled={busy} onClick={() => setPayment("UNPAID")}>إرجاع إلى «غير مدفوع»</button> : <span className="muted">تم استلام المبلغ. التراجع للمدير فقط.</span>)
                : <button className="btn btn-primary" disabled={busy} onClick={() => setPayment("PAID")}>تم استلام المبلغ</button>
            )}
          </div>
          {o.paymentMethod === "CLIQ" && (
            <div style={{ marginTop: 16 }}>
              <div className="field" style={{ marginBottom: 6 }}>صورة إثبات التحويل</div>
              {o.paymentProofUrl && (
                <a href={o.paymentProofUrl} target="_blank" rel="noreferrer" className="proof">
                  <img src={o.paymentProofUrl} alt="إثبات التحويل" />
                </a>
              )}
              <div className="toolbar">
                <label className={`btn btn-small file-btn${uploading ? " disabled" : ""}`}>
                  <Icon name="upload" size={16} />{uploading ? "جارٍ الرفع..." : o.paymentProofUrl ? "تغيير الصورة" : "رفع صورة"}
                  <input type="file" accept="image/*" hidden disabled={uploading}
                         onChange={(e) => { uploadProof(e.target.files?.[0]); e.target.value = ""; }} />
                </label>
              </div>
            </div>
          )}
        </section>

        <section className="card">
          <div className="card-head"><h2>التوصيل</h2></div>
          <div className="form-grid one">
            <label className="field">ملاحظات المندوب / التتبع<textarea className="input" rows={2} value={deliveryNotes} onChange={(e) => setDeliveryNotes(e.target.value)} /></label>
            {admin && (
              <label className="field">تكلفة التوصيل على المتجر (د.أ) <span className="opt">(لحساب الربح)</span>
                <input className="input" value={deliveryCost} onChange={(e) => setDeliveryCost(e.target.value)} inputMode="decimal" dir="ltr" placeholder="0.00" />
              </label>
            )}
          </div>
          <div className="form-actions">
            <button className="btn btn-primary" disabled={busy} onClick={() => {
              if (!admin) { run(() => post("delivery", { deliveryNotes }), "تم حفظ ملاحظات التوصيل"); return; }
              const cost = deliveryCost.trim();
              const c = toNum(cost); if (c !== null && !(c >= 0 && c < 1000)) { setError("تكلفة التوصيل يجب أن تكون رقماً موجباً"); return; }
              run(() => post("delivery", { deliveryNotes, deliveryCost: c }), "تم حفظ بيانات التوصيل");
            }}>حفظ</button>
          </div>
        </section>
      </div>

      <section className="card">
        <div className="card-head"><h2>السجل</h2></div>
        <ol className="timeline">
          {[...o.history].reverse().map((h, i) => (
            <li key={i}>
              <div><span className={`pill ${statusTone[h.toStatus]}`}>{statusLabels[h.toStatus]}</span>{h.note && <span className="timeline-note">{h.note}</span>}</div>
              <div className="muted">{dateTime(h.changedAt)}{h.changedByName && ` · ${h.changedByName}`}</div>
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}
