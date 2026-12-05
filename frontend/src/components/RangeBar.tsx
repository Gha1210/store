"use client";

import { useState } from "react";
import { ammanToday, rangeFor, type Preset } from "@/lib/dashboard";

const labels: Record<Preset, string> = {
  today: "اليوم", "7": "آخر 7 أيام", "30": "آخر 30 يوماً", month: "هذا الشهر", custom: "مدة مخصصة",
};

/** The picked period. key is "from_to" (empty while a custom range is invalid), handy as an effect dependency. */
export function useRange(initial: Preset) {
  const [preset, setPreset] = useState<Preset>(initial);
  const [from, setFrom] = useState(() => (rangeFor(initial, "", "") ?? [ammanToday()])[0]);
  const [to, setTo] = useState(ammanToday);
  const range = rangeFor(preset, from, to);
  const pick = (p: Preset) => {
    if (p === "custom" && range) { setFrom(range[0]); setTo(range[1]); }
    setPreset(p);
  };
  return { preset, pick, from, setFrom, to, setTo, range, key: range ? range.join("_") : "" };
}

export type RangeState = ReturnType<typeof useRange>;

/** Period buttons, plus two date fields for a custom range. */
export default function RangeBar({ r, presets, busy }: { r: RangeState; presets: Preset[]; busy?: boolean }) {
  return (
    <>
      <div className="range-bar">
        <div className="segmented" role="group" aria-label="المدة">
          {presets.map((p) => (
            <button key={p} type="button" aria-pressed={r.preset === p}
                    className={r.preset === p ? "seg seg-on" : "seg"} onClick={() => r.pick(p)}>
              {labels[p]}
            </button>
          ))}
        </div>
        {r.preset === "custom" && (
          <div className="filters">
            <label className="date-filter">من<input className="input" type="date" dir="ltr" value={r.from} max={r.to}
                   onChange={(e) => r.setFrom(e.target.value)} /></label>
            <label className="date-filter">إلى<input className="input" type="date" dir="ltr" value={r.to} min={r.from}
                   onChange={(e) => r.setTo(e.target.value)} /></label>
          </div>
        )}
        {busy && <span className="muted range-note">جارٍ التحديث...</span>}
      </div>
      {!r.range && <div className="notice">اختر تاريخ بداية قبل تاريخ النهاية.</div>}
    </>
  );
}
