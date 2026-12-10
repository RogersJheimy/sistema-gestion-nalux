import { NextResponse, type NextRequest } from "next/server";

/**
 * 1. Sin cookie de sesión, /sistema/* redirige a /login. Es solo una comodidad de navegación:
 *    quien valida la sesión (firma, vencimiento, usuario activo) y los permisos es la API.
 * 2. En producción, política de contenido (CSP) con un nonce nuevo en cada petición (revisión
 *    general M4): solo se ejecutan los scripts que llevan ese nonce (los de Next.js y el script
 *    del tema de app/sistema/layout.tsx), sin 'unsafe-inline'. Next.js lee el nonce del
 *    encabezado Content-Security-Policy de la petición y lo pone en sus propios scripts; las
 *    páginas se generan en cada petición (app/layout.tsx lee los encabezados).
 *    En desarrollo no se envía: Next.js necesita eval para recargar en caliente.
 */
export function middleware(peticion: NextRequest) {
  const { pathname } = peticion.nextUrl;
  // En producción la API nombra la cookie con el prefijo __Host- (backend/src/auth/sesion.ts).
  const esSistema = pathname === "/sistema" || pathname.startsWith("/sistema/");
  if (esSistema && !peticion.cookies.has("nalux_sesion") && !peticion.cookies.has("__Host-nalux_sesion")) {
    const url = new URL("/login", peticion.url);
    url.searchParams.set("volver", pathname);
    return NextResponse.redirect(url);
  }

  if (process.env.NODE_ENV !== "production") return NextResponse.next();

  const nonce = btoa(crypto.randomUUID());
  const csp = politicaContenido(nonce);
  const encabezados = new Headers(peticion.headers);
  encabezados.set("x-nonce", nonce);
  encabezados.set("Content-Security-Policy", csp);
  const respuesta = NextResponse.next({ request: { headers: encabezados } });
  respuesta.headers.set("Content-Security-Policy", csp);
  return respuesta;
}

/**
 * script-src: solo scripts con el nonce ('strict-dynamic' deja que esos carguen los fragmentos
 * de Next.js). style-src mantiene 'unsafe-inline': React escribe atributos style y los estilos
 * no ejecutan código. frame-src: el único marco es el mapa de Google de la web (MapaDiferido).
 * frame-ancestors 'none': nadie puede incrustar el sistema.
 */
function politicaContenido(nonce: string): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'`,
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
}

export const config = {
  // Todas las páginas; no la API (lleva sus encabezados), ni los archivos estáticos de Next.js,
  // ni las precargas de enlaces (no generan HTML).
  matcher: [
    {
      source: "/((?!api/|_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
