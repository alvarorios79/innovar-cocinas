// Plano de módulos de la cocina integral — lógica pura (sin React, sin imports).
// Etapa 1: solo calcula módulos, metros y piezas de pintura. NO cambia precios ni el PDF.
// Se guarda en kitchenConfig.modulePlan (JSON). Si no existe o enabled=false, no afecta nada.

import { ventanaEstorbaSuperiores } from "./cocinaParedes";

export type PlanRow = "upper" | "lower";

export interface Pieces {
  up?: number; // puertas superiores (incluye laterales y pantallas de tamaño superior)
  lo?: number; // puertas inferiores
  al?: number; // puertas de módulos altos (piso a techo: nichos, alacenas, torre de hornos)
  ca?: number; // tapas de cajón
  es?: number; // tapas de especiero
  go?: number; // golas (incluye frente pequeño de cucharero)
  lat?: number; // laterales grandes (de nicho de nevera / alacena): pieza grande, se cobra aparte
}

export interface CatalogEntry {
  key: string;
  label: string;
  short: string;
  row: PlanRow;
  width: number;          // medida normal (m)
  locked?: boolean;       // inamovible: no se cambia su ancho
  min?: number;           // ancho mínimo funcional
  max?: number;           // ancho máximo habitual
  flexible?: boolean;     // módulo de ajuste (se puede cambiar el ancho)
  lastResort?: boolean;   // último que se toca
  corner?: boolean;       // ocupa ancho en las dos paredes del vértice
  noPieces?: boolean;     // no es mueble (ej. ventana)
  pieces: (w: number, m?: PlanModule) => Pieces;
}

// Regla de puertas: lo ideal es 0.30–0.35 m por puerta y nunca más de 0.45 m.
export function doorsForWidth(w: number): number {
  if (w <= 0.45 + 1e-9) return 1;
  if (w <= 0.80 + 1e-9) return 2;
  if (w <= 1.15 + 1e-9) return 3;
  return 4;
}

// El orden de esta lista es el orden en que se muestran los módulos al armar la cocina.
/** ¿La medida de este módulo está bloqueada? Viene bloqueada si el catálogo la marca como fija, salvo que el usuario la desbloquee (los esquineros no se desbloquean). */
export function medidaFija(m: { medidaLibre?: boolean } | undefined, cat: { locked?: boolean; corner?: boolean } | undefined): boolean {
  return !!cat?.locked && (!!cat.corner || !m?.medidaLibre);
}

export const CATALOG: CatalogEntry[] = [
  // ── Inferiores ──
  { key: "moduloEstufaPuerta", label: "Estufa (puerta)", short: "Estufa", row: "lower", width: 0.70, locked: true, min: 0.60, max: 0.90, pieces: () => ({ lo: 2, go: 1 }) },
  { key: "moduloEstufaHorno", label: "Estufa y horno", short: "Estufa+horno", row: "lower", width: 0.70, locked: true, min: 0.60, max: 0.90, pieces: () => ({ lo: 1 }) },
  { key: "moduloLavaplatos", label: "Lavaplatos", short: "Lavaplatos", row: "lower", width: 0.70, min: 0.70, max: 1.50, pieces: () => ({ lo: 2, go: 1 }) },   // normal 0,70 m; se puede ampliar (siempre 2 puertas: ahí van las conexiones)
  { key: "moduloLavaplatosDoble", label: "Lavaplatos doble (0.85–0.95)", short: "Lavap. doble", row: "lower", width: 0.90, min: 0.85, max: 0.95, pieces: () => ({ lo: 2, go: 1 }) }, // siempre 2 puertas: ahí van las conexiones de plomería
  { key: "cajoneroTriple", label: "Cajonero triple", short: "Caj. triple", row: "lower", width: 0.70, pieces: () => ({ ca: 2, go: 3 }) },
  { key: "cajoneroDoble", label: "Cajonero doble", short: "Caj. doble", row: "lower", width: 0.60, pieces: () => ({ ca: 2, go: 2 }) },
  { key: "basurero", label: "Basurero integrado", short: "Basurero", row: "lower", width: 0.50, flexible: true, pieces: () => ({ lo: 1, go: 1 }) },
  { key: "especiero", label: "Especiero", short: "Especiero", row: "lower", width: 0.25, flexible: true, pieces: () => ({ lo: 1, es: 1, go: 1 }) },
  { key: "botellero", label: "Botellero", short: "Botellero", row: "lower", width: 0.35, flexible: true, pieces: () => ({ lo: 1, go: 1 }) },
  { key: "moduloAlmacInf", label: "Almacenamiento inferior", short: "Alm. inf.", row: "lower", width: 0.60, flexible: true, pieces: (w) => ({ lo: doorsForWidth(w), go: 1 }) },
  { key: "esquinero1x1", label: "Esquinero inferior 1×1", short: "Esq. inf.", row: "lower", width: 1.00, min: 0.85, lastResort: true, corner: true, pieces: () => ({ lo: 2, go: 2 }) },
  // ── Superiores ──
  { key: "moduloExtractor", label: "Extractor", short: "Extractor", row: "upper", width: 0.70, locked: true, pieces: () => ({ up: 2 }) }, // extractor solo: arriba lleva 2 puertas,
  { key: "moduloPlatero", label: "Platero (0.70–0.90)", short: "Platero", row: "upper", width: 0.70, min: 0.70, max: 0.90, pieces: () => ({ up: 2 }) }, // siempre 2 puertas, para conservar las líneas con el lavaplatos
  { key: "moduloExtractorMicroondas", label: "Extractor y microondas", short: "Extr.+micro.", row: "upper", width: 0.70, locked: true, pieces: () => ({ up: 1 }) },
  { key: "moduloMicroondas", label: "Microondas", short: "Microondas", row: "upper", width: 0.60, pieces: () => ({ up: 1 }) },
  { key: "moduloAlmacSup", label: "Almacenamiento superior", short: "Alm. sup.", row: "upper", width: 0.65, flexible: true, pieces: (w) => ({ up: doorsForWidth(w) }) },   // los superiores no llevan golas
  { key: "moduloRepisa", label: "Espacio de repisas", short: "Repisas", row: "upper", width: 0.30, min: 0.20, flexible: true, pieces: () => ({}) },
  { key: "esquineroSuperior", label: "Esquinero superior (0.60×0.60)", short: "Esq. sup.", row: "upper", width: 0.60, locked: true, corner: true, pieces: () => ({ up: 1 }) },
  { key: "ventana", label: "Ventana (sin mueble)", short: "Ventana", row: "upper", width: 1.00, noPieces: true, pieces: () => ({}) },
];

export const CATALOG_BY_KEY: Record<string, CatalogEntry> = Object.fromEntries(CATALOG.map(c => [c.key, c]));

// Módulos de ajuste que sirven para "completar" los metros que sobran, por fila.
export const FILL_KEYS: Record<PlanRow, string[]> = {
  upper: ["moduloAlmacSup"],
  lower: ["moduloAlmacInf", "botellero", "especiero", "basurero"],
};

// Módulos especiales de piso a techo (ya vienen marcados en kitchenConfig.specialModules).
//  - Los módulos de piso a techo NO son ni superiores ni inferiores: sus puertas se cuentan como "puertas de módulos altos".
//  - nichos: puerta batiente + lateral (el lateral se puede quitar)
//  - alacenas: una puerta de 0.50 m + lateral según ubicación (se marca)
//  - torre de hornos: tapa de cajón, gola, pantalla y 2 puertas de tamaño de mueble superior
export interface SpecialEntry { key: string; label: string; detail: string; width: number; editable?: boolean; pieces: Pieces; lateral?: { class: "lat"; defaultOn: boolean } }
export const SPECIALS: SpecialEntry[] = [
  { key: "nichoNevecon", label: "Nicho nevecón", detail: "puerta batiente", width: 1.00, pieces: { al: 1 }, lateral: { class: "lat", defaultOn: true } },
  { key: "nichoNevera", label: "Nicho nevera", detail: "puerta batiente", width: 0.75, pieces: { al: 1 }, lateral: { class: "lat", defaultOn: true } },
  { key: "alacenaEntrepanos", label: "Alacena con entrepaños", detail: "1 puerta", width: 0.50, editable: true, pieces: { al: 1 }, lateral: { class: "lat", defaultOn: false } },
  { key: "alacenaHerraje", label: "Alacena con herraje", detail: "1 puerta de 0.50 m", width: 0.50, pieces: { al: 1 }, lateral: { class: "lat", defaultOn: false } },
  { key: "torreHornos", label: "Torre de hornos", detail: "tapa de cajón, gola, pantalla y 2 puertas", width: 0.70, pieces: { al: 3, ca: 1, go: 1 } },
];

export interface PlanModule {
  id: string; key: string; width: number; unpainted?: boolean; alsoTramo?: number;
  // Módulos superiores que se crearon solos a partir de uno inferior:
  autoOf?: string[];     // ids de los inferiores de los que depende
  autoBase?: number;     // ancho = suma de los inferiores − autoBase (solo almacenamiento automático)
  autoGroup?: "small";   // agrupa basurero/especiero/botellero consecutivos
  autoRole?: "cornerFill"; // almacenamiento que compensa el esquinero (suma los pequeños pegados al esquinero)
  paint?: boolean;       // forzar pintado / sin pintar solo este módulo
  qty?: number;          // cantidad de piezas que indica el usuario (ej. repisas)
  autoClamp?: [number, number]; // el ancho automático se limita a este rango (platero 0.70–0.90)
  medidaLibre?: boolean; // el usuario DESBLOQUEÓ la medida de un módulo que viene con medida fija
  anchoManual?: boolean; // el usuario le puso su propia medida a un superior automático: ya no sigue a los inferiores (hasta «volver a automático»)
  lockAt?: number;       // ubicación bloqueada (m desde el inicio de la pared), ej. una ventana
  manual?: boolean;      // el usuario lo colocó a mano: no se realinea solo con su inferior
  gap?: number;          // espacio libre (m) entre el elemento anterior y este módulo
}
// `isIsland` = bloque suelto (solo fila inferior). La barra es igual que la isla (isBar). `pos` = dónde está en la cocina (m) y cuánto gira (grados): es orientativo, para el dibujo 3D.
export interface PlanTramo { name: string; length: number; /** true = el largo sale solo del metraje de la cotización; false/ausente en planes viejos = lo escribió una persona (no se toca) */ lengthAuto?: boolean; isIsland?: boolean; isBar?: boolean; pos?: { x: number; z: number; rot: number }; upper: PlanModule[]; lower: PlanModule[] }
export interface PlanExtras { latSup: number; latInf: number; latNevera: number; puertaAlta: number; especiales: number; latIsla?: number; puertaElectro?: number; puertaNevera?: number }

