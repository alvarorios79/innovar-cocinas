// Plano de módulos del closet / vestier — lógica pura (sin React). Se guarda en closetConfig.modulePlan (JSON) y NO cambia el precio:
// el closet se sigue cobrando por m² (+ LED y herrajes aparte). Sirve para armar la distribución, la descripción y la hoja del PDF.
//
// El closet se arma igual que la cocina: formas Lineal, L, U y Paralela (mismas paredes A, B, C), pero con UNA sola fila de módulos de
// piso a techo por pared. En cada esquina (L y U) se elige cómo se resuelve:
//   • «esquinero»: un módulo de esquina que ocupa `lado` metros en las dos paredes;
//   • «cruza_a» / «cruza_b»: los muebles de esa pared pasan por la esquina y la otra pared se acorta el fondo del closet.
import { esquinasDeForma, nombresParedes } from "./cocinaParedes";

export type FormaCloset = "Lineal" | "L" | "U" | "Paralela";
export type ParamKey = "cajones" | "repisas" | "niveles" | "columnas";
export interface ParamDef { key: ParamKey; label: string; min: number; max: number; def: number }
export interface ModuloCloset { id: string; key: string; ancho: number; params?: Partial<Record<ParamKey, number>> }

export interface CatalogoCloset {
  key: string; label: string; short: string;
  ancho: number; min: number; max: number;
  params?: ParamDef[];
  esquina?: boolean;                       // módulo de esquina (solo en la esquina de una L o U)
  texto: (m: ModuloCloset) => string;      // cómo se escribe en la descripción
}

const p = (m: ModuloCloset, k: ParamKey, def: number) => Math.max(0, Math.round(Number(m.params?.[k] ?? def)));
const plural = (n: number, uno: string, varios: string) => (n === 1 ? `1 ${uno}` : `${n} ${varios}`);

