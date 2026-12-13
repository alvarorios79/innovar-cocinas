/**
 * El Motor de cotización es UNA sola fuente (shared/motorCotizacion.ts + muebleCocina + mesonesSolos): la usan la pantalla
 * Cotizaciones y el servidor MCP. Estas pruebas fijan los precios para que cualquier cambio de fórmula se note.
 */
import { describe, it, expect, vi } from "vitest";

const P: Record<string, number> = {
  COCINA_ML_ESTANDAR: 900000, COCINA_ML_PREMIUM: 1000000, COCINA_ML_DELUXE: 1100000, LED_ML: 180000,
  MESON_GRANITO: 750000, MESON_CUARZO: 850000, MESON_SINTERIZADO: 1200000, MESON_RECARGO_FONDO: 30, NICHO_NEVECON: 1200000,
  PIEZA_ISLA_MADERA_ML: 1200000, TRANSPORTE_IMPREVISTOS: 600000, DESMONTE_COCINA: 300000, DESMONTE_CLOSET: 200000,
  ACABADO_ALUMINIO_VIDRIO_M2: 400000, ACABADO_BISAGRA_PAR: 30000,
  CLOSET_ESTANDAR_M2: 750000, CLOSET_PREMIUM_M2: 900000, CLOSET_DELUXE_M2: 1100000, CLOSET_ESPECIAL_M2: 700000,
  PUERTA_BATIENTE_50_85: 890000, PUERTA_BATIENTE_85_110: 1100000, PUERTA_CORREDIZA_50_85: 1200000, PUERTA_CORREDIZA_85_110: 1400000,
  TV2_BASE: 2800000, TV2_PER_20CM: 500000, TV2_ALISTONADO_LADO: 150000, TV_CENTER_REPISA: 100000, PINTADO_INF: 150000, PINTADO_CAJON: 80000, TV2_PINTADO_REPISA: 60000, TV2_SOPORTE_INSTALACION: 200000,
  BANO_MUEBLE_FIJO: 240000, BANO_MUEBLE_ML: 850000, BANO_POCETA: 440000, BANO_POCETA_EXTRA: 400000,
};
const getPrice = (c: string) => P[c] ?? 0;

vi.mock("./mcp-cocina", async (orig) => {
  const real: any = await orig();
  const { applyMesonPrices } = await import("../shared/mesonPrecios");
  const { applyCocinaBase } = await import("../shared/piezasCocinaPrecios");
  return { ...real, cargarPrecios: async () => { applyMesonPrices((c) => P[c]); applyCocinaBase((c) => P[c]); return getPrice; } };
});

import { calcularCocina, calcularCloset, calcularPuerta, calcularTVv2, calcularBano } from "../shared/motorCotizacion";
import { armarProducto } from "./mcp-productos";

describe("calcularCocina (única fuente)", () => {
  const base = () => ({
    kitchenConfig: {
      shape: "premium", mlPriceCode: "COCINA_ML_PREMIUM", independentMeters: true, lowerMeters: 5.4, upperMeters: 5.4, upperPlena: true, cornerDiscountMeters: 0.6, totalMeters: 5.4,
      specialModules: { nichoNevecon: true }, countertop: { type: "granito", depthSurcharge: "none" },
      island: { enabled: true, meters: 1.5, countertopType: "" }, bar: { enabled: false, meters: 0 }, ledLighting: 4,
    }, includesFixedCosts: true, fixedCostsAmount: 600000,
  });
  it("suma muebles, módulo, mesón, isla, LED y transporte", () => {
    const r = calcularCocina(base(), getPrice);
    // (4,40+4,40)×1.000.000 + nevecón 1.200.000 + mesón (4,40−0,60)×750.000 + isla 1,5×1.200.000 + LED 4×180.000 + transporte 600.000
    expect(r.total).toBe(8800000 + 1200000 + 2850000 + 1800000 + 720000 + 600000);
    expect(r.desglose.reduce((a, d) => a + d.amount, 0)).toBe(r.total);
  });
  it("puertas de aluminio, LED de alacenas y desmonte", () => {
    const it: any = base();
    it.kitchenConfig.countertop.type = ""; it.kitchenConfig.island.enabled = false; it.kitchenConfig.ledLighting = 0; it.kitchenConfig.specialModules = {}; it.includesFixedCosts = false;
    it.kitchenConfig.dismantle = true;
    it.kitchenConfig.specialFinishes = { enabled: true, aluminumGlassDoors: [{ height: 1, width: 0.5, qty: 2 }], ledLighting: { enabled: true, meters: 2 } };
    const r = calcularCocina(it, getPrice);
    // muebles 10.800.000 + aluminio 1×0,5×2×400.000 + 1 par de bisagras ×2 + LED 2×180.000 + desmonte 300.000
    expect(r.total).toBe(10800000 + 400000 + 60000 + 360000 + 300000);
  });
});

