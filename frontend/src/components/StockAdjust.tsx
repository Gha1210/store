"use client";

import { useState } from "react";
import { toNum } from "@/lib/format";
import { api, json } from "@/lib/api";

export default function StockAdjust(props: { variantId: number; onDone: () => void; onCancel: () => void }) {
  const [reason, setReason] = useState<"RESTOCK" | "MANUAL_ADJUST">("RESTOCK");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [chargeCash, setChargeCash] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit() {
    const delta = toNum(amount) ?? NaN;
    if (!Number.isInteger(delta) || delta === 0 || Math.abs(delta) > 100000) {
      setError("أدخل رقماً صحيحاً غير الصفر");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await api(`admin/variants/${props.variantId}/stock`, { method: "POST", ...json({ delta, reason, note, chargeCash: reason === "RESTOCK" && chargeCash }) });
      props.onDone();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="panel">
      <div className="toolbar" style={{ alignItems: "flex-end" }}>
        <label className="field">النوع
          <select className="input" value={reason} onChange={(e) => setReason(e.target.value as "RESTOCK" | "MANUAL_ADJUST")}>
            <option value="RESTOCK">إضافة مخزون جديد (+)</option>
            <option value="MANUAL_ADJUST">تصحيح يدوي (+ أو −)</option>
          </select>
        </label>
        <label className="field">الكمية
          <input className="input" style={{ minWidth: 90, width: 90 }} value={amount} inputMode="numeric"
                 onChange={(e) => setAmount(e.target.value)} placeholder={reason === "RESTOCK" ? "10" : "-2"} dir="ltr" />
        </label>
        <label className="field">ملاحظة <span className="opt">{reason === "MANUAL_ADJUST" ? "(مطلوبة)" : "(اختياري)"}</span>
          <input className="input" value={note} onChange={(e) => setNote(e.target.value)} style={{ minWidth: 240 }} />
        </label>
        {reason === "RESTOCK" && (
          <label className="check" title="سعر الجملة × الكمية يُخصم من الصندوق كمشتريات">
            <input type="checkbox" checked={chargeCash} onChange={(e) => setChargeCash(e.target.checked)} />
            خصم التكلفة من الصندوق
          </label>
        )}
        <button className="btn btn-primary" disabled={busy} onClick={submit}>حفظ التعديل</button>
        <button className="btn" onClick={props.onCancel}>إلغاء</button>
      </div>
      {error && <div className="error" style={{ marginTop: 10 }}>{error}</div>}
    </div>
  );
}