export const CATALOGO_CLOSET: CatalogoCloset[] = [
  // Colgaderos
  { key: "colgaderoDoble", label: "Colgadero doble", short: "Colg. doble", ancho: 1.00, min: 0.60, max: 1.50, texto: () => "Colgadero doble (dos tubos, uno sobre otro)" },
  { key: "colgaderoSencillo", label: "Colgadero sencillo (prendas largas)", short: "Colg. sencillo", ancho: 0.80, min: 0.40, max: 1.50, texto: () => "Colgadero sencillo para prendas largas" },
  { key: "colgaderoZapatos", label: "Colgadero sencillo con zapatos abajo", short: "Colg. + zapatos", ancho: 1.00, min: 0.60, max: 1.50, texto: () => "Colgadero sencillo con espacio inferior para zapatos" },
  { key: "colgaderoElevador", label: "Colgadero elevador", short: "Elevador", ancho: 0.80, min: 0.60, max: 1.20, texto: () => "Colgadero elevador (herraje aparte)" },
  // Cajones
  { key: "cajonera", label: "Cajonera", short: "Cajonera", ancho: 0.85, min: 0.40, max: 1.20,
    params: [{ key: "cajones", label: "Cajones", min: 1, max: 6, def: 4 }],
    texto: (m) => { const n = p(m, "cajones", 4); return n === 1 ? "Cajonero sencillo" : n === 2 ? "Doble cajonero" : n === 3 ? "Cajonero triple" : `Cajonero de ${n} cajones`; } },
  { key: "cajoneraRepisas", label: "Cajonera con repisas arriba", short: "Cajonera + repisas", ancho: 0.85, min: 0.50, max: 1.20,
    params: [{ key: "cajones", label: "Cajones", min: 1, max: 6, def: 4 }, { key: "repisas", label: "Repisas", min: 1, max: 8, def: 3 }],
    texto: (m) => `Cajonera de ${plural(p(m, "cajones", 4), "cajón", "cajones")} con ${plural(p(m, "repisas", 3), "repisa abierta", "repisas abiertas")} arriba` },
  // Repisas y estantes
  { key: "torreRepisas", label: "Torre de repisas abiertas", short: "Torre repisas", ancho: 0.65, min: 0.30, max: 1.00,
    params: [{ key: "repisas", label: "Repisas", min: 2, max: 14, def: 7 }], texto: (m) => `Torre de ${p(m, "repisas", 7)} repisas abiertas` },
  { key: "cubiculos", label: "Cubículos para ropa doblada", short: "Cubículos", ancho: 1.00, min: 0.40, max: 1.50,
    params: [{ key: "columnas", label: "Columnas", min: 1, max: 4, def: 2 }, { key: "niveles", label: "Niveles", min: 2, max: 10, def: 6 }],
    texto: (m) => `Cubículos para ropa doblada (${plural(p(m, "columnas", 2), "columna", "columnas")} × ${plural(p(m, "niveles", 6), "nivel", "niveles")})` },
  { key: "entrepanos", label: "Entrepaños", short: "Entrepaños", ancho: 0.80, min: 0.30, max: 1.20,
    params: [{ key: "repisas", label: "Entrepaños", min: 1, max: 12, def: 5 }], texto: (m) => `${plural(p(m, "repisas", 5), "entrepaño", "entrepaños")}` },
  { key: "zapatero", label: "Zapatero", short: "Zapatero", ancho: 0.80, min: 0.40, max: 1.20,
    params: [{ key: "niveles", label: "Niveles", min: 2, max: 12, def: 6 }], texto: (m) => `Zapatero de ${p(m, "niveles", 6)} niveles` },
  { key: "zapateroRiel", label: "Zapatero con riel (extraíble)", short: "Zapatero riel", ancho: 0.80, min: 0.40, max: 1.20,
    params: [{ key: "niveles", label: "Niveles", min: 2, max: 12, def: 5 }], texto: (m) => `Zapatero con riel (extraíble) de ${p(m, "niveles", 5)} niveles` },
  { key: "estanteriaAbierta", label: "Estantería abierta decorativa", short: "Estantería", ancho: 0.45, min: 0.25, max: 0.90,
    params: [{ key: "niveles", label: "Niveles", min: 2, max: 8, def: 4 }], texto: (m) => `Estantería abierta decorativa de ${p(m, "niveles", 4)} niveles` },
  // Variantes vistas en las fotos del Portafolio (dic 2026)
  { key: "cajoneraColgadero", label: "Cajonera con colgadero arriba", short: "Cajonera + colg.", ancho: 0.85, min: 0.50, max: 1.20,
    params: [{ key: "cajones", label: "Cajones", min: 1, max: 6, def: 3 }],
    texto: (m) => `Cajonera de ${plural(p(m, "cajones", 3), "cajón", "cajones")} con colgadero arriba` },
  { key: "cajoneraRepisasAbajo", label: "Cajonera con repisas arriba y abajo", short: "Cajonera + repisas ↑↓", ancho: 0.85, min: 0.50, max: 1.20,
    params: [{ key: "cajones", label: "Cajones", min: 1, max: 6, def: 3 }, { key: "repisas", label: "Repisas arriba", min: 1, max: 8, def: 3 }, { key: "niveles", label: "Repisas abajo", min: 1, max: 3, def: 1 }],
    texto: (m) => `Cajonera de ${plural(p(m, "cajones", 3), "cajón", "cajones")} con ${plural(p(m, "repisas", 3), "repisa abierta", "repisas abiertas")} arriba y ${plural(p(m, "niveles", 1), "repisa abierta", "repisas abiertas")} abajo` },
  { key: "cajoneraBandeja", label: "Cajonera con bandeja extraíble (pantalonero)", short: "Cajonera + bandeja", ancho: 0.85, min: 0.50, max: 1.20,
    params: [{ key: "cajones", label: "Cajones", min: 1, max: 6, def: 2 }],
    texto: (m) => `Cajonera de ${plural(p(m, "cajones", 2), "cajón", "cajones")} con bandeja extraíble encima (herraje aparte)` },
  { key: "torreMixta", label: "Torre mixta: entrepaños, cajones y entrepaño abajo", short: "Torre mixta", ancho: 0.80, min: 0.45, max: 1.20,
    params: [{ key: "repisas", label: "Entrepaños arriba", min: 1, max: 8, def: 4 }, { key: "cajones", label: "Cajones", min: 1, max: 4, def: 2 }, { key: "niveles", label: "Entrepaños abajo", min: 0, max: 3, def: 1 }],
    texto: (m) => `Torre mixta: ${plural(p(m, "repisas", 4), "entrepaño", "entrepaños")} arriba, ${plural(p(m, "cajones", 2), "cajón", "cajones")} y ${plural(p(m, "niveles", 1), "entrepaño", "entrepaños")} abajo` },
  { key: "cubiculosCajones", label: "Cubículos arriba con cajones abajo", short: "Cubículos + cajones", ancho: 1.00, min: 0.60, max: 1.50,
    params: [{ key: "columnas", label: "Columnas", min: 1, max: 4, def: 2 }, { key: "niveles", label: "Niveles de cubículos", min: 2, max: 8, def: 3 }, { key: "cajones", label: "Cajones", min: 1, max: 6, def: 4 }],
    texto: (m) => `Cubículos (${plural(p(m, "columnas", 2), "columna", "columnas")} × ${plural(p(m, "niveles", 3), "nivel", "niveles")}) con ${plural(p(m, "cajones", 4), "cajón", "cajones")} abajo` },
  { key: "zapateroInclinado", label: "Zapatero inclinado (repisas en ángulo)", short: "Zapatero inclinado", ancho: 0.65, min: 0.40, max: 1.00,
    params: [{ key: "niveles", label: "Niveles", min: 3, max: 12, def: 7 }], texto: (m) => `Zapatero inclinado de ${p(m, "niveles", 7)} niveles` },
  { key: "zapateroExtraible", label: "Zapatero extraíble inclinado (bandejas)", short: "Zapatero bandejas", ancho: 0.80, min: 0.50, max: 1.20,
    params: [{ key: "niveles", label: "Bandejas", min: 2, max: 6, def: 3 }], texto: (m) => `Zapatero extraíble de ${p(m, "niveles", 3)} bandejas inclinadas` },
  { key: "panelColgadores", label: "Panel de colgadores (ganchos)", short: "Colgadores", ancho: 0.40, min: 0.20, max: 1.00, texto: () => "Panel de colgadores con ganchos para bolsos y cinturones" },
  { key: "bancaBaja", label: "Banca o repisa baja", short: "Banca", ancho: 0.90, min: 0.50, max: 1.50, texto: () => "Banca o repisa baja (40 cm de alto)" },
  // Otros
  { key: "maletero", label: "Maletero superior", short: "Maletero", ancho: 1.00, min: 0.40, max: 1.50, texto: () => "Maletero superior" },
  { key: "espacioLibre", label: "Espacio libre", short: "Libre", ancho: 0.50, min: 0.05, max: 3.00, texto: () => "Espacio libre" },
  { key: "panelCierre", label: "Panel de cierre", short: "Panel", ancho: 0.05, min: 0.02, max: 0.20, texto: () => "Panel de cierre" },
  // Esquineros (solo en la esquina de una L o U)
  { key: "esquineroCuadrado", label: "Esquinero cuadrado abierto", short: "Esq. cuadrado", ancho: 0.60, min: 0.45, max: 1.20, esquina: true,
    params: [{ key: "niveles", label: "Niveles", min: 2, max: 10, def: 5 }], texto: (m) => `Esquinero cuadrado abierto de ${p(m, "niveles", 5)} niveles` },
  { key: "esquineroColgadero", label: "Esquinero con colgadero en L", short: "Esq. colgadero", ancho: 0.90, min: 0.60, max: 1.20, esquina: true,
    texto: () => "Esquinero con colgadero en L" },
];
export const CATALOGO_CLOSET_POR_CLAVE: Record<string, CatalogoCloset> = Object.fromEntries(CATALOGO_CLOSET.map((c) => [c.key, c]));

