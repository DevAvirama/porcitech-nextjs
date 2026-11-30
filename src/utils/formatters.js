export const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Retorna el nombre visible o alias de un animal evitando exponer UUIDs de base de datos.
 *
 * @param {Object|string} animal - Objeto de datos del porcino o cadena identificadora.
 * @returns {string} Nombre/alias formateado para visualización al usuario.
 */
export function getAnimalDisplayName(animal) {
  if (!animal) return "Porcino";

  if (typeof animal === "string") {
    const trimmed = animal.trim();
    if (UUID_REGEX.test(trimmed)) return "Ejemplar sin nombre";
    return trimmed || "Porcino";
  }

  const nombre = animal.nombre || animal.nombre_alias;
  if (nombre && !UUID_REGEX.test(String(nombre).trim())) {
    return String(nombre).trim();
  }

  const alias = animal.alias || animal.nombre_alias;
  if (alias && !UUID_REGEX.test(String(alias).trim())) {
    return String(alias).trim();
  }

  const arete = animal.arete || animal.codigo_arete || animal.arete_id;
  if (arete && !UUID_REGEX.test(arete.toString().trim())) {
    return `Arete #${arete.toString().trim()}`;
  }

  return "Ejemplar sin nombre";
}

/**
 * D4 (Ola 2): `peso_actual_kg` es `null` cuando el animal no tiene pesajes (o se anuló el
 * único). Nunca mostrarlo como "0 kg": un cero parece una medición real.
 */
export const SIN_PESAJE = "Sin pesaje";

export function tienePeso(kg) {
  if (kg === undefined || kg === null || kg === "") return false;
  const n = Number(kg);
  return Number.isFinite(n) && n > 0;
}

export function formatWeight(kg, decimales = 2) {
  if (!tienePeso(kg)) return SIN_PESAJE;
  return `${Number(kg).toFixed(decimales)} kg`;
}

export function formatDate(dateString) {
  if (!dateString) return "";
  const date = new Date(dateString);
  return date.toLocaleDateString("es-CO", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

export function formatCount(value) {
  if (value === undefined || value === null) return "0";
  return new Intl.NumberFormat("es-CO").format(value);
}

export function formatDateTime(dateString) {
  if (!dateString) return "";
  const date = new Date(dateString);
  if (isNaN(date.getTime())) return String(dateString);
  return date.toLocaleString("es-CO", {
    timeZone: "America/Bogota",
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}

/**
 * Retorna fecha YYYY-MM-DD en calendario local (evita desfase UTC después de las 19:00 COT).
 */
/**
 * D5 (M-05): convierte la fecha elegida en un <input type="date"> (YYYY-MM-DD, día local)
 * en un instante UTC con `Z` para la API. Hoy → la hora actual; otro día → mediodía local
 * de ese día (lejos de la medianoche, así nunca cae en el día vecino al agregarse por día).
 */
export function fechaLocalAInstanteUtc(fechaYmd, ahora = new Date()) {
  if (!fechaYmd || fechaYmd === getLocalISODate(ahora)) return ahora.toISOString();
  const [y, m, d] = String(fechaYmd).split("-").map(Number);
  const mediodiaLocal = new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0);
  if (isNaN(mediodiaLocal.getTime())) return ahora.toISOString();
  return mediodiaLocal.toISOString();
}

export function getLocalISODate(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  if (isNaN(d.getTime())) return "";
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}
