/**
 * MOTOR DE COTIZACIÓN — UNA SOLA FUENTE del cálculo de precios (sin React).
 *
 * Lo usan la pantalla Cotizaciones (client/src/pages/Quotations.tsx y los configuradores) y el servidor MCP (server/mcp-*.ts),
 * así los precios salen IGUALES en el CRM y en el conector. Si cambia una regla de cobro, se cambia SOLO aquí.
 * `getPrice(code)` devuelve el precio del Motor (tabla pricingConfig; en el cliente, con respaldo DEFAULT_PRICES).
 */
import { computePlan, EXTRA_PAINT } from "./kitchenModulePlan";
import { mesonMetrosPorPared } from "./cocinaParedes";
import { piedraMesonPrincipal, piedraIsla, piedraBarra, hierrosBarra } from "./mesonPrecios";
import { lineasExtras, totalExtras } from "./closetExtras";
import { precioMuebleBano, precioMesonBano, precioExcavadoBano, ANCHO_MIN_DOS_POCETAS, POCETA_EXTRA_RESPALDO, POCETA_RESPALDO, MUEBLE_FIJO_RESPALDO, MUEBLE_ML_RESPALDO } from "./banoPrecios";

export type GetPrice = (code: string) => number;

// ── Cocina integral ─────────────────────────────────────────────────────────

// Cantidades de pintura alto brillo para cobrar: con el plano de módulos activo salen del plano; si no, de lo que se escribió
export function planPaintedQtys(config: any): any {
  if (config?.modulePlan?.enabled) {
    const res = computePlan(config.modulePlan, config);
    const pr = res.priced;
    return { upperQty: pr.up, lowerQty: pr.lo, pantryQty: pr.al, drawerQty: pr.ca, spiceQty: pr.es, golaQty: pr.go, lateralQty: pr.lat, extra: res.extraPaint };
  }
  return config?.paintedDoors || {};
}

// Con el plano activo el cobro de pintura alto brillo se enciende solo si hay piezas pintadas en el plano (sin casilla aparte)
export function syncPlanPaint(config: any) {
  if (!config?.modulePlan?.enabled) return;
  // Planos antiguos sin ajuste de pintura: si el cobro estaba apagado, nada va pintado; si estaba encendido, todo (como antes)
  if (config.modulePlan.paintAll === undefined) config.modulePlan.paintAll = config.paintedDoors?.enabled === true;
  const q = planPaintedQtys(config);
  const n = (q.upperQty || 0) + (q.lowerQty || 0) + (q.pantryQty || 0) + (q.drawerQty || 0) + (q.spiceQty || 0) + (q.golaQty || 0) + (q.lateralQty || 0) + EXTRA_PAINT.reduce((a, e) => a + ((q.extra && q.extra[e.key]) || 0), 0);
  config.paintedDoors = { upperQty: 0, lowerQty: 0, pantryQty: 0, drawerQty: 0, spiceQty: 0, golaQty: 0, ...(config.paintedDoors || {}), ...q, enabled: n > 0 };
}

// Metros de piedra de cada pared (para cobrar el mesón ancho y el salpicadero por pared). Salen del plano de módulos (largo de cada pared) menos las esquinas.
export function mesonMetrosPorParedDe(config: any): Record<string, number> | undefined {
  if (!config?.countertop?.porPared) return undefined;
  const largos = (config.modulePlan?.tramos || []).filter((t: any) => !t.isIsland).map((t: any) => Number(t.length) || 0);
  if (!largos.length) return undefined;
  const d = Number(config.cornerDiscountMeters);
  return mesonMetrosPorPared(config.layout, largos, Number.isFinite(d) ? d : undefined);
}

