import type { Metadata } from "next";
import "./globals.css";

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
    <html lang="en">
      <body className="min-h-screen bg-[#FAF9F6] text-stone-900 antialiased selection:bg-emerald-200 selection:text-emerald-950">
        {children}
      </body>
    </html>
  );
}
