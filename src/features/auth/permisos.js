import { useSyncExternalStore } from "react";
import { getCurrentUser } from "@/services/auth/authService";

/**
 * Política de contraseñas alineada con la API (S8/M-13): mínimo 10 caracteres
 * en alta, cambio y restablecimiento.
 */
export const PASSWORD_MIN_LENGTH = 10;

/**
 * Permisos de la interfaz alineados con el RBAC del backend (S3/A-02). Solo ocultan
 * acciones que la API rechazaría con 403; la autorización real sigue en el servidor.
 */
const ROLES_CONFIGURAR_CAMARA = ["administrador"]; // POST /pesajes/stream/config
const ROLES_CALIBRAR_CAMARA = ["administrador"]; // POST /pesajes/calibrar-aruco
const ROLES_ANULAR_PESAJE = ["administrador", "veterinario"]; // DELETE /pesajes/{id}

function normalizarRol(rol) {
  const valor = String(rol || "").trim().toLowerCase();
  return valor === "admin" ? "administrador" : valor;
}

export const puedeConfigurarCamara = (rol) => ROLES_CONFIGURAR_CAMARA.includes(normalizarRol(rol));
export const puedeCalibrarCamara = (rol) => ROLES_CALIBRAR_CAMARA.includes(normalizarRol(rol));
export const puedeAnularPesajes = (rol) => ROLES_ANULAR_PESAJE.includes(normalizarRol(rol));

function suscribirse(callback) {
  window.addEventListener("storage", callback);
  return () => window.removeEventListener("storage", callback);
}

const leerRolSesion = () => normalizarRol(getCurrentUser()?.rol);

/**
 * Rol de la sesión actual. En el servidor (y en la hidratación) devuelve "" para que el
 * HTML inicial no muestre acciones restringidas; en el cliente lee el usuario guardado.
 */
export function useRolSesion() {
  return useSyncExternalStore(suscribirse, leerRolSesion, () => "");
}