// Piezas extra con precio propio de pintura (Motor de Cotización → Puertas y Tapas). La clave es el campo de `extras`.
export const EXTRA_PAINT = [
  { key: "latIsla" as const, code: "PINTADO_LATERAL_ISLA", label: "Laterales de isla", defaultPrice: 150000 },
  { key: "puertaElectro" as const, code: "PINTADO_PUERTA_ELECTRO", label: "Puertas de lavavajillas / lavadora integrada", defaultPrice: 180000 },
  { key: "puertaNevera" as const, code: "PINTADO_PUERTA_NEVERA", label: "Puerta de nevera integrada", defaultPrice: 300000 },
];
export interface ModulePlan {
  enabled: boolean;
  tramos: PlanTramo[];
  specialTramo?: Record<string, number>;
  specialLateral?: Record<string, boolean>;
  specialLaterales?: Record<string, number>;   // cuántos laterales (0, 1 o 2) lleva cada módulo alto: un nicho entre dos muros no lleva, junto a un muro lleva 1, libre por los dos lados lleva 2
  alacenaEntrepanosWidth?: number;
  specialWidths?: Record<string, number>;   // medida propia de un módulo de piso a techo (candado abierto); sin valor = medida estándar
  paintAll?: boolean;
  colorExt?: string; colorSup?: string; colorInf?: string; colorAlt?: string; colorIsla?: string; colorInt?: string; colorMeson?: string; colorMesonIsla?: string;   // color orientativo de los frentes en el 3D (nombre del diseño del catálogo): todo, superiores, inferiores. No cambia precios ni descripción
  conManijas?: boolean;  // por defecto las cocinas son estilo gola (sin manijas); true = con manijas, solo si el cliente lo pide
  autoUpper?: boolean;   // al agregar un inferior, agregar su superior (por defecto sí)
  suppress?: string[];   // superiores automáticos que el usuario quitó a propósito ("idInferior:clave")
  specialPos?: Record<string, { u: number; l: number; ou?: number; ol?: number; gu?: number; gl?: number; lk?: number }>;   // lk = ubicación BLOQUEADA del módulo alto (m desde el inicio de la pared) // posición (índice) de cada módulo de piso a techo en cada fila
  defaultWidth?: Record<string, number>;               // ancho que el usuario eligió por tipo de módulo
  paintRows?: { upper?: boolean; lower?: boolean };   // ¿van pintados los superiores / inferiores?
  paintKeys?: Record<string, boolean>;                // por tipo de módulo (ej. todos los cajoneros)
  extras: PlanExtras;
}

export const round2 = (n: number) => Math.round((Number(n) || 0) * 100 + 1e-9) / 100;
export const newId = () => Math.random().toString(36).slice(2, 8);

export function layoutTramoNames(layout?: string): string[] {
  switch (layout) {
    case "L": return ["Pared A", "Pared B"];
    case "U": return ["Pared A", "Pared B", "Pared C"];
    case "paralela":
    case "cuadrada": return ["Pared A", "Pared B"];
    default: return ["Pared A"]; // lineal, isla, otra, sin definir
  }
}

const emptyExtras = (): PlanExtras => ({ latSup: 0, latInf: 0, latNevera: 0, puertaAlta: 0, especiales: 0, latIsla: 0, puertaElectro: 0, puertaNevera: 0 });

// Asegura que el plan tenga los tramos que corresponden a la forma de la cocina (sin perder lo ya armado).
// El esquinero es UN solo mueble en «L» por esquina: si por cualquier camino quedaron dos del mismo tipo en la misma esquina (por ejemplo uno puesto a mano y otro automático),
// se queda uno solo (el que puso el usuario antes que el automático).
export function sinEsquinerosRepetidos(arr: PlanModule[]): PlanModule[] {
  const vistos = new Map<string, PlanModule>();
  arr.forEach(m => {
    if (!CATALOG_BY_KEY[m.key]?.corner || m.alsoTramo === undefined) return;
    const k = m.key + ":" + m.alsoTramo, prev = vistos.get(k);
    if (!prev || (prev.autoOf && !m.autoOf)) vistos.set(k, m);
  });
  const quitar = new Set<PlanModule>();
  arr.forEach(m => { if (CATALOG_BY_KEY[m.key]?.corner && m.alsoTramo !== undefined && vistos.get(m.key + ":" + m.alsoTramo) !== m) quitar.add(m); });
  return quitar.size ? arr.filter(m => !quitar.has(m)) : arr;
}

export function normalizePlan(raw: any, config: any): ModulePlan {
  const base: ModulePlan = raw && typeof raw === "object" ? raw : { enabled: false, tramos: [], extras: emptyExtras() };
  const names = layoutTramoNames(config?.layout);
  const wantIsland = !!(config?.island?.enabled && (config.island.meters || 0) > 0);
  const wantBar = !!(config?.bar?.enabled && (config.bar.meters || 0) > 0);
  // Largo de cada pared en cotización directa:
  //  · Cocina de UNA pared: sigue al metraje de la cotización mientras nadie lo escriba a mano.
  //  · L, U y paralela: NO se inventa ningún reparto. Cada pared lleva el largo REAL que escribe la persona (en «Metraje» o en el plano);
  //    mientras no se escriba queda en 0. Madera = suma de los anchos completos de las paredes (la esquina cuenta en las dos).
  // Los planes viejos (sin marca) no se tocan.
  const metraje = round2(config?.independentMeters ? (config?.lowerMeters || config?.upperMeters || 0) : (config?.totalMeters || 0));
  const unaPared = names.length === 1;
  const tramos: PlanTramo[] = names.map((name, i) => {
    const prev = base.tramos?.[i] && !base.tramos[i].isIsland ? base.tramos[i] : undefined;
    if (!unaPared) {
      if (!prev) return { name, length: 0, upper: [], lower: [] };
      // Si la pared venía de una cocina de una sola pared (largo automático), no se arrastra ese largo a una L/U/paralela
      if (prev.lengthAuto === true) { const { lengthAuto: _a, ...resto } = prev; return { ...resto, name, length: 0 }; }
      return { ...prev, name };
    }
    if (prev && prev.lengthAuto !== true) return { ...prev, name };
    return prev ? { ...prev, name, length: metraje, lengthAuto: true } : { name, length: metraje, lengthAuto: true, upper: [], lower: [] };
  });
  if (wantIsland) {
    const prevI = (base.tramos || []).find(t => t.isIsland && !t.isBar);
    tramos.push(prevI ? { ...prevI, name: "Isla", length: round2(config.island.meters) } : { name: "Isla", length: round2(config.island.meters), isIsland: true, upper: [], lower: [] });
  }
  if (wantBar) {
    // La barra se arma igual que la isla: un bloque con sus módulos que se coloca donde vaya (orientativo; su precio sigue siendo el de la barra de la cotización)
    const prevB = (base.tramos || []).find(t => t.isBar);
    tramos.push(prevB ? { ...prevB, name: "Barra", length: round2(config.bar.meters), isIsland: true, isBar: true } : { name: "Barra", length: round2(config.bar.meters), isIsland: true, isBar: true, upper: [], lower: [] });
  }
  // Los vértices (alsoTramo) deben apuntar a un tramo que exista
  tramos.forEach(t => {
    (["upper", "lower"] as PlanRow[]).forEach(r => {
      t[r] = sinEsquinerosRepetidos((t[r] || []).map(m => (m.alsoTramo !== undefined && (m.alsoTramo >= tramos.length || tramos[m.alsoTramo]?.isIsland)) ? { ...m, alsoTramo: undefined } : m));
    });
  });
  return {
    enabled: !!base.enabled,
    tramos,
    specialTramo: base.specialTramo || {},
    specialLateral: base.specialLateral || {},
    specialLaterales: base.specialLaterales || {},
    alacenaEntrepanosWidth: base.alacenaEntrepanosWidth,
    specialWidths: base.specialWidths || {},
    paintAll: base.paintAll !== false,
    conManijas: base.conManijas === true,
    colorExt: base.colorExt || undefined, colorSup: base.colorSup || undefined, colorInf: base.colorInf || undefined,
    colorAlt: base.colorAlt || undefined, colorIsla: base.colorIsla || undefined, colorInt: base.colorInt || undefined,
    colorMeson: base.colorMeson || undefined, colorMesonIsla: base.colorMesonIsla || undefined,
    specialPos: base.specialPos || {},
    defaultWidth: base.defaultWidth || {},
    paintRows: base.paintRows || {},
    paintKeys: base.paintKeys || {},
    suppress: base.suppress || [],
    autoUpper: base.autoUpper !== false,
    extras: { ...emptyExtras(), ...(base.extras || {}) },
  };
}

export function specialWidth(plan: ModulePlan, key: string): number {
  const s = SPECIALS.find(x => x.key === key)!;
  // Medida propia (candado abierto) > la de la alacena con entrepaños de antes > la medida estándar
  const propia = plan.specialWidths?.[key];
  if (propia && propia > 0) return propia;
  return key === "alacenaEntrepanos" ? (plan.alacenaEntrepanosWidth ?? s.width) : s.width;
}

export function lateralOn(plan: ModulePlan, key: string): boolean {
  const s = SPECIALS.find(x => x.key === key);
  if (!s?.lateral) return false;
  const v = plan.specialLateral?.[key];
  return v === undefined ? s.lateral.defaultOn : !!v;
}

/** Cantidad de laterales (0, 1 o 2) de un módulo alto. Planos anteriores (solo la casilla «con lateral») cuentan 1 si estaba marcada. */
export function lateralCount(plan: ModulePlan, key: string): number {
  const s = SPECIALS.find(x => x.key === key);
  if (!s?.lateral) return 0;
  const n = plan.specialLaterales?.[key];
  if (typeof n === "number") return Math.max(0, Math.min(2, Math.round(n)));
  return lateralOn(plan, key) ? 1 : 0;
}

/** Laterales con los que nace un módulo alto al agregarlo: los nichos de nevera y nevecón, 2 (uno a cada lado); las alacenas, ninguno. */
export function defaultLaterales(key: string): number {
  return key === "nichoNevera" || key === "nichoNevecon" ? 2 : 0;
}

export function activeSpecials(plan: ModulePlan, config: any): Array<SpecialEntry & { tramo: number; w: number }> {
  const sm = config?.specialModules || {};
  return SPECIALS.filter(s => !!sm[s.key]).map(s => ({
    ...s,
    w: specialWidth(plan, s.key),
    tramo: Math.min(plan.specialTramo?.[s.key] ?? 0, Math.max(0, plan.tramos.length - 1)),
  }));
}

// ── Edición del plan (funciones puras sobre una copia) ─────────────────────

const isTrailingCorner = (m?: PlanModule) => !!m && !!CATALOG_BY_KEY[m.key]?.corner && m.alsoTramo !== undefined;

// El esquinero que sigue a la pared siguiente (y su almacenamiento de compensación) quedan siempre al final de su tramo.
function insertBeforeTrailingBlock(arr: PlanModule[], mod: PlanModule) {
  let idx = arr.length;
  if (isTrailingCorner(arr[idx - 1])) { idx -= 1; if (arr[idx - 1]?.autoRole === "cornerFill") idx -= 1; }
  if (isTrailingCorner(mod) || mod.autoRole === "cornerFill") arr.push(mod);
  else arr.splice(idx, 0, mod);
}

