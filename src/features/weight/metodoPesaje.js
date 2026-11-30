/**
 * D6 (M-02): valores de `registro_pesos.metodo`. El canónico de visión es `vision_ai`;
 * `ia_vision` es el valor heredado que el backend aún puede devolver hasta la migración
 * *contract* de la Ola 5. La UI ya no reescribe uno en otro: solo pregunta con esMetodoIA.
 */
export const METODO_VISION = "vision_ai";
export const METODO_MANUAL = "manual";

const METODOS_IA = new Set([METODO_VISION, "ia_vision"]);

export function esMetodoIA(metodo) {
  return METODOS_IA.has(metodo);
}
