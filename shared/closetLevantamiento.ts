// Levantamiento del medidor para CLOSETS / VESTIERES (medidas en cm, como el de las cocinas). Cada closet de la visita es una «unidad» dentro de
// measurements._closet_unidades. Aquí se lee esa unidad, se pasa a metros y se arma la cotización (forma, paredes, plano de módulos inicial).
import { esquinasDeForma, nombresParedes } from "./cocinaParedes";
import {
  crearPlanCloset, normalizarPlanCloset, agregarModulo, setAnchoModulo, setParamModulo, setEsquina, resumenPared,
  CATALOGO_CLOSET_POR_CLAVE, esFormaCloset, round2, type FormaCloset, type PlanCloset, type ResolucionEsquina, type ParamKey,
} from "./closetModulePlan";

export type FrenteCloset = "corredizas" | "batientes" | "abierto" | "espejo";
export type TipoAbertura = "ventana" | "puerta" | "columna" | "viga" | "desnivel" | "otro";
export const TIPOS_ABERTURA: Array<{ key: TipoAbertura; label: string }> = [
  { key: "ventana", label: "Ventana" }, { key: "puerta", label: "Puerta" }, { key: "columna", label: "Columna" },
  { key: "viga", label: "Viga o techo bajo" }, { key: "desnivel", label: "Desnivel de piso o techo" }, { key: "otro", label: "Otro obstáculo" },
];
export interface AberturaCloset { pared: number; tipo: TipoAbertura; desde?: number; ancho?: number; alto?: number; antepecho?: number; nota?: string }   // cm
export interface GuardaraCloset { largas?: number; cortas?: number; zapatos?: number; dobladas?: number; cajones?: number; maletas?: number }
export const FRENTES_CLOSET: Array<{ key: FrenteCloset; label: string }> = [
  { key: "corredizas", label: "Puertas corredizas" }, { key: "batientes", label: "Puertas batientes" },
  { key: "abierto", label: "Concepto abierto (vestier)" }, { key: "espejo", label: "Con espejo" },
];
// Accesorios que el medidor puede marcar: son herrajes (se cobran aparte en el ítem «Herrajes»), salvo la luz LED.
export const ACCESORIOS_LEVANTAMIENTO: Array<{ key: string; label: string; herraje?: string }> = [
  { key: "elevador", label: "Colgadero elevador", herraje: "Colgadero Elevador" },
  { key: "pantalonero", label: "Pantalonero", herraje: "Pantaloneros" },
  { key: "corbatero", label: "Corbatero y cinturonero", herraje: "Corbatero" },
  { key: "joyero", label: "Joyero", herraje: "Joyero" },
  { key: "canastas", label: "Canastas extraíbles", herraje: "Canastas" },
  { key: "led", label: "Luz LED interior" },
];

export interface UnidadClosetRaw {
  ancho?: number; alto?: number; profundo?: number; zocalo?: number;                       // formato anterior (cm)
  forma?: string; paredes?: Array<{ largo?: number; alto?: number }>;     // cm
  separacion?: number; esquinas?: string[]; frente?: string; aberturas?: AberturaCloset[]; guardara?: GuardaraCloset;
  accesorios?: Record<string, boolean>; ledMl?: number; nota?: string; descripcion?: string;
}

export interface ClosetLevantamiento {
  forma: FormaCloset;
  paredes: Array<{ nombre: string; largoM: number; altoM: number }>;
  altoM: number; fondoM: number; anchoTotalM: number;
  /** altura del zócalo en metros (0,10 si el medidor no la anotó) */
  zocaloM: number;
  frente: FrenteCloset;
  esquinas: ResolucionEsquina[];
  aberturas: Array<AberturaCloset & { paredNombre: string }>;
  guardara: GuardaraCloset;
  accesorios: string[];
  ledMl: number;
  nota: string;
  /** true si solo hay las medidas del formato anterior (ancho × alto × fondo) */
  soloMedidas: boolean;
}

const cm = (n: any) => { const v = Number(n); return Number.isFinite(v) && v > 0 ? v : 0; };
const m = (n: any) => round2(cm(n) / 100);