// Genera los superiores que corresponden a la fila inferior, en el mismo orden:
// lavaplatos→platero, estufa→extractor, cajonero/almacenamiento→almacenamiento,
// basurero/especiero/botellero seguidos→un almacenamiento (si están pegados al esquinero, se suman a la compensación del esquinero).
// Solo tres inferiores arrastran su superior: el esquinero (esquinero superior), la estufa (extractor) y el lavaplatos (platero).
// Los demás superiores (almacenamiento, etc.) los pone el usuario con la medida que quiera.
function genAutoUppers(p: ModulePlan, t: number): PlanModule[] {
  const tr = p.tramos[t];
  const sup = new Set(p.suppress || []);
  const out: PlanModule[] = [];
  const mk = (key: string, width: number, autoOf: string[], extra: Partial<PlanModule> = {}): PlanModule => ({ id: newId(), key, width: round2(width), autoOf, ...extra });
  let pending: PlanModule[] = [];
  const flush = () => {
    if (!pending.length) return;
    const ids = pending.map(m => m.id);
    if (!ids.every(id => sup.has(id + ":moduloAlmacSup"))) out.push(mk("moduloAlmacSup", pending.reduce((a, m) => a + m.width, 0), ids, { autoBase: 0, autoGroup: "small" }));
    pending = [];
  };
  for (const m of tr.lower) {
    if (m.key === "esquinero1x1") {
      // El esquinero es UN solo mueble en «L»: su superior es UNA sola pieza (esquinero superior 0,60×0,60). Ya NO se arma con un almacenamiento
      // superior de relleno al lado: si el diseño lo pide, se agrega a mano. Lo pequeño pegado al esquinero (basurero, especiero…) tiene su propio almacenamiento.
      flush();
      const yaPuestoAMano = tr.upper.some(u => u.key === "esquineroSuperior" && !u.autoOf && u.alsoTramo === m.alsoTramo);
      if (!sup.has(m.id + ":esquineroSuperior") && !yaPuestoAMano) out.push(mk("esquineroSuperior", 0.60, [m.id], { alsoTramo: m.alsoTramo }));
      continue;
    }
    flush();
    const add = (key: string, w: number, extra: Partial<PlanModule> = {}) => { if (!sup.has(m.id + ":" + key)) out.push(mk(key, w, [m.id], extra)); };
    switch (m.key) {
      case "moduloLavaplatos":
      case "moduloLavaplatosDoble":
        // El platero toma el ancho del lavaplatos, entre 0.70 y 0.90 (si es distinto se resuelve en el diseño definitivo)
        add("moduloPlatero", Math.min(0.90, Math.max(0.70, m.width)), { autoBase: 0, autoClamp: [0.70, 0.90] });
        break;
      case "moduloEstufaPuerta":
      case "moduloEstufaHorno": add("moduloExtractor", Math.min(0.90, Math.max(0.60, m.width)), { autoBase: 0, autoClamp: [0.60, 0.90] }); break;   // el extractor toma la medida de la estufa
    }
  }
  flush();
  return out;
}

const autoSig = (m: PlanModule) => (m.autoOf || []).join(",") + ":" + m.key + ":" + (m.autoRole || "");

// Rehace los superiores automáticos de un tramo; conserva los que puso el usuario a mano (ventana, repisas, etc.)
// en la misma posición relativa y recuerda cuáles estaban sin pintar.
export function rebuildAutoUpper(p: ModulePlan, t: number) {
  const tr = p.tramos[t];
  if (!tr || tr.isIsland || p.autoUpper === false) return;
  const old = tr.upper;
  const fresh = genAutoUppers(p, t);
  const freshBySig = new Map(fresh.map(m => [autoSig(m), m]));

  // 1) Se conserva el orden actual de la fila (incluido lo que el usuario movió a mano)
  const result: PlanModule[] = [];
  old.forEach(m => {
    if (!m.autoOf) { result.push(m); return; }                 // a mano: se queda
    const f = freshBySig.get(autoSig(m));
    if (f) result.push(m.anchoManual
      ? { ...m, autoBase: f.autoBase, autoGroup: f.autoGroup, autoRole: f.autoRole, autoClamp: f.autoClamp, alsoTramo: f.alsoTramo }   // medida propia: se conserva
      : { ...m, width: f.width, autoBase: f.autoBase, autoGroup: f.autoGroup, autoRole: f.autoRole, autoClamp: f.autoClamp, alsoTramo: f.alsoTramo });
  });
  // 2) Los superiores nuevos se insertan detrás del que les antecede en el orden de los inferiores
  fresh.forEach((f, i) => {
    const sig = autoSig(f);
    if (result.some(m => m.autoOf && autoSig(m) === sig)) return;
    // El superior automático nuevo va AL FINAL de la fila (luego se acomoda sobre su inferior): así no desplaza lo que el usuario ya había puesto
    result.push(f);
  });
  // 3) El esquinero (y su compensación) siempre al final de la pared
  const tail: PlanModule[] = [];
  const corner = result.find(m => isTrailingCorner(m) && m.autoOf);
  if (corner) {
    const ci = result.indexOf(corner);
    const fillIdx = result.findIndex(m => m.autoRole === "cornerFill");
    [fillIdx >= 0 ? result[fillIdx] : undefined, result[ci]].forEach(x => { if (x) tail.push(x); });
    tr.upper = [...result.filter(m => !tail.includes(m)), ...tail];
  } else {
    tr.upper = result;
  }
  syncAuto(p);
}

// Recalcula el ancho de los almacenamientos automáticos (suma de sus inferiores − base).
export function syncAuto(p: ModulePlan) {
  p.tramos.forEach(tr => {
    const lowerById = new Map(tr.lower.map(m => [m.id, m]));
    tr.upper = tr.upper.filter(m => {
      if (m.autoBase === undefined || !m.autoOf || m.anchoManual) return true;
      const sum = m.autoOf.reduce((a, id) => a + (lowerById.get(id)?.width || 0), 0);
      let w = sum - m.autoBase;
      if (m.autoClamp) w = Math.min(m.autoClamp[1], Math.max(m.autoClamp[0], w));
      m.width = round2(w);
      return m.width > 0.01;
    });
  });
}

// Fija el lugar de los módulos de piso a techo de un tramo tal como están AHORA. Por defecto un módulo alto «va al final de la fila»
// (su lugar depende de cuántos módulos hay), así que al agregar otro módulo se corría. Con su lugar fijado, lo ya acomodado no se mueve.
export function fijarAltos(p: ModulePlan, t: number, config: any) {
  if (!config) return;
  const mios = activeSpecials(p, config).filter(s => s.tramo === t);
  if (!mios.length) return;
  const nuevo: NonNullable<ModulePlan["specialPos"]> = { ...(p.specialPos || {}) };
  mios.forEach(sp => { nuevo[sp.key] = { ...(nuevo[sp.key] || { u: 0, l: 0 }), u: tallPos(p, t, "upper", sp.key), l: tallPos(p, t, "lower", sp.key) }; });
  p.specialPos = nuevo;
  (["upper", "lower"] as PlanRow[]).forEach(row => {
    const items = rowItems(p, t, row, config).slice().sort((a, b) => a.start - b.start);
    const prefix = items.filter(i => i.fromPrev).reduce((a, i) => a + i.width, 0);
    let prevEnd = prefix;
    items.forEach(it => {
      if (it.fromPrev) return;
      if (it.kind === "tall") {
        const cur = p.specialPos![it.key];
        const gap = Math.max(0, round2(it.start - prevEnd));
        p.specialPos![it.key] = row === "upper" ? { ...cur, gu: gap } : { ...cur, gl: gap };
      }
      prevEnd = Math.max(prevEnd, it.start + it.width);
    });
  });
}

export function addModuleToPlan(p: ModulePlan, t: number, row: PlanRow, key: string, config?: any): PlanModule | undefined {
  const cat = CATALOG_BY_KEY[key];
  if (!cat || !p.tramos[t]) return undefined;
  fijarAltos(p, t, config);   // lo ya acomodado (nevera, alacenas, torre) no se corre al agregar otro módulo
  if (cat.corner) {
    // El esquinero es UN solo mueble en «L» y solo existe en una esquina de verdad (cocina en L o en U, y que haya pared siguiente)
    const hayEsquina = !!p.tramos[t + 1] && !p.tramos[t].isIsland && !p.tramos[t + 1].isIsland && (!config || ["L", "U"].includes(config.layout));
    if (!hayEsquina) return undefined;
    const ya = p.tramos[t][row].find(m => m.key === key && isTrailingCorner(m));
    if (ya) return ya;   // esa esquina ya tiene su esquinero: no se agrega otro
  }
  // Platero / extractor: si hay un lavaplatos / estufa sin el suyo (porque se quitó antes), se devuelve el automático,
  // que sí sigue la medida y el lugar de su inferior, en vez de crear uno suelto.
  if (row === "upper" && p.autoUpper !== false && (key === "moduloPlatero" || key === "moduloExtractor")) {
    const srcKeys = key === "moduloPlatero" ? ["moduloLavaplatos", "moduloLavaplatosDoble"] : ["moduloEstufaPuerta", "moduloEstufaHorno"];
    const tr0 = p.tramos[t];
    const src = tr0.lower.find(m => srcKeys.includes(m.key) && !tr0.upper.some(u => u.key === key && u.autoOf?.includes(m.id)));
    if (src && !tr0.isIsland) {
      p.suppress = (p.suppress || []).filter(s => s !== src.id + ":" + key);
      rebuildAutoUpper(p, t);
      const back = p.tramos[t].upper.find(u => u.key === key && u.autoOf?.includes(src.id));
      if (back) return back;
    }
  }
  const mod: PlanModule = { id: newId(), key, width: (!cat.locked && p.defaultWidth?.[key]) || cat.width };
  if (cat.corner && t + 1 < p.tramos.length && !p.tramos[t + 1].isIsland && !p.tramos[t].isIsland) mod.alsoTramo = t + 1;
  // Con `config`, el módulo nuevo se acomoda en el primer espacio libre de la pared donde quepa
  let freeStart: number | undefined;
  if (config && !mod.alsoTramo && !isTrailingCorner(mod) && mod.autoRole !== "cornerFill") {
    const items = rowItems(p, t, row, config).slice().sort((a, b) => a.start - b.start);
    let cursor = 0;
    for (const it of items) {
      if (it.start - cursor >= mod.width - 1e-9) break;
      cursor = Math.max(cursor, it.start + it.width);
    }
    const tl = p.tramos[t].length;
    if (!(tl > 0 && cursor + mod.width > tl + 1e-9)) freeStart = cursor;
  }
  insertBeforeTrailingBlock(p.tramos[t][row], mod);
  if (freeStart !== undefined) dropModule(p, t, row, mod.id, freeStart, config);
  if (key === "ventana" && config) {
    // La ventana nace bloqueada en el lugar donde quedó: se le puede dar la ubicación exacta y no se corre sola.
    const me = rowItems(p, t, row, config).find(i => i.mod?.id === mod.id);
    if (me) mod.lockAt = round2(me.start);
  }
  if (row === "lower") rebuildAutoUpper(p, t);
  return mod;
}

