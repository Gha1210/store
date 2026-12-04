// Best-effort swatch colours for the free-text colour names staff type in.
// Longer names come first so "رمادي فاتح" or "كحلي" win over shorter partial matches.
const swatches: [string[], string][] = [
  [["اوف وايت", "أوف وايت", "سكري", "كريمي", "كريم"], "#f1e8d2"],
  [["كحلي", "نيفي"], "#1f2a4d"],
  [["عنابي", "خمري", "نبيتي", "برغندي"], "#6e1e33"],
  [["فوشي", "فوشيا"], "#d4247a"],
  [["زهري", "وردي", "بينك"], "#f0a6c2"],
  [["موف", "ليلكي", "لافندر"], "#b19bcc"],
  [["بنفسجي"], "#6f4a9e"],
  [["سماوي", "لبني"], "#93c6e6"],
  [["تركواز", "فيروزي"], "#2bb3b1"],
  [["زيتي"], "#64652c"],
  [["قرميدي", "طوبي", "طيني", "صدئي"], "#a9472f"],
  [["نحاسي"], "#b0653a"],
  [["مشمشي", "خوخي", "بيتش"], "#f2b48c"],
  [["خاكي", "رملي"], "#bfae84"],
  [["كموني"], "#8a6a3b"],
  [["نيلي"], "#2b3a8c"],
  [["نعناعي", "منت"], "#a8dcc4"],
  [["فستقي"], "#b7cf8a"],
  [["مرجاني", "كورال"], "#f07a66"],
  [["جملي", "كاميل", "عسلي"], "#b5895a"],
  [["بيج"], "#d8c3a2"],
  [["بني"], "#6b4a33"],
  [["ذهبي"], "#c8a24a"],
  [["فضي"], "#c5c8cc"],
  [["رصاصي", "رمادي", "سكني"], "#8f8f96"],
  [["برتقالي"], "#e07b2e"],
  [["أصفر", "اصفر", "صفراء"], "#ebc63f"],
  [["أخضر", "اخضر", "خضراء"], "#2e7d4f"],
  [["أزرق", "ازرق", "زرقاء", "جينز"], "#2f5fb3"],
  [["أحمر", "احمر", "حمراء"], "#c62828"],
  [["أبيض", "ابيض", "بيضاء"], "#ffffff"],
  [["أسود", "اسود", "سوداء"], "#1c1a1d"],
];

export function swatchFor(name: string | null | undefined): string | null {
  if (!name) return null;
  const n = name.trim().toLowerCase();
  if (/^#[0-9a-f]{3,8}$/.test(n)) return n;
  for (const [keys, hex] of swatches) if (keys.some((k) => n.includes(k))) return hex;
  const en: Record<string, string> = {
    black: "#1c1a1d", white: "#ffffff", red: "#c62828", blue: "#2f5fb3", navy: "#1f2a4d", green: "#2e7d4f",
    grey: "#8f8f96", gray: "#8f8f96", beige: "#d8c3a2", brown: "#6b4a33", pink: "#f0a6c2", purple: "#6f4a9e",
  };
  for (const k of Object.keys(en)) if (n.includes(k)) return en[k];
  return null;
}