// Solo superiores / solo inferiores: precio por ml de la categoría elegida + recargo de pieza suelta (Motor: RECARGO_PIEZA_SUELTA, 15 %)
export function mlSueltoDe(config: any, getPrice: GetPrice): number {
  const code = ['COCINA_ML_PREMIUM', 'COCINA_ML_DELUXE'].includes(config.mlPriceCode) ? config.mlPriceCode : 'COCINA_ML_ESTANDAR';
  return getPrice(code) * (1 + getPrice('RECARGO_PIEZA_SUELTA') / 100);
}

/**
 * Total de un ítem de cocina (cualquier forma: completa, frente, solo superiores/inferiores, puertas y tapas, solo acabados),
 * con su desglose. `sync` = enciende el cobro de pintura según el plano (modifica config.paintedDoors, como siempre).
 */
export function calcularCocina(item: any, getPrice: GetPrice, sync = true): { total: number; desglose: Array<{ label: string; amount: number }> } {
  const config: any = item.kitchenConfig;
  if (sync) syncPlanPaint(config);
  const mlSuelto = (c: any) => mlSueltoDe(c, getPrice);
  let total = 0;
  let _last = 0;
  const bd: Array<{ label: string; amount: number }> = [];
  const mark = (label: string) => { const a = total - _last; if (a !== 0) bd.push({ label, amount: a }); _last = total; };

  // 1. Calcular metraje resultante después de descontar muebles especiales
  // Solo aplica para cocinas completas (no para frente_pll, solo_superiores, solo_inferiores)
  let deductions = 0;
  const isSpecialShape = ['frente_pll', 'solo_superiores', 'solo_inferiores', 'puertas_tapas', 'solo_acabados'].includes(config.shape);
  
  if (!isSpecialShape) {
    if (config.specialModules?.nichoNevecon) deductions += 1.0; // 100cm
    if (config.specialModules?.nichoNevera) deductions += 0.75; // 75cm
    if (config.specialModules?.alacenaEntrepanos) deductions += 0.5; // 50cm
    if (config.specialModules?.alacenaHerraje) deductions += 0.5; // 50cm
    if (config.specialModules?.torreHornos) deductions += 0.7; // 70cm
  }

  const resultingMeters = Math.max(0, config.totalMeters - deductions);
  
  // 2. Muebles lineales según la forma (precios dinámicos)
  if (config.shape === 'frente_pll') {
    // Frente PLL
    total += config.totalMeters * getPrice('COCINA_ML_FRENTE_PLL');
    // Módulo superior opcional
    if (config.includeUpperModule && config.upperModuleMeters) {
      total += config.upperModuleMeters * getPrice('MUEBLE_SUPERIOR_ML');
    }
  } else if (config.shape === 'solo_superiores') {
    // Solo muebles superiores
    total += config.totalMeters * mlSuelto(config);
  } else if (config.shape === 'solo_inferiores') {
    // Solo muebles inferiores
    total += config.totalMeters * mlSuelto(config);
  } else if (config.shape === 'puertas_tapas') {
    // Puertas y Tapas (solo cambio) - precios dinámicos
    const dc = (config.doorsAndCovers || {}) as any;
    total += (dc.upperDoors70 || 0) * getPrice('PUERTA_SUP_70');
    total += (dc.upperDoors90 || 0) * getPrice('PUERTA_SUP_90');
    total += (dc.upperDoors100 || 0) * getPrice('PUERTA_SUP_100');
    total += (dc.lowerDoors || 0) * getPrice('PUERTA_INF');
    total += (dc.pantryDoors || 0) * getPrice('PUERTA_ALACENA');
    total += (dc.drawerCovers || 0) * getPrice('TAPA_CAJON');
    total += (dc.smallCovers || 0) * getPrice('TAPA_PEQUENA');
  } else {
    // Cocinas completas: inferior y superior cobrados por separado al mismo precio/ml
    // Precio/ml: usa mlPriceCode guardado (si existe).
    // Fallback: soporta valores nuevos (premium/deluxe) y legacy (U/lineal).
    // El layout físico (L/U/lineal como forma) NO afecta el precio — solo el tipo lo hace.
    const mlPriceCode = config.mlPriceCode || (
      (config.shape === 'premium' || config.shape === 'U')      ? 'COCINA_ML_PREMIUM' :
      (config.shape === 'deluxe'  || config.shape === 'lineal') ? 'COCINA_ML_DELUXE'  :
                                                                  'COCINA_ML_ESTANDAR'
    );
    const mlPrice = getPrice(mlPriceCode);
    if (config.independentMeters && (config.lowerMeters !== undefined || config.upperMeters !== undefined)) {
      // Modo medidas independientes: inferiores y superiores con ML distintos
      const lowerR = Math.max(0, (config.lowerMeters || 0) - deductions);
      const upperR = Math.max(0, (config.upperMeters || 0) - ((config as any).upperPlena ? deductions : 0)); // upperPlena = viene del levantamiento (ancho completo): los módulos altos también se restan
      if (config.includeLower !== false) total += lowerR * mlPrice;
      if (config.includeUpper !== false) total += upperR * mlPrice;
    } else {
      if (config.includeLower !== false) total += resultingMeters * mlPrice; // mueble inferior
      if (config.includeUpper !== false) total += resultingMeters * mlPrice; // mueble superior
    }
  }

  mark("Muebles inferiores y superiores");
  // 3. Muebles especiales (para cocinas completas y puertas_tapas) - precios dinámicos
  if (!isSpecialShape || config.shape === 'puertas_tapas') {
    if (config.specialModules?.nichoNevecon) total += getPrice('NICHO_NEVECON');
    if (config.specialModules?.nichoNevera) total += getPrice('NICHO_NEVERA');
    if (config.specialModules?.alacenaEntrepanos) total += getPrice('ALACENA_ENTREPANOS');
    if (config.specialModules?.alacenaHerraje) total += getPrice('ALACENA_HERRAJE');
    if (config.specialModules?.torreHornos) total += getPrice('TORRE_HORNOS');
  }

  mark("Módulos especiales");
  // 4. Mesón principal (usa metraje resultante automáticamente) - precios dinámicos
  // No aplica para solo_superiores ni puertas_tapas
  if (config.shape !== 'solo_superiores' && config.shape !== 'puertas_tapas' && config.countertop.type) {
    // Metraje resultante automáticamente (o totalMeters para formas especiales)
    const metersForCountertop = Math.max(0, (isSpecialShape ? config.totalMeters
    : (config.independentMeters && config.lowerMeters !== undefined)
      ? Math.max(0, (config.lowerMeters || 0) - deductions)
      : resultingMeters) - (isSpecialShape ? 0 : Math.max(0, Number((config as any).cornerDiscountMeters) || 0))); // descuento de esquinas L/U: solo el mesón (la madera se cobra plena)
    // Piedra, fondo, laterales, regrueso, lavaplatos y salpicadero: reglas únicas en shared/mesonPrecios.ts
    total += piedraMesonPrincipal(config.countertop, metersForCountertop, mesonMetrosPorParedDe(config));
  }

  mark("Mesón principal (incluye salpicadero alto y laterales)");
  // 5. Isla (para cocinas completas y puertas_tapas) - precios dinámicos
  if ((!isSpecialShape || config.shape === 'puertas_tapas') && config.island.enabled && config.island.meters > 0) {
    // Muebles de isla: la isla siempre lleva cajoneras (más trabajo e insumos), por eso la madera va a un precio propio (Motor: PIEZA_ISLA_MADERA_ML) y no al de la categoría
    total += config.island.meters * getPrice('PIEZA_ISLA_MADERA_ML');
    
    // LED de isla
    if (config.island.incluyeLedIsla && config.island.ledMLIsla && config.island.ledMLIsla > 0) {
      total += config.island.ledMLIsla * getPrice('LED_ML');
    }

    // Piedra de la isla: mesón, laterales (0/1/2), regrueso, salpicadero y lavaplatos (shared/mesonPrecios.ts)
    total += piedraIsla(config.island);
  }

  mark("Isla");
  // 6. Barra (para cocinas completas y puertas_tapas) - precios dinámicos
  if ((!isSpecialShape || config.shape === 'puertas_tapas') && config.bar.enabled && config.bar.meters > 0) {
    // Muebles de barra
    total += config.bar.meters * getPrice('BARRA_ML');
    
    // Hierros de la barra (pedestales por unidad + herraje proporcional al largo) y piedra angosta (shared/mesonPrecios.ts)
    total += hierrosBarra(config.bar);
    total += piedraBarra(config.bar);
  }

  mark("Barra");
  // 7. Luz LED (no aplica para solo_inferiores ni puertas_tapas) - precio dinámico
  if (config.shape !== 'solo_inferiores' && config.shape !== 'puertas_tapas' && config.ledLighting > 0) {
    total += config.ledLighting * getPrice('LED_ML');
  }

  mark("Luz LED");
  // 8. Pintado Puertas Alto Brillo - precios dinámicos
  if (config.paintedDoors?.enabled) {
    const pdq: any = planPaintedQtys(config);
    total += (pdq.upperQty || 0) * getPrice('PINTADO_SUP');
    total += (pdq.lowerQty || 0) * getPrice('PINTADO_INF');
    total += (pdq.pantryQty || 0) * getPrice('PINTADO_ALACENA');
    total += (pdq.drawerQty || 0) * getPrice('PINTADO_CAJON');
    total += (pdq.spiceQty || 0) * getPrice('PINTADO_ESPECIERO');
    total += (pdq.golaQty || 0) * getPrice('PINTADO_GOLA');
    total += (pdq.lateralQty || 0) * getPrice('PINTADO_LATERAL');
    for (const e of EXTRA_PAINT) total += ((pdq.extra && pdq.extra[e.key]) || 0) * getPrice(e.code);
  }

  mark("Pintado alto brillo");
  // 9. Acabados Especiales - Puertas Aluminio + Vidrio y LED Alacenas
  if (config.specialFinishes?.enabled) {
    // Puertas de aluminio + vidrio ahumado (precio desde configuración)
    if (config.specialFinishes.aluminumGlassDoors && config.specialFinishes.aluminumGlassDoors.length > 0) {
      config.specialFinishes.aluminumGlassDoors.forEach((door: any) => {
        const sqm = door.height * door.width;
        // Bisagras adicionales: >0.8m = 1 par, >1.4m = 2 pares
        const extraHinges = door.height > 1.4 ? 2 : (door.height > 0.8 ? 1 : 0);
        total += sqm * ((door as any).qty || 1) * getPrice('ACABADO_ALUMINIO_VIDRIO_M2');
        total += extraHinges * ((door as any).qty || 1) * getPrice('ACABADO_BISAGRA_PAR');
      });
    }
    // LED para alacenas (precio desde configuración)
    if (config.specialFinishes.ledLighting?.enabled && config.specialFinishes.ledLighting.meters > 0) {
      total += config.specialFinishes.ledLighting.meters * getPrice('LED_ML');
    }
  }

  mark("Acabados especiales");
  // Desmonte de cocina existente - OPCIONAL (checkbox)
  if ((config as any).dismantle) {
    total += getPrice('DESMONTE_COCINA');
  }
  mark("Desmonte de cocina");
  // 10. Transporte e imprevistos - OPCIONAL (se maneja con checkbox)
  // Solo incluir si el checkbox está marcado
  if (item.includesFixedCosts) {
    total += (item.fixedCostsAmount ?? 600000);
  }

  mark("Transporte e imprevistos");
  return { total, desglose: bd };
}

