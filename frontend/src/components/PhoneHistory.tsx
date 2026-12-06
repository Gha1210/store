"use client";

import { useEffect, useState } from "react";
import { api, json } from "@/lib/api";
import type { PhoneCheck } from "@/lib/types";
import { dateOnly, phoneDigits } from "@/lib/format";
import Icon from "@/components/Icon";

/**
 * Under the phone field of a new order: is this a returning customer, does she send things back, is she
 * blocked? Offers to copy her name and address from her last order.
 */
export default function PhoneHistory({ phone, onFill }: {
  phone: string;
  onFill: (v: { customerName: string; governorate: string; address: string }) => void;
}) {
  const [check, setCheck] = useState<PhoneCheck | null>(null);

  useEffect(() => {
    let live = true;
    const t = setTimeout(() => {
      if (phoneDigits(phone) < 9) { setCheck(null); return; }
      api<PhoneCheck>("staff/orders/phone-check", { method: "POST", ...json({ phone }) })
        .then((c) => { if (live) setCheck(c); })
        .catch(() => { if (live) setCheck(null); });   // not a valid number yet
    }, 400);
    return () => { live = false; clearTimeout(t); };
  }, [phone]);

  if (!check) return null;
  if (check.orders === 0 && !check.blocked) {
    return <div className="phone-history field wide"><span className="muted">رقم جديد: لا توجد طلبات سابقة.{check.hasAccount && " لها حساب على الموقع."}</span></div>;
  }

  const warn = check.blocked || check.returned > 0;
  return (
    <div className={warn ? "phone-history field wide warn" : "phone-history field wide"} role="status">
      {check.blocked && (
        <div><Icon name="alert" size={16} /> <strong>هذا الرقم محظور من الطلب عبر الموقع</strong>{check.blockReason && `: ${check.blockReason}`}</div>
      )}
      <div>
        زبونة سابقة: {check.orders} طلب · وصل {check.delivered}
        {check.returned > 0 && <> · <strong>رجّعت أو رفضت {check.returned}</strong></>}
        {check.cancelled > 0 && <> · ملغى {check.cancelled}</>}
        {check.open > 0 && <> · <strong>مفتوح الآن {check.open}</strong></>}
        {check.hasAccount && " · لها حساب على الموقع"}
      </div>
      {check.lastAddress && (
        <div className="muted">
          آخر طلب {check.lastOrderNo}{check.lastAt && ` (${dateOnly(check.lastAt)})`}: {check.lastName}، {check.lastGovernorate}، {check.lastAddress}
          {" "}
          <button type="button" className="link-btn" onClick={() => onFill({
            customerName: check.lastName ?? "", governorate: check.lastGovernorate ?? "", address: check.lastAddress ?? "",
          })}>استخدم نفس الاسم والعنوان</button>
        </div>
      )}
    </div>
  );
}