export function removeModuleFromPlan(p: ModulePlan, t: number, row: PlanRow, id: string) {
  const tr = p.tramos[t];
  if (row === "upper") {
    const m = tr.upper.find(x => x.id === id);
    if (m?.autoOf) {
      // el usuario quitó un superior automático a propósito: que no vuelva a aparecer solo
      const sup = new Set(p.suppress || []);
      if (m.autoRole === "cornerFill") sup.add(m.autoOf[m.autoOf.length - 1] + ":cornerFill");
      else m.autoOf.forEach(oid => sup.add(oid + ":" + m.key));
      p.suppress = Array.from(sup);
    }
    tr.upper = tr.upper.filter(x => x.id !== id);
    return;
  }
  tr.lower = tr.lower.filter(m => m.id !== id);
  p.suppress = (p.suppress || []).filter(s => !s.startsWith(id + ":"));
  rebuildAutoUpper(p, t);
}

function elGap(p: ModulePlan, row: PlanRow, el: OwnEl): number {
  return el.kind === "mod" ? Math.max(0, el.mod.gap || 0) : tallGap(p, row, el.key);
}
function setElGap(p: ModulePlan, row: PlanRow, el: OwnEl, g: number, config: any) {
  g = round2(Math.max(0, g));
  if (el.kind === "mod") { if (g > 0) el.mod.gap = g; else delete el.mod.gap; return; }
  const sp = activeSpecials(p, config).find(s => s.key === el.key);
  const cur = p.specialPos?.[el.key] || { u: tallPos(p, sp?.tramo ?? 0, "upper", el.key), l: tallPos(p, sp?.tramo ?? 0, "lower", el.key) };
  p.specialPos = { ...(p.specialPos || {}), [el.key]: row === "upper" ? { ...cur, gu: g } : { ...cur, gl: g } };
}

// Quita todos los espacios libres de una fila (los módulos quedan pegados en su orden).
export function packRow(p: ModulePlan, t: number, row: PlanRow, config: any) {
  ownList(p, t, row, config).forEach(el => setElGap(p, row, el, 0, config));
}

// Si la fila inferior ya completa el largo de la pared, un espacio libre solo puede ser un error: se cierra.
// Luego los superiores se alinean con los inferiores.
export function tidyPlan(p: ModulePlan, config: any) {
  p.tramos.forEach((tr, t) => {
    if (tr.isIsland || !(tr.length > 0)) return;
    const sum = rowItems(p, t, "lower", config).reduce((a, i) => a + i.width, 0);
    const end = rowItems(p, t, "lower", config).reduce((a, i) => Math.max(a, i.start + i.width), 0);
    if (sum >= tr.length - 0.005 && end > sum + 0.005) packRow(p, t, "lower", config);
  });
  alignUppers(p, config);
}

export function setModuleWidth(p: ModulePlan, t: number, row: PlanRow, id: string, w: number, config?: any) {
  const m = p.tramos[t][row].find(x => x.id === id);
  if (m && config) {
    // Como una línea de tiempo de video: lo que sigue se mantiene PEGADO. Si el mueble crece, se come primero el espacio libre de su vecino (y si no hay, lo empuja);
    // si se achica, el vecino se corre y no queda espacio en medio.
    const list = ownList(p, t, row, config);
    const i = list.findIndex(e => e.kind === "mod" && e.mod.id === id);
    const next = list[i + 1];
    const delta = round2(w) - m.width;
    if (next && delta > 0) setElGap(p, row, next, elGap(p, row, next) - delta, config);
  }
  if (m) {
    m.width = round2(w);
    // Un superior que sale «amarrado» a un inferior toma su medida de los inferiores; si el usuario le cambia la medida, queda con la suya
    if (m.autoOf || m.autoBase !== undefined) m.anchoManual = true;
  }
  if (row === "lower") rebuildAutoUpper(p, t);
}

export interface EspacioLado { libre: number; hasta: string }
/** Espacio libre a cada lado de un módulo: hasta el vecino (la ventana, otro módulo, el esquinero) o hasta el borde de la pared. */
export function espaciosLibres(p: ModulePlan, t: number, row: PlanRow, id: string, config: any): { izq: EspacioLado; der: EspacioLado } | null {
  const items = rowItems(p, t, row, config).slice().sort((a, b) => a.start - b.start);
  const i = items.findIndex(x => x.kind === "mod" && !x.fromPrev && x.mod?.id === id);
  if (i < 0) return null;
  const nombre = (it: RowItem) => it.kind === "tall" ? (it.special?.label || "el módulo alto") : it.key === "ventana" ? "la ventana" : (CATALOG_BY_KEY[it.key]?.short || it.key);
  const me = items[i], tr = p.tramos[t];
  const izqFin = i > 0 ? items[i - 1].start + items[i - 1].width : 0;
  const derIni = i < items.length - 1 ? items[i + 1].start : (tr.length > 0 ? tr.length : me.start + me.width);
  return {
    izq: { libre: Math.max(0, round2(me.start - izqFin)), hasta: i > 0 ? nombre(items[i - 1]) : "el borde de la pared" },
    der: { libre: Math.max(0, round2(derIni - (me.start + me.width))), hasta: i < items.length - 1 ? nombre(items[i + 1]) : "el borde de la pared" },
  };
}

/** Pega un módulo al vecino (o a la pared) del lado elegido, SIN cambiarle la medida: mueve el mueble hasta que quede a ras. */
export function pegarMueble(p: ModulePlan, t: number, row: PlanRow, id: string, lado: "izq" | "der", config: any): boolean {
  const esp = espaciosLibres(p, t, row, id, config);
  const it = rowItems(p, t, row, config).find(x => x.mod?.id === id && !x.fromPrev);
  if (!esp || !it) return false;
  const libre = lado === "der" ? esp.der.libre : esp.izq.libre;
  if (libre < 0.01) return false;
  dropModule(p, t, row, id, round2(it.start + (lado === "der" ? libre : -libre)), config, true);
  return true;
}

/** Amplía un módulo hasta el vecino (la ventana, otro módulo) o la pared del lado elegido. */
export function ampliarMueble(p: ModulePlan, t: number, row: PlanRow, id: string, lado: "izq" | "der", config: any): boolean {
  const m = p.tramos[t]?.[row].find(x => x.id === id);
  const cat = m && CATALOG_BY_KEY[m.key];
  const esp = espaciosLibres(p, t, row, id, config);
  if (!m || !cat || medidaFija(m, cat) || !esp) return false;
  const libre = lado === "der" ? esp.der.libre : esp.izq.libre;
  if (libre < 0.01) return false;
  if (lado === "der") { setModuleWidth(p, t, row, id, m.width + libre, config); return true; }
  const ini = rowItems(p, t, row, config).find(x => x.mod?.id === id)!.start;
  m.width = round2(m.width + libre);
  if (m.autoOf || m.autoBase !== undefined) m.anchoManual = true;
  if (row === "lower") rebuildAutoUpper(p, t);
  dropModule(p, t, row, id, round2(ini - libre), config, true);
  return true;
}

export function moveModule(p: ModulePlan, t: number, row: PlanRow, id: string, toIndex: number) {
  const arr = p.tramos[t][row];
  const i = arr.findIndex(x => x.id === id);
  if (i < 0) return;
  const [m] = arr.splice(i, 1);
  delete m.gap;
  arr.splice(Math.max(0, Math.min(toIndex, arr.length)), 0, m);
  // Mover un inferior NO mueve su superior: el usuario reacomoda ambos a mano.
}

// ¿Va pintado este módulo? Prioridad: el propio módulo > su tipo (ej. todos los cajoneros) > la fila (superiores/inferiores).
export function isPainted(plan: ModulePlan, m: PlanModule, row: PlanRow): boolean {
  if (m.paint !== undefined) return m.paint;
  if (m.unpainted) return false;
  const byKey = plan.paintKeys?.[m.key];
  if (byKey !== undefined) return byKey;
  const byRow = plan.paintRows?.[row];
  if (byRow !== undefined) return byRow;
  return plan.paintAll !== false;
}

// ── Cálculo ────────────────────────────────────────────────────────────────

// Elementos de una fila en un tramo, en orden y con su posición (m desde el inicio de la pared):
// primero los vértices que vienen del tramo anterior, luego los propios y los módulos de piso a techo (que cruzan las dos filas).
export interface RowItem {
  kind: "mod" | "tall";
  key: string;
  width: number;
  start: number;
  fromPrev: boolean;
  ownIndex: number;       // posición entre los módulos propios de la fila (-1 si no aplica)
  mod?: PlanModule;
  special?: SpecialEntry & { tramo: number; w: number };
}

function trailingBlockSize(arr: PlanModule[]): number {
  let n = 0;
  if (isTrailingCorner(arr[arr.length - 1])) { n = 1; if (arr[arr.length - 2]?.autoRole === "cornerFill") n = 2; }
  return n;
}

// Índice (entre los módulos propios de la fila) donde está un módulo de piso a techo.
export function tallPos(plan: ModulePlan, t: number, row: PlanRow, key: string): number {
  const own = plan.tramos[t]?.[row] || [];
  const maxIdx = own.length - trailingBlockSize(own);
  const st = plan.specialPos?.[key];
  const v = st ? (row === "upper" ? st.u : st.l) : maxIdx;
  return Math.max(0, Math.min(v, maxIdx));
}

export function rowItems(plan: ModulePlan, t: number, row: PlanRow, config: any): RowItem[] {
  const out: RowItem[] = [];
  let pos = 0;
  plan.tramos.forEach((tr, i) => {
    if (i === t) return;
    (tr[row] || []).forEach(m => {
      if (m.alsoTramo === t) { out.push({ kind: "mod", key: m.key, width: m.width, start: pos, fromPrev: true, ownIndex: -1, mod: m }); pos += m.width; }
    });
  });
  const own = plan.tramos[t]?.[row] || [];
  const talls = activeSpecials(plan, config).filter(s => s.tramo === t).map(s => ({ s, idx: tallPos(plan, t, row, s.key), ord: tallOrd(plan, t, row, s.key) }));
  for (let i = 0; i <= own.length; i++) {
    talls.filter(x => x.idx === i).sort((a, b) => a.ord - b.ord).forEach(x => {
      { const lk = tallLock(plan, x.s.key); if (lk !== undefined) pos = lk; else pos += tallGap(plan, row, x.s.key); }
      out.push({ kind: "tall", key: x.s.key, width: x.s.w, start: pos, fromPrev: false, ownIndex: -1, special: x.s }); pos += x.s.w;
    });
    if (i < own.length) {
      const m = own[i];
      if (m.lockAt !== undefined) pos = m.lockAt; else pos += Math.max(0, m.gap || 0);
      // El esquinero que comparte con la pared siguiente va SIEMPRE en la esquina (al final de su pared), aunque falten módulos antes
      { const trT = plan.tramos[t]; if (isTrailingCorner(m) && trT && !trT.isIsland && trT.length > 0) pos = Math.max(pos, round2(trT.length - m.width)); }
      out.push({ kind: "mod", key: m.key, width: m.width, start: pos, fromPrev: false, ownIndex: i, mod: m }); pos += m.width;
    }
  }
  return out;
}

