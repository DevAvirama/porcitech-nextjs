"use client";

import { useEffect, useState } from "react";
import { getLimitesPesaje, LIMITES_PESAJE_POR_DEFECTO } from "@/services/weightService";

// Una sola petición por carga de la página: los límites solo cambian con un despliegue.
let limitesEnCurso = null;

/**
 * D7 (M-01/M-03): rango de peso que aplica el servidor (GET /pesajes/limites). Mientras
 * carga, o si falla, se usan los mismos valores por defecto del backend (0,5–500 kg).
 */
export function useLimitesPesaje() {
  const [limites, setLimites] = useState(LIMITES_PESAJE_POR_DEFECTO);

  useEffect(() => {
    let activo = true;
    if (!limitesEnCurso) {
      limitesEnCurso = getLimitesPesaje().catch(() => {
        limitesEnCurso = null; // reintentar en el próximo montaje
        return null;
      });
    }
    limitesEnCurso.then((resp) => {
      if (!activo || !resp) return;
      const min = Number(resp.peso_min_kg);
      const max = Number(resp.peso_max_kg);
      const rangoValido = Number.isFinite(min) && Number.isFinite(max) && min < max;
      setLimites((prev) => ({
        ...prev,
        ...resp,
        peso_min_kg: rangoValido ? min : prev.peso_min_kg,
        peso_max_kg: rangoValido ? max : prev.peso_max_kg,
        web_pesaje_foto_habilitado: resp.web_pesaje_foto_habilitado === true,
      }));
    });
    return () => {
      activo = false;
    };
  }, []);

  return limites;
}

/** Devuelve un mensaje de error si el peso está fuera del rango, o null si es válido. */
export function validarPesoEnRango(pesoKg, limites = LIMITES_PESAJE_POR_DEFECTO) {
  const peso = Number(pesoKg);
  if (!Number.isFinite(peso)) return "El peso debe ser un número.";
  if (peso < limites.peso_min_kg || peso > limites.peso_max_kg) {
    return `El peso debe estar entre ${limites.peso_min_kg} y ${limites.peso_max_kg} kg.`;
  }
  return null;
}
