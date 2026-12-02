const GROWTH_STAGES = new Set(["precebo", "levante", "ceba", "engorde"]);
const DAY_MS = 86_400_000;

export function consolidateGrowth(corrales, growthByCorral) {
  const cohorts = corrales.flatMap((corral) => {
    const stage = String(corral.fase || corral.tipo || "").toLowerCase();
    const rows = growthByCorral[corral.id];
    if (!GROWTH_STAGES.has(stage) || !rows?.length) return [];

    // Mantener la misma ponderación en todo el histórico, aun si cambia el tamaño de la muestra.
    const weight = Number(corral.ocupacion_actual) || Math.max(1, ...rows.map((row) => row.total_pesajes));
    return [{ rows, weight, next: 0 }];
  });
  if (cohorts.length === 0) return [];

  // Iniciar cuando todos los corrales comparados tienen un peso observado.
  const firstCut = Math.max(...cohorts.map(({ rows }) => Date.parse(rows[0].fecha)));
  const cuts = [...new Set(cohorts.flatMap(({ rows }) => rows.map((row) => Date.parse(row.fecha))))]
    .filter((cut) => cut >= firstCut)
    .sort((a, b) => a - b);
  const totalWeight = cohorts.reduce((sum, { weight }) => sum + weight, 0);

  let previousMean = 0;
  return cuts.map((cut, i) => {
    const weightedSum = cohorts.reduce((sum, cohort) => {
      while (cohort.next < cohort.rows.length && Date.parse(cohort.rows[cohort.next].fecha) <= cut) {
        cohort.next++;
      }
      const latest = cohort.rows[cohort.next - 1];
      return sum + Number(latest.peso_promedio_kg) * cohort.weight;
    }, 0);
    const mean = weightedSum / totalWeight;
    const elapsedDays = (cut - cuts[i - 1]) / DAY_MS;
    const point = {
      fecha: new Date(cut).toISOString(),
      peso_promedio_kg: mean,
      gmd_kg: i > 0 ? (mean - previousMean) / elapsedDays : null,
      corrales_con_datos: cohorts.length,
    };
    previousMean = mean;
    return point;
  });
}