export type ResolucionEsquina = "esquinero" | "cruza_a" | "cruza_b";
export interface EsquinaCloset { resolucion: ResolucionEsquina; modulo?: ModuloCloset; lado: number }
export interface ParedCloset { nombre: string; largo: number; modulos: ModuloCloset[] }
export interface PlanCloset {
  enabled: boolean;
  forma: FormaCloset;
  alto: number;                 // m
  fondo: number;                // m
  paredes: ParedCloset[];       // largo en m
  esquinas: EsquinaCloset[];    // una por esquina de la forma (L: 1, U: 2)
}

export const round2 = (n: number) => Math.round((Number(n) || 0) * 100 + 1e-9) / 100;
export const newId = () => Math.random().toString(36).slice(2, 8);

export const ALTO_CLOSET_DEFECTO = 2.4;
export const FONDO_CLOSET_DEFECTO = 0.6;

const FORMAS: FormaCloset[] = ["Lineal", "L", "U", "Paralela"];
export const esFormaCloset = (f: any): f is FormaCloset => FORMAS.includes(f);

function modulo(key: string, ancho?: number): ModuloCloset {
  const c = CATALOGO_CLOSET_POR_CLAVE[key];
  const params: Partial<Record<ParamKey, number>> = {};
  c?.params?.forEach((d) => { params[d.key] = d.def; });
  return { id: newId(), key, ancho: round2(ancho ?? c?.ancho ?? 0.6), ...(c?.params ? { params } : {}) };
}