/** Lee una unidad de closet del levantamiento. Devuelve null si no tiene ni forma ni un ancho. */
export function closetDeUnidad(u: UnidadClosetRaw | null | undefined): ClosetLevantamiento | null {
  if (!u) return null;
  const tieneForma = esFormaCloset(u.forma);
  const forma: FormaCloset = tieneForma ? (u.forma as FormaCloset) : "Lineal";
  const nombres = nombresParedes(forma);
  const paredes = nombres.map((n, i) => {
    const raw = u.paredes?.[i];
    const largo = cm(raw?.largo) || (i === 0 && !tieneForma ? cm(u.ancho) : 0);
    return { nombre: `Pared ${n}`, largoM: m(largo), altoM: m(cm(raw?.alto) || cm(u.alto)) };
  });
  const anchoTotalM = round2(paredes.reduce((s, p) => s + p.largoM, 0));
  if (anchoTotalM <= 0) return null;
  const altoM = round2(Math.max(...paredes.map((p) => p.altoM), m(u.alto)) || 2.4);
  const esq = esquinasDeForma(forma).map((_, k) => (u.esquinas?.[k] === "cruza_a" || u.esquinas?.[k] === "cruza_b" ? u.esquinas[k] : "esquinero") as ResolucionEsquina);
  const frente = (["corredizas", "batientes", "abierto", "espejo"].includes(String(u.frente)) ? u.frente : "corredizas") as FrenteCloset;
  return {
    forma, paredes: paredes.map((p) => ({ ...p, altoM: p.altoM || altoM })), altoM, fondoM: m(u.profundo) || 0.6, zocaloM: m(u.zocalo) || 0.1, anchoTotalM, frente, esquinas: esq,
    aberturas: (u.aberturas || []).filter((a) => a && a.tipo).map((a) => ({ ...a, paredNombre: `Pared ${nombres[Math.min(Math.max(0, a.pared || 0), nombres.length - 1)] || "A"}` })),
    guardara: u.guardara || {},
    accesorios: Object.entries(u.accesorios || {}).filter(([, v]) => v).map(([k]) => k),
    ledMl: cm(u.ledMl) / 100,
    nota: String(u.nota || "").trim(),
    soloMedidas: !tieneForma,
  };
}

/** Todos los closets de una visita (measurements._closet_unidades; o el formato plano anterior). */
export function closetsDeLevantamiento(measurements: Record<string, any> | null | undefined): ClosetLevantamiento[] {
  const mm = measurements || {};
  if (!mm._tipo_closet) return [];
  const units: UnidadClosetRaw[] = Array.isArray(mm._closet_unidades) && mm._closet_unidades.length
    ? mm._closet_unidades
    : [{ ancho: mm._closet_ancho, alto: mm._closet_alto, profundo: mm._closet_profundo }];
  return units.map((u) => closetDeUnidad(u)).filter((c): c is ClosetLevantamiento => !!c);
}

/** Plano de módulos inicial (vacío) con la forma, los largos, el alto y las esquinas que midió el medidor. */
export function planClosetDeLevantamiento(c: ClosetLevantamiento): PlanCloset {
  let plan = crearPlanCloset(c.forma, { alto: c.altoM, fondo: c.fondoM, largos: c.paredes.map((p) => p.largoM) });
  c.esquinas.forEach((r, k) => { plan = setEsquina(plan, k, { resolucion: r }); });
  return plan;
}

/** Configuración del closet que se crea en la cotización a partir del levantamiento (el precio lo calcula el configurador). */
export function closetConfigDeLevantamiento(c: ClosetLevantamiento): Record<string, any> {
  const accesorios: Record<string, boolean> = {};
  if (c.frente === "espejo") accesorios.espejo = true;
  return {
    type: c.fondoM < 0.4 ? "especial" : c.frente === "abierto" ? "deluxe" : "estandar",   // el concepto abierto siempre va en la gama más alta
    width: c.anchoTotalM, height: c.altoM,
    doorType: c.frente === "abierto" ? "abierto" : c.frente === "batientes" ? "batientes" : "corredizas",
    accessories: accesorios,
    incluyeLed: c.accesorios.includes("led"), ledML: c.accesorios.includes("led") ? (c.ledMl || 0) : 0,
    notes: c.nota,
    modulePlan: planClosetDeLevantamiento(c),
  };
}

// ── Sugerir distribución a partir de lo que va a guardar el cliente (cifras estimadas; todo se ajusta a mano) ─────────────
export const CAPACIDAD = {
  prendasPorMetroTubo: 12,        // prendas colgadas por metro de tubo
  paresPorZapatero: 18,           // zapatero de 0,80 m y 6 niveles
  prendasDobladasPorCubiculos: 70, // cubículos de 1,00 m (2 columnas × 6 niveles)
  cajonesPorCajonera: 4,
};

