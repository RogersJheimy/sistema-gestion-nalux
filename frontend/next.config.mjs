/**
 * Las llamadas a /api/* se reenvían a la API NestJS. Así el navegador habla
 * con un solo origen y la cookie de sesión (httpOnly) queda en ese origen.
 * API_URL: dirección interna de la API (por defecto http://localhost:4000).
 */
const API_URL = process.env.API_URL ?? "http://localhost:4000";

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // El indicador de desarrollo de Next.js tapaba contenido en el celular.
  devIndicators: false,
  async rewrites() {
    return [{ source: "/api/:ruta*", destination: `${API_URL}/api/:ruta*` }];
  },
};

export default nextConfig;