/** Plan vacío para una forma. `largos` en metros (uno por pared); si falta, 3,00 m. */
export function crearPlanCloset(forma: FormaCloset, ctx: { alto?: number; fondo?: number; largos?: number[] } = {}): PlanCloset {
  const nombres = nombresParedes(forma);
  return normalizarPlanCloset({ enabled: true, forma, alto: ctx.alto, fondo: ctx.fondo, paredes: nombres.map((n, i) => ({ nombre: `Pared ${n}`, largo: ctx.largos?.[i] ?? 3, modulos: [] })) }, {});
}

/** Deja el plan consistente con su forma (paredes y esquinas que corresponden) sin perder lo ya armado. */
export function normalizarPlanCloset(raw: any, ctx: { alto?: number; fondo?: number; forma?: string }): PlanCloset {
  const forma: FormaCloset = esFormaCloset(raw?.forma) ? raw.forma : esFormaCloset(ctx.forma) ? ctx.forma : "Lineal";
  const nombres = nombresParedes(forma);
  const fondo = round2(Number(raw?.fondo) || ctx.fondo || FONDO_CLOSET_DEFECTO);
  const base: any[] = Array.isArray(raw?.paredes) ? raw.paredes : [];
  const paredes: ParedCloset[] = nombres.map((n, i) => ({
    nombre: `Pared ${n}`,
    largo: round2(Number(base[i]?.largo) > 0 ? Number(base[i].largo) : 3),
    modulos: (Array.isArray(base[i]?.modulos) ? base[i].modulos : [])
      .filter((m: any) => CATALOGO_CLOSET_POR_CLAVE[m?.key] && !CATALOGO_CLOSET_POR_CLAVE[m.key].esquina)
      .map((m: any) => ({ id: String(m.id || newId()), key: m.key, ancho: round2(Number(m.ancho) || CATALOGO_CLOSET_POR_CLAVE[m.key].ancho), ...(m.params ? { params: { ...m.params } } : {}) })),
  }));
  const n = esquinasDeForma(forma).length;
  const esquinasRaw: any[] = Array.isArray(raw?.esquinas) ? raw.esquinas : [];
  const esquinas: EsquinaCloset[] = Array.from({ length: n }, (_, k) => {
    const e = esquinasRaw[k] || {};
    const resolucion: ResolucionEsquina = e.resolucion === "cruza_a" || e.resolucion === "cruza_b" ? e.resolucion : "esquinero";
    const mod = e.modulo && CATALOGO_CLOSET_POR_CLAVE[e.modulo.key]?.esquina
      ? { id: String(e.modulo.id || newId()), key: e.modulo.key, ancho: round2(Number(e.modulo.ancho) || 0.6), ...(e.modulo.params ? { params: { ...e.modulo.params } } : {}) } as ModuloCloset
      : modulo("esquineroCuadrado");
    const lado = round2(Number(e.lado) > 0 ? Number(e.lado) : mod.ancho);
    return { resolucion, modulo: resolucion === "esquinero" ? { ...mod, ancho: lado } : undefined, lado };
  });
  return { enabled: raw?.enabled !== false, forma, alto: round2(Number(raw?.alto) || ctx.alto || ALTO_CLOSET_DEFECTO), fondo, paredes, esquinas };
}

