"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, json } from "@/lib/api";
import { Category, ImageKind, ProductDetail, kindLabels } from "@/lib/types";

type VRow = { color: string; size: string; sku: string; initialQty: string; lowStockThreshold: string };
type IRow = { kind: ImageKind; color: string; url: string };

export default function NewProductPage() {
  const router = useRouter();
  const [cats, setCats] = useState<Category[]>([]);
  const [categoryId, setCategoryId] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [wholesale, setWholesale] = useState("");
  const [sale, setSale] = useState("");
  const [status, setStatus] = useState("ACTIVE");
  const [variants, setVariants] = useState<VRow[]>([{ color: "", size: "", sku: "", initialQty: "0", lowStockThreshold: "2" }]);
  const [imgs, setImgs] = useState<IRow[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<Category[]>("admin/categories").then((c) => { setCats(c); if (c[0]) setCategoryId(String(c[0].id)); }).catch((e) => setError(e.message));
  }, []);

  const setV = (i: number, patch: Partial<VRow>) => setVariants((vs) => vs.map((v, k) => (k === i ? { ...v, ...patch } : v)));
  const setI = (i: number, patch: Partial<IRow>) => setImgs((xs) => xs.map((v, k) => (k === i ? { ...v, ...patch } : v)));

  async function submit() {
    setError("");
    if (!name.trim() || !wholesale || !sale) { setError("الاسم وسعر الجملة وسعر البيع مطلوبة"); return; }
    const vs = variants.filter((v) => v.color.trim() || v.size.trim());
    if (vs.some((v) => !v.color.trim() || !v.size.trim())) { setError("كل متغير يحتاج لوناً ومقاساً"); return; }
    setBusy(true);
    try {
      const created = await api<ProductDetail>("admin/products", {
        method: "POST",
        ...json({
          categoryId: Number(categoryId), name, description, status,
          wholesalePrice: Number(wholesale), salePrice: Number(sale),
          variants: vs.map((v) => ({
            color: v.color, size: v.size, sku: v.sku,
            initialQty: Number(v.initialQty) || 0, lowStockThreshold: Number(v.lowStockThreshold) || 2,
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
      <div className="page-head"><h1>موديل جديد</h1></div>
      <div className="card">
        <h3>التفاصيل</h3>
        <div className="form-grid">
          <label className="field wide">اسم الموديل
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="field">الفئة
            <select className="input" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          <label className="field">سعر الجملة (د.أ)
            <input className="input" value={wholesale} onChange={(e) => setWholesale(e.target.value)} inputMode="decimal" dir="ltr" />
          </label>
          <label className="field">سعر البيع (د.أ)
            <input className="input" value={sale} onChange={(e) => setSale(e.target.value)} inputMode="decimal" dir="ltr" />
          </label>
          <label className="field">الحالة
            <select className="input" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="ACTIVE">ظاهر</option><option value="HIDDEN">مخفي</option>
            </select>
          </label>
          <label className="field wide">الوصف (اختياري)
            <textarea className="input" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} />
          </label>
        </div>
      </div>

      <div className="card">
        <h3>الألوان والمقاسات والمخزون</h3>
        {variants.map((v, i) => (
          <div className="sub-row" key={i}>
            <label className="field">اللون<input className="input" value={v.color} onChange={(e) => setV(i, { color: e.target.value })} /></label>
            <label className="field">المقاس<input className="input" value={v.size} onChange={(e) => setV(i, { size: e.target.value })} /></label>
            <label className="field">SKU (اختياري)<input className="input" value={v.sku} onChange={(e) => setV(i, { sku: e.target.value })} dir="ltr" /></label>
            <label className="field">الكمية<input className="input" value={v.initialQty} onChange={(e) => setV(i, { initialQty: e.target.value })} inputMode="numeric" dir="ltr" /></label>
            <label className="field">حد التنبيه<input className="input" value={v.lowStockThreshold} onChange={(e) => setV(i, { lowStockThreshold: e.target.value })} inputMode="numeric" dir="ltr" /></label>
            <button className="btn btn-small btn-danger" onClick={() => setVariants((vs) => vs.filter((_, k) => k !== i))}>حذف</button>
          </div>
        ))}
        <button className="btn btn-small" onClick={() => setVariants((vs) => [...vs, { color: "", size: "", sku: "", initialQty: "0", lowStockThreshold: "2" }])}>+ متغير</button>
      </div>

      <div className="card">
        <h3>الصور (روابط)</h3>
        {imgs.map((x, i) => (
          <div className="img-row" key={i}>
            <label className="field">النوع
              <select className="input" value={x.kind} onChange={(e) => setI(i, { kind: e.target.value as ImageKind })}>
                {(Object.keys(kindLabels) as ImageKind[]).map((k) => <option key={k} value={k}>{kindLabels[k]}</option>)}
              </select>
            </label>
            <label className="field">اللون (اختياري)<input className="input" value={x.color} onChange={(e) => setI(i, { color: e.target.value })} /></label>
            <label className="field">رابط الصورة<input className="input" value={x.url} onChange={(e) => setI(i, { url: e.target.value })} dir="ltr" placeholder="https://..." /></label>
            <button className="btn btn-small btn-danger" onClick={() => setImgs((xs) => xs.filter((_, k) => k !== i))}>حذف</button>
          </div>
        ))}
        <button className="btn btn-small" onClick={() => setImgs((xs) => [...xs, { kind: "FRONT", color: "", url: "" }])}>+ صورة</button>
      </div>

      {error && <div className="error">{error}</div>}
      <div className="toolbar">
        <button className="btn btn-primary" disabled={busy} onClick={submit}>{busy ? "جارٍ الحفظ..." : "حفظ الموديل"}</button>
        <button className="btn" onClick={() => router.push("/admin/products")}>إلغاء</button>
      </div>
    </>
  );
}
