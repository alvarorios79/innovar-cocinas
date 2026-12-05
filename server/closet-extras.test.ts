import { describe, it, expect } from "vitest";
import { crearPlanCloset, agregarModulo, setParamModulo } from "../shared/closetModulePlan";
import { extrasDesdePlan, lineasExtras, totalExtras, textoExtras } from "../shared/closetExtras";
import { lineasCloset } from "../shared/closetTexto";

const conModulos = (plan: ReturnType<typeof crearPlanCloset>, pared: number, claves: string[]) => claves.reduce((p, k) => agregarModulo(p, pared, k), plan);

describe("Closet: lo incluido en el metraje y los adicionales", () => {
  it("el conjunto estándar de una pared no genera adicionales", () => {
    let p = crearPlanCloset("Lineal", { largos: [4] });
    p = conModulos(p, 0, ["colgaderoDoble", "maletero", "zapatero", "cajonera"]);
    p = setParamModulo(p, 0, p.paredes[0].modulos[3].id, "cajones", 2);   // cajonero doble
    p = conModulos(p, 0, ["entrepanos"]);
    p = setParamModulo(p, 0, p.paredes[0].modulos[4].id, "repisas", 4);   // 4 entrepaños
    expect(extrasDesdePlan(p)).toEqual({});
  });

  it("lo que pasa del conjunto se cobra aparte: cajones, entrepaños, zapatero y colgadero de más", () => {
    let p = crearPlanCloset("Lineal", { largos: [6] });
    p = conModulos(p, 0, ["colgaderoDoble", "colgaderoDoble", "cajonera", "zapatero", "zapatero", "torreRepisas"]);
    // cajonera de 4 cajones: 2 incluidos + 2 adicionales; torre de 7 repisas: 4 incluidos + 3 adicionales
    expect(extrasDesdePlan(p)).toEqual({ cajon: 2, entrepano: 3, zapatero: 1, colgaderoDoble: 1 });
  });

  it("el zapatero con riel siempre se cobra aparte (no es lo mismo que el sencillo)", () => {
    let p = crearPlanCloset("Lineal", { largos: [4] });
    p = conModulos(p, 0, ["zapatero", "zapateroRiel"]);
    expect(extrasDesdePlan(p)).toEqual({ zapateroRiel: 1 });
  });

  it("en una L cada pared lleva su conjunto, y la pared más corta no da descuento", () => {
    let p = crearPlanCloset("L", { largos: [4, 2.5] });
    p = conModulos(p, 0, ["colgaderoDoble", "zapatero", "cajonera"]);   // pared A: 4 cajones → 2 adicionales
    p = conModulos(p, 1, ["colgaderoDoble", "zapatero"]);               // pared B: solo lo estándar (sin cajonero): nada que descontar
    expect(extrasDesdePlan(p)).toEqual({ cajon: 2, esquinero: 1 });
  });

  it("valores y texto: solo las líneas con cantidad, con su precio unitario", () => {
    const precios: Record<string, number> = { CLOSET_EXTRA_CAJON: 50000, CLOSET_EXTRA_ENTREPANO: 30000, CLOSET_EXTRA_ZAPATERO_RIEL: 0 };
    const lineas = lineasExtras({ cajon: 2, entrepano: 1, zapateroRiel: 1 }, (c) => precios[c] || 0);
    expect(totalExtras(lineas)).toBe(130000);
    const t = textoExtras(lineas);
    expect(t[0]).toContain("2 cajones adicionales");
    expect(t[0]).toContain("$100.000");
    expect(t[1]).toContain("1 entrepaño adicional");
    expect(t[2]).toBe("• 1 zapatero con riel");   // sin precio: no se inventa un valor
  });

  it("el PDF de un closet nuevo dice qué incluye el metraje y lista los adicionales con su valor", () => {
    let p = crearPlanCloset("L", { largos: [3, 2.5] });
    p = conModulos(p, 0, ["colgaderoDoble"]);
    const cc: any = { type: "premium", doorType: "corredizas", width: 5.5, height: 2.4, squareMeters: 13.2, accessories: { espejo: true }, reglaIncluido: true, modulePlan: p,
      extras: [{ key: "cajon", cantidad: 2, precio: 50000 }] };
    const t = lineasCloset(cc).join("\n");
    expect(t).toContain("Incluido en el metraje:");
    expect(t).toContain("En cada pared: maletero, divisor, doble colgadero, entrepaños, cajonero doble y zapatero sencillo, con puertas corredizas.");
    expect(t).toContain("Espejo en puertas");
    expect(t).toContain("Adicionales (se cobran aparte):");
    expect(t).toContain("2 cajones adicionales ($50.000 c/u = $100.000)");
  });

  it("los closets anteriores y el concepto abierto conservan su texto", () => {
    const viejo = lineasCloset({ type: "estandar", doorType: "batientes", width: 2, height: 2.4, squareMeters: 4.8, accessories: {} }).join("\n");
    expect(viejo).toContain("Incluye:");
    expect(viejo).not.toContain("Incluido en el metraje");
    const abierto = lineasCloset({ type: "deluxe", doorType: "abierto", width: 3, height: 2.4, squareMeters: 7.2, accessories: {}, reglaIncluido: true }).join("\n");
    expect(abierto).not.toContain("Incluido en el metraje");
  });
});

describe("módulos nuevos del Portafolio (dic 2026)", async () => {
  const { CATALOGO_CLOSET_POR_CLAVE, crearPlanCloset, agregarModulo } = await import("../shared/closetModulePlan");
  const { extrasDesdePlan } = await import("../shared/closetExtras");
  const claves = ["cajoneraColgadero", "cajoneraRepisasAbajo", "cajoneraBandeja", "torreMixta", "cubiculosCajones", "zapateroInclinado", "zapateroExtraible", "panelColgadores", "bancaBaja"];
  it("están en el catálogo y se describen", () => {
    for (const k of claves) {
      const c = CATALOGO_CLOSET_POR_CLAVE[k];
      expect(c, k).toBeTruthy();
      expect(c.texto({ id: "x", key: k, ancho: c.ancho, params: {} }).length).toBeGreaterThan(5);
    }
  });
  it("se agregan a una pared y cuentan cajones y zapateros adicionales", () => {
    let p = crearPlanCloset("Lineal", { alto: 2.4, fondo: 0.6, largos: [6] });
    for (const k of claves) p = agregarModulo(p, 0, k);
    expect(p.paredes[0].modulos.map((m) => m.key)).toEqual(claves);
    const e = extrasDesdePlan(p);
    expect(e.cajon).toBeGreaterThan(0);
    expect(e.zapatero).toBeUndefined();            // un zapatero inclinado queda dentro del sencillo incluido
    expect(e.zapateroRiel).toBe(1);        // el extraíble es aparte
    expect(e.cubiculos).toBe(1);
  });
});
