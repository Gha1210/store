"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";

const EVERY_MS = 60_000;

/** A short two-note chime. Browsers may block sound until the page has been clicked once; that's fine. */
function chime() {
  try {
    const ctx = new AudioContext();
    [880, 1175].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = freq;
      const start = ctx.currentTime + i * 0.18;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.2, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.3);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.32);
    });
    setTimeout(() => ctx.close(), 1000);
  } catch { /* no sound available */ }
}

/**
 * Website orders nobody on the team has touched yet, checked every minute and whenever the tab comes back
 * into view. Plays a chime and shows "(n)" in the tab title when the count goes up.
 */
export function useNewWebsiteOrders(): number {
  const [count, setCount] = useState(0);
  const last = useRef<number | null>(null);

  useEffect(() => {
    let live = true;
    async function check() {
      try {
        const res = await fetch("/api/proxy/staff/orders/new-website");
        if (!res.ok || !live) return;
        const n = Number((await res.json()).count) || 0;
        if (last.current !== null && n > last.current) chime();
        last.current = n;
        setCount(n);
      } catch { /* offline: try again next time */ }
    }
    const first = setTimeout(check, 0);
    const timer = setInterval(check, EVERY_MS);
    const onShow = () => { if (document.visibilityState === "visible") check(); };
    document.addEventListener("visibilitychange", onShow);
    return () => { live = false; clearTimeout(first); clearInterval(timer); document.removeEventListener("visibilitychange", onShow); };
  }, []);

  // Next.js sets the page title again on every navigation, so put the count back after it.
  const pathname = usePathname();
  useEffect(() => {
    const t = setTimeout(() => {
      const base = document.title.replace(/^\(\d+\) /, "");
      document.title = count > 0 ? `(${count}) ${base}` : base;
    }, 50);
    return () => clearTimeout(t);
  }, [count, pathname]);

  return count;
}
