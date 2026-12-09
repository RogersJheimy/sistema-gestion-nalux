import { NextResponse, type NextRequest } from "next/server";

/**
 * Sin cookie de sesión, /sistema/* redirige a /login.
 * Es solo una comodidad de navegación: quien valida la sesión (firma,
 * vencimiento, usuario activo) y los permisos es la API.
 */
export function middleware(peticion: NextRequest) {
  // En producción la API la nombra con el prefijo __Host- (backend/src/auth/sesion.ts).
  if (!peticion.cookies.has("nalux_sesion") && !peticion.cookies.has("__Host-nalux_sesion")) {
    const url = new URL("/login", peticion.url);
    url.searchParams.set("volver", peticion.nextUrl.pathname);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = { matcher: ["/sistema", "/sistema/:ruta*"] };
