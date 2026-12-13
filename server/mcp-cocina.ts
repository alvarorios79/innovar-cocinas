/**
 * Arma una cocina integral a partir de un levantamiento del medidor, para el servidor MCP.
 * El PRECIO no se calcula aquí: se usa `calcularCocina` de `shared/motorCotizacion.ts`, la MISMA función que usa la pantalla
 * Cotizaciones (así los totales salen iguales). Aquí solo se traducen las medidas y las opciones a un `kitchenConfig`.
 */
import { cocinaDeLevantamiento } from "../shared/cocinaParedes";
import { applyMesonPrices } from "../shared/mesonPrecios";
import { calcularCocina } from "../shared/motorCotizacion";
import { normalizePlan, addModuleToPlan, rowUsed, tidyPlan, ventanasDeLevantamiento } from "../shared/kitchenModulePlan";
import { applyCocinaBase } from "../shared/piezasCocinaPrecios";
import { buildKitchenQuoteDescription } from "./kitchen-description";

export type Gama = "estandar" | "premium" | "deluxe";
export type PiedraTipo = "granito" | "cuarzo" | "sinterizado";

export interface OpcionesCocina {
  gama: Gama;
  piedra_meson?: PiedraTipo;      // si no se da, la cocina se cotiza SIN mesón (el cliente ya lo tiene o va aparte)
  piedra_isla?: PiedraTipo;
  piedra_barra?: PiedraTipo;
  led_metros?: number;
  modulos_altos?: { nevecon?: boolean; nevera?: boolean; alacena_entrepanos?: boolean; alacena_herraje?: boolean; torre_hornos?: boolean };
  incluir_transporte?: boolean;   // $600.000 por defecto (TRANSPORTE_IMPREVISTOS del Motor)
  desmonte?: boolean;
  alto_brillo?: boolean;                 // pintura poliuretano alto brillo en TODAS las puertas y tapas (distribución estimada automática)
  puertas_aluminio?: Array<{ alto_m: number; ancho_m: number; cantidad?: number }>;   // puertas de aluminio con vidrio ahumado
  led_alacenas_metros?: number;          // LED dentro de alacenas (acabados especiales)
}

const ML_CODE: Record<Gama, string> = { estandar: "COCINA_ML_ESTANDAR", premium: "COCINA_ML_PREMIUM", deluxe: "COCINA_ML_DELUXE" };

export async function cargarPrecios(): Promise<(code: string) => number> {
  const db = await import("./db");
  const rows = await db.getAllPricingConfig();
  const mapa = new Map<string, number>(rows.map((r: any) => [r.code, Number(r.value)]));
  const get = (code: string) => mapa.get(code) ?? 0;
  applyMesonPrices((c) => mapa.get(c));   // las reglas compartidas leen del Motor
  applyCocinaBase((c) => mapa.get(c));
  return get;
}

