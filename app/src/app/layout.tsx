import type { Metadata } from "next";
import { Young_Serif } from "next/font/google";
import "./globals.css";

// Display face for the headline and the season line; body text stays on the system sans.
const display = Young_Serif({ weight: "400", subsets: ["latin"], variable: "--font-display" });

export const metadata: Metadata = {
  title: "Buy or Bye. · Good deal? Buy. Bad deal? Bye.",
  description:
    "Holiday gift verifier powered live by MyRegistry MCP, Axioms.ai Truth Graph, SimplyCodes Verified Deals, and Gemini 4 Neon live price search.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" data-season="christmas" className={display.variable} suppressHydrationWarning>
      <body className="min-h-screen text-stone-900 antialiased selection:bg-emerald-200 selection:text-emerald-950">
        {children}
      </body>
    </html>
  );
}