// ── Closet ──────────────────────────────────────────────────────────────────
// Los precios por m² salen del Motor (CLOSET_*_M2); el valor de aquí es solo el respaldo.
export const CLOSET_CODES: Record<string, string> = { estandar: "CLOSET_ESTANDAR_M2", premium: "CLOSET_PREMIUM_M2", deluxe: "CLOSET_DELUXE_M2", especial: "CLOSET_ESPECIAL_M2" };
export const CLOSET_RESPALDO: Record<string, number> = { estandar: 750000, premium: 900000, deluxe: 1100000, especial: 700000 };

export function calcularCloset(
  p: { type: string; width: number; height: number; doorType: string; includeDismantle?: boolean; incluyeLed?: boolean; ledMetros?: number; extrasCant?: Record<string, number> },
  getPrice: GetPrice,
) {
  const squareMeters = (Number(p.width) || 0) * (Number(p.height) || 0);
  const base = CLOSET_RESPALDO[p.type] ?? CLOSET_RESPALDO.estandar;
  const pricePerSquareMeter = getPrice(CLOSET_CODES[p.type] || CLOSET_CODES.estandar) || base;
  const dismantlePrice = p.includeDismantle ? getPrice("DESMONTE_CLOSET") : 0;
  const ledPrice = p.incluyeLed ? getPrice("LED_ML") : 0;
  const ledTotal = p.incluyeLed ? (Number(p.ledMetros) || 0) * ledPrice : 0;
  // Adicionales (lo que pasa del conjunto incluido en cada pared): no aplican al concepto abierto (vestier), que se arma módulo por módulo
  const extras = p.doorType === "abierto" ? [] : lineasExtras(p.extrasCant, getPrice);
  const extrasTotal = totalExtras(extras);
  const subtotal = squareMeters * pricePerSquareMeter + dismantlePrice + ledTotal + extrasTotal;
  return { squareMeters, pricePerSquareMeter, subtotal, dismantlePrice, ledPrice, extras, extrasTotal };
}