export function rowUsed(plan: ModulePlan, t: number, row: PlanRow, config: any): number {
  return round2(rowItems(plan, t, row, config).reduce((a, s) => a + s.width, 0));
}

// Hasta dónde llega el último elemento de la fila (incluye los espacios libres).
export function rowEnd(plan: ModulePlan, t: number, row: PlanRow, config: any): number {
  return round2(rowItems(plan, t, row, config).reduce((a, s) => Math.max(a, s.start + s.width), 0));
}

// Espacio libre antes de un módulo de piso a techo en una fila.
export function tallGap(plan: ModulePlan, row: PlanRow, key: string): number {
  const st = plan.specialPos?.[key];
  return Math.max(0, (row === "upper" ? st?.gu : st?.gl) || 0);
}

/** Ubicación bloqueada de un módulo de piso a techo (m desde el inicio de la pared), o undefined si se mueve libremente. */
export function tallLock(plan: ModulePlan, key: string): number | undefined {
  const v = plan.specialPos?.[key]?.lk;
  return typeof v === "number" ? v : undefined;
}

// Orden entre módulos de piso a techo que caen en el mismo lugar de la fila.
export function tallOrd(plan: ModulePlan, _t: number, row: PlanRow, key: string): number {
  const st = plan.specialPos?.[key];
  const v = row === "upper" ? st?.ou : st?.ol;
  return v ?? 1000 + SPECIALS.findIndex(s => s.key === key);
}

type OwnEl = { kind: "mod"; mod: PlanModule } | { kind: "tall"; key: string };

// Lista ordenada de los elementos propios de una fila (módulos y módulos de piso a techo).
function ownList(plan: ModulePlan, t: number, row: PlanRow, config: any): OwnEl[] {
  const own = plan.tramos[t]?.[row] || [];
  const talls = activeSpecials(plan, config).filter(s => s.tramo === t).map(s => ({ key: s.key, idx: tallPos(plan, t, row, s.key), ord: tallOrd(plan, t, row, s.key) }));
  const out: OwnEl[] = [];
  for (let i = 0; i <= own.length; i++) {
    talls.filter(x => x.idx === i).sort((a, b) => a.ord - b.ord).forEach(x => out.push({ kind: "tall", key: x.key }));
    if (i < own.length) out.push({ kind: "mod", mod: own[i] });
  }
  return out;
}

// Guarda en el plan la posición de todos los módulos de piso a techo según una lista ordenada.
function saveList(p: ModulePlan, row: PlanRow, list: OwnEl[], config: any) {
  let mods = 0, ord = 0;
  const all = p.specialPos || {};
  list.forEach(el => {
    if (el.kind === "mod") { mods++; return; }
    const sp = activeSpecials(p, config).find(s => s.key === el.key);
    const cur = all[el.key] || { u: tallPos(p, sp?.tramo ?? 0, "upper", el.key), l: tallPos(p, sp?.tramo ?? 0, "lower", el.key) };
    all[el.key] = row === "upper" ? { ...cur, u: mods, ou: ord++ } : { ...cur, l: mods, ol: ord++ };
  });
  p.specialPos = { ...all };
}

// Mueve un módulo de piso a techo un lugar a la izquierda (-1) o a la derecha (+1) en las dos filas a la vez.
// Un "lugar" es el siguiente elemento de la fila, sea un módulo u otro módulo de piso a techo.
export function moveTall(p: ModulePlan, key: string, dir: -1 | 1, config: any) {
  const sp = activeSpecials(p, config).find(s => s.key === key);
  if (!sp || tallLock(p, key) !== undefined) return;   // bloqueado: no se mueve
  (["upper", "lower"] as PlanRow[]).forEach(row => {
    const list = ownList(p, sp.tramo, row, config);
    const pos = list.findIndex(el => el.kind === "tall" && el.key === key);
    const max = list.length - 1 - trailingBlockSize(p.tramos[sp.tramo][row]);
    const target = pos + dir;
    if (pos < 0 || target < 0 || target > max) return;
    [list[pos], list[target]] = [list[target], list[pos]];
    saveList(p, row, list, config);
  });
}

// Coloca un módulo de piso a techo donde se soltó (x en metros desde el inicio de la pared), en las dos filas.
export function placeTall(p: ModulePlan, key: string, x: number, config: any) {
  const sp = activeSpecials(p, config).find(s => s.key === key);
  if (!sp || tallLock(p, key) !== undefined) return;   // bloqueado: no se mueve
  const widthOf = (el: OwnEl) => el.kind === "mod" ? el.mod.width : (activeSpecials(p, config).find(s => s.key === el.key)?.w || 0);
  (["upper", "lower"] as PlanRow[]).forEach(row => {
    const prefix = rowItems(p, sp.tramo, row, config).filter(i => i.fromPrev).reduce((a, i) => a + i.width, 0);
    const list = ownList(p, sp.tramo, row, config).filter(el => !(el.kind === "tall" && el.key === key));
    let pos = prefix, at = 0;
    for (const el of list) { const w = widthOf(el); if (pos + w / 2 < x) at++; pos += w; }
    const max = list.length - trailingBlockSize(p.tramos[sp.tramo][row]);
    list.splice(Math.max(0, Math.min(at, max)), 0, { kind: "tall", key });
    saveList(p, row, list, config);
  });
}

type DropTarget = { kind: "mod"; id: string } | { kind: "tall"; key: string };

// Coloca un elemento (módulo o módulo de piso a techo) con su borde izquierdo en `start` (m desde el inicio de la pared) en UNA fila.
// Los demás elementos no se mueven: el lugar que deja se vuelve espacio libre y, si el destino está libre, el elemento queda ahí.
// Solo si el hueco es más pequeño que el elemento se empujan los vecinos hacia la derecha.
function dropInRow(p: ModulePlan, t: number, row: PlanRow, target: DropTarget, start: number, config: any, cuts: number[]) {
  const arr = p.tramos[t][row];
  let list = ownList(p, t, row, config);
  const isTarget = (el: OwnEl) => target.kind === "mod" ? (el.kind === "mod" && el.mod.id === target.id) : (el.kind === "tall" && el.key === target.key);
  const idx0 = list.findIndex(isTarget);
  if (idx0 < 0) return;
  // Un módulo bloqueado no se arrastra: primero hay que desbloquearlo (o darle otra ubicación exacta)
  if (target.kind === "mod" && list[idx0].kind === "mod" && (list[idx0] as { mod: PlanModule }).mod.lockAt !== undefined) return;
  if (target.kind === "tall" && tallLock(p, target.key) !== undefined) return;
  const widthOf = (el: OwnEl) => el.kind === "mod" ? el.mod.width : (activeSpecials(p, config).find(s => s.key === el.key)?.w || 0);
  const gapOf = (el: OwnEl) => el.kind === "mod" ? Math.max(0, el.mod.gap || 0) : tallGap(p, row, el.key);
  const setGap = (el: OwnEl, g: number) => {
    g = round2(Math.max(0, g));
    if (el.kind === "mod") { if (g > 0) el.mod.gap = g; else delete el.mod.gap; }
    else {
      const sp = activeSpecials(p, config).find(s => s.key === el.key);
      const cur = p.specialPos?.[el.key] || { u: tallPos(p, sp?.tramo ?? 0, "upper", el.key), l: tallPos(p, sp?.tramo ?? 0, "lower", el.key) };
      p.specialPos = { ...(p.specialPos || {}), [el.key]: row === "upper" ? { ...cur, gu: g } : { ...cur, gl: g } };
    }
  };
  const el = list[idx0];
  const w = widthOf(el);
  // 1) sacar el elemento: su lugar pasa a ser espacio libre del siguiente
  const next0 = list[idx0 + 1];
  // Abajo funciona como una línea de tiempo magnética: al sacar un mueble, los siguientes se corren y NO queda un hueco.
  // Arriba el hueco se conserva (los superiores no siempre están sobre un inferior, y se alinean con lo de abajo).
  if (next0 && row === "upper") setGap(next0, gapOf(next0) + w + gapOf(el));
  list = list.filter((_, i) => i !== idx0);
  // 2) posiciones actuales de los demás
  const prefix = rowItems(p, t, row, config).filter(i => i.fromPrev).reduce((a, i) => a + i.width, 0);
  const starts: number[] = [], ends: number[] = [];
  let pos = prefix;
  const trT = p.tramos[t];
  list.forEach(e => {
    if (e.kind === "mod" && e.mod.lockAt !== undefined) pos = e.mod.lockAt;
    else if (e.kind === "tall" && tallLock(p, e.key) !== undefined) pos = tallLock(p, e.key)!;
    else pos += gapOf(e);
    // El esquinero del final va SIEMPRE en la esquina de la pared (igual que en rowItems): el espacio hasta él es libre para mover los demás
    if (e.kind === "mod" && isTrailingCorner(e.mod) && trT && !trT.isIsland && trT.length > 0) pos = Math.max(pos, round2(trT.length - e.mod.width));
    starts.push(pos); pos += widthOf(e); ends.push(pos);
  });
  // 3) imán a cortes cercanos (borde izquierdo o derecho) y al inicio de la pared
  let s = Math.max(prefix, start);
  const snaps = [prefix, ...ends, ...cuts];
  let best = 0.07;
  snaps.forEach(c => {
    if (Math.abs(s - c) < best) { best = Math.abs(s - c); s = c; }
    else if (Math.abs(s + w - c) < best) { best = Math.abs(s + w - c); s = c - w; }
  });
  s = Math.max(prefix, s);
  // 4) lugar en el orden: según el centro
  const trailing = trailingBlockSize(arr);
  let at = 0;
  const center = s + w / 2;
  list.forEach((e, i) => { if (starts[i] + widthOf(e) / 2 < center) at = i + 1; });
  at = Math.max(0, Math.min(at, list.length - trailing));
  // El esquinero del final (y su compensación) conservan su lugar al final de la pared
  if (el.kind === "mod") {
    const lastEl = list[list.length - 1];
    if (isTrailingCorner(el.mod)) at = list.length;
    else if (el.mod.autoRole === "cornerFill" && lastEl?.kind === "mod" && isTrailingCorner(lastEl.mod)) at = list.length - 1;
  }
  // 5) acomodar en el hueco
  const tl = p.tramos[t].length;
  const esFijo = (e?: OwnEl) => !!e && ((e.kind === "mod" && e.mod.lockAt !== undefined) || (e.kind === "tall" && tallLock(p, e.key) !== undefined));   // ventana o módulo bloqueado: no se mueve ni se atraviesa
  const hueco = (a: number) => {
    const pe = a > 0 ? ends[a - 1] : prefix;
    const ns = a < list.length ? starts[a] : Infinity;
    const lim = a < list.length ? ns : (tl > 0 && tl >= pe + w - 1e-9 ? tl : Infinity);
    return { pe, ns, lim };
  };
  // Si el hueco elegido es más chico que el mueble y lo que sigue es una ventana, se salta al otro lado de ella (nunca se suelta encima)
  { let h = hueco(at); let guard = 0; while (h.lim - h.pe < w - 1e-9 && esFijo(list[at]) && guard++ < 6) { at++; h = hueco(at); } }
  const { pe: prevEnd, ns: nextStart, lim: limit } = hueco(at);
  const hole = limit - prevEnd;
  const fits = hole >= w - 1e-9;
  if (fits) {
    s = Math.min(Math.max(s, prevEnd), limit - w);
    // Imán: si queda a menos de 0.60 m de su vecino (la ventana, otro módulo, el esquinero o el tope de la pared), se pega: así no quedan huecos por imprecisión
    const MAG = 0.60;
    const left = s - prevEnd, right = limit - (s + w);
    if (left <= MAG && (right > MAG || left <= right)) s = prevEnd;
    else if (right <= MAG && isFinite(limit)) s = limit - w;
  } else s = prevEnd;
  const nextEl = list[at];
  if (nextEl) setGap(nextEl, (nextEl.kind === "mod" && isTrailingCorner(nextEl.mod)) ? 0 : fits ? nextStart - (s + w) : 0);
  setGap(el, s - prevEnd);
  list.splice(at, 0, el);
  saveList(p, row, list, config);
  // 6) el arreglo de módulos propios debe reflejar el nuevo orden
  if (target.kind === "mod") {
    const mods = list.filter((e): e is Extract<OwnEl, { kind: "mod" }> => e.kind === "mod").map(e => e.mod);
    const tailMods = arr.filter(m => !mods.includes(m));
    p.tramos[t][row] = [...mods, ...tailMods];
  }
}

