/**
 * V11 (decisión 1.2 de PLAN_MEJORAS): el pesaje por foto subida desde el navegador queda
 * oculto hasta superar la puerta T2 de precisión. El código del flujo se conserva.
 * Espejo de la flag del servidor `WEB_PESAJE_FOTO_HABILITADO`; cuando el backend la exponga
 * en /pesajes/limites (pendiente Ola 5), este valor pasará a leerse de allí.
 */
export const PESAJE_FOTO_HABILITADO = false;