// ── Puertas ─────────────────────────────────────────────────────────────────
export const PUERTA_ALTA_RECARGO = 350000; // puertas de más de 2,40 m de alto
export function precioPuerta(type: "batiente" | "corrediza", range: "50-85" | "85-110", getPrice: GetPrice): number {
  const codeMap = {
    batiente:  { "50-85": "PUERTA_BATIENTE_50_85",   "85-110": "PUERTA_BATIENTE_85_110"  },
    corrediza: { "50-85": "PUERTA_CORREDIZA_50_85",  "85-110": "PUERTA_CORREDIZA_85_110" },
  };
  return getPrice(codeMap[type][range]);
}
/** Precio de una puerta (con su ancho, alto y cantidad): rango por ancho (cm) y recargo si pasa de 2,40 m. */
export function calcularPuerta(d: { type: "batiente" | "corrediza"; width: number; height: number; quantity: number; precioManual?: number }, getPrice: GetPrice) {
  const widthRange: "50-85" | "85-110" = d.width <= 85 ? "50-85" : "85-110";
  // Precio acordado con el cliente (distinto al del Motor): reemplaza el precio de la puerta COMPLETA (ya con recargo por altura, si lo tenía)
  if (Number(d.precioManual) > 0) return { widthRange, pricePerUnit: Number(d.precioManual), tallDoorSurcharge: 0, lineTotal: Number(d.precioManual) * d.quantity };
  const pricePerUnit = precioPuerta(d.type, widthRange, getPrice);
  const tallDoorSurcharge = d.height > 2.40 ? PUERTA_ALTA_RECARGO : 0;
  return { widthRange, pricePerUnit, tallDoorSurcharge, lineTotal: (pricePerUnit + tallDoorSurcharge) * d.quantity };
}