// Da la ubicación exacta (m desde el inicio de la pared) a un módulo y lo bloquea ahí; `null` lo desbloquea.
export function setModuleLock(p: ModulePlan, t: number, row: PlanRow, id: string, at: number | null, config: any) {
  const m = p.tramos[t]?.[row].find(x => x.id === id);
  if (!m) return;
  if (at === null) {
    const cur = rowItems(p, t, row, config).find(i => i.mod?.id === id);
    delete m.lockAt;
    if (cur) m.manual = true;
    return;
  }
  if (m.key === "ventana") { m.lockAt = Math.max(0, round2(at)); return; }
  // Cualquier otro módulo: se coloca donde se pidió (en su lugar del orden, con el imán a los vecinos) y queda BLOQUEADO ahí:
  // ya no se corre solo ni se arrastra; los demás se acomodan a su alrededor.
  delete m.lockAt;
  dropModule(p, t, row, id, Math.max(0, round2(at)), config, true);
  const donde = rowItems(p, t, row, config).find(i => i.mod?.id === id);
  if (donde) { m.lockAt = round2(donde.start); delete m.gap; }
}

/** Da la ubicación exacta (m desde el inicio de la pared) a un módulo de piso a techo (nevera, alacena, torre…) y lo bloquea ahí; `null` lo desbloquea. */
export function setTallLock(p: ModulePlan, key: string, at: number | null, config: any) {
  const sp = activeSpecials(p, config).find(s => s.key === key);
  if (!sp) return;
  const cur = p.specialPos?.[key] || { u: tallPos(p, sp.tramo, "upper", key), l: tallPos(p, sp.tramo, "lower", key) };
  if (at === null) {
    const { lk: _quitado, ...resto } = cur;
    p.specialPos = { ...(p.specialPos || {}), [key]: resto };
    return;
  }
  // primero se desbloquea y se coloca en su lugar del orden; luego se fija donde quedó
  p.specialPos = { ...(p.specialPos || {}), [key]: (({ lk: _x, ...r }) => r)(cur) };
  placeTall(p, key, Math.max(0, round2(at)), config);
  const tr = p.tramos[sp.tramo];
  const lugar = rowItems(p, sp.tramo, "lower", config).find(i => i.kind === "tall" && i.key === key);
  if (!lugar) return;
  let x = Math.max(0, round2(at));
  // no se sale de la pared ni se monta sobre el vecino de la izquierda
  const previo = rowItems(p, sp.tramo, "lower", config).filter(i => i !== lugar && i.start + i.width <= lugar.start + 1e-9).reduce((a, i) => Math.max(a, i.start + i.width), 0);
  x = Math.max(x, previo);
  if (tr && tr.length > 0) x = Math.min(x, Math.max(0, round2(tr.length - lugar.width)));
  const sc = p.specialPos?.[key] || cur;
  p.specialPos = { ...(p.specialPos || {}), [key]: { ...sc, lk: round2(x) } };
}

// Mueve un módulo a la posición `start` (m) de su fila sin afectar a los demás.
export function dropModule(p: ModulePlan, t: number, row: PlanRow, id: string, start: number, config: any, byUser = false) {
  if (byUser && row === "upper") {
    const m = p.tramos[t].upper.find(x => x.id === id);
    // Un superior automático (extractor sobre la estufa, platero sobre el lavaplatos) es parte de su inferior: moverlo mueve el mueble COMPLETO
    if (m && m.autoOf?.length === 1 && m.alsoTramo === undefined && !CATALOG_BY_KEY[m.key]?.corner) {
      const lo = p.tramos[t].lower.find(x => x.id === m.autoOf![0]);
      const cu = rowItems(p, t, "upper", config).find(i => i.mod?.id === id);
      const cl = lo && rowItems(p, t, "lower", config).find(i => i.mod?.id === lo.id);
      if (lo && cu && cl) { dropModule(p, t, "lower", lo.id, round2(cl.start + (start - cu.start)), config, true); return; }
    }
    if (m) m.manual = true;
  }
  // Al mover un inferior, sus superiores automáticos lo acompañan (aunque antes se hubieran soltado a mano)
  if (row === "lower") p.tramos[t].upper.forEach(u => { if (u.autoOf?.includes(id) && u.alsoTramo === undefined) delete u.manual; });
  const other: PlanRow = row === "upper" ? "lower" : "upper";
  const cuts = rowItems(p, t, other, config).map(i => round2(i.start + i.width));
  dropInRow(p, t, row, { kind: "mod", id }, start, config, cuts);
}

// ¿El plano quedó peor? Un movimiento del usuario NO puede: traslapar muebles (ni caer sobre una ventana), sacar de la pared lo que sí cabía,
// ni dejar un módulo alto en lugares distintos arriba y abajo.
function problemasDeMovimiento(p: ModulePlan, config: any): Set<string> {
  const out = new Set<string>();
  p.tramos.forEach((tr, t) => {
    if (tr.isIsland) return;
    (["lower", "upper"] as PlanRow[]).forEach(r => {
      const its = rowItems(p, t, r, config).slice().sort((a, b) => a.start - b.start);
      for (let i = 1; i < its.length; i++) if (its[i].start < its[i - 1].start + its[i - 1].width - 0.006) out.add(`cruce:${t}:${r}:${its[i - 1].key}/${its[i].key}`);
      const suma = its.reduce((a, x) => a + x.width, 0);
      if (tr.length > 0 && suma <= tr.length + 0.005 && its.some(x => x.start + x.width > tr.length + 0.01)) out.add(`afuera:${t}:${r}`);
    });
    activeSpecials(p, config).filter(s => s.tramo === t).forEach(s => {
      const a = rowItems(p, t, "upper", config).find(i => i.kind === "tall" && i.key === s.key)?.start;
      const b = rowItems(p, t, "lower", config).find(i => i.kind === "tall" && i.key === s.key)?.start;
      if (a !== undefined && b !== undefined && Math.abs(a - b) > 0.02) out.add(`desalineado:${s.key}`);
    });
  });
  return out;
}

/** Aplica un movimiento del usuario (arrastrar un módulo) y lo deja solo si no empeora el plano; si lo empeora, el plano vuelve a como estaba. Devuelve si se aplicó. */
export function moverValidando(p: ModulePlan, config: any, mover: (q: ModulePlan) => void): boolean {
  const copia = JSON.parse(JSON.stringify(p)) as ModulePlan;
  const antes = problemasDeMovimiento(p, config);
  mover(p);
  try { tidyPlan(p, config); } catch { /* */ }
  const nuevos = Array.from(problemasDeMovimiento(p, config)).filter(x => !antes.has(x));
  if (nuevos.length === 0) return true;
  Object.keys(p).forEach(k => { delete (p as any)[k]; });
  Object.assign(p, copia);
  return false;
}

// Los superiores automáticos (y los módulos altos en la fila de arriba) se alinean con lo que hay abajo:
// cada superior queda sobre su inferior; lo que el usuario colocó a mano arriba se respeta.
export function alignUppers(p: ModulePlan, config: any) {
  if (p.autoUpper === false) return;
  p.tramos.forEach((tr, t) => {
    if (tr.isIsland) return;
    const prefix = rowItems(p, t, "upper", config).filter(i => i.fromPrev).reduce((a, i) => a + i.width, 0);
    const lowerStart = new Map<string, number>();
    rowItems(p, t, "lower", config).forEach(i => { lowerStart.set(i.kind === "mod" ? "m:" + i.mod!.id : "t:" + i.key, i.start); });
    const cur = new Map<string, number>();
    rowItems(p, t, "upper", config).forEach(i => { cur.set(i.kind === "mod" ? "m:" + i.mod!.id : "t:" + i.key, i.start); });
    const list = ownList(p, t, "upper", config);
    const tb = trailingBlockSize(tr.upper);
    const head = list.slice(0, list.length - tb), tail = list.slice(list.length - tb);
    const keyOf = (e: OwnEl) => e.kind === "mod" ? "m:" + e.mod.id : "t:" + e.key;
    const target = (e: OwnEl): number => {
      const k = keyOf(e);
      if (e.kind === "tall") return lowerStart.get(k) ?? cur.get(k) ?? 0;
      if (e.mod.lockAt !== undefined) return e.mod.lockAt;
      const outside = tr.length > 0 && (cur.get(k) ?? 0) + e.mod.width > tr.length + 0.005;
      if (e.mod.autoOf && (!e.mod.manual || outside)) {
        const src = lowerStart.get("m:" + e.mod.autoOf[0]);
        if (src !== undefined) return src;
      }
      return cur.get(k) ?? 0;
    };
    const widthOf = (e: OwnEl) => e.kind === "mod" ? e.mod.width : (activeSpecials(p, config).find(s => s.key === e.key)?.w || 0);
    // Si un superior automático y uno puesto a mano caen en el mismo lugar, el que puso el usuario conserva su sitio y el automático se acomoda a su lado
    const puestoPorUsuario = (e: OwnEl) => (e.kind === "tall" || !e.mod.autoOf) ? 0 : 1;
    const sorted = head.map((e, i) => ({ e, i, tg: target(e) })).sort((a, b) => a.tg - b.tg || puestoPorUsuario(a.e) - puestoPorUsuario(b.e) || a.i - b.i).map(x => x.e);
    const all = [...sorted, ...tail];
    // Posición de cada elemento = su destino; luego se corrigen los que se pasarían del largo de la pared o chocarían con una ventana o un módulo alto
    const fin = new Map<OwnEl, number>();
    { let c = prefix;
      all.forEach(e => {
        if (e.kind === "mod" && e.mod.lockAt !== undefined) { fin.set(e, e.mod.lockAt); c = e.mod.lockAt + e.mod.width; return; }
        const tg = Math.max(c, target(e));
        fin.set(e, round2(tg)); c = tg + widthOf(e);
      });
      let tope = tr.length > 0 ? tr.length : Infinity;
      for (let i = all.length - 1; i >= 0; i--) {
        const e = all[i], w = widthOf(e);
        if (tail.includes(e) || e.kind === "tall" || (e.kind === "mod" && e.mod.lockAt !== undefined)) { tope = Math.min(tope, fin.get(e)!); continue; }
        const st = fin.get(e)!;
        if (st + w > tope + 1e-9) fin.set(e, round2(Math.max(prefix, tope - w)));
        tope = Math.min(tope, fin.get(e)!);
      }
      c = prefix;
      all.forEach(e => { if (fin.get(e)! < c - 1e-9 && !(e.kind === "mod" && e.mod.lockAt !== undefined)) fin.set(e, round2(c)); c = Math.max(c, fin.get(e)! + widthOf(e)); });
    }
    let cursor = prefix;
    all.forEach(e => {
      const isTail = tail.includes(e);
      if (e.kind === "mod" && e.mod.lockAt !== undefined) { delete e.mod.gap; cursor = e.mod.lockAt + e.mod.width; return; }
      const tg = isTail ? Math.max(cursor, target(e)) : (fin.get(e) ?? target(e));
      const g = Math.max(0, round2(tg - cursor));
      if (e.kind === "mod") { if (g > 0) e.mod.gap = g; else delete e.mod.gap; }
      else {
        const sp = activeSpecials(p, config).find(s => s.key === e.key);
        const sc = p.specialPos?.[e.key] || { u: tallPos(p, sp?.tramo ?? 0, "upper", e.key), l: tallPos(p, sp?.tramo ?? 0, "lower", e.key) };
        p.specialPos = { ...(p.specialPos || {}), [e.key]: { ...sc, gu: g } };
      }
      cursor += g + widthOf(e);
    });
    // nuevo orden de los módulos propios y de los de piso a techo
    tr.upper = all.filter((e): e is Extract<OwnEl, { kind: "mod" }> => e.kind === "mod").map(e => e.mod);
    saveList(p, "upper", all, config);
  });
}