export async function estimarCocina(medidas: Record<string, any>, op: OpcionesCocina) {
  const coc = cocinaDeLevantamiento(medidas);
  if (!coc) throw new Error("Este levantamiento no tiene medidas de cocina (ni paredes ni ancho).");
  const getPrice = await cargarPrecios();
  const faltan = ["COCINA_ML_ESTANDAR", "COCINA_ML_PREMIUM", "COCINA_ML_DELUXE", "LED_ML"].filter((c) => !getPrice(c));
  if (faltan.length) throw new Error(`Faltan precios en el Motor de cotización: ${faltan.join(", ")}. No se calculó nada.`);

  const mo = op.modulos_altos || {};
  const igual = Math.abs(coc.lowerMeters - coc.upperMeters) < 0.005;
  const island: any = { enabled: false, meters: 0, countertopType: "", hasLaterals: false, incluyeLateralesIsla: false, incluyeRegrueso: false, incluyeSalpicaderoAlto: false, incluyeLavaplatos: false, incluyeLedIsla: false, ledMLIsla: 0, modulosDescriptivos: {} };
  if (coc.isla) {
    const p = coc.isla.profundoCm;
    Object.assign(island, { enabled: true, meters: coc.isla.anchoCm / 100, countertopType: op.piedra_isla || "", ...(p > 0 ? { depthSurcharge: p <= 62 ? "none" : p <= 90 ? "30percent" : p <= 100 ? "40percent" : "double" } : {}) });
  }
  const bar: any = { enabled: false, meters: 0, countertopType: "", hasLateral: false, barraAlturaLateral: 90, incluyePedestal: false, cantPedestales: 1, incluyeHerraje: true, reglaV2: true, esImportado: false };
  if (coc.barra) Object.assign(bar, { enabled: true, meters: coc.barra.anchoCm / 100, countertopType: op.piedra_barra || "", ...(coc.barra.altoCm > 0 ? { barraAlturaLateral: coc.barra.altoCm } : {}) });

  const aluminio = (op.puertas_aluminio || []).map((d, i) => ({ id: `al${i}`, height: d.alto_m, width: d.ancho_m, squareMeters: d.alto_m * d.ancho_m, extraHinges: 0, qty: d.cantidad ?? 1 }));
  const ledAlac = Math.max(0, Number(op.led_alacenas_metros) || 0);
  const kitchenConfig: any = {
    shape: op.gama, mlPriceCode: ML_CODE[op.gama], layout: coc.layout || undefined,
    independentMeters: !igual, lowerMeters: coc.lowerMeters, upperMeters: coc.upperMeters, upperPlena: true,
    cornerDiscountMeters: coc.descMesonM || 0,
    totalMeters: igual ? coc.lowerMeters : coc.lowerMeters + coc.upperMeters,
    includeUpperModule: false, upperModuleMeters: 0,
    specialModules: { nichoNevecon: !!mo.nevecon, nichoNevera: !!mo.nevera, alacenaEntrepanos: !!mo.alacena_entrepanos, alacenaHerraje: !!mo.alacena_herraje, torreHornos: !!mo.torre_hornos },
    countertop: { type: op.piedra_meson || "", depthSurcharge: "none" }, island, bar, ledLighting: Math.max(0, Number(op.led_metros) || 0),
    dismantle: !!op.desmonte,
    paintedDoors: { enabled: false, upperQty: 0, lowerQty: 0, pantryQty: 0, drawerQty: 0, spiceQty: 0, golaQty: 0 },
    specialFinishes: { enabled: aluminio.length > 0 || ledAlac > 0, aluminumGlassDoors: aluminio, ledLighting: { enabled: ledAlac > 0, meters: ledAlac } },
    fromLevantamiento: {
      forma: coc.layout, paredes: coc.paredesM, aproximado: coc.aproximado, isla: coc.isla, barra: coc.barra, aberturas: coc.aberturas,
      medidas: Object.fromEntries(Object.entries(medidas).filter(([k]) => k === "_tipo_cocina" || k.startsWith("_cocina_"))),
    },
  };

  // Plano de módulos: paredes con su largo y las ventanas del levantamiento. Con alto brillo se distribuyen módulos inferiores
  // estándar en cada pared (estimación: el diseñador define la distribución final) y se pinta todo.
  const ventanas = ventanasDeLevantamiento(coc.aberturas, coc.paredesM.length);
  const plan: any = normalizePlan({ enabled: true, paintAll: !!op.alto_brillo, tramos: [], extras: {} }, kitchenConfig);
  const paredes = plan.tramos.filter((t: any) => !t.isIsland);
  paredes.forEach((t: any, i: number) => {
    const p = coc.paredesM[i];
    if (p) { t.length = Math.max(p.inf, p.sup) || p.ancho; t.upper = ventanas[i] || []; }
  });
  kitchenConfig.modulePlan = plan;
  if (op.alto_brillo) {
    plan.tramos.forEach((t: any, ti: number) => {
      if (t.isIsland) return;
      for (let n = 0; n < 30 && t.length - rowUsed(plan, ti, "lower", kitchenConfig) >= 0.5; n++) {
        if (!addModuleToPlan(plan, ti, "lower", "moduloAlmacInf", kitchenConfig)) break;
      }
    });
    // Superiores: se rellena cada pared con módulos de almacenamiento superior (lo que dejan libre las ventanas queda sin mueble)
    plan.tramos.forEach((t: any, ti: number) => {
      if (t.isIsland) return;
      for (let n = 0; n < 30 && t.length - rowUsed(plan, ti, "upper", kitchenConfig) >= 0.5; n++) {
        if (!addModuleToPlan(plan, ti, "upper", "moduloAlmacSup", kitchenConfig)) break;
      }
    });
    tidyPlan(plan, kitchenConfig);
  }

  const transporte = op.incluir_transporte ? (getPrice("TRANSPORTE_IMPREVISTOS") || 600000) : 0;
  const item: any = { kitchenConfig, includesFixedCosts: !!transporte, fixedCostsAmount: transporte || 600000 };
  const calc = calcularCocina(item, getPrice);   // ← MISMO cálculo que la pantalla Cotizaciones
  kitchenConfig.desglose = calc.desglose;
  return {
    total: Math.round(calc.total), desglose: calc.desglose, kitchenConfig, includesFixedCosts: !!transporte, fixedCostsAmount: item.fixedCostsAmount,
    descripcion: buildKitchenQuoteDescription(kitchenConfig),
    resumen: { forma: coc.layout, inferioresM: coc.lowerMeters, superioresM: coc.upperMeters, descuentoMesonEsquinasM: coc.descMesonM, aproximado: coc.aproximado, precioMl: getPrice(ML_CODE[op.gama]), gama: op.gama, alto_brillo: !!op.alto_brillo ? "distribución estimada de módulos inferiores estándar; la final la define el diseñador" : undefined },
  };
}
