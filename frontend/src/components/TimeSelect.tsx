"use client";

import { from12, to12 } from "@/lib/format";

const HOURS = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const MINUTES = ["00", "15", "30", "45"];

/**
 * A 12-hour time picker (hour, minutes, ص/م) that reads and writes 24-hour "HH:mm".
 * Used instead of <input type="time">, whose 12/24-hour look depends on the phone or computer settings.
 */
export default function TimeSelect({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  const t = to12(value);
  const minutes = MINUTES.includes(t.minute) ? MINUTES : [...MINUTES, t.minute].sort();
  const set = (hour = t.hour, minute = t.minute, pm = t.pm) => onChange(from12(hour, minute, pm));
  return (
    <span className="time-select" role="group" aria-label={label}>
      <select className="input" value={t.hour} aria-label={`${label}: الساعة`} onChange={(e) => set(Number(e.target.value))}>
        {HOURS.map((h) => <option key={h} value={h}>{h}</option>)}
      </select>
      <span aria-hidden="true">:</span>
      <select className="input" value={t.minute} aria-label={`${label}: الدقائق`} onChange={(e) => set(undefined, e.target.value)}>
        {minutes.map((m) => <option key={m} value={m}>{m}</option>)}
      </select>
      <select className="input" value={t.pm ? "pm" : "am"} aria-label={`${label}: صباحاً أو مساءً`}
              onChange={(e) => set(undefined, undefined, e.target.value === "pm")}>
        <option value="am">ص</option>
        <option value="pm">م</option>
      </select>
    </span>
  );
}
