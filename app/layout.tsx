import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "JAX Live Predictions | Crypto Goatz",
  description:
    "Live cryptocurrency price predictions powered by JAX AI. Real-time streaming prices, prediction tracking, and chart monitoring.",
  openGraph: {
    title: "JAX Live Predictions",
    description: "AI-powered crypto predictions with live streaming prices",
    type: "website",
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  );
}
