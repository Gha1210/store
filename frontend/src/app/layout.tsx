import type { Metadata } from "next";
import { Cairo, Cormorant_Garamond } from "next/font/google";
import "./globals.css";

const cairo = Cairo({ subsets: ["arabic", "latin"], weight: ["400", "500", "600", "700", "800"] });
// Serif for the AYLA wordmark only, close to the logo lettering.
const brandSerif = Cormorant_Garamond({ subsets: ["latin"], weight: ["500", "600"], variable: "--font-brand" });

export const metadata: Metadata = { title: "AYLA Store | الإدارة" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl">
      <body className={`${cairo.className} ${brandSerif.variable}`}>{children}</body>
    </html>
  );
}