export interface Sugerencia { plan: PlanCloset; sinCupo: string[]; resumen: string[] }

/** Agrega al plano los módulos que pide `guardara`, de pared en pared, sin pasarse de lo disponible. No toca los módulos que ya existen. */
export function sugerirDistribucion(base: PlanCloset, g: GuardaraCloset): Sugerencia {
  const n = (x: any) => Math.max(0, Math.round(Number(x) || 0));
  const largas = n(g.largas), cortas = n(g.cortas), zapatos = n(g.zapatos), dobladas = n(g.dobladas), cajones = n(g.cajones), maletas = n(g.maletas);
  const pedido: Array<{ key: string; ancho?: number; params?: Partial<Record<ParamKey, number>> }> = [];
  const resumen: string[] = [];
  const dobles = Math.ceil(cortas / (2 * CAPACIDAD.prendasPorMetroTubo));
  for (let i = 0; i < dobles; i++) pedido.push({ key: "colgaderoDoble", ancho: 1.0 });
  if (cortas) resumen.push(`${cortas} prendas cortas → ${dobles} colgadero${dobles > 1 ? "s" : ""} doble${dobles > 1 ? "s" : ""}`);
  const metrosLargas = largas / CAPACIDAD.prendasPorMetroTubo;
  const sencillos = Math.ceil(metrosLargas / 0.8);
  for (let i = 0; i < sencillos; i++) pedido.push({ key: "colgaderoSencillo", ancho: 0.8 });
  if (largas) resumen.push(`${largas} prendas largas → ${sencillos} colgadero${sencillos > 1 ? "s" : ""} sencillo${sencillos > 1 ? "s" : ""}`);
  const cajoneras = Math.ceil(cajones / CAPACIDAD.cajonesPorCajonera);
  for (let i = 0; i < cajoneras; i++) pedido.push({ key: "cajonera", params: { cajones: Math.min(CAPACIDAD.cajonesPorCajonera, cajones - i * CAPACIDAD.cajonesPorCajonera) } });
  if (cajones) resumen.push(`${cajones} cajones → ${cajoneras} cajonera${cajoneras > 1 ? "s" : ""}`);
  const cubic = Math.ceil(dobladas / CAPACIDAD.prendasDobladasPorCubiculos);
  for (let i = 0; i < cubic; i++) pedido.push({ key: "cubiculos" });
  if (dobladas) resumen.push(`${dobladas} prendas dobladas → ${cubic} módulo${cubic > 1 ? "s" : ""} de cubículos`);
  const zap = Math.ceil(zapatos / CAPACIDAD.paresPorZapatero);
  for (let i = 0; i < zap; i++) pedido.push({ key: "zapatero" });
  if (zapatos) resumen.push(`${zapatos} pares de zapatos → ${zap} zapatero${zap > 1 ? "s" : ""}`);
  if (maletas > 0) { pedido.push({ key: "maletero" }); resumen.push(`${maletas} maleta${maletas > 1 ? "s" : ""} → maletero superior`); }

  let plan = JSON.parse(JSON.stringify(base)) as PlanCloset;
  const sinCupo: string[] = [];
  for (const item of pedido) {
    const cat = CATALOGO_CLOSET_POR_CLAVE[item.key];
    // primera pared donde cabe al menos su ancho mínimo
    const i = plan.paredes.findIndex((_, w) => resumenPared(plan, w).libre >= cat.min - 0.005);
    if (i < 0) { sinCupo.push(cat.label); continue; }
    const antes = plan.paredes[i].modulos.length;
    plan = agregarModulo(plan, i, item.key);
    const nuevo = plan.paredes[i].modulos[antes];
    if (item.ancho && nuevo) plan = setAnchoModulo(plan, i, nuevo.id, Math.min(item.ancho, Math.max(cat.min, resumenPared(plan, i).libre + nuevo.ancho)));
    if (item.params && nuevo) for (const [k, v] of Object.entries(item.params)) plan = setParamModulo(plan, i, nuevo.id, k as ParamKey, v as number);
  }
  return { plan: normalizarPlanCloset(plan, {}), sinCupo, resumen };
}
