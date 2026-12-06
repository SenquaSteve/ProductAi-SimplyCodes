import type { Metadata } from "next";
import { Young_Serif } from "next/font/google";
import "./globals.css";

// Display face for the headline and the season line; body text stays on the system sans.
const display = Young_Serif({ weight: "400", subsets: ["latin"], variable: "--font-display" });

export const metadata: Metadata = {
  title: "GiftForward · Give smarter. Make every gift count.",
  description:
    "Pick a wish from a real charity gift list, see what the research says about it, and use only promo codes proven to work.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={display.variable} suppressHydrationWarning>
      <body className="min-h-screen text-stone-900 antialiased selection:bg-emerald-200 selection:text-emerald-950">
        {children}
      </body>
    </html>
  );
}
