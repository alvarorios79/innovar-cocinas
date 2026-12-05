// Regla de lo INCLUIDO en el precio por m² de un closet y de lo que se cobra APARTE (adicionales).
//  • Cada pared del closet incluye: maletero, divisor, doble colgadero, entrepaños, cajonero doble y zapatero sencillo (y puertas corredizas o batientes).
//  • En una L o U cada pared lleva su conjunto; si una pared es más corta y no alcanza a llevar todo, queda compensado: los metros se cobran igual (sin descuento).
//  • Todo lo que pase de ese conjunto se cobra por unidad (precios en el Motor de Cotización, categoría «closets»). Los herrajes (joyero, pantalonero,
//    corbatero, elevador, canastas) siguen cobrándose en el ítem «Herrajes».
import type { PlanCloset } from "./closetModulePlan";
import { esquinasDeForma } from "./cocinaParedes";

export const INCLUIDO_POR_PARED = { maletero: 1, dobleColgadero: 1, entrepanos: 4, cajones: 2, zapateroSencillo: 1 } as const;
export const TEXTO_INCLUIDO_BASE = "maletero, divisor, doble colgadero, entrepaños, cajonero doble y zapatero sencillo";

export interface ExtraCloset { key: string; code: string; label: string; plural: string; unidad: string }
export const EXTRAS_CLOSET: ExtraCloset[] = [
  { key: "cajon", code: "CLOSET_EXTRA_CAJON", label: "Cajón adicional", plural: "cajones adicionales", unidad: "cajón" },
  { key: "entrepano", code: "CLOSET_EXTRA_ENTREPANO", label: "Entrepaño adicional", plural: "entrepaños adicionales", unidad: "entrepaño" },
  { key: "zapatero", code: "CLOSET_EXTRA_ZAPATERO", label: "Zapatero sencillo adicional", plural: "zapateros sencillos adicionales", unidad: "zapatero" },
  { key: "zapateroRiel", code: "CLOSET_EXTRA_ZAPATERO_RIEL", label: "Zapatero con riel", plural: "zapateros con riel", unidad: "zapatero" },
  { key: "colgaderoDoble", code: "CLOSET_EXTRA_COLGADERO_DOBLE", label: "Doble colgadero adicional", plural: "dobles colgaderos adicionales", unidad: "colgadero" },
  { key: "colgaderoSencillo", code: "CLOSET_EXTRA_COLGADERO_SENCILLO", label: "Colgadero sencillo adicional", plural: "colgaderos sencillos adicionales", unidad: "colgadero" },
  { key: "maletero", code: "CLOSET_EXTRA_MALETERO", label: "Maletero adicional", plural: "maleteros adicionales", unidad: "maletero" },
  { key: "cubiculos", code: "CLOSET_EXTRA_CUBICULOS", label: "Cubículos para ropa doblada (módulo)", plural: "módulos de cubículos", unidad: "módulo" },
  { key: "estanteria", code: "CLOSET_EXTRA_ESTANTERIA", label: "Estantería abierta decorativa (módulo)", plural: "estanterías abiertas decorativas", unidad: "módulo" },
  { key: "esquinero", code: "CLOSET_EXTRA_ESQUINERO", label: "Esquinero", plural: "esquineros", unidad: "esquinero" },
];
export const EXTRAS_POR_CLAVE: Record<string, ExtraCloset> = Object.fromEntries(EXTRAS_CLOSET.map((e) => [e.key, e]));

const cuenta = (m: { params?: Record<string, number | undefined> }, k: string, d: number) => Math.max(0, Math.round(Number(m.params?.[k] ?? d)));