describe("otros productos (misma fórmula que los configuradores)", () => {
  it("closet: m² × precio + desmonte + LED", () => {
    const c = calcularCloset({ type: "premium", width: 3, height: 2.4, doorType: "corredizas", includeDismantle: true, incluyeLed: true, ledMetros: 3 }, getPrice);
    expect(c.subtotal).toBeCloseTo(7.2 * 900000 + 200000 + 3 * 180000, 4);
  });
  it("puerta: rango por ancho y recargo de puerta alta", () => {
    expect(calcularPuerta({ type: "batiente", width: 80, height: 2.1, quantity: 2 }, getPrice).lineTotal).toBe(2 * 890000);
    expect(calcularPuerta({ type: "corrediza", width: 90, height: 2.5, quantity: 1 }, getPrice).lineTotal).toBe(1400000 + 350000);
  });
  it("centro de TV v2", () => {
    const c = calcularTVv2({ width: 1.8, alistonadoSides: 1, floatingShelves: 4, doors: 2, drawerFronts: 1, hasPainting: true, glassList: [], hasLedLights: true, ledMeters: 3, includeTvBracket: true, includeTransport: false, transportCost: 0 }, getPrice);
    expect(c.subtotal).toBe(3300000 + 150000 + 200000 + (2 * 150000 + 80000 + 4 * 60000) + 540000 + 200000);
  });
  it("mueble de baño: fijo + por metro de ancho", () => {
    const c = calcularBano({ width: 60, depth: 45, quantity: 1, includeMadera: true }, getPrice);
    expect(c.subtotal).toBe(750000);   // 0,60 × 0,45 m = $750.000 (regla documentada en shared/banoPrecios.ts)
  });
});

describe("armarProducto (MCP) = mismos precios", () => {
  const sinLev = async () => { throw new Error("no se usa"); };
  it("closet sin levantamiento", async () => {
    const [it] = await armarProducto({ tipo: "closet", ancho_m: 3, alto_m: 2.4, gama: "premium", puertas: "corredizas", transporte: true } as any, sinLev);
    expect(it.itemType).toBe("closet");
    expect(it.totalPrice).toBe(7.2 * 900000 + 600000);
    expect(it.includesFixedCosts).toBe(true);
  });
  it("puertas, TV, baño, mesón y pieza de cocina producen un ítem con total > 0", async () => {
    const casos: any[] = [
      { tipo: "puertas", puertas: [{ tipo: "batiente", ancho_cm: 80, alto_m: 2.1, cantidad: 2 }] },
      { tipo: "centro_tv", ancho_m: 1.6, repisas: 2, alistonado_lados: 1, puertas: 0, tapas_cajon: 0 },
      { tipo: "mueble_bano", ancho_cm: 60, fondo_cm: 45, alto_cm: 55, cantidad: 1, lavabo: "meson", piedra: "granito" },
      { tipo: "mesones", mesones: [{ tipo: "meson", material: "granito", metros: 3, lavaplatos: "sencillo" }] },
      { tipo: "pieza_cocina", pieza: "nicho_nevecon" },
      { tipo: "herrajes", herrajes: [{ nombre: "Bisagra", cantidad: 4, precio_unitario: 12000 }] },
    ];
    for (const c of casos) {
      const [it] = await armarProducto(c, sinLev);
      expect(it.totalPrice, c.tipo).toBeGreaterThan(0);
      expect(it.description.length, c.tipo).toBeGreaterThan(3);
    }
  });
});
