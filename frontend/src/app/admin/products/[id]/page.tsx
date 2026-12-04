"use client";

import { Fragment, useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { api, json } from "@/lib/api";
import { Category, ImageKind, ProductDetail, kindLabels } from "@/lib/types";
import StockAdjust from "@/components/StockAdjust";
import Movements from "@/components/Movements";
import { uploadImage } from "@/lib/upload";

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

  const saveDetails = () => run(() => api(`admin/products/${id}`, {
    method: "PUT",
    ...json({ categoryId: Number(categoryId), name, description, status, wholesalePrice: Number(wholesale), salePrice: Number(sale) }),
  }), "تم حفظ التفاصيل");

  const addVariant = () => run(async () => {
    await api(`admin/products/${id}/variants`, {
      method: "POST",
      ...json({ color: nv.color, size: nv.size, sku: nv.sku, initialQty: Number(nv.initialQty) || 0, lowStockThreshold: Number(nv.lowStockThreshold) || 2 }),
    });
    setNv({ color: "", size: "", sku: "", initialQty: "0", lowStockThreshold: "2" });
  }, "تمت إضافة المتغير");

  const saveVariant = (vid: number) => run(async () => {
    await api(`admin/variants/${vid}`, { method: "PUT", ...json({ color: ev.color, size: ev.size, sku: ev.sku, lowStockThreshold: Number(ev.lowStockThreshold) || 0 }) });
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

  if (!p) return error ? <div className="error">{error}</div> : <div className="muted">جارٍ التحميل...</div>;

  return (
    <>
      <div className="page-head">
        <h1>{p.name}</h1>
        <button className="btn btn-danger" onClick={remove}>حذف الموديل</button>
      </div>
      {error && <div className="error">{error}</div>}
      {msg && <div className="notice">{msg}</div>}

      <div className="card">
        <h3>التفاصيل</h3>
        <div className="form-grid">
          <label className="field wide">اسم الموديل<input className="input" value={name} onChange={(e) => setName(e.target.value)} /></label>
          <label className="field">الفئة
            <select className="input" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          <label className="field">سعر الجملة<input className="input" value={wholesale} onChange={(e) => setWholesale(e.target.value)} dir="ltr" /></label>
          <label className="field">سعر البيع<input className="input" value={sale} onChange={(e) => setSale(e.target.value)} dir="ltr" /></label>
          <label className="field">الحالة
            <select className="input" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="ACTIVE">ظاهر</option><option value="HIDDEN">مخفي</option>
            </select>
          </label>
          <label className="field wide">الوصف<textarea className="input" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} /></label>
        </div>
        <div style={{ marginTop: 14 }}><button className="btn btn-primary" onClick={saveDetails}>حفظ التفاصيل</button></div>
      </div>

      <div className="card">
        <h3>الألوان والمقاسات والمخزون</h3>
        <table className="table">
          <thead><tr><th>اللون</th><th>المقاس</th><th>SKU</th><th>المخزون</th><th>حد التنبيه</th><th></th></tr></thead>
          <tbody>
            {p.variants.map((v) => (
              <Fragment key={v.id}>
                <tr>
                  {editId === v.id ? (
                    <>
                      <td><input className="input" style={{ marginTop: 0 }} value={ev.color} onChange={(e) => setEv({ ...ev, color: e.target.value })} /></td>
                      <td><input className="input" style={{ marginTop: 0 }} value={ev.size} onChange={(e) => setEv({ ...ev, size: e.target.value })} /></td>
                      <td><input className="input" style={{ marginTop: 0 }} value={ev.sku} onChange={(e) => setEv({ ...ev, sku: e.target.value })} dir="ltr" /></td>
                      <td>{v.stockQty}</td>
                      <td><input className="input" style={{ marginTop: 0, width: 70 }} value={ev.lowStockThreshold} onChange={(e) => setEv({ ...ev, lowStockThreshold: e.target.value })} dir="ltr" /></td>
                      <td className="row-actions">
                        <button className="btn btn-small btn-primary" onClick={() => saveVariant(v.id)}>حفظ</button>
                        <button className="btn btn-small" onClick={() => setEditId(null)}>إلغاء</button>
                      </td>
                    </>
                  ) : (
                    <>
                      <td>{v.color}</td><td>{v.size}</td><td dir="ltr">{v.sku ?? ""}</td>
                      <td><span className={v.stockQty === 0 ? "pill pill-red" : v.stockQty <= v.lowStockThreshold ? "pill pill-amber" : "pill pill-green"}>{v.stockQty}</span></td>
                      <td>{v.lowStockThreshold}</td>
                      <td className="row-actions">
                        <button className="btn btn-small" onClick={() => { setAdjustId(adjustId === v.id ? null : v.id); setHistoryId(null); }}>تعديل المخزون</button>
                        <button className="btn btn-small" onClick={() => { setHistoryId(historyId === v.id ? null : v.id); setAdjustId(null); }}>السجل</button>
                        <button className="btn btn-small" onClick={() => { setEditId(v.id); setEv({ color: v.color, size: v.size, sku: v.sku ?? "", lowStockThreshold: String(v.lowStockThreshold) }); }}>تعديل</button>
                      </td>
                    </>
                  )}
                </tr>
                {(adjustId === v.id || historyId === v.id) && (
                  <tr><td colSpan={6}>
                    {adjustId === v.id && <StockAdjust variantId={v.id} onCancel={() => setAdjustId(null)} onDone={() => { setAdjustId(null); load(); }} />}
                    {historyId === v.id && <Movements variantId={v.id} />}
                  </td></tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
        <h3 style={{ marginTop: 18 }}>إضافة متغير</h3>
        <div className="sub-row">
          <label className="field">اللون<input className="input" value={nv.color} onChange={(e) => setNv({ ...nv, color: e.target.value })} /></label>
          <label className="field">المقاس<input className="input" value={nv.size} onChange={(e) => setNv({ ...nv, size: e.target.value })} /></label>
          <label className="field">SKU<input className="input" value={nv.sku} onChange={(e) => setNv({ ...nv, sku: e.target.value })} dir="ltr" /></label>
          <label className="field">الكمية<input className="input" value={nv.initialQty} onChange={(e) => setNv({ ...nv, initialQty: e.target.value })} dir="ltr" /></label>
          <label className="field">حد التنبيه<input className="input" value={nv.lowStockThreshold} onChange={(e) => setNv({ ...nv, lowStockThreshold: e.target.value })} dir="ltr" /></label>
          <button className="btn btn-primary btn-small" onClick={addVariant}>إضافة</button>
        </div>
      </div>

      <div className="card">
        <h3>الصور</h3>
        {p.images.length === 0 && <div className="muted" style={{ marginBottom: 10 }}>لا توجد صور بعد</div>}
        <table className="table">
          <tbody>
            {p.images.map((im) => (
              <tr key={im.id}>
                <td style={{ width: 60 }}><img className="thumb" src={im.url} alt="" /></td>
                <td>{kindLabels[im.kind]}{im.color ? ` · ${im.color}` : ""}</td>
                <td dir="ltr" style={{ wordBreak: "break-all" }}>{im.url}</td>
                <td><button className="btn btn-small btn-danger" onClick={() => run(() => api(`admin/images/${im.id}`, { method: "DELETE" }))}>حذف</button></td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="img-row" style={{ marginTop: 14 }}>
          <label className="field">النوع
            <select className="input" value={ni.kind} onChange={(e) => setNi({ ...ni, kind: e.target.value as ImageKind })}>
              {(Object.keys(kindLabels) as ImageKind[]).map((k) => <option key={k} value={k}>{kindLabels[k]}</option>)}
            </select>
          </label>
          <label className="field">اللون (اختياري)<input className="input" value={ni.color} onChange={(e) => setNi({ ...ni, color: e.target.value })} /></label>
          <label className="field">رابط الصورة<input className="input" value={ni.url} onChange={(e) => setNi({ ...ni, url: e.target.value })} dir="ltr" placeholder="https://..." /></label>
          <button className="btn btn-small" onClick={addImage} disabled={!ni.url.trim()}>إضافة الرابط</button>
        </div>
        <div className="toolbar">
          {/* accept="image/*" lets a phone offer both the camera and the gallery */}
          <label className={`btn btn-small btn-primary file-btn${uploading ? " disabled" : ""}`}>
            {uploading ? `جارٍ رفع ${uploading} ...` : "+ صور من الجهاز"}
            <input type="file" accept="image/*" multiple hidden disabled={uploading > 0}
              onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />
          </label>
          <span className="muted">تُضاف بالنوع واللون المختارين أعلاه</span>
        </div>
      </div>
    </>
  );
}
