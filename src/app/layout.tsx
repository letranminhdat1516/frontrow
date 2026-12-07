import type { Metadata, Viewport } from "next";
import { Archivo, Doto } from "next/font/google";
import "./globals.css";

const archivo = Archivo({
  variable: "--font-archivo",
  subsets: ["latin"],
  axes: ["wdth"],
  style: ["normal", "italic"],
  display: "swap",
});

const doto = Doto({
  variable: "--font-doto",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "Front Row: every match you bet on, live on one screen",
  description:
    "A game-day screen for Solana prediction markets. Live scores, live prices and every seat you hold, with one tap to buy or cash out through Jupiter.",
};

export const viewport: Viewport = {
  themeColor: "#17153F",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${archivo.variable} ${doto.variable}`}>
      <body>{children}</body>
    </html>
  );
}