/** Lo que le quita cada esquina al inicio y al final de cada pared (m). */
export function descuentosParedes(plan: PlanCloset): Array<{ ini: number; fin: number }> {
  const d = plan.paredes.map(() => ({ ini: 0, fin: 0 }));
  esquinasDeForma(plan.forma).forEach(([a, b], k) => {
    const e = plan.esquinas[k];
    if (!e) return;
    if (e.resolucion === "esquinero") { d[a].fin += e.lado; d[b].ini += e.lado; }
    else if (e.resolucion === "cruza_a") d[b].ini += plan.fondo;   // la pared A pasa por la esquina; la B se acorta el fondo del closet
    else d[a].fin += plan.fondo;                                    // la pared B pasa por la esquina; la A se acorta
  });
  return d.map((x) => ({ ini: round2(x.ini), fin: round2(x.fin) }));
}

export interface ResumenPared { largo: number; ini: number; fin: number; util: number; suma: number; libre: number; estado: "ok" | "falta" | "sobra" }
export function resumenPared(plan: PlanCloset, i: number): ResumenPared {
  const pared = plan.paredes[i];
  const d = descuentosParedes(plan)[i] || { ini: 0, fin: 0 };
  const util = round2(Math.max(0, pared.largo - d.ini - d.fin));
  const suma = round2(pared.modulos.reduce((s, m) => s + m.ancho, 0));
  const libre = round2(util - suma);
  return { largo: pared.largo, ini: d.ini, fin: d.fin, util, suma, libre, estado: Math.abs(libre) < 0.005 ? "ok" : libre > 0 ? "falta" : "sobra" };
}

const clonar = (plan: PlanCloset): PlanCloset => JSON.parse(JSON.stringify(plan));

/** Agrega un módulo al final de la pared; si no cabe entero, se achica hasta lo que quede libre (sin bajar de su mínimo). */
export function agregarModulo(plan: PlanCloset, pared: number, key: string): PlanCloset {
  const cat = CATALOGO_CLOSET_POR_CLAVE[key];
  if (!cat || cat.esquina || !plan.paredes[pared]) return plan;
  const p2 = clonar(plan);
  const libre = resumenPared(p2, pared).libre;
  const ancho = libre > 0 && libre < cat.ancho ? Math.max(cat.min, libre) : cat.ancho;
  p2.paredes[pared].modulos.push(modulo(key, ancho));
  return p2;
}
export function quitarModulo(plan: PlanCloset, pared: number, id: string): PlanCloset {
  const p2 = clonar(plan);
  if (p2.paredes[pared]) p2.paredes[pared].modulos = p2.paredes[pared].modulos.filter((m) => m.id !== id);
  return p2;
}
export function moverModulo(plan: PlanCloset, pared: number, id: string, delta: -1 | 1): PlanCloset {
  const p2 = clonar(plan);
  const arr = p2.paredes[pared]?.modulos; if (!arr) return plan;
  const i = arr.findIndex((m) => m.id === id), j = i + delta;
  if (i < 0 || j < 0 || j >= arr.length) return plan;
  [arr[i], arr[j]] = [arr[j], arr[i]];
  return p2;
}
export function setAnchoModulo(plan: PlanCloset, pared: number, id: string, ancho: number): PlanCloset {
  const p2 = clonar(plan);
  const m = p2.paredes[pared]?.modulos.find((x) => x.id === id); if (!m) return plan;
  const cat = CATALOGO_CLOSET_POR_CLAVE[m.key];
  m.ancho = round2(Math.min(cat.max, Math.max(cat.min, Number(ancho) || cat.ancho)));
  return p2;
}
export function setParamModulo(plan: PlanCloset, pared: number, id: string, key: ParamKey, valor: number): PlanCloset {
  const p2 = clonar(plan);
  const m = p2.paredes[pared]?.modulos.find((x) => x.id === id); if (!m) return plan;
  const def = CATALOGO_CLOSET_POR_CLAVE[m.key]?.params?.find((d) => d.key === key); if (!def) return plan;
  m.params = { ...(m.params || {}), [key]: Math.min(def.max, Math.max(def.min, Math.round(Number(valor) || def.def))) };
  return p2;
}
export function setLargoPared(plan: PlanCloset, pared: number, largo: number): PlanCloset {
  const p2 = clonar(plan);
  if (p2.paredes[pared]) p2.paredes[pared].largo = round2(Math.max(0.3, Number(largo) || p2.paredes[pared].largo));
  return p2;
}
export function setEsquina(plan: PlanCloset, k: number, cambios: { resolucion?: ResolucionEsquina; moduloKey?: string; lado?: number }): PlanCloset {
  const p2 = clonar(plan);
  const e = p2.esquinas[k]; if (!e) return plan;
  if (cambios.resolucion) e.resolucion = cambios.resolucion;
  if (cambios.moduloKey && CATALOGO_CLOSET_POR_CLAVE[cambios.moduloKey]?.esquina) { const m = modulo(cambios.moduloKey); e.modulo = m; e.lado = m.ancho; }
  if (cambios.lado !== undefined) { const cat = CATALOGO_CLOSET_POR_CLAVE[e.modulo?.key || "esquineroCuadrado"]; e.lado = round2(Math.min(cat.max, Math.max(cat.min, Number(cambios.lado) || cat.ancho))); }
  if (e.resolucion === "esquinero") { e.modulo = e.modulo || modulo("esquineroCuadrado"); e.modulo.ancho = e.lado; } else e.modulo = undefined;
  return p2;
}