/** Cantidades de cada adicional según el plano de módulos: lo que pasa del conjunto incluido en CADA pared (sin descuento si una pared lleva menos). */
export function extrasDesdePlan(plan: PlanCloset | null | undefined): Record<string, number> {
  const out: Record<string, number> = {};
  if (!plan || plan.enabled === false) return out;
  const suma = (k: string, n: number) => { if (n > 0) out[k] = (out[k] || 0) + n; };
  plan.paredes.forEach((pared) => {
    let cajones = 0, entrepanos = 0;
    const n = (key: string) => pared.modulos.filter((m) => m.key === key).length;
    pared.modulos.forEach((m) => {
      if (m.key === "cajonera") cajones += cuenta(m, "cajones", 4);
      if (m.key === "cajoneraRepisas") { cajones += cuenta(m, "cajones", 4); entrepanos += cuenta(m, "repisas", 3); }
      if (m.key === "cajoneraColgadero" || m.key === "cajoneraBandeja") cajones += cuenta(m, "cajones", m.key === "cajoneraBandeja" ? 2 : 3);
      if (m.key === "cajoneraRepisasAbajo") { cajones += cuenta(m, "cajones", 3); entrepanos += cuenta(m, "repisas", 3) + cuenta(m, "niveles", 1); }
      if (m.key === "torreMixta") { cajones += cuenta(m, "cajones", 2); entrepanos += cuenta(m, "repisas", 4) + cuenta(m, "niveles", 1); }
      if (m.key === "cubiculosCajones") cajones += cuenta(m, "cajones", 4);
      if (m.key === "entrepanos") entrepanos += cuenta(m, "repisas", 5);
      if (m.key === "torreRepisas") entrepanos += cuenta(m, "repisas", 7);
    });
    suma("cajon", Math.max(0, cajones - INCLUIDO_POR_PARED.cajones));
    suma("entrepano", Math.max(0, entrepanos - INCLUIDO_POR_PARED.entrepanos));
    suma("zapatero", Math.max(0, (n("zapatero") + n("zapateroInclinado")) - INCLUIDO_POR_PARED.zapateroSencillo));
    suma("zapateroRiel", n("zapateroRiel") + n("zapateroExtraible"));                                               // siempre aparte: no es lo mismo que el sencillo
    suma("colgaderoDoble", Math.max(0, n("colgaderoDoble") - INCLUIDO_POR_PARED.dobleColgadero));
    suma("colgaderoSencillo", n("colgaderoSencillo") + n("colgaderoZapatos"));
    suma("maletero", Math.max(0, n("maletero") - INCLUIDO_POR_PARED.maletero));
    suma("cubiculos", n("cubiculos") + n("cubiculosCajones"));
    suma("estanteria", n("estanteriaAbierta"));
  });
  esquinasDeForma(plan.forma).forEach((_, k) => { if (plan.esquinas[k]?.resolucion === "esquinero") suma("esquinero", 1); });
  return out;
}

export interface LineaExtra { key: string; label: string; cantidad: number; precio: number }
/** Líneas de adicionales con su valor unitario (precios del Motor). Solo las que tienen cantidad. */
export function lineasExtras(cant: Record<string, number> | undefined, precio: (code: string) => number): LineaExtra[] {
  return EXTRAS_CLOSET.filter((e) => Number(cant?.[e.key]) > 0).map((e) => ({ key: e.key, label: e.label, cantidad: Math.round(Number(cant![e.key])), precio: Math.round(precio(e.code) || 0) }));
}
export const totalExtras = (lineas: LineaExtra[]) => lineas.reduce((s, l) => s + l.cantidad * l.precio, 0);

const COP = (n: number) => `$${Math.round(n).toLocaleString("es-CO")}`;
/** Texto para la descripción y el PDF: «• 2 cajones adicionales ($50.000 c/u = $100.000)». */
export function textoExtras(lineas: Array<{ key: string; cantidad: number; precio: number }> | undefined): string[] {
  return (lineas || []).filter((l) => l.cantidad > 0 && EXTRAS_POR_CLAVE[l.key]).map((l) => {
    const e = EXTRAS_POR_CLAVE[l.key];
    const nombre = l.cantidad === 1 ? e.label.charAt(0).toLowerCase() + e.label.slice(1) : e.plural;
    return `• ${l.cantidad} ${nombre}${l.precio > 0 ? ` (${COP(l.precio)} c/u = ${COP(l.cantidad * l.precio)})` : ""}`;
  });
}
