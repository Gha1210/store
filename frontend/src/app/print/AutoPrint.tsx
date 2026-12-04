"use client";

import { useEffect } from "react";

/** Opens the print dialog once the label is on screen; the button prints again. */
export default function AutoPrint() {
  useEffect(() => {
    const t = setTimeout(() => window.print(), 400);   // let the Cairo font finish loading first
    return () => clearTimeout(t);
  }, []);
  return <button className="btn btn-primary" onClick={() => window.print()}>طباعة</button>;
}
