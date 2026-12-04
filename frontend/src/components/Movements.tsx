"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { Movement, reasonLabels } from "@/lib/types";

export default function Movements({ variantId }: { variantId: number }) {
  const [rows, setRows] = useState<Movement[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api<Movement[]>(`admin/variants/${variantId}/movements`).then(setRows).catch((e) => setError(e.message));
  }, [variantId]);

  if (error) return <div className="error">{error}</div>;
  if (!rows) return <div className="loading">جارٍ التحميل...</div>;
  if (rows.length === 0) return <div className="muted">لا توجد حركات على هذا المتغير بعد.</div>;
  return (
    <div className="panel">
      <table className="table">
        <thead><tr><th>التاريخ</th><th>التغيير</th><th>السبب</th><th>ملاحظة</th></tr></thead>
        <tbody>
          {rows.map((m) => (
            <tr key={m.id}>
              <td>{new Date(m.createdAt).toLocaleString("ar-JO")}</td>
              <td className={m.delta > 0 ? "pos" : "neg"} dir="ltr">{m.delta > 0 ? `+${m.delta}` : m.delta}</td>
              <td>{reasonLabels[m.reason] ?? m.reason}</td>
              <td>{m.note ?? ""}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