// Pasa un módulo de una pared a otra (al arrastrarlo en el 3D) y lo acomoda en `start` (m) de la pared nueva.
// No mueve esquineros (van fijos en su esquina) ni superiores a un bloque suelto (isla/barra no llevan superiores).
export function moveModuleToTramo(p: ModulePlan, fromT: number, row: PlanRow, id: string, toT: number, start: number, config: any): boolean {
  if (fromT === toT || !p.tramos[fromT] || !p.tramos[toT]) return false;
  const src = p.tramos[fromT][row];
  const i = src.findIndex(m => m.id === id);
  if (i < 0) return false;
  const m = src[i];
  const cat = CATALOG_BY_KEY[m.key];
  if (!cat || cat.corner || m.alsoTramo !== undefined || m.lockAt !== undefined || m.autoOf) return false;
  if (row === "upper" && p.tramos[toT].isIsland) return false;
  src.splice(i, 1);
  delete m.gap; delete m.manual;
  insertBeforeTrailingBlock(p.tramos[toT][row], m);
  if (row === "lower") { rebuildAutoUpper(p, fromT); rebuildAutoUpper(p, toT); }
  dropModule(p, toT, row, id, start, config, true);
  return true;
}

// Mueve un módulo de piso a techo a la posición `start` (m) en las dos filas a la vez.
export function dropTall(p: ModulePlan, key: string, start: number, config: any) {
  const sp = activeSpecials(p, config).find(s => s.key === key);
  if (!sp) return;
  dropInRow(p, sp.tramo, "upper", { kind: "tall", key }, start, config, []);
  // Abajo se usa el lugar en que quedó arriba (el módulo alto ocupa el mismo sitio en las dos filas)
  const arriba = rowItems(p, sp.tramo, "upper", config).find(i => i.kind === "tall" && i.key === key);
  dropInRow(p, sp.tramo, "lower", { kind: "tall", key }, arriba ? arriba.start : start, config, []);
}

// Ancho de todos los módulos de un tipo en una fila de un tramo (y ancho para los próximos que se agreguen).
/** Medida que llevarán los módulos NUEVOS de ese tipo. No toca los que ya están puestos (puede haber varios del mismo tipo con medidas distintas). */
export function setDefaultWidth(p: ModulePlan, key: string, w: number) {
  const cat = CATALOG_BY_KEY[key];
  if (!cat || cat.locked) return;
  p.defaultWidth = { ...(p.defaultWidth || {}), [key]: round2(w) };
}

/** Bloquea o desbloquea la medida de UN módulo (los que vienen con medida fija: estufa, extractor, nichos…). */
export function setMedidaLibre(p: ModulePlan, t: number, row: PlanRow, id: string, libre: boolean) {
  const m = p.tramos[t]?.[row].find(x => x.id === id);
  if (!m) return;
  if (libre) m.medidaLibre = true; else delete m.medidaLibre;
}

/** Pone la MISMA medida a todos los módulos de un tipo en una fila de un tramo (acción explícita: «igualar»). */
export function setTypeWidth(p: ModulePlan, t: number, row: PlanRow, key: string, w: number) {
  const cat = CATALOG_BY_KEY[key];
  if (!cat || cat.locked) return;
  p.defaultWidth = { ...(p.defaultWidth || {}), [key]: round2(w) };
  p.tramos[t][row].forEach(m => { if (m.key === key && m.autoBase === undefined) m.width = round2(w); });
  if (row === "lower") rebuildAutoUpper(p, t);
}

// Ajusta el ancho de un módulo para que su final coincida con el corte más cercano de la otra fila.
export function alignEnd(p: ModulePlan, t: number, row: PlanRow, id: string, config: any) {
  const m = p.tramos[t][row].find(x => x.id === id);
  const cat = m && CATALOG_BY_KEY[m.key];
  if (!m || !cat || medidaFija(m, cat) || m.autoBase !== undefined) return;
  const mine = rowItems(p, t, row, config).find(i => i.mod?.id === id);
  if (!mine) return;
  const otherRow: PlanRow = row === "upper" ? "lower" : "upper";
  const cuts = rowItems(p, t, otherRow, config).map(i => round2(i.start + i.width));
  const end = mine.start + m.width;
  const near = cuts.filter(x => x > mine.start + 0.1).sort((a, b) => Math.abs(a - end) - Math.abs(b - end))[0];
  if (near === undefined || Math.abs(near - end) > 0.35) return;
  let w = round2(near - mine.start);
  if (cat.min) w = Math.max(cat.min, w);
  if (cat.max) w = Math.min(cat.max, w);
  setModuleWidth(p, t, row, id, w);
}

export function addPieces(acc: Required<Pieces>, p: Pieces, times = 1) {
  (Object.keys(acc) as Array<keyof Pieces>).forEach(k => { acc[k] += (p[k] || 0) * times; });
}

// Una fila del detalle: de qué módulo sale cada pieza (y si se cuenta o no porque va sin pintar)
export interface DetailRow {
  t: number; tramo: string; row: PlanRow | "tall" | "extra";
  id?: string; key: string; label: string; width?: number;
  painted: boolean; noPieces?: boolean;
  pieces: Pieces & { special?: number };
}

export interface PlanResult {
  detail: DetailRow[];
  // Cantidades para COBRAR el pintado: igual que `pieces`, pero las puertas de nichos y de la torre de hornos
  // (de tamaño de mueble superior) se cobran como puertas superiores; las alacenas, como puertas de alacena.
  priced: Required<Pieces>;
  pieces: Required<Pieces> & { special: number };
  extraPaint: { latIsla: number; puertaElectro: number; puertaNevera: number }; // piezas extra con precio propio
  modules: Array<{ key: string; label: string; qty: number; widths: number[] }>;
  warnings: string[];
}