const m2 = (n: number) => (Math.round(n * 100) / 100).toFixed(2).replace(".", ",");
const FORMA_TEXTO: Record<FormaCloset, string> = { Lineal: "en línea", L: "en L", U: "en U", Paralela: "paralelo" };

/** Líneas de «Distribución» para la descripción y el PDF: cada pared de izquierda a derecha, con su medida. */
export function lineasDistribucion(plan: PlanCloset | null | undefined): string[] {
  if (!plan || plan.enabled === false) return [];
  const hay = plan.paredes.some((p) => p.modulos.length > 0) || plan.esquinas.some((e) => e.resolucion === "esquinero");
  if (!hay) return [];
  const out: string[] = [`Distribución (closet ${FORMA_TEXTO[plan.forma]}, ${m2(plan.alto)} m de alto × ${m2(plan.fondo)} m de fondo):`];
  const esq = esquinasDeForma(plan.forma);
  plan.paredes.forEach((pared, i) => {
    out.push(`${pared.nombre} (${m2(pared.largo)} m):`);
    esq.forEach(([a, b], k) => {   // esquinas resueltas «cruzando»: se avisa en la pared que se acorta
      const e = plan.esquinas[k];
      if (b === i && e?.resolucion === "cruza_a") out.push(`  • Esquina con ${plan.paredes[a].nombre}: los muebles de ${plan.paredes[a].nombre} pasan por la esquina`);
      if (a === i && e?.resolucion === "cruza_b") out.push(`  • Esquina con ${plan.paredes[b].nombre}: los muebles de ${plan.paredes[b].nombre} pasan por la esquina`);
    });
    pared.modulos.forEach((mod) => out.push(`  • ${CATALOGO_CLOSET_POR_CLAVE[mod.key].texto(mod)} (${m2(mod.ancho)} m)`));
    esq.forEach(([a, b], k) => {   // esquinero al final de esta pared (solo si la esquina se resolvió con esquinero y esta pared es la «a»)
      const e = plan.esquinas[k];
      if (a === i && e?.resolucion === "esquinero" && e.modulo) out.push(`  • ${CATALOGO_CLOSET_POR_CLAVE[e.modulo.key].texto(e.modulo)} (${m2(e.lado)} m, esquina con ${plan.paredes[b].nombre})`);
    });
    const r = resumenPared(plan, i);
    if (r.estado === "falta") out.push(`  • Quedan ${m2(r.libre)} m por definir en esta pared`);
    if (r.estado === "sobra") out.push(`  • Ojo: los módulos exceden la pared por ${m2(-r.libre)} m`);
  });
  return out;
}

