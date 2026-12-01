import { apiFetch, getApiBaseUrl } from './apiClient.js';

/**
 * Servicio para la gestión de pesajes, analítica de series temporales (TimescaleDB)
 * e inferencia de visión artificial en vivo con cámara industrial Dahua TPC-BF.
 */

/**
 * Solicita un ticket de un solo propósito (60 s) para abrir el MJPEG en vivo (S5/A-04).
 * El <img> no puede enviar `Authorization`, así que el ticket viaja por query.
 * Pedir uno NUEVO cada vez que se monta o reconecta el <img>; nunca reutilizarlo.
 * Endpoint: POST /api/v1/pesajes/stream/ticket
 *
 * @returns {Promise<{ ticket: string, expira_en_s: number }>}
 */
export async function getStreamTicket() {
  return await apiFetch('/pesajes/stream/ticket', { method: 'POST' });
}

/**
 * V4 (V-03/A-05): la escala px/cm la decide el servidor (calibración ArUco de la cámara
 * fija). La web nunca envía `pixels_per_cm`: así dos navegadores dan el mismo peso para el
 * mismo fotograma y `VISION_REQUIERE_ESCALA_MEDIDA` puede encenderse (Ola 5).
 */
function sinEscalaManual(payload) {
  const { pixels_per_cm, ...resto } = payload || {};
  return resto;
}

/**
 * D7: `corral_id` es opcional en los pesajes; el servidor usa el corral del animal.
 * Un valor vacío no se envía (un "" no es un UUID válido y daría 422).
 */
function sinCorralVacio(payload) {
  const { corral_id, ...resto } = payload || {};
  return corral_id ? { ...resto, corral_id } : resto;
}

/** Mismos valores por defecto que `app/core/limites_pesaje.py` y `app/core/config.py` del backend. */
export const LIMITES_PESAJE_POR_DEFECTO = Object.freeze({
  peso_min_kg: 0.5,
  peso_max_kg: 500,
  web_pesaje_foto_habilitado: false,
});

/**
 * Límites de validación y flags de pesaje que aplica el servidor (D7 / V11).
 * Endpoint: GET /api/v1/pesajes/limites
 *
 * @returns {Promise<{ peso_min_kg: number, peso_max_kg: number,
 *   margen_futuro_captura_min: number, zona_horaria_granja: string,
 *   web_pesaje_foto_habilitado: boolean, movil_pesaje_ia_persistir: boolean }>}
 */
export async function getLimitesPesaje() {
  return await apiFetch('/pesajes/limites');
}

/**
 * Retorna la URL directa del flujo de video en vivo MJPEG para elementos <img /> o canvas.
 *
 * @param {object} options
 * @param {string} options.ticket - Ticket fresco de `getStreamTicket()` (obligatorio)
 * @param {number} [options.channel=1] - 1: Óptico, 2: Térmico
 * @param {number} [options.subtype=0] - 0: Principal 1080P, 1: Substream
 * @param {number} [options.t] - Timestamp para evitar caché
 */
export function getLiveStreamUrl({ ticket, channel = 1, subtype = 0, t = Date.now() } = {}) {
  const baseUrl = getApiBaseUrl().replace(/\/+$/, '');
  const params = new URLSearchParams();
  params.set('ticket', String(ticket));
  params.set('channel', String(channel));
  params.set('subtype', String(subtype));
  params.set('_t', String(t));
  return `${baseUrl}/pesajes/stream/live?${params.toString()}`;
}

/**
 * Consulta las métricas y estado de conexión en tiempo real del streaming Dahua.
 * Endpoint: GET /api/v1/pesajes/stream/status
 */
export async function getLiveStreamStatus() {
  return await apiFetch('/pesajes/stream/status');
}

/**
 * Actualiza la configuración de conexión del stream de la cámara Dahua.
 * Endpoint: POST /api/v1/pesajes/stream/config
 */
export async function updateStreamConfig(config) {
  return await apiFetch('/pesajes/stream/config', {
    method: 'POST',
    body: sinEscalaManual(config),
  });
}

/**
 * Captura el fotograma actual del flujo en vivo, ejecuta inferencia morfométrica de precisión
 * y persiste el pesaje en la hipertabla de TimescaleDB actualizando el peso del cerdo.
 * Endpoint: POST /api/v1/pesajes/capturar-en-vivo
 *
 * @param {object} payload
 * @param {string} payload.id_cerdo
 * @param {string} [payload.corral_id] - Opcional (D7): por omisión el corral del animal.
 * @param {boolean} [payload.persistir=true]
 * @param {boolean} [payload.validar_bordes=false]
 * @param {number} [payload.channel=1]
 * @param {number} [payload.subtype=0]
 */