// ── Centro de TV ────────────────────────────────────────────────────────────
// Versión 2 (nov 2026): por casillas, con precios del Motor
export function hingesFor(h: number): number { return h > 1.4 ? 2 : h > 0.8 ? 1 : 0; }
export function calcularTVv2(
  p: { width: number; alistonadoSides: number; floatingShelves: number; doors: number; drawerFronts: number; hasPainting: boolean;
       glassList: Array<{ height: number; width: number }>; hasLedLights: boolean; ledMeters: number; includeTvBracket: boolean; includeTransport: boolean; transportCost: number },
  getPrice: GetPrice,
) {
  const base160 = getPrice("TV2_BASE");
  const per20 = getPrice("TV2_PER_20CM");
  const priceForWidth = (w: number) => base160 + Math.round(((w - 1.6) * 100) / 20) * per20;
  const glassM2Price = getPrice("ACABADO_ALUMINIO_VIDRIO_M2");
  const hingePairPrice = getPrice("ACABADO_BISAGRA_PAR");
  const aluminumGlassPrice = p.glassList.reduce((a, d) => a + d.height * d.width * glassM2Price + hingesFor(d.height) * hingePairPrice, 0);
  const basePrice = priceForWidth(p.width);
  const alistonadoPrice = p.alistonadoSides * getPrice("TV2_ALISTONADO_LADO");
  const extraShelvesPrice = Math.max(0, p.floatingShelves - 2) * getPrice("TV_CENTER_REPISA");
  const paintPrice = p.hasPainting ? p.doors * getPrice("PINTADO_INF") + p.drawerFronts * getPrice("PINTADO_CAJON") + p.floatingShelves * getPrice("TV2_PINTADO_REPISA") : 0;
  const ledLightsPrice = p.hasLedLights ? p.ledMeters * getPrice("LED_ML") : 0;
  const tvBracketPrice = p.includeTvBracket ? getPrice("TV2_SOPORTE_INSTALACION") : 0;
  const transport = p.includeTransport ? p.transportCost : 0;
  const subtotal = basePrice + alistonadoPrice + extraShelvesPrice + paintPrice + aluminumGlassPrice + ledLightsPrice + tvBracketPrice + transport;
  return { basePrice, alistonadoPrice, extraShelvesPrice, paintPrice, aluminumGlassPrice, ledLightsPrice, tvBracketPrice, subtotal, priceForWidth };
}

