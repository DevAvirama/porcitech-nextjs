import { toast } from "sonner";

/**
 * Qué hacer ante cada `codigo` de error de los endpoints de pesaje (Olas 2–3).
 * El `detail` del servidor ya es legible y se muestra como descripción; aquí se añade
 * la acción concreta para el operario. Incluye `escala_no_determinable`, que el servidor
 * empezará a devolver cuando se encienda VISION_REQUIERE_ESCALA_MEDIDA (Ola 5).
 */
const GUIAS_POR_CODIGO = {
  // Rechazos del pipeline de visión (422 con motivo_rechazo)
  vista_no_cenital: "Solo se acepta la vista cenital: toma la imagen desde arriba del lomo.",
  tres_cuartos: "La imagen parece tomada en ángulo: toma la imagen desde arriba del lomo.",
  marcador_no_detectado: "No se detectó el marcador ArUco: déjalo completo y visible en la imagen.",
  escala_no_determinable:
    "No hay una escala medida: calibra la cámara con el marcador o incluye el marcador en la foto.",
  canal_termico: "El canal térmico no sirve para pesar: cambia al canal óptico.",
  cerdo_en_borde: "El cerdo toca el borde de la imagen: espera a que esté completo en el encuadre.",
  cerdos_en_contacto: "Hay cerdos en contacto: separa al animal antes de capturar.",
  multiples_cerdos: "Hay más de un cerdo en la imagen: deja solo al animal que se pesa.",
  sin_deteccion: "No se detectó ningún cerdo: revisa el encuadre y la iluminación.",
  area_insuficiente: "El cerdo se ve demasiado pequeño: acércalo o revisa la altura de la cámara.",
  // Reglas de datos (Ola 2)
  animal_inactivo: "El animal ya no está activo en la granja: no admite pesajes.",
  corral_requerido: "El animal no tiene corral asignado: elige el corral antes de guardar.",
  peso_fuera_de_rango: "El peso está fuera del rango aceptado por el servidor.",
  tiempo_captura_futuro: "La hora de captura está en el futuro: revisa la fecha y hora del equipo.",
  pesaje_anulado: "Ese pesaje fue anulado y no se vuelve a registrar.",
  persistencia_ia_deshabilitada:
    "El guardado de pesajes por foto está deshabilitado en el servidor: usa vista previa sin guardar.",
};

export function guiaParaCodigo(codigo) {
  return (codigo && GUIAS_POR_CODIGO[codigo]) || null;
}

/** Muestra un toast con la guía del `codigo` (si se conoce) y el `detail` del servidor. */
export function notificarErrorPesaje(err, mensajePorDefecto) {
  const detalle = err?.message || mensajePorDefecto;
  const guia = guiaParaCodigo(err?.codigo);
  if (guia) {
    toast.error(guia, { description: detalle !== guia ? detalle : undefined });
  } else {
    toast.error(detalle);
  }
  return guia || detalle;
}