export function computePlan(rawPlan: any, config: any): PlanResult {
  const plan = normalizePlan(rawPlan, config);
  const acc: Required<Pieces> = { up: 0, lo: 0, al: 0, ca: 0, es: 0, go: 0, lat: 0 };
  const counted = new Map<string, { label: string; widths: number[] }>();
  const warnings: string[] = [];
  const detail: DetailRow[] = [];

  plan.tramos.forEach((tr, t) => {
    (["upper", "lower"] as PlanRow[]).forEach(row => {
      (tr[row] || []).forEach(m => {
        const cat = CATALOG_BY_KEY[m.key];
        if (!cat) return;
        if (!cat.noPieces) {
          const e = counted.get(m.key) || { label: cat.label, widths: [] };
          e.widths.push(m.width); counted.set(m.key, e);
        }
        if (!cat.noPieces && isPainted(plan, m, row)) addPieces(acc, cat.pieces(m.width, m));
        detail.push({ t, tramo: tr.name, row, id: m.id, key: m.key, label: cat.label, width: m.width, painted: !cat.noPieces && isPainted(plan, m, row), noPieces: cat.noPieces, pieces: cat.noPieces ? {} : cat.pieces(m.width, m) });
        // El espacio de repisas es un mueble normal sin puertas (hasta 3 entrepaños): no hace falta indicar cuántas lleva
        if (cat.min && m.width < cat.min - 1e-9) warnings.push(`${tr.name}: ${cat.short} no debería medir menos de ${cat.min.toFixed(2)} m.`);
        if (cat.max && m.width > cat.max + 1e-9) warnings.push(`${tr.name}: ${cat.short} normalmente no pasa de ${cat.max.toFixed(2)} m.`);
      });
      if (tr.isIsland && row === "upper") return;
      const used = rowUsed(plan, t, row, config);
      const endAt = rowEnd(plan, t, row, config);
      const label = `${tr.name} · ${row === "upper" ? "superiores" : "inferiores"}`;
      if (tr.length > 0 && used > tr.length + 0.005) warnings.push(`${label}: te pasas ${(used - tr.length).toFixed(2)} m del largo de la pared.`);
      else if (tr.length > 0 && endAt > tr.length + 0.005) warnings.push(`${label}: hay un módulo que se sale de la pared (llega a ${endAt.toFixed(2)} m y la pared mide ${tr.length.toFixed(2)} m). Arrástralo hacia la izquierda.`);
    });

    // Avisos: el lavaplatos debe llevar platero encima y la estufa extractor
    if (!tr.isIsland) {
      const upI = rowItems(plan, t, "upper", config), loI = rowItems(plan, t, "lower", config);
      // El lavaplatos NO siempre lleva el platero encima (con una ventana, por ejemplo, el platero va en otro lugar de la pared): no se avisa
      loI.filter(i => i.kind === "mod" && !i.fromPrev && ["moduloEstufaPuerta", "moduloEstufaHorno"].includes(i.key)).forEach(i => {
        if (!upI.some(u => (u.key === "moduloExtractor" || u.key === "moduloExtractorMicroondas") && Math.abs(u.start - i.start) < 0.05)) warnings.push(`${tr.name}: la estufa no tiene extractor encima. Toca "+" en la tarjeta Extractor para ponerlo.`);
      });
    }
    if (!tr.isIsland) {
      const up = rowItems(plan, t, "upper", config), lo = rowItems(plan, t, "lower", config);
      const pos = (seq: RowItem[], keys: string[]) => seq.find(s => keys.includes(s.key))?.start;
      // Una ventana bloqueada no puede quedar cruzada con otro módulo de su línea
      (["upper", "lower"] as PlanRow[]).forEach(r => {
        const its = rowItems(plan, t, r, config);
        its.filter(i => i.kind === "mod" && i.mod!.lockAt !== undefined).forEach(w => {
          const hit = its.find(o => o !== w && o.start < w.start + w.width - 0.01 && o.start + o.width > w.start + 0.01);
          if (hit) warnings.push(`${tr.name}: ${(hit.kind === "mod" ? CATALOG_BY_KEY[hit.key]?.short : hit.special?.label) || hit.key} se cruza con ${w.key === "ventana" ? "la ventana" : `el módulo bloqueado ${CATALOG_BY_KEY[w.key]?.short || w.key}`} (${w.start.toFixed(2)}–${(w.start + w.width).toFixed(2)} m).`);
        });
      });
      const pairs: Array<[string[], string[], string]> = [
        [["moduloExtractor", "moduloExtractorMicroondas"], ["moduloEstufaPuerta", "moduloEstufaHorno"], "El extractor y la estufa"],
      ];
      pairs.forEach(([a, b, msg]) => {
        const pa = pos(up, a), pb = pos(lo, b);
        if (pa !== undefined && pb !== undefined && Math.abs(pa - pb) > 0.02) warnings.push(`${tr.name}: ${msg} no quedan alineados (diferencia ${Math.abs(pa - pb).toFixed(2)} m).`);
      });
    }
  });

  // Los módulos de piso a techo deben quedar en el mismo lugar en las dos filas
  activeSpecials(plan, config).forEach(s => {
    if (plan.tramos[s.tramo]?.isIsland) return;
    const a = rowItems(plan, s.tramo, "upper", config).find(i => i.kind === "tall" && i.key === s.key)?.start;
    const b = rowItems(plan, s.tramo, "lower", config).find(i => i.kind === "tall" && i.key === s.key)?.start;
    if (a !== undefined && b !== undefined && Math.abs(a - b) > 0.02) warnings.push(`${plan.tramos[s.tramo].name}: ${s.label} no queda alineado entre superiores e inferiores (diferencia ${Math.abs(a - b).toFixed(2)} m).`);
  });

  // Especiales de piso a techo
  activeSpecials(plan, config).forEach(s => {
    const sPainted = plan.paintKeys?.[s.key] !== false;
    if (sPainted) {
      addPieces(acc, s.pieces);
      if (s.lateral && lateralCount(plan, s.key) > 0) addPieces(acc, { [s.lateral.class]: lateralCount(plan, s.key) });
    }
    detail.push({ t: s.tramo, tramo: plan.tramos[s.tramo]?.name || "", row: "tall", key: s.key, label: s.label, width: s.w, painted: sPainted,
      pieces: { ...s.pieces, ...(s.lateral && lateralCount(plan, s.key) > 0 ? { [s.lateral.class]: lateralCount(plan, s.key) } : {}) } });
    counted.set(s.key, { label: s.label, widths: [s.w] });
  });

  // Extras (laterales, puerta alta, piezas especiales)
  const ex = plan.extras;
  acc.up += (ex.latSup || 0) + (ex.latNevera || 0);
  acc.lo += ex.latInf || 0;
  acc.al += ex.puertaAlta || 0;

  const exRows: Array<[string, Pieces & { special?: number }, number]> = [
    ["Lateral de mueble superior", { up: 1 }, ex.latSup || 0], ["Lateral de nevera (superior)", { up: 1 }, ex.latNevera || 0],
    ["Lateral de mueble inferior", { lo: 1 }, ex.latInf || 0], ["Puerta de módulo alto", { al: 1 }, ex.puertaAlta || 0], ["Piezas especiales", { special: 1 }, ex.especiales || 0],
  ];
  const extraPaint = { latIsla: Math.max(0, ex.latIsla || 0), puertaElectro: Math.max(0, ex.puertaElectro || 0), puertaNevera: Math.max(0, ex.puertaNevera || 0) };
  EXTRA_PAINT.forEach(e => { const n = extraPaint[e.key]; if (n > 0) detail.push({ t: -1, tramo: "Extras", row: "extra", key: "extra", label: `${n} × ${e.label}`, painted: true, pieces: {} as any }); });
  exRows.forEach(([label, pc, n]) => { if (n > 0) detail.push({ t: -1, tramo: "Extras", row: "extra", key: "extra", label: `${n} × ${label}`, painted: true, pieces: Object.fromEntries(Object.entries(pc).map(([k, v]) => [k, (v as number) * n])) as any }); });

  const priced: Required<Pieces> = { ...acc };
  activeSpecials(plan, config).forEach(s => {
    if (plan.paintKeys?.[s.key] === false) return;
    if (["nichoNevecon", "nichoNevera", "torreHornos"].includes(s.key)) { const n = s.pieces.al || 0; priced.al -= n; priced.up += n; }
  });

  const modules = Array.from(counted.entries()).map(([key, v]) => ({ key, label: v.label, qty: v.widths.length, widths: v.widths }));
  return { detail, priced, pieces: { ...acc, special: ex.especiales || 0 }, extraPaint, modules, warnings };
}

// Casillas de "Muebles que lleva la cocina" (descripción de la cotización) a partir del plano:
// así lo que dice la cotización siempre coincide con lo que está dibujado.
export function descriptiveFromPlan(plan: any): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  (plan?.tramos || []).forEach((tr: any) => {
    [...(tr?.upper || []), ...(tr?.lower || [])].forEach((m: any) => {
      if (!m?.key || !CATALOG_BY_KEY[m.key] || CATALOG_BY_KEY[m.key].noPieces) return;
      out[m.key === "moduloLavaplatosDoble" ? "moduloLavaplatos" : m.key] = true;
    });
  });
  return out;
}

// Cantidades de módulos en el formato de `kitchenConfig.kitchenModules`, a partir del plano.
// Así la descripción y el PDF listan los módulos reales del plano.
export function kitchenModulesFromPlan(plan: any, config: any): Record<string, number> {
  const out: Record<string, number> = {};
  (plan?.tramos || []).forEach((tr: any) => {
    [...(tr?.upper || []), ...(tr?.lower || [])].forEach((m: any) => {
      const cat = m?.key ? CATALOG_BY_KEY[m.key] : undefined;
      if (!cat || cat.noPieces) return;
      const k = m.key === "moduloLavaplatosDoble" ? "moduloLavaplatos" : m.key;
      out[k] = (out[k] || 0) + 1;
    });
  });
  const np = normalizePlan(plan, config);
  let latTall = 0;
  activeSpecials(np, config).forEach(s => { if (s.key === "nichoNevecon" || s.key === "nichoNevera") latTall += lateralCount(np, s.key); });
  const ex = plan?.extras || {};
  if ((ex.latNevera || 0) + latTall > 0) out.lateralNichoNevera = (ex.latNevera || 0) + latTall;
  if ((ex.latSup || 0) > 0) out.lateralMuebleSuperior = ex.latSup;
  if ((ex.latInf || 0) > 0) out.lateralMuebleInferior = ex.latInf;
  return out;
}

// Ventanas del levantamiento → plano de módulos: cada ventana entra bloqueada en la MISMA pared y a la MISMA distancia que marcó el medidor.
// Solo estorban a los superiores las ventanas cuyo borde de arriba pasa de 1,50 m (donde arrancan los superiores: 0,90 inferiores + 0,60 salpicadero).
// No cambian el precio: la ventana es un módulo «sin mueble» (noPieces). Las puertas no entran como módulo.
export function ventanasDeLevantamiento(aberturas: any, nTramos: number): PlanModule[][] {
  const out: PlanModule[][] = Array.from({ length: Math.max(0, nTramos) }, () => []);
  (Array.isArray(aberturas) ? aberturas : []).forEach((a: any) => {
    if (a?.tipo !== "ventana") return;
    const t = Number(a.pared);
    const ancho = round2((Number(a.ancho) || 0) / 100), desde = round2((Number(a.desde) || 0) / 100);
    if (!(t >= 0 && t < nTramos) || ancho <= 0 || !ventanaEstorbaSuperiores(a)) return;
    out[t].push({ id: newId(), key: "ventana", width: ancho, lockAt: desde });
  });
  out.forEach(l => l.sort((x, y) => (x.lockAt || 0) - (y.lockAt || 0)));
  return out;
}

// Primer espacio libre (m desde el inicio de la pared) donde cabe un módulo de ese ancho en una fila; si no cabe, al final.
export function primerHueco(p: ModulePlan, t: number, row: PlanRow, width: number, config: any): number {
  const items = rowItems(p, t, row, config).slice().sort((a, b) => a.start - b.start);
  let cursor = 0;
  for (const it of items) {
    if (it.start - cursor >= width - 1e-9) break;
    cursor = Math.max(cursor, it.start + it.width);
  }
  return round2(cursor);
}

// ── Esquinas: en una cocina en L hay una (A–B) y en una en U hay dos (A–B y B–C). El esquinero pertenece a la pared que lo lleva al final y se comparte con la siguiente. ──
/** Paredes (tramos) dueñas de una esquina según la forma de la cocina: L → [0]; U → [0, 1]; las demás formas no tienen esquinas. */
export function esquinasDeLayout(layout?: string): number[] {
  return layout === "L" ? [0] : layout === "U" ? [0, 1] : [];
}

/** Gira un esquinero a la otra esquina de la cocina (en U: de A–B a B–C y al revés). Devuelve false si no se puede (una sola esquina, esquinero automático o esquina ya ocupada). */
export function girarEsquinero(p: ModulePlan, t: number, row: PlanRow, id: string, owners: number[], config: any): boolean {
  if (owners.length < 2) return false;
  const m = p.tramos[t]?.[row].find(x => x.id === id);
  if (!m || !isTrailingCorner(m) || m.autoOf) return false;
  const t2 = owners[(Math.max(0, owners.indexOf(t)) + 1) % owners.length];
  if (t2 === t || !p.tramos[t2] || p.tramos[t2].isIsland) return false;
  if (p.tramos[t2][row].some(x => x.key === m.key && isTrailingCorner(x))) return false;   // esa esquina ya tiene el suyo
  p.tramos[t][row] = p.tramos[t][row].filter(x => x.id !== id);
  m.alsoTramo = t2 + 1; delete m.gap; delete m.manual;
  p.tramos[t2][row].push(m);
  if (row === "lower") { rebuildAutoUpper(p, t); rebuildAutoUpper(p, t2); }
  void config;
  return true;
}