/** Datos para dibujar la hoja «Distribución del closet» del PDF (vista de frente de cada pared). */
export interface EsquemaCloset {
  forma: string; alto: number; fondo: number;
  paredes: Array<{ nombre: string; largo: number; ini: number; fin: number; libre: number; modulos: Array<{ key: string; label: string; short: string; ancho: number; params: Partial<Record<ParamKey, number>> }> }>;
  esquinas: string[];   // cómo se resolvió cada esquina, en texto
}
export function esquemaCloset(plan: PlanCloset | null | undefined): EsquemaCloset | null {
  if (!plan || plan.enabled === false) return null;
  if (!plan.paredes.some((p) => p.modulos.length > 0) && !plan.esquinas.some((e) => e.resolucion === "esquinero")) return null;
  const desc = descuentosParedes(plan);
  const esq = esquinasDeForma(plan.forma);
  return {
    forma: FORMA_TEXTO[plan.forma], alto: plan.alto, fondo: plan.fondo,
    paredes: plan.paredes.map((p, i) => ({
      nombre: p.nombre, largo: p.largo, ini: desc[i].ini, fin: desc[i].fin, libre: Math.max(0, resumenPared(plan, i).libre),
      modulos: [
        ...esq.flatMap(([a, b], k) => (b === i && plan.esquinas[k]?.resolucion === "esquinero" && plan.esquinas[k].modulo
          ? [{ key: plan.esquinas[k].modulo!.key, label: CATALOGO_CLOSET_POR_CLAVE[plan.esquinas[k].modulo!.key].short, short: CATALOGO_CLOSET_POR_CLAVE[plan.esquinas[k].modulo!.key].short, ancho: plan.esquinas[k].lado, params: plan.esquinas[k].modulo!.params || {} }] : [])),
        ...p.modulos.map((m) => ({ key: m.key, label: CATALOGO_CLOSET_POR_CLAVE[m.key].texto(m), short: CATALOGO_CLOSET_POR_CLAVE[m.key].short, ancho: m.ancho, params: m.params || {} })),
        ...esq.flatMap(([a], k) => (a === i && plan.esquinas[k]?.resolucion === "esquinero" && plan.esquinas[k].modulo
          ? [{ key: plan.esquinas[k].modulo!.key, label: CATALOGO_CLOSET_POR_CLAVE[plan.esquinas[k].modulo!.key].short, short: CATALOGO_CLOSET_POR_CLAVE[plan.esquinas[k].modulo!.key].short, ancho: plan.esquinas[k].lado, params: plan.esquinas[k].modulo!.params || {} }] : [])),
      ],
    })),
    esquinas: esq.map(([a, b], k) => {
      const e = plan.esquinas[k];
      return e?.resolucion === "esquinero" ? `Esquina ${plan.paredes[a].nombre} – ${plan.paredes[b].nombre}: ${CATALOGO_CLOSET_POR_CLAVE[e.modulo?.key || "esquineroCuadrado"].label.toLowerCase()} de ${m2(e.lado)} m`
        : `Esquina ${plan.paredes[a].nombre} – ${plan.paredes[b].nombre}: los muebles de ${plan.paredes[e?.resolucion === "cruza_b" ? b : a].nombre} pasan por la esquina`;
    }),
  };
}

