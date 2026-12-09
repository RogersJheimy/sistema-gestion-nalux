import type { Metadata } from "next";
import { Cinzel, Inter } from "next/font/google";
import "./tokens.css";
import "./globals.css";

const marca = Cinzel({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-marca",
});

const ui = Inter({
  subsets: ["latin"],
  variable: "--font-ui",
});

export const metadata: Metadata = {
  title: "NALUX Vision",
  description: "Sistema de gestión y web institucional de Óptica NALUX",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" className={`${marca.variable} ${ui.variable}`} suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
