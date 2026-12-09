/**
 * Las llamadas a /api/* se reenvían a la API NestJS. Así el navegador habla
 * con un solo origen y la cookie de sesión (httpOnly) queda en ese origen.
 * API_URL: dirección interna de la API (por defecto http://localhost:4000).
 */
const API_URL = process.env.API_URL ?? "http://localhost:4000";

/**
 * Encabezados de seguridad de las páginas. La política de contenido (CSP) solo se envía en
 * producción: en desarrollo Next.js necesita eval para recargar en caliente.
 * 'unsafe-inline' en scripts: Next.js y el script del tema (lib/preferencias.ts) van en línea.
 * Marcos: en producción ningún sitio puede incrustar el sistema (DENY). En desarrollo se admite el
 * mismo origen, para revisar pantallas a varios anchos dentro de un marco.
 * frame-src: el único marco que la web puede abrir es el mapa de Google (Ubicación, H12), y solo
 * cuando el visitante lo pide (MapaDiferido).
 */
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "frame-src https://www.google.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const ENCABEZADOS = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: process.env.NODE_ENV === "production" ? "DENY" : "SAMEORIGIN" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  ...(process.env.NODE_ENV === "production" ? [{ key: "Content-Security-Policy", value: CSP }] : []),
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  async headers() {
    // /api lleva los suyos (los pone la API).
    return [{ source: "/((?!api/).*)", headers: ENCABEZADOS }];
  },
  reactStrictMode: true,
  // El indicador de desarrollo de Next.js tapaba contenido en el celular.
  devIndicators: false,
  async rewrites() {
    return [{ source: "/api/:ruta*", destination: `${API_URL}/api/:ruta*` }];
  },
};

export default nextConfig;
