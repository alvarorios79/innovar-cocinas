/**
 * Precio de una cocina integral a partir de un levantamiento del medidor, para el servidor MCP.
 *
 * Sigue el MISMO camino de cobro que `calculateKitchenTotal` de `client/src/pages/Quotations.tsx` para cocinas completas
 * (inferiores + superiores por ml, módulos altos que descuentan metros, mesón, isla, barra, LED, transporte), usando los
 * precios del Motor (tabla pricingConfig) y las reglas compartidas de `shared/mesonPrecios.ts`.
 * NO cubre: pintado alto brillo, puertas de aluminio, desmonte ni módulos del plano 3D (eso se ajusta en el CRM).
 * ⚠️ Es una TERCERA copia de la lógica del cálculo de cocina: si cambia el cobro en `Quotations.tsx`, revisar aquí.
 */
import { cocinaDeLevantamiento, FONDO_INFERIOR_CM } from "../shared/cocinaParedes";
import { ventanasDeLevantamiento } from "../shared/kitchenModulePlan";
import { applyMesonPrices, piedraMesonPrincipal, piedraIsla, piedraBarra, hierrosBarra } from "../shared/mesonPrecios";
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
  const deducciones = (mo.nevecon ? 1.0 : 0) + (mo.nevera ? 0.75 : 0) + (mo.alacena_entrepanos ? 0.5 : 0) + (mo.alacena_herraje ? 0.5 : 0) + (mo.torre_hornos ? 0.7 : 0);
  const mlCode = ML_CODE[op.gama];
  const ml = getPrice(mlCode);
  const desglose: Array<{ label: string; amount: number }> = [];
  const suma = (label: string, amount: number) => { if (Math.round(amount) !== 0) desglose.push({ label, amount: Math.round(amount) }); return amount; };

  const inf = Math.max(0, coc.lowerMeters - deducciones);
  const sup = Math.max(0, coc.upperMeters - deducciones);   // upperPlena: los módulos altos también se restan de los superiores
  let total = 0;
  total += suma(`Muebles inferiores ${inf.toFixed(2)} m y superiores ${sup.toFixed(2)} m (${op.gama})`, (inf + sup) * ml);

  const modulos = (mo.nevecon ? getPrice("NICHO_NEVECON") : 0) + (mo.nevera ? getPrice("NICHO_NEVERA") : 0) + (mo.alacena_entrepanos ? getPrice("ALACENA_ENTREPANOS") : 0)
    + (mo.alacena_herraje ? getPrice("ALACENA_HERRAJE") : 0) + (mo.torre_hornos ? getPrice("TORRE_HORNOS") : 0);
  total += suma("Módulos especiales", modulos);

  const countertop = { type: op.piedra_meson || "", depthSurcharge: "none" } as any;
  if (op.piedra_meson) {
    const metrosMeson = Math.max(0, inf - (coc.descMesonM || 0));   // el descuento de esquinas L/U es solo del mesón
    total += suma(`Mesón ${op.piedra_meson} ${metrosMeson.toFixed(2)} m`, piedraMesonPrincipal(countertop, metrosMeson));
  }

  const island: any = { enabled: false, meters: 0, countertopType: "", hasLaterals: false, incluyeLateralesIsla: false, incluyeRegrueso: false, incluyeSalpicaderoAlto: false, incluyeLavaplatos: false, incluyeLedIsla: false, ledMLIsla: 0, modulosDescriptivos: {} };
  if (coc.isla) {
    const p = coc.isla.profundoCm;
    Object.assign(island, { enabled: true, meters: coc.isla.anchoCm / 100, countertopType: op.piedra_isla || "", ...(p > 0 ? { depthSurcharge: p <= 62 ? "none" : p <= 90 ? "30percent" : p <= 100 ? "40percent" : "double" } : {}) });
    total += suma(`Isla ${island.meters.toFixed(2)} m (madera)`, island.meters * getPrice("PIEZA_ISLA_MADERA_ML"));
    if (op.piedra_isla) total += suma(`Isla: piedra ${op.piedra_isla}`, piedraIsla(island));
  }
  const bar: any = { enabled: false, meters: 0, countertopType: "", hasLateral: false, barraAlturaLateral: 90, incluyePedestal: false, cantPedestales: 1, incluyeHerraje: true, reglaV2: true, esImportado: false };
  if (coc.barra) {
    Object.assign(bar, { enabled: true, meters: coc.barra.anchoCm / 100, countertopType: op.piedra_barra || "", ...(coc.barra.altoCm > 0 ? { barraAlturaLateral: coc.barra.altoCm } : {}) });
    total += suma(`Barra ${bar.meters.toFixed(2)} m`, bar.meters * getPrice("BARRA_ML") + hierrosBarra(bar));
    if (op.piedra_barra) total += suma(`Barra: piedra ${op.piedra_barra}`, piedraBarra(bar));
  }
  const led = Math.max(0, Number(op.led_metros) || 0);
  if (led > 0) total += suma(`Luz LED ${led} m`, led * getPrice("LED_ML"));
  if (op.desmonte) total += suma("Desmonte de cocina existente", getPrice("DESMONTE_COCINA"));
  const transporte = op.incluir_transporte ? (getPrice("TRANSPORTE_IMPREVISTOS") || 600000) : 0;
  if (transporte) total += suma("Transporte e imprevistos", transporte);

  const igual = Math.abs(coc.lowerMeters - coc.upperMeters) < 0.005;
  const kitchenConfig: any = {
    shape: op.gama, mlPriceCode: mlCode, layout: coc.layout || undefined,
    independentMeters: !igual, lowerMeters: coc.lowerMeters, upperMeters: coc.upperMeters, upperPlena: true,
    cornerDiscountMeters: coc.descMesonM || 0,
    totalMeters: igual ? coc.lowerMeters : coc.lowerMeters + coc.upperMeters,
    includeUpperModule: false, upperModuleMeters: 0,
    specialModules: { nichoNevecon: !!mo.nevecon, nichoNevera: !!mo.nevera, alacenaEntrepanos: !!mo.alacena_entrepanos, alacenaHerraje: !!mo.alacena_herraje, torreHornos: !!mo.torre_hornos },
    countertop, island, bar, ledLighting: led,
    dismantle: !!op.desmonte,
    modulePlan: {
      enabled: true, paintAll: false,
      tramos: (() => { const vent = ventanasDeLevantamiento(coc.aberturas, coc.paredesM.length); return coc.paredesM.map((p, i) => ({ name: `Pared ${p.nombre}`, length: Math.max(p.inf, p.sup) || p.ancho, upper: vent[i], lower: [] })); })(),
    },
    paintedDoors: { enabled: false, upperQty: 0, lowerQty: 0, pantryQty: 0, drawerQty: 0, spiceQty: 0, golaQty: 0 },
    specialFinishes: { enabled: false, aluminumGlassDoors: [], ledLighting: { enabled: false, meters: 0 } },
    fromLevantamiento: {
      forma: coc.layout, paredes: coc.paredesM, aproximado: coc.aproximado, isla: coc.isla, barra: coc.barra, aberturas: coc.aberturas,
      medidas: Object.fromEntries(Object.entries(medidas).filter(([k]) => k === "_tipo_cocina" || k.startsWith("_cocina_"))),
    },
    desglose,
  };
  const total0 = Math.round(total);
  // El desglose solo se guarda si suma exactamente el total (como hace el CRM)
  if (Math.abs(desglose.reduce((a, d) => a + d.amount, 0) - total0) > 1) delete kitchenConfig.desglose;
  return {
    total: total0, desglose, kitchenConfig, includesFixedCosts: !!transporte, fixedCostsAmount: transporte || 600000,
    descripcion: buildKitchenQuoteDescription(kitchenConfig),
    resumen: { forma: coc.layout, inferioresM: coc.lowerMeters, superioresM: coc.upperMeters, descuentoMesonEsquinasM: coc.descMesonM, aproximado: coc.aproximado, precioMl: ml, gama: op.gama },
  };
}
