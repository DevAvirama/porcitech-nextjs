/**
 * Indicador de sesión para el proxy de Next.js (src/proxy.js) (S5/A-04).
 *
 * El JWT ya NO se guarda en cookies: vive solo en localStorage y viaja por
 * `Authorization: Bearer`. El proxy de /dashboard solo necesita saber si hay
 * una sesión iniciada en este navegador, así que basta una cookie sin secreto.
 * La autorización real la hace el backend en cada petición.
 */
export const COOKIE_SESION = 'porcitech_sesion';

// Cookies heredadas que contenían el JWT (antes de S5): se expiran siempre.
const COOKIES_HEREDADAS = ['token', 'porcitech_token'];

const expirar = (nombre) => {
  document.cookie = `${nombre}=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT; SameSite=Lax`;
};

export function marcarSesionEnCookie() {
  if (typeof document === 'undefined') return;
  COOKIES_HEREDADAS.forEach(expirar);
  const segura = typeof window !== 'undefined' && window.location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `${COOKIE_SESION}=1; path=/; SameSite=Lax; max-age=86400${segura}`;
}

export function limpiarCookiesDeSesion() {
  if (typeof document === 'undefined') return;
  [COOKIE_SESION, ...COOKIES_HEREDADAS].forEach(expirar);
}