export async function capturarPesoEnVivo(payload) {
  if (!payload.id_cerdo) {
    throw new Error('Debes seleccionar el cerdo para asociar el pesaje.');
  }
  return await apiFetch('/pesajes/capturar-en-vivo', {
    method: 'POST',
    body: sinCorralVacio(sinEscalaManual(payload)),
  });
}

/**
 * Envía una imagen dorsal a la API de visión artificial para estimación morfométrica y de peso.
 * Endpoint: POST /api/v1/pesajes/vision (multipart/form-data)
 *
 * @param {object} params
 * @param {File | Blob} params.imageFile - Archivo binario de imagen (JPEG/PNG).
 * @param {string} params.animalId - UUID del cerdo seleccionado.
 * @param {string} [params.corralId] - Opcional (D7): por omisión el corral del animal.
 * @param {boolean} [params.persist=true] - Si es true, persiste el pesaje en TimescaleDB y actualiza animales.
 * @returns {Promise<{
 *   detectado: boolean,
 *   mensaje?: string,
 *   confianza?: number,
 *   peso_estimado_kg?: number,
 *   area_cm2?: number,
 *   largo_cm?: number,
 *   ancho_cm?: number,
 *   bbox?: { x1: number, y1: number, x2: number, y2: number },
 *   id_registro_persistido?: string,
 *   tiempo_registro?: string
 * }>}
 */
export async function estimateWeightWithAI({
  imageFile,
  animalId,
  corralId,
  persist = true,
  tamanoMarcadorCm = 10,
}) {
  if (!imageFile) {
    throw new Error('Se requiere un archivo de imagen para la estimación biométrica.');
  }
  if (!animalId) {
    throw new Error('Debes seleccionar el cerdo para asociar el pesaje.');
  }

  const ladoMarcador = Number(tamanoMarcadorCm);
  if (!Number.isFinite(ladoMarcador) || ladoMarcador <= 1 || ladoMarcador > 100) {
    throw new Error('El lado del marcador debe ser mayor que 1 y hasta 100 cm.');
  }

  const formData = new FormData();
  formData.append('file', imageFile);
  formData.append('id_cerdo', animalId);
  if (corralId) formData.append('corral_id', corralId);
  formData.append('persistir', String(Boolean(persist)));
  formData.append('marcador_requerido', 'true');
  formData.append('tamano_marcador_cm', String(ladoMarcador));
  formData.append('angulo_vista', 'cenital');
  formData.append('fuente_captura', 'web_upload');

  return await apiFetch('/pesajes/vision', {
    method: 'POST',
    body: formData,
  });
}

/**
 * Captura un fotograma de la cámara configurada en el servidor (RTSP/TCP) y estima el peso.
 * Endpoint: POST /api/v1/pesajes/camara-rtsp (JSON)
 *
 * S4/A-03: la cámara la fija el servidor (DAHUA_RTSP_URL); el backend responde 422 si
 * recibe `rtsp_url`, así que aquí se descarta aunque un llamador lo incluya.
 *
 * @param {object} payload
 * @param {string} payload.id_cerdo
 * @param {string} [payload.corral_id] - Opcional (D7).
 * @param {boolean} [payload.validar_bordes=false]
 * @param {boolean} [payload.persistir=true]
 */
export async function estimarPesoCamaraRTSP(payload) {
  const { rtsp_url, ...cuerpo } = payload || {};
  return await apiFetch('/pesajes/camara-rtsp', {
    method: 'POST',
    body: sinCorralVacio(sinEscalaManual(cuerpo)),
  });
}

/**
 * Anula un pesaje anómalo y recalcula el peso actual del cerdo.
 * Endpoint: DELETE /api/v1/pesajes/{id_registro}
 *
 * @param {string} idRegistro - UUID del registro en registro_pesos.
 */
export async function deletePesaje(idRegistro) {
  if (!idRegistro) throw new Error('Se requiere el ID del registro de pesaje.');
  return await apiFetch(`/pesajes/${idRegistro}`, {
    method: 'DELETE',
  });
}

/**
 * Obtiene la serie temporal de Ganancia Media Diaria (GMD) agregada por corral desde TimescaleDB.
 * Endpoint: GET /api/v1/pesajes/corral/{corral_id}/gmd?limite={limite}
 *
 * @param {string} corralId - UUID del corral a consultar.
 * @param {number} [limite=30] - Número máximo de registros o días cronológicos.
 * @returns {Promise<Array<{
 *   fecha: string,
 *   peso_promedio_kg: number,
 *   gmd_kg: number,
 *   variacion_porcentual?: number
 * }>>}
 */
