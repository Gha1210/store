"use client";

import { useEffect, useState } from "react";
import { api, json } from "@/lib/api";
import type { AdminAccount, BlockedPhone, StoreSettings } from "@/lib/types";
import { dateTime, priceError, toNum } from "@/lib/format";
import Icon from "@/components/Icon";

type AdminAction = { kind: "add" } | { kind: "password"; admin: AdminAccount } | { kind: "delete"; admin: AdminAccount };
const emptyAdmin = { fullName: "", phone: "", password: "", myPassword: "" };

export default function SettingsPage() {
  const [s, setS] = useState({ deliveryFee: "", cliqAlias: "", storeWhatsapp: "", maxOpenOrders: "" });
  const [blocked, setBlocked] = useState<BlockedPhone[] | null>(null);
  const [block, setBlock] = useState({ phone: "", reason: "" });
  const [loaded, setLoaded] = useState(false);
  const [pw, setPw] = useState({ currentPassword: "", newPassword: "", again: "" });
  const [admins, setAdmins] = useState<AdminAccount[] | null>(null);
  const [action, setAction] = useState<AdminAction | null>(null);
  const [af, setAf] = useState(emptyAdmin);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");

  useEffect(() => {
    api<StoreSettings>("admin/settings")
      .then((x) => { setS(fromApi(x)); setLoaded(true); })
      .catch((e) => setError((e as Error).message));
    api<BlockedPhone[]>("admin/blocked-phones").then(setBlocked).catch((e) => setError((e as Error).message));
    api<AdminAccount[]>("admin/admins").then(setAdmins).catch((e) => setError((e as Error).message));
  }, []);

  async function run(fn: () => Promise<unknown>, ok: string) {
    setBusy(true); setError(""); setMsg("");
    try { await fn(); setMsg(ok); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }

  const saveStore = () => {
    const bad = priceError("رسوم التوصيل", s.deliveryFee);
    if (bad) { setMsg(""); setError(bad); return; }
    const max = toNum(s.maxOpenOrders);
    if (max === null || !Number.isInteger(max) || max < 0 || max > 50) {
      setMsg(""); setError("حد الطلبات المفتوحة رقم صحيح من 0 إلى 50"); return;
    }
    run(async () => {
      const x = await api<StoreSettings>("admin/settings", {
        method: "PUT", ...json({ ...s, deliveryFee: toNum(s.deliveryFee), maxOpenOrders: max }),
      });
      setS(fromApi(x));
    }, "تم حفظ الإعدادات");
  };

  const addBlock = () => run(async () => {
    setBlocked(await api<BlockedPhone[]>("admin/blocked-phones", { method: "POST", ...json(block) }));
    setBlock({ phone: "", reason: "" });
  }, "تم حظر الرقم");

  const unblock = (phone: string) => {
    if (!confirm(`إلغاء حظر ${phone}؟ سيتمكن من الطلب عبر الموقع مجدداً.`)) return;
    run(async () => {
      setBlocked(await api<BlockedPhone[]>(`admin/blocked-phones/${phone}`, { method: "DELETE" }));
    }, "تم إلغاء الحظر");
  };

  const changePassword = () => {
    if (pw.newPassword.length < 8) { setMsg(""); setError("كلمة السر الجديدة 8 أحرف على الأقل"); return; }
    if (pw.newPassword !== pw.again) { setMsg(""); setError("تأكيد كلمة السر لا يطابق"); return; }
    run(async () => {
      await api("auth/password", { method: "POST", ...json({ currentPassword: pw.currentPassword, newPassword: pw.newPassword }) });
      setPw({ currentPassword: "", newPassword: "", again: "" });
    }, "تم تغيير كلمة السر");
  };

  const startAdmin = (a: AdminAction) => { setAction(a); setAf(emptyAdmin); setError(""); setMsg(""); };

  const submitAdmin = () => {
    if (!action) return;
    if (action.kind !== "delete" && af.password.length < 10) { setMsg(""); setError("كلمة سر المدير 10 أحرف على الأقل"); return; }
    if (action.kind === "add" && (!af.fullName.trim() || !af.phone.trim())) { setMsg(""); setError("الاسم ورقم الهاتف مطلوبان"); return; }
    const confirmBody = { myPassword: af.myPassword };
    if (action.kind === "add") {
      run(async () => {
        setAdmins(await api<AdminAccount[]>("admin/admins", { method: "POST", ...json({ ...af }) }));
        setAction(null); setAf(emptyAdmin);
      }, "تمت إضافة المدير. يدخل من صفحة الدخول برقمه وكلمة السر هذه.");
    } else if (action.kind === "password") {
      const a = action.admin;
      run(async () => {
        await api(`admin/admins/${a.id}/password`, { method: "POST", ...json({ password: af.password, ...confirmBody }) });
        setAction(null); setAf(emptyAdmin);
      }, `تم تغيير كلمة سر ${a.fullName}`);
    } else {
      const a = action.admin;
      run(async () => {
        setAdmins(await api<AdminAccount[]>(`admin/admins/${a.id}/delete`, { method: "POST", ...json(confirmBody) }));
        setAction(null); setAf(emptyAdmin);
      }, `تم حذف حساب ${a.fullName}`);
    }
  };

  return (
    <>
      <div className="page-head"><h1>الإعدادات</h1></div>

      {error && <div className="error flash" role="alert">{error}</div>}
      {msg && <div className="notice flash" role="status"><Icon name="check" size={18} />{msg}</div>}

      <div className="grid2">
        <section className="card">
          <div className="card-head"><h2>المتجر</h2></div>
          {!loaded ? <div className="loading">جارٍ التحميل...</div> : (
            <>
              <div className="form-grid one">
                <label className="field">رسوم التوصيل على الزبونة (د.أ)
                  <input className="input" value={s.deliveryFee} onChange={(e) => setS({ ...s, deliveryFee: e.target.value })} inputMode="decimal" dir="ltr" />
                  <span className="opt">تُنسخ على كل طلب جديد. الطلبات السابقة تحتفظ برسومها.</span>
                </label>
                <label className="field">اسم كليك (CliQ) لتحويل الدفع
                  <input className="input" value={s.cliqAlias} onChange={(e) => setS({ ...s, cliqAlias: e.target.value })} dir="ltr" placeholder="AYLASTORE" />
                  <span className="opt">يظهر في الطلب لمن تدفع بكليك.</span>
                </label>
                <label className="field">رقم واتساب المتجر
                  <input className="input" value={s.storeWhatsapp} onChange={(e) => setS({ ...s, storeWhatsapp: e.target.value })} inputMode="tel" dir="ltr" placeholder="07XXXXXXXX" />
                  <span className="opt">يُطبع على ملصق الشحن ويظهر في المتجر لزر واتساب.</span>
                </label>
                <label className="field">حد الطلبات المفتوحة لكل رقم (الموقع)
                  <input className="input" value={s.maxOpenOrders} onChange={(e) => setS({ ...s, maxOpenOrders: e.target.value })} inputMode="numeric" dir="ltr" />
                  <span className="opt">كم طلباً من الموقع يمكن لرقم واحد أن يكون عنده ولم يصل بعد. 0 = بلا حد. طلبات الموظفين لا تُحسب.</span>
                </label>
              </div>
              <div className="form-actions"><button className="btn btn-primary" disabled={busy} onClick={saveStore}>حفظ</button></div>
            </>
          )}
        </section>

        <section className="card">
          <div className="card-head"><h2>كلمة السر الخاصة بك</h2></div>
          <div className="form-grid one">
            <label className="field">كلمة السر الحالية<input className="input" type="password" dir="ltr" autoComplete="current-password" value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} /></label>
            <label className="field">كلمة السر الجديدة <span className="opt">(8 أحرف على الأقل)</span><input className="input" type="password" dir="ltr" autoComplete="new-password" value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} /></label>
            <label className="field">تأكيد كلمة السر الجديدة<input className="input" type="password" dir="ltr" autoComplete="new-password" value={pw.again} onChange={(e) => setPw({ ...pw, again: e.target.value })} /></label>
          </div>
          <div className="form-actions"><button className="btn" disabled={busy || !pw.currentPassword} onClick={changePassword}>تغيير كلمة السر</button></div>
        </section>
      </div>

      <section className="card" aria-labelledby="admins-title">
        <div className="card-head">
          <h2 id="admins-title">حسابات المدراء</h2>
          {action?.kind !== "add" && (
            <button className="btn btn-small" onClick={() => startAdmin({ kind: "add" })}><Icon name="plus" size={16} />مدير جديد</button>
          )}
        </div>
        <p className="section-note" style={{ marginTop: 0 }}>
          المدير يرى كل شيء، بما فيه الأرباح وأسعار الجملة. كل تغيير هنا يطلب كلمة السر الخاصة بك للتأكيد.
          لا يمكنك حذف حسابك أنت، فيبقى مدير واحد على الأقل.
        </p>
        {!admins ? <div className="loading">جارٍ التحميل...</div> : (
          <div className="table-wrap">
            <table className="table stack">
              <thead><tr><th>المدير</th><th>منذ</th><th></th></tr></thead>
              <tbody>
                {admins.map((a) => (
                  <tr key={a.id}>
                    <td className="full">
                      <span className="name">{a.fullName}</span> {a.me && <span className="pill pill-green">أنت</span>}
                      <div className="sub muted" dir="ltr" style={{ textAlign: "right" }}>{a.phone}</div>
                    </td>
                    <td data-label="منذ"><span className="nowrap">{dateTime(a.createdAt)}</span></td>
                    <td className="push">
                      {!a.me && (
                        <div className="toolbar" style={{ justifyContent: "flex-end" }}>
                          <button className="btn btn-small" disabled={busy} onClick={() => startAdmin({ kind: "password", admin: a })}>كلمة سر جديدة</button>
                          <button className="btn btn-small btn-danger" disabled={busy} onClick={() => startAdmin({ kind: "delete", admin: a })}>حذف</button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {action && (
          <div style={{ marginTop: 16 }}>
            <h3 style={{ margin: "0 0 8px" }}>
              {action.kind === "add" ? "مدير جديد"
                : action.kind === "password" ? `كلمة سر جديدة لـ${action.admin.fullName}`
                : `حذف حساب ${action.admin.fullName}؟ لن يتمكن من الدخول بعد الآن.`}
            </h3>
            <div className="form-grid">
              {action.kind === "add" && (
                <>
                  <label className="field">الاسم<input className="input" value={af.fullName} onChange={(e) => setAf({ ...af, fullName: e.target.value })} autoComplete="off" /></label>
                  <label className="field">رقم الهاتف<input className="input" value={af.phone} onChange={(e) => setAf({ ...af, phone: e.target.value })} inputMode="tel" dir="ltr" placeholder="07XXXXXXXX" autoComplete="off" /></label>
                </>
              )}
              {action.kind !== "delete" && (
                <label className="field">كلمة سر المدير <span className="opt">(10 أحرف على الأقل)</span>
                  <input className="input" value={af.password} onChange={(e) => setAf({ ...af, password: e.target.value })} dir="ltr" autoComplete="new-password" />
                </label>
              )}
              <label className="field">كلمة السر الخاصة بك <span className="opt">(للتأكيد)</span>
                <input className="input" type="password" value={af.myPassword} onChange={(e) => setAf({ ...af, myPassword: e.target.value })} dir="ltr" autoComplete="current-password" />
              </label>
            </div>
            <div className="form-actions">
              <button className={action.kind === "delete" ? "btn btn-danger" : "btn btn-primary"} disabled={busy || !af.myPassword} onClick={submitAdmin}>
                {action.kind === "add" ? "إضافة المدير" : action.kind === "password" ? "حفظ كلمة السر" : "حذف الحساب"}
              </button>
              <button className="btn" onClick={() => { setAction(null); setAf(emptyAdmin); }}>إلغاء</button>
            </div>
          </div>
        )}
      </section>

      <section className="card" aria-labelledby="blocked-title">
        <div className="card-head"><h2 id="blocked-title">الأرقام المحظورة من الطلب عبر الموقع</h2></div>
        <p className="section-note" style={{ marginTop: 0 }}>
          الرقم المحظور لا يستطيع الطلب من الموقع ولا فتح حساب، وحسابه إن وُجد يُوقف. الموظفون يستطيعون إدخال طلب له يدوياً.
        </p>
        <div className="toolbar" style={{ marginBottom: 16 }}>
          <input className="input" style={{ flex: "0 1 180px" }} placeholder="07XXXXXXXX" aria-label="رقم الهاتف" inputMode="tel" dir="ltr"
                 value={block.phone} onChange={(e) => setBlock({ ...block, phone: e.target.value })} />
          <input className="input" style={{ flex: "1 1 220px" }} placeholder="السبب (اختياري)" aria-label="سبب الحظر"
                 value={block.reason} onChange={(e) => setBlock({ ...block, reason: e.target.value })} />
          <button className="btn btn-danger" disabled={busy || !block.phone.trim()} onClick={addBlock}>حظر الرقم</button>
        </div>
        {!blocked ? <div className="loading">جارٍ التحميل...</div> : blocked.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>لا توجد أرقام محظورة.</p>
        ) : (
          <div className="table-wrap">
            <table className="table stack">
              <thead><tr><th>الرقم</th><th>السبب</th><th>طلبات الموقع</th><th>حُظر</th><th></th></tr></thead>
              <tbody>
                {blocked.map((b) => (
                  <tr key={b.phone}>
                    <td className="full">
                      <span className="num" dir="ltr">{b.phone}</span>
                      {b.lastCustomerName && <div className="sub muted">{b.lastCustomerName}</div>}
                    </td>
                    <td data-label="السبب">{b.reason ?? <span className="muted">—</span>}</td>
                    <td data-label="طلبات الموقع">{b.websiteOrders}</td>
                    <td data-label="حُظر"><span className="nowrap">{dateTime(b.createdAt)}</span>
                      {b.blockedByName && <div className="sub muted">{b.blockedByName}</div>}</td>
                    <td className="push"><button className="btn btn-small" disabled={busy} onClick={() => unblock(b.phone)}>إلغاء الحظر</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}

function fromApi(x: StoreSettings) {
  return { deliveryFee: x.deliveryFee.toFixed(2), cliqAlias: x.cliqAlias, storeWhatsapp: x.storeWhatsapp, maxOpenOrders: String(x.maxOpenOrders) };
}
