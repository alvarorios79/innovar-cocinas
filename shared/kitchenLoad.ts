// Al ABRIR una cotización para editarla, la cocina se reconstruye con valores por defecto para lo que falte. Estas funciones conservan TODO lo que la
// cotización ya traía (profundidad/recargo de fondo, laterales, regrueso, lavaplatos, piedra importada, etc.) y solo rellenan lo que no estaba.
// Antes se copiaban a mano unos pocos campos y el resto se perdía al editar: el mesón de la isla perdía el recargo por fondo y los laterales, y la
// cotización dejaba de cobrar ese material.

type Obj = Record<string, any>;
const o = (raw: unknown): Obj => (raw && typeof raw === "object" ? (raw as Obj) : {});

export function cargarMesonPrincipal(raw: unknown): Obj {
  const r = o(raw);
  return { ...r, type: r.type ?? "", meters: r.meters ?? 0, depthSurcharge: r.depthSurcharge ?? "none", sinMeson: r.sinMeson ?? false };
}

export function cargarIsla(raw: unknown): Obj {
  const r = o(raw);
  return {
    ...r,
    enabled: r.enabled ?? false,
    meters: r.meters ?? 0,
    countertopType: r.countertopType ?? "",
    hasLaterals: r.hasLaterals ?? false,
    incluyeLateralesIsla: r.incluyeLateralesIsla ?? r.hasLaterals ?? false,
    incluyeRegrueso: r.incluyeRegrueso ?? r.hasLaterals ?? false,
    incluyeSalpicaderoAlto: r.incluyeSalpicaderoAlto ?? false,
    incluyeSalpicaderoBajo: r.incluyeSalpicaderoBajo ?? false,
    incluyeLavaplatos: r.incluyeLavaplatos ?? false,
    incluyeLedIsla: r.incluyeLedIsla ?? false,
    ledMLIsla: r.ledMLIsla ?? 0,
    modulosDescriptivos: r.modulosDescriptivos ?? {},
  };
}

export function cargarBarra(raw: unknown): Obj {
  const r = o(raw);
  return {
    ...r,
    enabled: r.enabled ?? false,
    meters: r.meters ?? 0,
    countertopType: r.countertopType ?? "",
    hasLateral: r.hasLateral ?? false,
    barraAlturaLateral: r.barraAlturaLateral ?? 90,
    incluyeSalpicaderoBajo: r.incluyeSalpicaderoBajo ?? false,
    incluyePedestal: r.incluyePedestal ?? false,
    cantPedestales: r.cantPedestales ?? 1,
    incluyeHerraje: r.incluyeHerraje ?? false,
    esImportado: r.esImportado ?? false,
  };
}
