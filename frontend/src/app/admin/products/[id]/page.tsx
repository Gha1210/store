"use client";

import { Fragment, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { priceError, toNum } from "@/lib/format";
import { api, json } from "@/lib/api";
import { Category, ImageKind, ProductDetail, kindLabels } from "@/lib/types";
import StockAdjust from "@/components/StockAdjust";
import Movements from "@/components/Movements";
import { uploadImage } from "@/lib/upload";
import Icon from "@/components/Icon";
import { ColorName, SizeTag, Stock } from "@/components/Garment";

export default function ProductPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [p, setP] = useState<ProductDetail | null>(null);
  const [cats, setCats] = useState<Category[]>([]);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");

  // details form
  const [categoryId, setCategoryId] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [wholesale, setWholesale] = useState("");
  const [sale, setSale] = useState("");
  const [status, setStatus] = useState("ACTIVE");

  // variants UI
  const [adjustId, setAdjustId] = useState<number | null>(null);
  const [historyId, setHistoryId] = useState<number | null>(null);
  const [editId, setEditId] = useState<number | null>(null);
  const [ev, setEv] = useState({ color: "", size: "", sku: "", lowStockThreshold: "2" });
  const [nv, setNv] = useState({ color: "", size: "", sku: "", initialQty: "0", lowStockThreshold: "2" });
  const [nvCharge, setNvCharge] = useState(true);
  const [ni, setNi] = useState<{ kind: ImageKind; color: string; url: string }>({ kind: "FRONT", color: "", url: "" });

  const show = useCallback((d: ProductDetail) => {
    setP(d);
    setCategoryId(String(d.categoryId)); setName(d.name); setDescription(d.description ?? "");
    setWholesale(String(d.wholesalePrice)); setSale(String(d.salePrice)); setStatus(d.status);
  }, []);

  const load = useCallback(async () => {
    try {
      show(await api<ProductDetail>(`admin/products/${id}`));
    } catch (e) {
      setError((e as Error).message);
    }
  }, [id, show]);

  // State is only set in the promise callbacks, and ignored if the user already moved to another product.
  useEffect(() => {
    let active = true;
    api<ProductDetail>(`admin/products/${id}`)
      .then((d) => { if (active) show(d); })
      .catch((e) => { if (active) setError((e as Error).message); });
    api<Category[]>("admin/categories").then((c) => { if (active) setCats(c); }).catch(() => {});
    return () => { active = false; };
  }, [id, show]);

  async function run(fn: () => Promise<unknown>, ok?: string) {
    setError(""); setMsg("");
    try { await fn(); if (ok) setMsg(ok); await load(); } catch (e) { setError((e as Error).message); }
  }

  const saveDetails = () => {
    const bad = (!name.trim() && "أدخل اسم الموديل") || priceError("سعر الجملة", wholesale) || priceError("سعر البيع", sale);
    if (bad) { setMsg(""); setError(bad); return; }
    return run(() => api(`admin/products/${id}`, {
      method: "PUT",
      ...json({ categoryId: Number(categoryId), name, description, status, wholesalePrice: toNum(wholesale), salePrice: toNum(sale) }),
    }), "تم حفظ التفاصيل");
  };

  const addVariant = () => run(async () => {
    await api(`admin/products/${id}/variants`, {
      method: "POST",
      ...json({ color: nv.color, size: nv.size, sku: nv.sku, initialQty: toNum(nv.initialQty) ?? 0, lowStockThreshold: toNum(nv.lowStockThreshold) ?? 2, chargeCash: nvCharge }),
    });
    setNv({ color: "", size: "", sku: "", initialQty: "0", lowStockThreshold: "2" });
  }, "تمت إضافة المتغير");

  const saveVariant = (vid: number) => run(async () => {
    await api(`admin/variants/${vid}`, { method: "PUT", ...json({ color: ev.color, size: ev.size, sku: ev.sku, lowStockThreshold: toNum(ev.lowStockThreshold) ?? 0 }) });
    setEditId(null);
  }, "تم تحديث المتغير");

  const addImage = () => run(async () => {
    await api(`admin/products/${id}/images`, { method: "POST", ...json({ kind: ni.kind, color: ni.color, url: ni.url, sortOrder: p?.images.length ?? 0 }) });
    setNi({ kind: "FRONT", color: "", url: "" });
  }, "تمت إضافة الصورة");

  // Upload from PC/phone, then attach each photo with the type and color chosen in the row.
  const [uploading, setUploading] = useState(0);
  const addFiles = (files: FileList | null) => {
    if (!files?.length) return;
    const list = Array.from(files);
    const start = p?.images.length ?? 0;
    setUploading(list.length);
    run(async () => {
      try {
        for (const [i, f] of list.entries()) {
          const url = await uploadImage(f);
          await api(`admin/products/${id}/images`, { method: "POST", ...json({ kind: ni.kind, color: ni.color, url, sortOrder: start + i }) });
          setUploading((n) => n - 1);
        }
      } finally {
        setUploading(0);
      }
    }, list.length > 1 ? `تمت إضافة ${list.length} صور` : "تمت إضافة الصورة");
  };

  async function remove() {
    if (!confirm("إخفاء هذا الموديل من القوائم؟ الطلبات القديمة ستبقى كما هي.")) return;
    try { await api(`admin/products/${id}`, { method: "DELETE" }); router.push("/admin/products"); }
    catch (e) { setError((e as Error).message); }
  }

  if (!p) return error ? (
    <>
      <Link href="/admin/products" className="back"><Icon name="back" size={16} />الموديلات</Link>
      <div className="error" role="alert">{error}</div>
    </>
  ) : <div className="loading">جارٍ التحميل...</div>;

  const cover = p.images.find((im) => im.kind === "FRONT") ?? p.images[0];
  const totalStock = p.variants.reduce((s, v) => s + v.stockQty, 0);

  return (
    <>
      <div>
        <Link href="/admin/products" className="back"><Icon name="back" size={16} />الموديلات</Link>
        <div className="page-head">
          <div className="product-cell">
            {cover ? <img className="thumb thumb-lg" src={cover.url} alt="" /> : <div className="thumb-empty thumb-lg" />}
            <div>
              <h1>{p.name}</h1>
              <div className="toolbar" style={{ marginTop: 6 }}>
                <span className={p.status === "ACTIVE" ? "pill pill-green" : "pill pill-gray"}>{p.status === "ACTIVE" ? "ظاهر في المتجر" : "مخفي"}</span>
                <span className="muted">{totalStock} قطعة في المخزون</span>
              </div>
            </div>
          </div>
          <button className="btn btn-danger" onClick={remove}>حذف الموديل</button>
        </div>
      </div>
      {error && <div className="error flash" role="alert">{error}</div>}
      {msg && <div className="notice flash" role="status"><Icon name="check" size={18} />{msg}</div>}

      <section className="card">
        <div className="card-head"><h2>التفاصيل</h2></div>
        <div className="form-grid">
          <label className="field wide">اسم الموديل<input className="input" value={name} onChange={(e) => setName(e.target.value)} /></label>
          <label className="field">الفئة
            <select className="input" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          <label className="field">سعر الجملة (د.أ)<input className="input" value={wholesale} onChange={(e) => setWholesale(e.target.value)} inputMode="decimal" dir="ltr" /></label>
          <label className="field">سعر البيع (د.أ)<input className="input" value={sale} onChange={(e) => setSale(e.target.value)} inputMode="decimal" dir="ltr" /></label>
          <label className="field">الحالة
            <select className="input" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="ACTIVE">ظاهر في المتجر</option><option value="HIDDEN">مخفي</option>
            </select>
          </label>
          <label className="field wide">الوصف<textarea className="input" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} /></label>
        </div>
        <div className="form-actions"><button className="btn btn-primary" onClick={saveDetails}>حفظ التفاصيل</button></div>
      </section>

      <section className="card">
        <div className="card-head"><h2>الألوان والمقاسات</h2><span className="muted">{p.variants.length} متغير</span></div>
        <div className="table-wrap">
          <table className="table stack">
            <thead><tr><th>اللون</th><th>المقاس</th><th>SKU</th><th>المخزون</th><th>حد التنبيه</th><th className="end">إجراءات</th></tr></thead>
            <tbody>
              {p.variants.map((v) => (
                <Fragment key={v.id}>
                  <tr className="row">
                    {editId === v.id ? (
                      <>
                        <td className="full"><input className="input" style={{ marginTop: 0 }} aria-label="اللون" value={ev.color} onChange={(e) => setEv({ ...ev, color: e.target.value })} /></td>
                        <td className="full"><input className="input" style={{ marginTop: 0 }} aria-label="المقاس" value={ev.size} onChange={(e) => setEv({ ...ev, size: e.target.value })} /></td>
                        <td className="full"><input className="input" style={{ marginTop: 0 }} aria-label="SKU" value={ev.sku} onChange={(e) => setEv({ ...ev, sku: e.target.value })} dir="ltr" /></td>
                        <td><Stock qty={v.stockQty} low={v.lowStockThreshold} /></td>
                        <td data-label="حد التنبيه"><input className="input" style={{ marginTop: 0, width: 70 }} aria-label="حد التنبيه" value={ev.lowStockThreshold} onChange={(e) => setEv({ ...ev, lowStockThreshold: e.target.value })} dir="ltr" /></td>
                        <td className="full">
                          <div className="row-actions">
                            <button className="btn btn-small btn-primary" onClick={() => saveVariant(v.id)}>حفظ</button>
                            <button className="btn btn-small" onClick={() => setEditId(null)}>إلغاء</button>
                          </div>
                        </td>
                      </>
                    ) : (
                      <>
                        <td><ColorName name={v.color} /></td>
                        <td><SizeTag size={v.size} /></td>
                        <td className="sku" data-label="SKU" dir="ltr">{v.sku ?? ""}</td>
                        <td><Stock qty={v.stockQty} low={v.lowStockThreshold} /></td>
                        <td className="num" data-label="حد التنبيه">{v.lowStockThreshold}</td>
                        <td className="full">
                          <div className="row-actions">
                            <button className={adjustId === v.id ? "btn btn-small on" : "btn btn-small"} aria-expanded={adjustId === v.id}
                                    onClick={() => { setAdjustId(adjustId === v.id ? null : v.id); setHistoryId(null); }}>تعديل المخزون</button>
                            <button className={historyId === v.id ? "btn btn-small on" : "btn btn-small"} aria-expanded={historyId === v.id}
                                    onClick={() => { setHistoryId(historyId === v.id ? null : v.id); setAdjustId(null); }}>السجل</button>
                            <button className="btn btn-small" onClick={() => { setEditId(v.id); setEv({ color: v.color, size: v.size, sku: v.sku ?? "", lowStockThreshold: String(v.lowStockThreshold) }); }}>تعديل</button>
                          </div>
                        </td>
                      </>
                    )}
                  </tr>
                  {(adjustId === v.id || historyId === v.id) && (
                    <tr><td colSpan={6} className="expand-cell">
                      {adjustId === v.id && <StockAdjust variantId={v.id} onCancel={() => setAdjustId(null)} onDone={() => { setAdjustId(null); load(); }} />}
                      {historyId === v.id && <Movements variantId={v.id} />}
                    </td></tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
        <div className="add-box" style={{ marginTop: 18 }}>
          <h3>إضافة لون أو مقاس</h3>
          <div className="sub-row" style={{ marginBottom: 0 }}>
            <label className="field">اللون<input className="input" value={nv.color} onChange={(e) => setNv({ ...nv, color: e.target.value })} /></label>
            <label className="field">المقاس<input className="input" value={nv.size} onChange={(e) => setNv({ ...nv, size: e.target.value })} /></label>
            <label className="field">SKU <span className="opt">(اختياري)</span><input className="input" value={nv.sku} onChange={(e) => setNv({ ...nv, sku: e.target.value })} dir="ltr" /></label>
            <label className="field">الكمية<input className="input" value={nv.initialQty} onChange={(e) => setNv({ ...nv, initialQty: e.target.value })} inputMode="numeric" dir="ltr" /></label>
            <label className="field">حد التنبيه<input className="input" value={nv.lowStockThreshold} onChange={(e) => setNv({ ...nv, lowStockThreshold: e.target.value })} inputMode="numeric" dir="ltr" /></label>
            <button className="btn btn-primary" onClick={addVariant}>إضافة</button>
          </div>
          <label className="check" style={{ marginTop: 10 }}>
            <input type="checkbox" checked={nvCharge} onChange={(e) => setNvCharge(e.target.checked)} />
            خصم تكلفة الكمية من الصندوق (سعر الجملة × الكمية)
          </label>
        </div>
      </section>

      <section className="card">
        <div className="card-head"><h2>الصور</h2><span className="muted">{p.images.length} صورة</span></div>
        {p.images.length === 0 ? (
          <p className="section-note" style={{ margin: "0 0 16px" }}>لا توجد صور بعد. الصورة الأمامية تظهر في قائمة الموديلات.</p>
        ) : (
          <div className="image-grid">
            {p.images.map((im) => (
              <figure className="image-tile" key={im.id} style={{ margin: 0 }}>
                <a href={im.url} target="_blank" rel="noreferrer"><img src={im.url} alt={`${kindLabels[im.kind]}${im.color ? ` ${im.color}` : ""}`} /></a>
                <figcaption className="image-tile-foot">
                  <span>{kindLabels[im.kind]}{im.color && <> <ColorName name={im.color} /></>}</span>
                  <button className="btn btn-small btn-danger" onClick={() => run(() => api(`admin/images/${im.id}`, { method: "DELETE" }))}>حذف</button>
                </figcaption>
              </figure>
            ))}
          </div>
        )}
        <div className="add-box">
          <h3>إضافة صور</h3>
          <div className="form-grid" style={{ marginBottom: 14 }}>
            <label className="field">النوع
              <select className="input" value={ni.kind} onChange={(e) => setNi({ ...ni, kind: e.target.value as ImageKind })}>
                {(Object.keys(kindLabels) as ImageKind[]).map((k) => <option key={k} value={k}>{kindLabels[k]}</option>)}
              </select>
            </label>
            <label className="field">اللون <span className="opt">(اختياري)</span><input className="input" value={ni.color} onChange={(e) => setNi({ ...ni, color: e.target.value })} /></label>
          </div>
          <div className="toolbar">
            {/* accept="image/*" lets a phone offer both the camera and the gallery */}
            <label className={`btn btn-primary file-btn${uploading ? " disabled" : ""}`}>
              <Icon name="upload" size={18} />
              {uploading ? `جارٍ رفع ${uploading}...` : "رفع صور من الجهاز"}
              <input type="file" accept="image/*" multiple hidden disabled={uploading > 0}
                onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />
            </label>
            <span className="muted">أو</span>
            <input className="input" style={{ flex: "1 1 220px", marginTop: 0 }} aria-label="رابط الصورة" value={ni.url}
                   onChange={(e) => setNi({ ...ni, url: e.target.value })} dir="ltr" placeholder="https://..." />
            <button className="btn" onClick={addImage} disabled={!ni.url.trim()}>إضافة الرابط</button>
          </div>
        </div>
      </section>
    </>
  );
}
