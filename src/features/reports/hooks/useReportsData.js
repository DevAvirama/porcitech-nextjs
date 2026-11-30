"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { toast } from "sonner";
import { getDashboardKPIs, getDashboardAlerts } from "@/services/dashboard/dashboardService";
import { getAnimales } from "@/services/animalService";
import { getCorrales, getSanitaryRestAudit } from "@/services/corralService";
import { getFeedConversion } from "@/services/feedingService";
import { getTreatments } from "@/services/healthService";
import { getItems } from "@/services/inventoryService";
import { getFarrowings } from "@/services/reproductionService";
import { getCorralGMD } from "@/services/weightService";
import { downloadOfficialReport, resolveReportDateBounds } from "@/services/reportService";

export function useReportsData() {
  // Configuración de Reportes
  const [selectedReportType, setSelectedReportType] = useState("consolidado");
  const [dateRange, setDateRange] = useState("30dias");
  const [selectedBatch, setSelectedBatch] = useState("todos");

  // Estado de Generación
  const [activeReport, setActiveReport] = useState(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isExporting, setIsExporting] = useState(null);
  const [isLoading, setIsLoading] = useState(true);

  // Estados dinámicos de base de datos
  const [dbAlerts, setDbAlerts] = useState([]);
  const [kpis, setKpis] = useState(null);
  const [corrales, setCorrales] = useState([]);
  const [animalsCount, setAnimalsCount] = useState(0);
  const [stageDistribution, setStageDistribution] = useState({});
  const [corralGrowthById, setCorralGrowthById] = useState({});
  const [globalGrowthSeries, setGlobalGrowthSeries] = useState([]);

  useEffect(() => {
    async function loadData() {
      setIsLoading(true);
      try {
        const [kpiRes, alertsRes, corralesRes, animalsRes] = await Promise.allSettled([
          getDashboardKPIs(),
          getDashboardAlerts(),
          getCorrales(),
          getAnimales(),
        ]);

        if (kpiRes.status === "fulfilled" && kpiRes.value) {
          setKpis(kpiRes.value);
          setAnimalsCount(kpiRes.value.total_animales ?? 0);
          setStageDistribution(kpiRes.value.distribucion_etapas || {});
        } else if (animalsRes.status === "fulfilled" && Array.isArray(animalsRes.value)) {
          setAnimalsCount(animalsRes.value.length);
        }

        if (alertsRes.status === "fulfilled" && Array.isArray(alertsRes.value)) {
          setDbAlerts(alertsRes.value);
        }

        if (corralesRes.status === "fulfilled" && Array.isArray(corralesRes.value)) {
          const loadedCorrales = corralesRes.value;
          setCorrales(loadedCorrales);

          // Consultar series temporales reales de TimescaleDB por cada corral
          const gmdPromises = loadedCorrales.map((c) =>
            getCorralGMD(c.id, 30)
              .then((rows) => ({ corral: c, rows: Array.isArray(rows) ? rows : [] }))
              .catch(() => ({ corral: c, rows: [] }))
          );
          const gmdResults = await Promise.all(gmdPromises);

          const byId = {};
          const dateBuckets = {};

          gmdResults.forEach(({ corral, rows }) => {
            const sorted = [...rows].sort(
              (a, b) => new Date(a.fecha).getTime() - new Date(b.fecha).getTime()
            );
            byId[corral.id] = sorted;

            // Consolidar corrales de línea comercial (precebo, levante, ceba) o todos con pesajes
            const fase = String(corral.fase || corral.tipo || "").toLowerCase();
            const isGrowthStage = ["precebo", "levante", "ceba", "engorde"].includes(fase);
            if (isGrowthStage && sorted.length > 0) {
              sorted.forEach((pt) => {
                const dateKey = String(pt.fecha).split("T")[0];
                if (!dateBuckets[dateKey]) {
                  dateBuckets[dateKey] = {
                    fecha: pt.fecha,
                    weightedSum: 0,
                    totalPesajes: 0,
                    minPeso: Infinity,
                    maxPeso: -Infinity,
                    gmdWeightedSum: 0,
                    gmdCount: 0,
                  };
                }
                const count = Number(pt.total_pesajes) || 1;
                const avg = Number(pt.peso_promedio_kg) || 0;
                const minP = Number(pt.peso_minimo_kg) || avg;
                const maxP = Number(pt.peso_maximo_kg) || avg;

                dateBuckets[dateKey].weightedSum += avg * count;
                dateBuckets[dateKey].totalPesajes += count;
                dateBuckets[dateKey].minPeso = Math.min(dateBuckets[dateKey].minPeso, minP);
                dateBuckets[dateKey].maxPeso = Math.max(dateBuckets[dateKey].maxPeso, maxP);

                if (pt.gmd_kg !== null && pt.gmd_kg !== undefined) {
                  dateBuckets[dateKey].gmdWeightedSum += Number(pt.gmd_kg) * count;
                  dateBuckets[dateKey].gmdCount += count;
                }
              });
            }
          });

          const consolidated = Object.keys(dateBuckets)
            .sort((a, b) => new Date(a).getTime() - new Date(b).getTime())
            .map((dateKey, idx, arr) => {
              const b = dateBuckets[dateKey];
              const avgPeso =
                b.totalPesajes > 0 ? Number((b.weightedSum / b.totalPesajes).toFixed(2)) : 0;
              const avgGmd =
                b.gmdCount > 0 ? Number((b.gmdWeightedSum / b.gmdCount).toFixed(3)) : null;
              let variacion = 0;
              if (idx > 0) {
                const prevB = dateBuckets[arr[idx - 1]];
                const prevAvg =
                  prevB.totalPesajes > 0 ? prevB.weightedSum / prevB.totalPesajes : 0;
                if (prevAvg > 0) {
                  variacion = Number((((avgPeso - prevAvg) / prevAvg) * 100).toFixed(2));
                }
              }
              return {
                fecha: b.fecha,
                total_pesajes: b.totalPesajes,
                peso_promedio_kg: avgPeso,
                peso_minimo_kg: b.minPeso === Infinity ? avgPeso : Number(b.minPeso.toFixed(2)),
                peso_maximo_kg: b.maxPeso === -Infinity ? avgPeso : Number(b.maxPeso.toFixed(2)),
                gmd_kg: avgGmd,
                variacion_porcentual: variacion,
              };
            });

          setCorralGrowthById(byId);
          setGlobalGrowthSeries(consolidated);
        }
      } catch (err) {
        console.warn("Error cargando datos para reportes:", err);
      } finally {
        setIsLoading(false);
      }
    }

    loadData();
  }, []);

  const dynamicKpis = useMemo(() => [
    {
      metrica: "Total Animales en Granja",
      actual: String(animalsCount),
      objetivo: "--",
      variacion: animalsCount > 0 ? "Activo" : "Sin datos",
      estado: animalsCount > 0 ? "Óptimo" : "Sin datos",
    },
    {
      metrica: "Peso Promedio Granja",
      actual: kpis?.peso_promedio_granja_kg ? `${kpis.peso_promedio_granja_kg} kg` : "Sin pesajes",
      objetivo: "100.0 kg",
      variacion: kpis?.peso_promedio_granja_kg ? "Estándar" : "--",
      estado: kpis?.peso_promedio_granja_kg ? "Óptimo" : "Sin datos",
    },
    {
      metrica: "GMD Promedio Granja",
      actual: kpis?.gmd_promedio_kg ? `${kpis.gmd_promedio_kg} kg/d` : "-- kg/d",
      objetivo: "0.80 kg/d",
      variacion: kpis?.gmd_promedio_kg ? "Zootécnico" : "--",
      estado: kpis?.gmd_promedio_kg ? "Óptimo" : "Sin datos",
    },
    {
      metrica: "Tasa de Ocupación",
      actual: `${kpis?.tasa_ocupacion_porcentaje || 0}%`,
      objetivo: "85%",
      variacion: `${kpis?.tasa_ocupacion_porcentaje || 0}%`,
      estado: (kpis?.tasa_ocupacion_porcentaje || 0) > 0 ? "Óptimo" : "Sin datos",
    },
  ], [animalsCount, kpis]);

  const kpiCols = useMemo(() => [
    {
      header: "Métrica Clave",
      key: "metrica",
      render: (row) => (
        <span className="font-bold text-slate-800">{row.metrica}</span>
      ),
    },
    {
      header: "Valor Actual",
      key: "actual",
      render: (row) => (
        <span className="font-black text-slate-900">{row.actual}</span>
      ),
    },
    {
      header: "Objetivo",
      key: "objetivo",
      render: (row) => (
        <span className="text-slate-500 font-semibold">{row.objetivo}</span>
      ),
    },
    {
      header: "Variación",
      key: "variacion",
      render: (row) => (
        <span
          className={`font-bold ${
            row.variacion.startsWith("+")
              ? "text-emerald-600"
              : row.variacion === "Sin datos" || row.variacion === "--"
                ? "text-slate-400"
                : "text-slate-700"
          }`}
        >
          {row.variacion}
        </span>
      ),
    },
    {
      header: "Estado",
      key: "estado",
      render: (row) => (
        <span
          className={`px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider ${
            row.estado === "Óptimo"
              ? "bg-emerald-100 text-emerald-700 font-black"
              : row.estado === "Atención"
                ? "bg-orange-100 text-orange-700 font-black"
                : "bg-slate-100 text-slate-600"
          }`}
        >
          {row.estado}
        </span>
      ),
    },
  ], []);

  // Lógica de Generación de Reporte dinámico
  const handleGenerateReport = useCallback(async () => {
    setIsGenerating(true);

    try {
      const selectedCorral = corrales.find((c) => c.id === selectedBatch);
      const batchLabel =
        selectedBatch === "todos"
          ? "Todos los Corrales"
          : selectedCorral
            ? `Corral ${selectedCorral.codigo}`
            : `Corral ${selectedBatch}`;

      const rangeLabel =
        dateRange === "7dias"
          ? "Últimos 7 días"
          : dateRange === "30dias"
            ? "Últimos 30 días"
            : dateRange === "trimestre"
              ? "Este Trimestre (90 días)"
              : "Histórico Completo";

      const reportData = {
        title: "",
        dateGenerated: new Date().toLocaleDateString("es-CO", {
          year: "numeric",
          month: "long",
          day: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        }),
        rangeLabel,
        batchLabel,
        code: `REP-${selectedReportType.toUpperCase().substring(0, 3)}-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`,
        type: selectedReportType,
      };

      if (selectedReportType === "consolidado") {
        reportData.title = "Reporte Consolidado de Desempeño General";
        reportData.kpis = dynamicKpis;
        reportData.summaryText =
          animalsCount > 0
            ? `La granja PorciTech reporta actualmente un inventario activo de ${animalsCount} porcinos con una ocupación general del ${kpis?.tasa_ocupacion_porcentaje || 0}%. Los parámetros registrados se encuentran bajo trazabilidad y monitoreo continuo.`
            : "No se registran porcinos ni eventos zootécnicos en la base de datos oficial. Registre animales e información en los módulos correspondientes para consolidar análisis zootécnicos.";
        reportData.complianceNotes =
          "Registros zootécnicos auditables según protocolos ICA y Porkcolombia.";
      } else if (selectedReportType === "produccion") {
        reportData.title = "Reporte de Crecimiento y Producción de Lotes";
        reportData.kpis = [
          {
            metrica: "GMD Promedio Granja",
            actual: kpis?.gmd_promedio_kg ? `${kpis.gmd_promedio_kg} kg/d` : "-- kg/d",
            objetivo: "0.80 kg/d",
            variacion: "--",
            estado: kpis?.gmd_promedio_kg ? "Óptimo" : "Sin datos",
          },
          {
            metrica: "Peso Promedio Granja",
            actual: kpis?.peso_promedio_granja_kg ? `${kpis.peso_promedio_granja_kg} kg` : "Sin pesajes",
            objetivo: "100.0 kg",
            variacion: "--",
            estado: kpis?.peso_promedio_granja_kg ? "Óptimo" : "Sin datos",
          },
        ];
        reportData.tableCols = [
          { header: "Corral / Arete", key: "id" },
          { header: "Fase Productiva", key: "etapa" },
          { header: "Peso Actual", key: "pesoActual" },
          { header: "Estado", key: "estado" },
        ];
        let rows = [];
        try {
          const animales = await getAnimales();
          if (Array.isArray(animales)) {
            rows = animales.map((a) => ({
              id: a.codigo_arete ? `#${a.codigo_arete}` : `#${a.id}`,
              etapa: a.fase || a.etapa || a.estado || "Producción",
              pesoActual: a.peso_actual_kg ? `${a.peso_actual_kg} kg` : "Sin pesaje",
              estado: a.estadoSalud || a.estado || "Activo",
            }));
          }
        } catch {
          rows = [];
        }
        reportData.tableRows = rows;
        reportData.summaryText =
          rows.length > 0
            ? `Reporte generado sobre ${rows.length} ejemplares auditados en la base de datos oficial.`
            : "Sin registros de animales ni lotes disponibles en la base de datos.";
        reportData.complianceNotes =
          "Estándares cumplidos según guía de manejo zootécnico colombiana.";
      } else if (selectedReportType === "salud") {
        reportData.title = "Reporte Sanitario y Control Clínico de Vacunación";
        let treatments = [];
        try {
          treatments = await getTreatments();
        } catch {
          treatments = [];
        }
        reportData.kpis = [
          {
            metrica: "Tratamientos Aplicados",
            actual: String(treatments.length),
            objetivo: "--",
            variacion: "--",
            estado: treatments.length > 0 ? "Óptimo" : "Sin datos",
          },
          {
            metrica: "Alertas Sanitarias Activas",
            actual: String(kpis?.alertas_sanitarias || 0),
            objetivo: "0",
            variacion: kpis?.alertas_sanitarias ? "Alerta" : "Normal",
            estado: kpis?.alertas_sanitarias ? "Atención" : "Óptimo",
          },
        ];
        reportData.tableCols = [
          { header: "ID / Arete", key: "id" },
          { header: "Procedimiento", key: "producto" },
          { header: "Tipo", key: "tipo" },
          { header: "Fecha", key: "fecha" },
          { header: "Responsable", key: "responsable" },
          { header: "Estado", key: "estado" },
        ];
        reportData.tableRows = treatments.map((t) => {
          const arete = t.animal_arete || t.animal_codigo_arete;
          return {
            id: arete ? `#${arete}` : (t.animal_id ? `#${String(t.animal_id).slice(0, 8)}` : "--"),
            producto: t.producto_nombre || "Tratamiento Veterinario",
            tipo: t.tipo_evento || "Clínico",
            fecha: t.fecha_aplicacion || (t.fecha_tratamiento ? t.fecha_tratamiento.split("T")[0] : "--"),
            responsable: t.responsable || t.veterinario_nombre || "Médico Veterinario",
            estado: t.estado || "REGISTRADO",
          };
        });
        reportData.summaryText =
          treatments.length > 0
            ? `Se registran ${treatments.length} aplicaciones clínicas y biológicas certificadas en el historial sanitario de la granja.`
            : "No existen registros de tratamientos clínicos ni vacunaciones en la base de datos sanitaria.";
        reportData.complianceNotes =
          "Registros oficiales requeridos ante las auditorías del ICA.";
      } else if (selectedReportType === "reproduccion") {
        reportData.title = "Reporte de Eficiencia Reproductiva y Partos";
        let farrowings = [];
        try {
          farrowings = await getFarrowings();
        } catch {
          farrowings = [];
        }
        reportData.kpis = [
          {
            metrica: "Partos Registrados",
            actual: String(farrowings.length),
            objetivo: "--",
            variacion: "--",
            estado: farrowings.length > 0 ? "Óptimo" : "Sin datos",
          },
        ];
        reportData.tableCols = [
          { header: "ID Cerda", key: "id" },
          { header: "Fecha Parto", key: "fecha" },
          { header: "Nacidos Vivos", key: "vivos" },
          { header: "Nacidos Muertos", key: "muertos" },
          { header: "Peso Camada (kg)", key: "peso" },
        ];
        reportData.tableRows = farrowings.map((f) => {
          const madreArete = f.hembra_arete || f.madre_codigo_arete;
          const madreId = f.hembra_id || f.madre_id;
          const vivos = f.nacidos_vivos ?? f.lechones_vivos;
          const muertos = f.nacidos_muertos ?? f.lechones_muertos;
          const pesoCamada = f.peso_camada_total_kg ?? f.peso_total_camada_kg;
          return {
            id: madreArete ? `#${madreArete}` : (madreId ? `#${String(madreId).slice(0, 8)}` : "--"),
            fecha: f.fecha_parto ? String(f.fecha_parto).split("T")[0] : "--",
            vivos: String(vivos ?? "--"),
            muertos: String(muertos ?? "--"),
            peso: pesoCamada != null ? `${pesoCamada} kg` : "--",
          };
        });
        reportData.summaryText =
          farrowings.length > 0
            ? `Se registran ${farrowings.length} partos y eventos reproductivos auditados en la base de datos.`
            : "No se registran eventos reproductivos o partos en la base de datos.";
        reportData.complianceNotes =
          "Parámetros zootécnicos evaluados bajo normativa de bienestar porcino.";
      } else if (selectedReportType === "nutricion") {
        reportData.title = "Reporte de Consumo Nutricional e Inventario de Insumos";
        let items = [];
        try {
          items = await getItems();
        } catch {
          items = [];
        }
        reportData.kpis = [
          {
            metrica: "Total Insumos en Inventario",
            actual: String(items.length),
            objetivo: "--",
            variacion: "--",
            estado: items.length > 0 ? "Óptimo" : "Sin datos",
          },
          {
            metrica: "Alertas de Stock Mínimo",
            actual: String(kpis?.alertas_inventario_stock || 0),
            objetivo: "0",
            variacion: kpis?.alertas_inventario_stock ? "Bajo Stock" : "Normal",
            estado: kpis?.alertas_inventario_stock ? "Atención" : "Óptimo",
          },
        ];
        reportData.tableCols = [
          { header: "Código / SKU", key: "sku" },
          { header: "Nombre Insumo", key: "nombre" },
          { header: "Stock Actual", key: "stock" },
          { header: "Stock Mínimo", key: "min" },
          { header: "Estado", key: "estado" },
        ];
        reportData.tableRows = items.map((it) => ({
          sku: it.codigo_sku || "--",
          nombre: it.nombre,
          stock: `${it.stock_actual} ${it.unidad_medida || "kg"}`,
          min: `${it.stock_minimo} ${it.unidad_medida || "kg"}`,
          estado: it.stock_actual <= it.stock_minimo ? "Bajo Stock" : "Disponible",
        }));
        reportData.summaryText =
          items.length > 0
            ? `Se cuenta con ${items.length} insumos y alimentos balanceados controlados en bodega.`
            : "No existen insumos o alimentos registrados en el inventario.";
        reportData.complianceNotes =
          "Control de materias primas e insumos balanceados.";
      } else if (selectedReportType === "fcr") {
        reportData.title = "Reporte de Conversión Alimenticia (FCR) por Corral";
        const bounds = resolveReportDateBounds(dateRange);
        const fcrRows = await getFeedConversion({
          ...bounds,
          corral_id: selectedBatch !== "todos" ? selectedBatch : undefined,
        }).catch(() => []);
        const validFcr = fcrRows.filter((r) => r.fcr_real !== null);
        const avgFcr = validFcr.length
          ? (validFcr.reduce((a, b) => a + b.fcr_real, 0) / validFcr.length).toFixed(2)
          : "--";
        reportData.kpis = [
          {
            metrica: "FCR Promedio Activo",
            actual: avgFcr,
            objetivo: "<= 2.40",
            variacion: "--",
            estado: validFcr.length > 0 ? "Óptimo" : "Sin datos",
          },
          {
            metrica: "Corrales Auditados",
            actual: String(fcrRows.length),
            objetivo: String(corrales.length),
            variacion: "--",
            estado: "Óptimo",
          },
        ];
        reportData.tableCols = [
          { header: "Corral", key: "corral" },
          { header: "Alimento (kg)", key: "alimento" },
          { header: "Ganancia (kg)", key: "ganancia" },
          { header: "FCR Real / Meta", key: "fcr" },
          { header: "Estado", key: "estado" },
        ];
        reportData.tableRows = fcrRows.map((f) => ({
          corral: `${f.corral_codigo} (${f.fase})`,
          alimento: `${f.alimento_suministrado_kg} kg`,
          ganancia: `${f.ganancia_total_estimada_kg} kg`,
          fcr: `${f.fcr_real ?? "--"} / ${f.fcr_objetivo_estandar}`,
          estado: f.estado_fcr,
        }));
        reportData.summaryText =
          fcrRows.length > 0
            ? `Se evaluó la eficiencia de conversión alimenticia en ${fcrRows.length} corrales comparando consumo real frente al estándar Porkcolombia.`
            : "Sin registros suficientes de alimentación y peso en el período seleccionado.";
        reportData.complianceNotes =
          "Indicador calculado como kg de alimento suministrado dividido por kg de ganancia neta de peso.";
      } else if (selectedReportType === "vacios") {
        reportData.title = "Auditoría de Vacíos Sanitarios (Todo Adentro / Todo Afuera)";
        const vaciosRows = await getSanitaryRestAudit({
          corral_id: selectedBatch !== "todos" ? selectedBatch : undefined,
        }).catch(() => []);
        const alerts = vaciosRows.filter(
          (v) => v.estado_auditoria === "alerta_vacio_insuficiente" || v.estado_auditoria === "pendiente_desinfeccion"
        );
        reportData.kpis = [
          {
            metrica: "Ciclos Auditados",
            actual: String(vaciosRows.length),
            objetivo: "--",
            variacion: "--",
            estado: vaciosRows.length > 0 ? "Óptimo" : "Sin datos",
          },
          {
            metrica: "Alertas de Protocolo",
            actual: String(alerts.length),
            objetivo: "0",
            variacion: alerts.length > 0 ? "Incumplimiento" : "Conforme",
            estado: alerts.length > 0 ? "Atención" : "Óptimo",
          },
        ];
        reportData.tableCols = [
          { header: "Corral / Lote", key: "lote" },
          { header: "Entrada", key: "entrada" },
          { header: "Vacío Real / Mín", key: "vacio" },
          { header: "Desinfección", key: "desinfeccion" },
          { header: "Estado", key: "estado" },
        ];
        reportData.tableRows = vaciosRows.map((v) => ({
          lote: `${v.corral_codigo} • ${v.codigo_lote}`,
          entrada: v.fecha_entrada,
          vacio: v.dias_vacio_sanitario !== null ? `${v.dias_vacio_sanitario} d / ${v.dias_vacio_requerido} d` : "Primer ciclo",
          desinfeccion: v.desinfeccion_verificada ? "Verificada" : "Pendiente",
          estado: v.estado_auditoria.replaceAll("_", " "),
        }));
        reportData.summaryText =
          vaciosRows.length > 0
            ? `Auditoría de bioseguridad entre lotes sobre ${vaciosRows.length} ciclos registrados, detectando ${alerts.length} novedades.`
            : "No existen ciclos sanitarios registrados.";
        reportData.complianceNotes =
          "Verificación de descanso sanitario obligatorio y desinfección previa a cada ingreso de lote.";
      }

      setActiveReport(reportData);
    } catch (e) {
      console.error("Error generando reporte:", e);
    } finally {
      setIsGenerating(false);
    }
  }, [corrales, dateRange, dynamicKpis, kpis, selectedBatch, selectedReportType, animalsCount]);

  const handleReset = useCallback(() => {
    setActiveReport(null);
  }, []);

  const handlePrintPDF = useCallback(() => {
    window.print();
  }, []);

  const handleExportFile = useCallback(
    async (formato = "xlsx") => {
      setIsExporting(formato);
      try {
        const bounds = resolveReportDateBounds(dateRange);
        const filename = await downloadOfficialReport({
          formato,
          tipo: selectedReportType,
          fecha_inicio: bounds.fecha_inicio,
          fecha_fin: bounds.fecha_fin,
          corral_id: selectedBatch,
        });
        toast.success(`Archivo descargado: ${filename}`);
      } catch (err) {
        toast.error(err.message || `Error al exportar en formato ${formato.toUpperCase()}`);
      } finally {
        setIsExporting(null);
      }
    },
    [dateRange, selectedBatch, selectedReportType]
  );

  return {
    selectedReportType,
    setSelectedReportType,
    dateRange,
    setDateRange,
    selectedBatch,
    setSelectedBatch,
    activeReport,
    isGenerating,
    isExporting,
    isLoading,
    dbAlerts,
    kpis,
    corrales,
    animalsCount,
    stageDistribution,
    corralGrowthById,
    globalGrowthSeries,
    dynamicKpis,
    kpiCols,
    handleGenerateReport,
    handleReset,
    handlePrintPDF,
    handleExportFile,
  };
}