// ── Mueble de baño ──────────────────────────────────────────────────────────
export function calcularBano(cfg: any, getPrice: GetPrice) {
  const muebleFijo = getPrice("BANO_MUEBLE_FIJO") || MUEBLE_FIJO_RESPALDO;
  const muebleMl = getPrice("BANO_MUEBLE_ML") || MUEBLE_ML_RESPALDO;
  const pocetaPrecio = getPrice("BANO_POCETA") || POCETA_RESPALDO;
  const pocetaExtra = getPrice("BANO_POCETA_EXTRA") || POCETA_EXTRA_RESPALDO;
  const next = { ...cfg };
  if (next.width < ANCHO_MIN_DOS_POCETAS || !next.hasExcavado) next.pocetas = 1; // 2 pocetas solo desde 1,30 m
  const pricePerUnit = precioMuebleBano(muebleFijo, muebleMl, next.width, next.depth);
  const excavado = next.hasExcavado && next.excavadoMaterial
    ? precioExcavadoBano(next.excavadoMaterial, next.width, next.depth, next.pocetas === 2 ? 2 : 1, pocetaPrecio, pocetaExtra)
    : { uno: 0, segunda: 0, total: 0 };
  const woodTotal = next.includeMadera !== false ? pricePerUnit * next.quantity : 0;
  const excavadoTotal = excavado.total * next.quantity;
  const mesonTotal = next.hasMeson && next.mesonMaterial ? precioMesonBano(next.mesonMaterial, next.width, next.depth) * next.quantity : 0;
  return { pricePerUnit, woodTotal, excavado, excavadoTotal, mesonTotal, subtotal: woodTotal + excavadoTotal + mesonTotal, pocetas: next.pocetas };
}

// ── Herrajes ────────────────────────────────────────────────────────────────
export function calcularHerrajes(sel: Array<{ price: string | number; quantity: number }>) {
  return sel.map((s) => ({ ...s, subtotal: (Number(s.price) || 0) * s.quantity }));
}