// ── Colocación de los módulos en cada pared (la usan el dibujo 3D, la vista de frente y las pruebas: una sola fuente de verdad) ──────────────
export interface ColocadoCloset {
  tipo: "mod" | "esquinero";
  id: string; key: string;
  x0: number;                // metros desde el inicio de la pared
  ancho: number;
  params: Partial<Record<ParamKey, number>>;
  esquina?: number;          // índice de la esquina (solo esquineros)
  brazo?: "a" | "b";         // esquinero: el brazo que cae en esta pared (a = al final de la pared, b = al inicio)
}
/** Dónde queda cada módulo (y el brazo de cada esquinero) en la pared `i`, de izquierda a derecha. */
export function distribucionPared(plan: PlanCloset, i: number): { ini: number; fin: number; largo: number; items: ColocadoCloset[]; libre: number } {
  const pared = plan.paredes[i];
  const r = resumenPared(plan, i);
  const items: ColocadoCloset[] = [];
  esquinasDeForma(plan.forma).forEach(([a, b], k) => {
    const e = plan.esquinas[k];
    if (!e || e.resolucion !== "esquinero" || !e.modulo) return;
    if (b === i) items.push({ tipo: "esquinero", id: e.modulo.id, key: e.modulo.key, x0: 0, ancho: e.lado, params: e.modulo.params || {}, esquina: k, brazo: "b" });
    if (a === i) items.push({ tipo: "esquinero", id: e.modulo.id, key: e.modulo.key, x0: round2(pared.largo - e.lado), ancho: e.lado, params: e.modulo.params || {}, esquina: k, brazo: "a" });
  });
  let x = r.ini;
  pared.modulos.forEach((m) => { items.push({ tipo: "mod", id: m.id, key: m.key, x0: round2(x), ancho: m.ancho, params: m.params || {} }); x += m.ancho; });
  return { ini: r.ini, fin: r.fin, largo: pared.largo, items: items.sort((p, q) => p.x0 - q.x0), libre: r.libre };
}

/** En qué lugar de la lista de la pared cae un módulo soltado con su centro en `s` metros (sin contar el propio módulo si `excluirId`). */
export function indiceEnPared(plan: PlanCloset, pared: number, s: number, excluirId?: string): number {
  const r = resumenPared(plan, pared);
  let x = r.ini, n = 0;
  for (const m of plan.paredes[pared]?.modulos || []) {
    if (m.id === excluirId) continue;
    if (x + m.ancho / 2 < s) n++;
    x += m.ancho;
  }
  return n;
}

/** Pasa un módulo a otro lugar (de su misma pared o de otra). `indice` = posición en la lista de destino. Los módulos siempre quedan pegados. */
export function moverModuloA(plan: PlanCloset, dePared: number, id: string, aPared: number, indice: number): PlanCloset {
  const p2 = clonar(plan);
  const origen = p2.paredes[dePared]?.modulos, destino = p2.paredes[aPared]?.modulos;
  if (!origen || !destino) return plan;
  const i = origen.findIndex((m) => m.id === id);
  if (i < 0) return plan;
  const [mod] = origen.splice(i, 1);
  destino.splice(Math.max(0, Math.min(destino.length, Math.round(indice))), 0, mod);
  return p2;
}

/** Ventanas, puertas y obstáculos en METROS (los usa el dibujo 3D). El levantamiento los guarda en cm. */
export interface AberturaClosetM { pared: number; tipo: string; desde: number; ancho: number; alto: number; antepecho: number }
const ABERTURA_DEF: Record<string, { ancho: number; alto: number; antepecho: number }> = {
  ventana: { ancho: 120, alto: 120, antepecho: 100 }, puerta: { ancho: 90, alto: 210, antepecho: 0 },
  columna: { ancho: 30, alto: 240, antepecho: 0 }, viga: { ancho: 60, alto: 30, antepecho: 210 },
  desnivel: { ancho: 60, alto: 15, antepecho: 0 }, otro: { ancho: 40, alto: 100, antepecho: 0 },
};
export function aberturasEnMetros(lista: Array<{ pared?: number; tipo?: string; desde?: number; ancho?: number; alto?: number; antepecho?: number }> | null | undefined): AberturaClosetM[] {
  return (lista || []).filter((a) => a && a.tipo).map((a) => {
    const d = ABERTURA_DEF[a.tipo as string] || ABERTURA_DEF.otro;
    const cmOr = (v: any, def: number) => (Number(v) > 0 ? Number(v) : def);
    return { pared: Math.max(0, Number(a.pared) || 0), tipo: String(a.tipo), desde: round2((Number(a.desde) || 0) / 100), ancho: round2(cmOr(a.ancho, d.ancho) / 100), alto: round2(cmOr(a.alto, d.alto) / 100), antepecho: round2((Number(a.antepecho) >= 0 && a.antepecho !== undefined ? Number(a.antepecho) : d.antepecho) / 100) };
  });
}
