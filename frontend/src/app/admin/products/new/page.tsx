"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { priceError, toNum, money } from "@/lib/format";
import { api, json } from "@/lib/api";
import { Category, ImageKind, ProductDetail, kindLabels } from "@/lib/types";
import { uploadImage } from "@/lib/upload";
import Icon from "@/components/Icon";

type VRow = { color: string; size: string; sku: string; initialQty: string; lowStockThreshold: string };
// key: stable React key; uploading: file picked from the device and still being sent
type IRow = { key: number; kind: ImageKind; color: string; url: string; uploading?: boolean };
let nextKey = 1;

export default function NewProductPage() {
  const router = useRouter();
  const [cats, setCats] = useState<Category[]>([]);
  const [categoryId, setCategoryId] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [wholesale, setWholesale] = useState("");
  const [sale, setSale] = useState("");
  const [status, setStatus] = useState("ACTIVE");
  const [chargeCash, setChargeCash] = useState(true);
  const [variants, setVariants] = useState<VRow[]>([{ color: "", size: "", sku: "", initialQty: "0", lowStockThreshold: "2" }]);
  const [imgs, setImgs] = useState<IRow[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<Category[]>("admin/categories").then((c) => { setCats(c); if (c[0]) setCategoryId(String(c[0].id)); }).catch((e) => setError(e.message));
  }, []);

  const setV = (i: number, patch: Partial<VRow>) => setVariants((vs) => vs.map((v, k) => (k === i ? { ...v, ...patch } : v)));
  const setI = (key: number, patch: Partial<IRow>) => setImgs((xs) => xs.map((v) => (v.key === key ? { ...v, ...patch } : v)));

  // First photo = front, second = back, the rest = extra (can be changed per row).
  function pickFiles(files: FileList | null) {
    if (!files?.length) return;
    setError("");
    const picked = Array.from(files);
    const rows = picked.map((_, i): IRow => {
      const n = imgs.length + i;
      return { key: nextKey++, kind: n === 0 ? "FRONT" : n === 1 ? "BACK" : "EXTRA", color: "", url: "", uploading: true };
    });
    setImgs((xs) => [...xs, ...rows]);
    rows.forEach((row, i) => {
      uploadImage(picked[i])
        .then((url) => setI(row.key, { url, uploading: false }))
        .catch((e) => {
          setImgs((cur) => cur.filter((x) => x.key !== row.key));
          setError(`${picked[i].name}: ${(e as Error).message}`);
        });
    });
  }

  async function submit() {
    setError("");
    if (!name.trim()) { setError("أدخل اسم الموديل"); return; }
    const bad = priceError("سعر الجملة", wholesale) || priceError("سعر البيع", sale);
    if (bad) { setError(bad); return; }
    const vs = variants.filter((v) => v.color.trim() || v.size.trim());
    if (vs.some((v) => !v.color.trim() || !v.size.trim())) { setError("كل متغير يحتاج لوناً ومقاساً"); return; }
    if (imgs.some((x) => x.uploading)) { setError("انتظر حتى ينتهي رفع الصور"); return; }
    setBusy(true);
    try {
      const created = await api<ProductDetail>("admin/products", {
        method: "POST",
        ...json({
          categoryId: Number(categoryId), name, description, status,
          wholesalePrice: toNum(wholesale), salePrice: toNum(sale),
          variants: vs.map((v) => ({
            color: v.color, size: v.size, sku: v.sku,
            initialQty: toNum(v.initialQty) ?? 0, lowStockThreshold: toNum(v.lowStockThreshold) ?? 2, chargeCash,
          })),
          images: imgs.filter((x) => x.url.trim()).map((x, i) => ({ kind: x.kind, color: x.color, url: x.url, sortOrder: i })),
        }),
      });
      router.push(`/admin/products/${created.id}`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div>
        <Link href="/admin/products" className="back"><Icon name="back" size={16} />الموديلات</Link>
        <div className="page-head">
          <div>
            <h1>موديل جديد</h1>
            <div className="muted">أدخل التفاصيل، ثم الألوان والمقاسات والكمية المتوفرة من كل منها.</div>
          </div>
        </div>
      </div>

      <section className="card">
        <div className="card-head"><h2>التفاصيل</h2></div>
        <div className="form-grid">
          <label className="field wide">اسم الموديل
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="مثلاً: جاكيت جلد قصير" />
          </label>
          <label className="field">الفئة
            <select className="input" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          <label className="field">سعر الجملة (د.أ)
            <input className="input" value={wholesale} onChange={(e) => setWholesale(e.target.value)} inputMode="decimal" dir="ltr" placeholder="0.00" />
          </label>
          <label className="field">سعر البيع (د.أ)
            <input className="input" value={sale} onChange={(e) => setSale(e.target.value)} inputMode="decimal" dir="ltr" placeholder="0.00" />
          </label>
          <label className="field">الحالة
            <select className="input" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="ACTIVE">ظاهر في المتجر</option><option value="HIDDEN">مخفي</option>
            </select>
          </label>
          <label className="field wide">الوصف <span className="opt">(اختياري)</span>
            <textarea className="input" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} />
          </label>
        </div>
      </section>

      <section className="card">
        <div className="card-head"><h2>الألوان والمقاسات</h2></div>
        <p className="section-note">سطر لكل لون ومقاس، مثلاً أسود M.</p>
        {variants.map((v, i) => (
          <div className="sub-row" key={i}>
            <label className="field">اللون<input className="input" value={v.color} onChange={(e) => setV(i, { color: e.target.value })} /></label>
            <label className="field">المقاس<input className="input" value={v.size} onChange={(e) => setV(i, { size: e.target.value })} /></label>
            <label className="field">SKU <span className="opt">(اختياري)</span><input className="input" value={v.sku} onChange={(e) => setV(i, { sku: e.target.value })} dir="ltr" /></label>
            <label className="field">الكمية<input className="input" value={v.initialQty} onChange={(e) => setV(i, { initialQty: e.target.value })} inputMode="numeric" dir="ltr" /></label>
            <label className="field">حد التنبيه<input className="input" value={v.lowStockThreshold} onChange={(e) => setV(i, { lowStockThreshold: e.target.value })} inputMode="numeric" dir="ltr" /></label>
            <button className="btn btn-danger" onClick={() => setVariants((vs) => vs.filter((_, k) => k !== i))}>حذف</button>
          </div>
        ))}
        <button className="btn" onClick={() => setVariants((vs) => [...vs, { color: "", size: "", sku: "", initialQty: "0", lowStockThreshold: "2" }])}>
          <Icon name="plus" size={18} />سطر جديد
        </button>
        <div style={{ marginTop: 16 }}>
          <label className="check">
            <input type="checkbox" checked={chargeCash} onChange={(e) => setChargeCash(e.target.checked)} />
            خصم تكلفة البضاعة من الصندوق
            {(() => {
              const qty = variants.reduce((n, v) => n + (Number.isInteger(toNum(v.initialQty)) ? toNum(v.initialQty)! : 0), 0);
              const w = toNum(wholesale);
              return qty > 0 && w !== null && !Number.isNaN(w)
                ? <span className="muted">({qty} قطعة × {money(w)} = {money(qty * w)} د.أ)</span> : null;
            })()}
          </label>
          <p className="section-note" style={{ margin: "6px 0 0" }}>ألغِ الاختيار إذا كانت البضاعة موجودة قبل بدء استخدام النظام أو لم تُدفع من الصندوق.</p>
        </div>
      </section>

      <section className="card">
        <div className="card-head"><h2>الصور</h2></div>
        <p className="section-note">أول صورة تصبح الأمامية والثانية الخلفية، ويمكنك تغيير ذلك لكل صورة.</p>
        {imgs.map((x) => (
          <div className="img-row img-row-file" key={x.key}>
            <div className="thumb-box">
              {x.uploading ? <div className="thumb-empty thumb-loading" /> : x.url ? <img className="thumb" src={x.url} alt="" /> : <div className="thumb-empty" />}
            </div>
            <label className="field">النوع
              <select className="input" value={x.kind} onChange={(e) => setI(x.key, { kind: e.target.value as ImageKind })}>
                {(Object.keys(kindLabels) as ImageKind[]).map((k) => <option key={k} value={k}>{kindLabels[k]}</option>)}
              </select>
            </label>
            <label className="field">اللون <span className="opt">(اختياري)</span><input className="input" value={x.color} onChange={(e) => setI(x.key, { color: e.target.value })} /></label>
            {x.uploading ? <div className="muted">جارٍ رفع الصورة...</div> : (
              <label className="field">رابط الصورة<input className="input" value={x.url} onChange={(e) => setI(x.key, { url: e.target.value })} dir="ltr" placeholder="https://..." /></label>
            )}
            <button className="btn btn-danger" onClick={() => setImgs((xs) => xs.filter((v) => v.key !== x.key))}>حذف</button>
          </div>
        ))}
        <div className="toolbar">
          {/* accept="image/*" lets a phone offer both the camera and the gallery */}
          <label className="btn btn-primary file-btn">
            <Icon name="upload" size={18} />رفع صور من الجهاز
            <input type="file" accept="image/*" multiple hidden onChange={(e) => { pickFiles(e.target.files); e.target.value = ""; }} />
          </label>
          <button className="btn" onClick={() => setImgs((xs) => [...xs, { key: nextKey++, kind: xs.length ? "EXTRA" : "FRONT", color: "", url: "" }])}>إضافة برابط</button>
        </div>
      </section>

      {error && <div className="error flash" role="alert">{error}</div>}
      <div className="toolbar">
        <button className="btn btn-primary" disabled={busy} onClick={submit}>{busy ? "جارٍ الحفظ..." : "حفظ الموديل"}</button>
        <button className="btn" onClick={() => router.push("/admin/products")}>إلغاء</button>
      </div>
    </>
  );
}
