import { NextResponse } from 'next/server';
import { COOKIE_SESION } from './services/auth/sesionCookie.js';

/**
 * Proxy de Next.js 16 (antes `middleware.js`, renombrado por la convención de Next 16; M-17)
 * para interceptar peticiones del lado del servidor.
 * Protege estrictamente todas las rutas de /dashboard frente a accesos no autenticados,
 * redirigiendo inmediatamente a /login antes de emitir cualquier contenido HTML.
 */
export function proxy(request) {
  const { pathname } = request.nextUrl;

  // Interceptar todas las rutas de /dashboard y sus subrutas
  if (pathname === '/dashboard' || pathname.startsWith('/dashboard/')) {
    // 1. Verificar el indicador de sesión (sin secreto; el JWT no viaja en cookies desde S5).
    //    La autorización real la hace el backend con Authorization: Bearer.
    const tokenCookie = request.cookies.get(COOKIE_SESION)?.value;

    // 2. Verificar existencia de token en cabeceras de autorización HTTP
    const authHeader =
      request.headers.get('authorization') ||
      request.headers.get('Authorization');
    const hasBearer =
      authHeader &&
      authHeader.startsWith('Bearer ') &&
      authHeader.split(' ')[1]?.trim();

    const isAuthenticated = Boolean(tokenCookie && tokenCookie.trim() !== '') || Boolean(hasBearer);

    // Si no está autenticado, redirigir instantáneamente a /login
    if (!isAuthenticated) {
      const loginUrl = new URL('/login', request.url);
      return NextResponse.redirect(loginUrl);
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/dashboard', '/dashboard/:path*'],
};
