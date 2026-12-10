import type { Metadata } from "next";
import { Cinzel, Inter } from "next/font/google";
import { headers } from "next/headers";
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

/**
 * Leer los encabezados hace que cada página se genere en la petición: así Next.js puede poner en
 * sus scripts el nonce de la CSP de producción (middleware.ts). Una página prerenderizada en la
 * compilación no tendría el nonce y el navegador bloquearía sus scripts.
 */
export default async function RootLayout({ children }: { children: React.ReactNode }) {
  await headers();
  return (
    <html lang="es" className={`${marca.variable} ${ui.variable}`} suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