export async function getCorralGMD(corralId, limite = 30, options = {}) {
  if (!corralId) throw new Error('Se requiere el ID del corral.');
  const params = new URLSearchParams();
  params.set('limite', String(limite || 30));
  if (options?.fechaInicio) params.set('fecha_inicio', String(options.fechaInicio));
  if (options?.fechaFin) params.set('fecha_fin', String(options.fechaFin));
  return await apiFetch(`/pesajes/corral/${corralId}/gmd?${params.toString()}`);
}

/**
 * Obtiene el historial cronológico completo de pesajes de un cerdo individual.
 * Endpoint: GET /api/v1/pesajes/animal/{animal_id}
 *
 * @param {string} animalId - UUID del cerdo.
 * @returns {Promise<Array<{
 *   id: string,
 *   id_cerdo: string,
 *   corral_id?: string,
 *   peso_kg: number,
 *   tiempo: string,
 *   metodo?: 'vision_ai' | 'manual' | 'ia_vision',  // ia_vision: heredado hasta la Ola 5 (D6)
 *   confianza?: number,
 *   observaciones?: string
 * }>>}
 */
export async function getAnimalWeightHistory(animalId) {
  if (!animalId) throw new Error('Se requiere el ID del animal.');
  return await apiFetch(`/pesajes/animal/${animalId}`);
}

/**
 * Registra un pesaje manual de báscula física en la hipertabla de TimescaleDB.
 * Endpoint: POST /api/v1/pesajes/manual
 *
 * @param {object} data
 * @param {string} data.id_cerdo - UUID del cerdo.
 * @param {string} [data.corral_id] - UUID del corral (opcional, D7: por omisión el del animal).
 * @param {number} data.peso_kg - Peso registrado en báscula.
 * @param {string} [data.tiempo] - Marca temporal en formato ISO8601.
 * @param {string} [data.observaciones] - Comentarios zootécnicos adicionales.
 * @returns {Promise<object>} Registro insertado en la base de datos.
 */
export async function registerManualWeight(data) {
  if (!data.id_cerdo) {
    throw new Error('Se requiere seleccionar el cerdo.');
  }
  const peso = parseFloat(data.peso_kg);
  if (isNaN(peso) || peso <= 0) {
    throw new Error('El peso debe ser un número positivo mayor a 0 kg.');
  }

  const payload = {
    id_cerdo: data.id_cerdo,
    corral_id: data.corral_id && data.corral_id !== '' ? data.corral_id : null,
    peso_kg: peso,
    tiempo: data.tiempo || new Date().toISOString(),
    observaciones: data.observaciones || null,
  };

  return await apiFetch('/pesajes/manual', {
    method: 'POST',
    body: payload,
  });
}

/**
 * Consulta el estado actual de calibración ArUco y los motores YOLO / XGBoost (HU21).
 * Endpoint: GET /api/v1/pesajes/calibracion
 */
export async function getCalibrationStatus() {
  return await apiFetch('/pesajes/calibracion');
}

/**
 * Calibra la escala px/cm de la cámara fija con el marcador ArUco en el piso (HU21, V3/V4).
 * El servidor toma el fotograma del stream principal (`desde_camara=true`): no se sube foto,
 * así la escala corresponde exactamente a la resolución con que se pesa. Solo administrador.
 * Endpoint: POST /api/v1/pesajes/calibrar-aruco (multipart/form-data)
 *
 * @param {number} [tamanoMarcadorCm=10] - Lado del marcador en cm, rango (1, 100].
 */
export async function calibrarDesdeCamara(tamanoMarcadorCm = 10.0) {
  const lado = Number(tamanoMarcadorCm);
  if (!(lado > 1 && lado <= 100)) {
    throw new Error('El lado del marcador debe estar entre 1 y 100 cm.');
  }
  const formData = new FormData();
  formData.append('desde_camara', 'true');
  formData.append('tamano_marcador_cm', String(lado));
  return await apiFetch('/pesajes/calibrar-aruco', {
    method: 'POST',
    body: formData,
  });
}

const weightService = {
  getLiveStreamUrl,
  getLiveStreamStatus,
  getStreamTicket,
  getLimitesPesaje,
  updateStreamConfig,
  capturarPesoEnVivo,
  estimateWeightWithAI,
  estimarPesoCamaraRTSP,
  deletePesaje,
  getCorralGMD,
  getAnimalWeightHistory,
  registerManualWeight,
  getCalibrationStatus,
  calibrarDesdeCamara,
};

export default weightService;
