/**
 * Etiquetas legibles de los campos de la respuesta de visión (V7/V9).
 * La UI muestra el algoritmo y el método de calibración reales que reporta el servidor,
 * nunca una calificación de precisión que no esté medida contra báscula.
 */

const ALGORITMOS_PESO = {
  alomorfico_huxley: "Fórmula alométrica (Huxley)",
  xgboost: "XGBoost (experimental)",
};

const METODOS_CALIBRACION = {
  aruco_en_vivo: "Marcador ArUco en la imagen",
  aruco_guardado: "Calibración guardada de la cámara",
  manual_parametro: "Escala manual (px/cm)",
  adaptativo_movil: "Escala estimada sin marcador",
  fabrica_cenital: "Escala de fábrica (sin calibrar)",
  no_registrado: "Calibración no registrada",
};

export function etiquetaAlgoritmoPeso(algoritmo) {
  if (!algoritmo) return "Algoritmo no informado";
  return ALGORITMOS_PESO[algoritmo] || algoritmo;
}

export function etiquetaMetodoCalibracion(metodo) {
  if (!metodo) return "Calibración no informada";
  return METODOS_CALIBRACION[metodo] || metodo;
}
