import type { Metadata } from "next";
import { Young_Serif } from "next/font/google";
import "./globals.css";

// Display face for the headline and the season line; body text stays on the system sans.
const display = Young_Serif({ weight: "400", subsets: ["latin"], variable: "--font-display" });

export const metadata: Metadata = {
  title: "GiftProof · Kids Holiday Giving Registry (Axioms.ai × SimplyCodes)",
  description:
    "Stretch every holiday donation dollar with Axioms Truth Graph buying rules and SimplyCodes checkout-verified deals.",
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
