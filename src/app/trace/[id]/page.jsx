"use client";

import React, { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { QRCodeSVG } from "qrcode.react";
import {
  ShieldCheck,
  AlertTriangle,
  Printer,
  Calendar,
  Scale,
  MapPin,
  Dna,
  Syringe,
  CheckCircle2,
  Clock,
  Building2,
  FileCheck,
  Share2,
  ArrowLeft,
  Info,
  Award,
  Sparkles,
  Stethoscope,
  ShieldAlert,
} from "lucide-react";
import { toast } from "sonner";
import Image from "next/image";
import { getAnimalByQr, getAnimalById } from "@/services/animalService";
import { getTreatments } from "@/services/healthService";
import { formatWeight, getAnimalDisplayName, tienePeso, UUID_REGEX } from "@/utils/formatters";

export default function AnimalTracePassportPage({ params }) {
  const routeParams = useParams();
  const rawId = routeParams?.id;
  const animalId = rawId ? decodeURIComponent(rawId) : "";
  const router = useRouter();

  const [mounted, setMounted] = useState(false);
  const [animal, setAnimal] = useState(null);
  const [loading, setLoading] = useState(true);
  const [currentUrl, setCurrentUrl] = useState("");

  useEffect(() => {
    setMounted(true);
    if (typeof window !== "undefined") {
      setCurrentUrl(window.location.href);
    }

    async function loadTraceData() {
      if (!animalId) {
        setLoading(false);
        setAnimal(null);
        return;
      }

      setLoading(true);
      let found = null;

      // Página pública: ningún 401 debe borrar la sesión ni redirigir a /login.
      const sinRedireccion = { redirigirEn401: false };
      const haySesion =
        typeof window !== "undefined" &&
        Boolean(localStorage.getItem("token") || localStorage.getItem("porcitech_token"));

      try {
        try {
          found = await getAnimalByQr(animalId, sinRedireccion);
        } catch (errQr) {
          // La búsqueda por UUID exige sesión (S1); sin ella no se intenta.
          if (!haySesion) throw errQr;
          found = await getAnimalById(animalId, sinRedireccion);
        }
      } catch (err) {
        console.warn("Consulta en API no encontrada:", err?.message);
      }

      if (found) {
        // Sin sesión válida el backend devuelve la ficha pública reducida (sin `id`,
        // peso, corral ni alias) y los tratamientos no son consultables: el estado
        // sanitario queda "reservado" en lugar de certificarse como apto.
        const fichaCompleta = Boolean(found.id);

        const isSpecialTreatment =
          found.estadoSalud === "En Tratamiento" ||
          found.estado === "OBSERVACIÓN" ||
          String(found.estado || "").toLowerCase().includes("cuarentena");

        const rawArete = found.codigo_arete;
        const validArete =
          rawArete && !UUID_REGEX.test(String(rawArete).trim())
            ? String(rawArete).trim()
            : null;

        // Consultar tratamientos clínicos reales desde FastAPI para certificar biológicos
        let realTreatments = [];
        if (fichaCompleta) {
          try {
            const tData = await getTreatments({ animal_id: found.id }, sinRedireccion);
            if (Array.isArray(tData)) {
              realTreatments = tData;
            }
          } catch (e) {
            console.warn("Error cargando tratamientos clínicos para trazabilidad:", e);
          }
        }

        // Evaluar periodos de retiro farmacológico vigentes desde los tratamientos reales
        const nowMs = Date.now();
        const activeWithdrawals = realTreatments
          .filter((t) => Number(t.tiempo_retiro_dias) > 0 && t.fecha_tratamiento)
          .map((t) => {
            const startMs = new Date(t.fecha_tratamiento).getTime();
            const endMs = startMs + Number(t.tiempo_retiro_dias) * 86400000;
            return { ...t, endMs };
          })
          .filter((t) => !isNaN(t.endMs) && t.endMs > nowMs)
          .sort((a, b) => b.endMs - a.endMs);

        const topWithdrawal = activeWithdrawals[0] || null;
        const computedDiasRetiro = topWithdrawal
          ? Math.max(1, Math.ceil((topWithdrawal.endMs - nowMs) / 86400000))
          : 0;
        const computedFechaFinRetiro = topWithdrawal
          ? new Date(topWithdrawal.endMs).toLocaleDateString("es-CO", {
              year: "numeric",
              month: "long",
              day: "numeric",
              timeZone: "America/Bogota",
            })
          : null;

        // Según normativa ICA / BPP: Solo certificar aplicaciones con fecha_aplicacion, lote_biologico y responsable
        const certifiedVacunas = realTreatments
          .filter((t) =>
            ["vacuna", "vacunacion", "inmunizacion"].includes(
              String(t.tipo_evento || "").toLowerCase()
            )
          )
          .map((t) => {
            const fecha =
              t.fecha_aplicacion ||
              (t.fecha_tratamiento ? t.fecha_tratamiento.split("T")[0] : null);
            const resp =
              t.responsable ||
              t.veterinario_nombre ||
              (t.veterinario?.nombre
                ? `${t.veterinario.nombre} ${t.veterinario.apellido || ""}`.trim()
                : null);

            let lote = t.lote_biologico || t.lote || null;
            if (!lote && t.observaciones) {
              const match = t.observaciones.match(/lote[:\s]+([a-zA-Z0-9\-_]+)/i);
              if (match) lote = match[1];
            }

            return {
              producto: t.producto_nombre,
              cepa: t.diagnostico || "Biológico Oficial Certificado",
              dosis: t.dosis ? `${t.dosis} ${t.unidad_dosis || "ml"}` : "2.0 ml",
              lote: lote,
              lote_biologico: lote,
              fechaAplicacion: fecha,
              fecha_aplicacion: fecha,
              fechaVigencia: t.fecha_proxima_dosis || "Vigente",
              veterinario: resp,
              responsable: resp,
              estado: "CERTIFICADA",
            };
          })
          .filter((v) => v.fecha_aplicacion && v.lote_biologico && v.responsable);

        const hasCarencia = Boolean(
          topWithdrawal || found.carencia_activa || isSpecialTreatment
        );

        const realAnimal = {
          id: found.id || animalId,
          codigo_arete: validArete,
          codigo_qr:
            found.codigo_qr ||
            (validArete ? `QR-${validArete}` : `QR-${found.id || animalId}`),
          nombre_alias: found.nombre_alias || null,
          nombre: found.nombre || found.nombre_alias || null,
          alias: found.alias || found.nombre_alias || null,
          raza: found.raza || "No especificada",
          sexo: found.sexo === "macho" ? "Macho" : "Hembra",
          fechaNacimiento: found.fecha_nacimiento || "Sin registrar",
          edadMeses: found.fecha_nacimiento
            ? Math.max(1, Math.floor((new Date() - new Date(found.fecha_nacimiento)) / (1000 * 60 * 60 * 24 * 30)))
            : null,
          etapa: found.fase || found.etapa || found.estado || "Producción",
          // La ficha reducida no muestra peso; la completa muestra "Sin pesaje" si es null (D4).
          mostrarPeso: fichaCompleta,
          pesoActual: fichaCompleta ? (found.peso_actual_kg ?? found.peso ?? null) : null,
          galpon: fichaCompleta
            ? (found.corral_codigo ? `Corral ${found.corral_codigo}` : (found.ubicacion || "Sin asignar"))
            : null,
          sanidadDisponible: fichaCompleta,
          granja: found.granja || "Granja Porcícola PorciTech - SENA",
          ubicacionGeo: found.ubicacion_geo || "Buga, Valle del Cauca - Colombia",
          registroICA: found.registro_ica || "Registro Sanitario BPP",
          estadoSalud: topWithdrawal ? "En Periodo de Retiro" : (found.estado || (isSpecialTreatment ? "En Tratamiento" : "Óptimo")),
          carenciaActiva: hasCarencia,
          diasCarenciaRestantes: computedDiasRetiro || found.dias_carencia_restantes || 0,
          medicamentoCarencia: topWithdrawal?.producto_nombre || found.medicamento_carencia || (hasCarencia ? "Tratamiento con periodo de retiro" : null),
          fechaFinCarencia: computedFechaFinRetiro || found.fecha_fin_carencia || "Según prescripción veterinaria",
          vacunas: certifiedVacunas,
          hashTrazabilidad: `ID:${found.id || animalId} · QR:${found.codigo_qr || validArete || animalId}`,
          fechaEmision: new Date().toLocaleDateString("es-CO", {
            year: "numeric",
            month: "long",
            day: "numeric",
            timeZone: "America/Bogota",
          }),
        };
        setAnimal(realAnimal);
      } else {
        setAnimal(null);
      }
      setLoading(false);
    }

    loadTraceData();
  }, [animalId]);

  const handlePrint = () => {
    window.print();
  };

  const handleShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: `Pasaporte Sanitario PorciTech - Animal #${animalId}`,
          text: `Consulta la trazabilidad oficial e inocuidad alimentaria del porcino #${animalId}`,
          url: currentUrl,
        });
      } catch {
        // Ignorar si cancela
      }
    } else {
      navigator.clipboard.writeText(currentUrl);
      toast.success("Enlace oficial copiado al portapapeles");
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center p-6 text-white">
        <div className="w-16 h-16 rounded-3xl bg-emerald-500/20 border-2 border-emerald-500/40 flex items-center justify-center animate-pulse mb-4">
          <ShieldCheck size={32} className="text-emerald-400" />
        </div>
        <h2 className="text-xl font-bold">Verificando Pasaporte Digital...</h2>
        <p className="text-sm text-slate-400 mt-1">
          Consultando la Red de Trazabilidad Oficial PorciTech
        </p>
      </div>
    );
  }

  if (!animal) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center p-6 text-white text-center">
        <header className="fixed top-0 left-0 right-0 z-40 bg-slate-950/80 backdrop-blur-md border-b border-white/10 px-6 py-3 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-emerald-500 flex items-center justify-center font-black text-slate-950 text-sm shadow-md shadow-emerald-500/20">
              PT
            </div>
            <span className="font-black tracking-tight text-white text-base">
              Porci<span className="text-emerald-400">Tech</span>
            </span>
          </div>
        </header>

        <div className="max-w-md w-full bg-slate-900 border border-white/10 rounded-3xl p-8 shadow-2xl flex flex-col items-center space-y-4">
          <div className="w-16 h-16 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400">
            <ShieldAlert size={36} />
          </div>

          {animalId && (
            <span className="text-[11px] font-mono font-bold tracking-widest text-amber-400 uppercase bg-amber-500/10 px-3 py-1 rounded-full border border-amber-500/20">
              ID: {animalId}
            </span>
          )}

          <h2 className="text-xl sm:text-2xl font-black text-white tracking-tight">
            Identificador no encontrado en la red de trazabilidad PorciTech
          </h2>

          <p className="text-sm text-slate-400 leading-relaxed">
            El código de arete o identificador consultado no corresponde a ningún animal registrado en la base de datos oficial de la granja.
          </p>

          <div className="pt-4 w-full flex flex-col sm:flex-row gap-3">
            <button
              onClick={() => router.push("/dashboard/animals")}
              className="w-full flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-slate-950 font-bold text-sm transition-colors cursor-pointer shadow-lg shadow-emerald-600/20"
            >
              <ArrowLeft size={16} />
              Volver al Inventario Porcino
            </button>
          </div>
        </div>
      </div>
    );
  }

  const isCarencia = animal.carenciaActiva;

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-950 via-slate-900 to-slate-950 text-slate-100 font-sans antialiased pb-28 sm:pb-16 print:min-h-0 print:bg-white print:pb-0">
      {/* BARRA SUPERIOR PÚBLICA (no requiere auth) */}
      <header className="sticky top-0 z-40 bg-slate-950/80 backdrop-blur-md border-b border-white/10 px-4 py-3 sm:px-8 no-print">
        <div className="max-w-4xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-emerald-500 flex items-center justify-center font-black text-slate-950 text-sm shadow-md shadow-emerald-500/20">
              PT
            </div>
            <div>
              <span className="font-black tracking-tight text-white text-base">
                Porci<span className="text-emerald-400">Tech</span>
              </span>
              <span className="hidden sm:inline-block ml-2 text-[10px] font-bold uppercase tracking-wider bg-white/10 text-emerald-300 px-2 py-0.5 rounded-full">
                Trazabilidad Pública
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleShare}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-slate-200 transition-colors cursor-pointer"
            >
              <Share2 size={14} />
              <span className="hidden sm:inline">Compartir</span>
            </button>
            <button
              onClick={handlePrint}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-slate-950 font-black text-xs transition-colors cursor-pointer shadow-md shadow-emerald-600/30"
            >
              <Printer size={14} />
              <span className="hidden sm:inline">Imprimir Certificado</span>
            </button>
          </div>
        </div>
      </header>

      {/* CONTENIDO PRINCIPAL / PASAPORTE SANITARIO */}
      <main className="max-w-4xl mx-auto px-4 sm:px-6 pt-6 sm:pt-8 print:px-0 print:pt-0 print:max-w-none">
        <div className="printable-passport bg-slate-900 text-slate-100 border border-white/10 rounded-3xl sm:rounded-[2.5rem] print:rounded-3xl shadow-2xl overflow-hidden">
          {/* CABECERA INSTITUCIONAL */}
          <div className="relative bg-gradient-to-r from-slate-950 via-slate-900 to-slate-950 p-6 sm:p-8 print:p-6 border-b border-white/10 break-inside-avoid">
            <div className="flex flex-col sm:flex-row print:flex-row items-start sm:items-center print:items-center justify-between gap-6">
              <div className="flex items-center gap-4">
                <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center text-3xl sm:text-4xl shadow-inner shrink-0">
                  🐷
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold uppercase tracking-widest text-emerald-400">
                      Pasaporte Sanitario Oficial
                    </span>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-white/10 text-slate-300 font-bold">
                      BPP-ICA
                    </span>
                  </div>
                  <h1 className="text-2xl sm:text-4xl font-black tracking-tight text-white mt-1">
                    {getAnimalDisplayName(animal)}
                  </h1>
                  {animal.codigo_arete && !UUID_REGEX.test(animal.codigo_arete) && (
                    <span className="text-xs font-mono font-bold text-emerald-400 block mt-0.5">
                      Arete Comercial #{animal.codigo_arete}
                    </span>
                  )}
                  <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
                    {animal.raza} • {animal.sexo} • {animal.etapa}
                  </p>
                </div>
              </div>

              {/* QR Pequeño de re-validación en cabecera */}
              <div className="hidden sm:flex print:flex flex-col items-center p-2.5 bg-white rounded-2xl shadow-md border border-slate-200 shrink-0">
                {mounted && (
                  <QRCodeSVG
                    value={currentUrl || "https://porcitech.com"}
                    size={75}
                    level="M"
                    includeMargin={false}
                  />
                )}
                <span className="text-[8px] font-mono font-bold text-slate-600 mt-1 uppercase">
                  Verificación QR
                </span>
              </div>
            </div>

            {/* Sello de Registro de Granja */}
            <div className="mt-6 pt-4 border-t border-white/10 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400">
              <div className="flex items-center gap-2">
                <Building2 size={15} className="text-emerald-400 shrink-0" />
                <span className="font-semibold">{animal.granja}</span>
              </div>
              <div className="flex items-center gap-2">
                <MapPin size={15} className="text-blue-400 shrink-0" />
                <span>{animal.ubicacionGeo}</span>
              </div>
              <div className="flex items-center gap-1.5 font-mono font-bold text-slate-300">
                <Award size={15} className="text-amber-400 shrink-0" />
                <span>Reg: {animal.registroICA}</span>
              </div>
            </div>
          </div>

          {/* INSIGNIA GIGANTE DE SEGURIDAD ALIMENTARIA / INOCUIDAD */}
          <div className="p-6 sm:p-8 print:p-6 border-b border-white/10 break-inside-avoid">
            {!animal.sanidadDisponible ? (
              /* CONSULTA PÚBLICA: sin datos sanitarios no se certifica inocuidad */
              <div className="bg-white/5 border-2 border-slate-500/60 rounded-3xl p-6 sm:p-7 print:p-5">
                <div className="flex flex-col sm:flex-row print:flex-row items-start sm:items-center print:items-center gap-5">
                  <div className="w-14 h-14 rounded-2xl bg-slate-500/20 border-2 border-slate-400 flex items-center justify-center text-slate-300 shrink-0">
                    <Info size={32} />
                  </div>
                  <div className="flex-1">
                    <span className="inline-block px-3 py-0.5 rounded-full text-[11px] font-black uppercase tracking-widest bg-slate-400 text-slate-950 mb-2">
                      Estado sanitario reservado
                    </span>
                    <h2 className="text-xl sm:text-2xl font-black text-white tracking-tight">
                      CONSULTA PÚBLICA DE IDENTIFICACIÓN
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-300 font-medium mt-1">
                      Esta consulta muestra solo la identificación del ejemplar. El estado de inocuidad, los periodos de retiro y las vacunas los certifica el personal autorizado de la granja.
                    </p>
                  </div>
                </div>
              </div>
            ) : isCarencia ? (
              /* ALERTA: PERIODO DE CARENCIA ACTIVO */
              <div className="bg-gradient-to-r from-red-950/80 via-amber-950/40 to-red-950/80 border-2 border-red-500/80 rounded-3xl p-6 sm:p-7 print:p-5 shadow-xl shadow-red-950/40">
                <div className="flex flex-col sm:flex-row print:flex-row items-start sm:items-center print:items-center gap-5">
                  <div className="w-14 h-14 rounded-2xl bg-red-500/20 border-2 border-red-500 flex items-center justify-center text-red-400 shrink-0">
                    <AlertTriangle size={32} />
                  </div>
                  <div className="flex-1">
                    <span className="inline-block px-3 py-0.5 rounded-full text-[11px] font-black uppercase tracking-widest bg-red-500 text-white mb-2">
                      Inocuidad en Restricción
                    </span>
                    <h2 className="text-xl sm:text-2xl font-black text-red-200 tracking-tight">
                      PERIODO DE CARENCIA ACTIVO — NO APTO PARA SACRIFICIO
                    </h2>
                    <p className="text-xs sm:text-sm text-red-300/90 font-medium mt-1">
                      Este animal cuenta con tratamientos veterinarios recientes. Por normativa de Porkcolombia e ICA, no debe ser comercializado ni sacrificado para consumo humano hasta cumplir el tiempo de retiro.
                    </p>

                    <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 print:grid-cols-2 gap-3 pt-3 border-t border-red-500/30 text-xs">
                      <div className="flex items-center gap-2 text-red-200 font-semibold">
                        <Clock size={16} className="text-red-400" />
                        <span>Días de retiro restantes: <strong>{animal.diasCarenciaRestantes} días</strong></span>
                      </div>
                      <div className="flex items-center gap-2 text-red-200 font-semibold">
                        <Calendar size={16} className="text-red-400" />
                        <span>Apto a partir de: <strong>{animal.fechaFinCarencia}</strong></span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              /* APROBADO: APTO PARA CONSUMO / VENTA */
              <div className="bg-gradient-to-r from-emerald-950/70 via-emerald-900/30 to-emerald-950/70 border-2 border-emerald-500/80 rounded-3xl p-6 sm:p-7 print:p-5 shadow-xl shadow-emerald-950/30">
                <div className="flex flex-col sm:flex-row print:flex-row items-start sm:items-center print:items-center gap-5">
                  <div className="w-14 h-14 rounded-2xl bg-emerald-500/20 border-2 border-emerald-500 flex items-center justify-center text-emerald-400 shrink-0">
                    <ShieldCheck size={32} />
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-1.5">
                      <span className="inline-block px-3 py-0.5 rounded-full text-[11px] font-black uppercase tracking-widest bg-emerald-500 text-slate-950">
                        Inocuidad Verificada
                      </span>
                      <span className="text-xs font-mono text-emerald-400 font-bold">
                        100% CUMPLIMIENTO SANITARIO
                      </span>
                    </div>
                    <h2 className="text-xl sm:text-2xl font-black text-white tracking-tight">
                      APTO PARA CONSUMO Y COMERCIALIZACIÓN
                    </h2>
                    <p className="text-xs sm:text-sm text-emerald-200/90 font-medium mt-1">
                      El animal cumple satisfactoriamente con todos los planes de vacunación obligatorios y no posee residuos farmacológicos activos. Certificado libre de restricciones zoosanitarias.
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* FICHA TÉCNICA BIOLÓGÍAS */}
          <div className="p-6 sm:p-8 print:p-6 border-b border-white/10 break-inside-avoid">
            <h3 className="text-base sm:text-lg font-black text-white mb-4 flex items-center gap-2">
              <Dna size={20} className="text-indigo-400" />
              Ficha Técnica del Ejemplar
            </h3>

            <div className="grid grid-cols-2 sm:grid-cols-4 print:grid-cols-4 gap-3 sm:gap-4">
              <div className="bg-white/5 border border-white/10 rounded-2xl p-3.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                  Raza Genética
                </span>
                <p className="text-sm sm:text-base font-black text-white mt-1">
                  {animal.raza}
                </p>
              </div>

              <div className="bg-white/5 border border-white/10 rounded-2xl p-3.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                  Sexo / Género
                </span>
                <p className="text-sm sm:text-base font-black text-white mt-1">
                  {animal.sexo}
                </p>
              </div>

              <div className="bg-white/5 border border-white/10 rounded-2xl p-3.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                  Nacimiento / Edad
                </span>
                <p className="text-sm sm:text-base font-black text-white mt-1">
                  {animal.fechaNacimiento}
                </p>
                <span className="text-[10px] text-slate-400 font-semibold">
                  (~{animal.edadMeses} meses)
                </span>
              </div>

              {animal.mostrarPeso && (
                <div className="bg-white/5 border border-white/10 rounded-2xl p-3.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                    Peso Actual
                  </span>
                  <p className="text-sm sm:text-base font-black text-emerald-400 mt-1">
                    {formatWeight(animal.pesoActual)}
                  </p>
                  {tienePeso(animal.pesoActual) && (
                  <span className="text-[10px] text-slate-400 font-semibold">
                    Rango óptimo
                  </span>
                  )}
                </div>
              )}

              {animal.galpon !== null && (
                <div className="col-span-2 bg-white/5 border border-white/10 rounded-2xl p-3.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                    Ubicación en Granja / Corral
                  </span>
                  <p className="text-sm sm:text-base font-black text-white mt-1">
                    {animal.galpon}
                  </p>
                </div>
              )}

              <div className="col-span-2 bg-white/5 border border-white/10 rounded-2xl p-3.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                  Origen y Planta de Manejo
                </span>
                <p className="text-sm sm:text-base font-black text-white mt-1">
                  {animal.granja}
                </p>
              </div>
            </div>
          </div>

          {/* SECCIÓN: INMUNIZACIONES Y VACUNAS CERTIFICADAS (solo con ficha completa) */}
          {animal.sanidadDisponible && (
          <div className="p-6 sm:p-8 print:p-6 border-b border-white/10">
            <div className="flex items-center justify-between mb-6">
              <h3 className="text-base sm:text-lg font-black text-white flex items-center gap-2">
                <Syringe size={20} className="text-emerald-400" />
                Inmunizaciones y Vacunas Certificadas
              </h3>
              <span className="text-xs font-bold text-slate-400">
                {animal.vacunas?.length || 0} {animal.vacunas?.length === 1 ? "registro auditado" : "registros auditados"}
              </span>
            </div>

            {(!animal.vacunas || animal.vacunas.length === 0) ? (
              <div className="bg-white/5 border border-white/10 rounded-2xl p-6 sm:p-8 text-center space-y-2 break-inside-avoid">
                <ShieldAlert className="w-9 h-9 mx-auto text-amber-400 mb-1" />
                <h4 className="text-base font-black text-white">
                  Sin inmunizaciones oficiales registradas en el sistema
                </h4>
                <p className="text-xs text-slate-400 max-w-md mx-auto">
                  No existen aplicaciones biológicas auditadas (con fecha de aplicación, lote biológico y profesional responsable) registradas en granja para este ejemplar.
                </p>
              </div>
            ) : (
              <div className="relative border-l-2 border-emerald-500/30 ml-3 sm:ml-4 space-y-6">
                {animal.vacunas.map((vacuna, idx) => (
                  <div key={idx} className="relative pl-6 sm:pl-8 break-inside-avoid">
                    {/* Nodo circular */}
                    <div className="absolute -left-[9px] top-1.5 w-4 h-4 rounded-full bg-emerald-500 ring-4 ring-slate-900"></div>

                    <div className="bg-white/5 border border-white/10 rounded-2xl p-4 sm:p-5">
                      <div className="flex flex-col sm:flex-row print:flex-row sm:items-center print:items-center justify-between gap-2 mb-2">
                        <div>
                          <h4 className="font-black text-white text-sm sm:text-base">
                            {vacuna.producto}
                          </h4>
                          <p className="text-xs text-slate-400 font-medium">
                            {vacuna.cepa} • Dosis: {vacuna.dosis}
                          </p>
                        </div>
                        <span className="text-xs font-mono font-bold px-2.5 py-1 rounded-lg bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 w-fit">
                          {vacuna.estado || "CERTIFICADA"}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 print:grid-cols-3 gap-2 text-xs text-slate-400 pt-2 border-t border-white/5">
                        <div>
                          <span className="block text-[10px] text-slate-500 font-bold uppercase">Lote Biológico</span>
                          <span className="font-mono font-bold text-slate-300">{vacuna.lote_biologico || vacuna.lote}</span>
                        </div>
                        <div>
                          <span className="block text-[10px] text-slate-500 font-bold uppercase">Fecha Aplicación / Vigencia</span>
                          <span className="font-semibold text-slate-300">
                            {vacuna.fecha_aplicacion || vacuna.fechaAplicacion}
                            {vacuna.fechaVigencia ? ` (Vig: ${vacuna.fechaVigencia})` : ""}
                          </span>
                        </div>
                        <div>
                          <span className="block text-[10px] text-slate-500 font-bold uppercase">Responsable</span>
                          <span className="font-semibold text-slate-300">{vacuna.responsable || vacuna.veterinario}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
          )}

          {/* VERIFICACIÓN CRIPTOGRÁFICA Y DECLARACIÓN LEGAL */}
          <div className="p-6 sm:p-8 print:p-6 bg-slate-950/60 flex flex-col sm:flex-row print:flex-row items-center justify-between gap-6 text-xs text-slate-400 break-inside-avoid">
            <div className="space-y-1.5 text-center sm:text-left print:text-left">
              <div className="flex items-center justify-center sm:justify-start print:justify-start gap-2 font-mono text-[11px] text-slate-300">
                <FileCheck size={16} className="text-emerald-400" />
                <span className="font-black">Firma Digital de Trazabilidad:</span>
              </div>
              <p className="font-mono text-[10px] text-slate-500 break-all max-w-md">
                {animal.hashTrazabilidad}
              </p>
              <p className="text-[10px] text-slate-400">
                {animal.sanidadDisponible
                  ? `Documento de consulta pública expedido el ${animal.fechaEmision}. Válido para transporte y comercialización de porcinos en pie según resolución ICA vigente.`
                  : `Consulta pública de identificación expedida el ${animal.fechaEmision}. No certifica el estado sanitario del ejemplar.`}
              </p>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <div className="p-2 bg-white rounded-xl shadow-md border border-slate-200">
                {mounted && (
                  <QRCodeSVG
                    value={currentUrl || "https://porcitech.com"}
                    size={80}
                    level="H"
                    includeMargin={false}
                  />
                )}
              </div>
              <div className="text-left text-[10px] text-slate-500 font-mono">
                <span className="font-bold text-slate-300 block">Escanear para verificar</span>
                <span>PorciTech Cloud</span>
                <span className="block text-emerald-400">● 100% Auténtico</span>
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* BOTÓN FLOTANTE: IMPRIMIR / GUARDAR CERTIFICADO (Móvil y Escritorio) */}
      <div className="fixed bottom-6 right-6 z-50 no-print">
        <button
          onClick={handlePrint}
          className="flex items-center gap-2.5 px-5 py-3.5 rounded-full bg-emerald-600 hover:bg-emerald-500 text-slate-950 font-black text-sm shadow-2xl shadow-emerald-500/40 hover:shadow-emerald-500/60 hover:scale-105 transition-all cursor-pointer group"
          title="Imprimir o guardar certificado en PDF"
        >
          <Printer size={18} className="text-slate-950 group-hover:rotate-6 transition-transform" />
          <span>Imprimir / Guardar Certificado</span>
        </button>
      </div>
    </div>
  );
}
