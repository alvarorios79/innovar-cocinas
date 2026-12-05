import { describe, it, expect } from "vitest";
import sharp from "sharp";
import { mkdirSync, writeFileSync, rmSync, statSync } from "fs";
import { buildQuotationPdfData } from "./quotation-pdf-data";
import { generateQuotationPDF } from "./pdf-generator-pdfkit";
import {
  crearPlanCloset, agregarModulo, setEsquina, distribucionPared, indiceEnPared, moverModuloA, aberturasEnMetros, resumenPared, esquemaCloset,
} from "../shared/closetModulePlan";
import { closetDeUnidad, closetConfigDeLevantamiento, sugerirDistribucion } from "../shared/closetLevantamiento";

// El 3D del closet solo lee closetConfig.modulePlan (+ puertas y ventanas): venga del levantamiento o de la cotización directa, el dibujo es el mismo.
describe("Closet 3D: colocación de los módulos", () => {
  it("L con esquinero: el módulo de la esquina ocupa sus metros al final de A y al inicio de B", () => {
    let plan = crearPlanCloset("L", { alto: 2.4, fondo: 0.6, largos: [3, 2] });
    plan = agregarModulo(plan, 0, "colgaderoDoble");
    plan = agregarModulo(plan, 1, "cajonera");
    const a = distribucionPared(plan, 0), b = distribucionPared(plan, 1);
    const ea = a.items.find((x) => x.tipo === "esquinero")!, eb = b.items.find((x) => x.tipo === "esquinero")!;
    expect(ea.brazo).toBe("a"); expect(ea.x0).toBeCloseTo(3 - ea.ancho, 2);
    expect(eb.brazo).toBe("b"); expect(eb.x0).toBe(0);
    const mod = a.items.find((x) => x.tipo === "mod")!;
    expect(mod.x0).toBe(0);                                   // en A los módulos arrancan en 0 (la esquina va al final)
    expect(b.items.find((x) => x.tipo === "mod")!.x0).toBeCloseTo(eb.ancho, 2);   // en B arrancan después del esquinero
  });

  it("cuando una pared pasa por la esquina, la otra arranca después del fondo del closet", () => {
    let plan = crearPlanCloset("L", { largos: [3, 2] });
    plan = setEsquina(plan, 0, { resolucion: "cruza_a" });
    plan = agregarModulo(plan, 1, "cajonera");
    const b = distribucionPared(plan, 1);
    expect(b.items.filter((x) => x.tipo === "esquinero")).toHaveLength(0);
    expect(b.items[0].x0).toBeCloseTo(plan.fondo, 2);
  });

  it("los módulos siempre quedan pegados y la suma cuadra con el resumen", () => {
    let plan = crearPlanCloset("Lineal", { largos: [3] });
    ["colgaderoDoble", "cajonera", "cubiculos"].forEach((k) => { plan = agregarModulo(plan, 0, k); });
    const d = distribucionPared(plan, 0);
    for (let i = 1; i < d.items.length; i++) expect(d.items[i].x0).toBeCloseTo(d.items[i - 1].x0 + d.items[i - 1].ancho, 2);
    expect(d.libre).toBeCloseTo(resumenPared(plan, 0).libre, 2);
  });
});

describe("Closet 3D: arrastrar un módulo", () => {
  const base = () => { let p = crearPlanCloset("Paralela", { largos: [3, 3] }); ["colgaderoDoble", "cajonera", "zapatero"].forEach((k) => { p = agregarModulo(p, 0, k); }); return p; };
  it("indiceEnPared cuenta los módulos cuyo centro queda antes del punto", () => {
    const p = base();
    expect(indiceEnPared(p, 0, 0.1)).toBe(0);
    expect(indiceEnPared(p, 0, 2.9)).toBe(3);
    const id = p.paredes[0].modulos[0].id;
    expect(indiceEnPared(p, 0, 2.9, id)).toBe(2);              // sin contar el propio módulo
  });
  it("reordena dentro de la pared y pasa de una pared a otra sin perder módulos", () => {
    const p = base();
    const primero = p.paredes[0].modulos[0].id;
    const r = moverModuloA(p, 0, primero, 0, 2);
    expect(r.paredes[0].modulos.map((m) => m.key)).toEqual(["cajonera", "zapatero", "colgaderoDoble"]);
    const o = moverModuloA(p, 0, primero, 1, 0);
    expect(o.paredes[0].modulos).toHaveLength(2); expect(o.paredes[1].modulos[0].id).toBe(primero);
    expect(p.paredes[0].modulos).toHaveLength(3);               // el plano original no se toca
  });
});

describe("Closet 3D: del levantamiento y directo se dibujan igual", () => {
  const unidad = { forma: "L", paredes: [{ largo: 320, alto: 250 }, { largo: 210, alto: 250 }], profundo: 60, esquinas: ["esquinero"], frente: "corredizas",
    aberturas: [{ pared: 0, tipo: "ventana", desde: 100, ancho: 120, alto: 110, antepecho: 95 }, { pared: 1, tipo: "puerta" }] } as any;
  it("el plano del levantamiento y el mismo plano armado a mano dan la misma colocación", () => {
    const c = closetDeUnidad(unidad)!;
    const desdeLev = (closetConfigDeLevantamiento(c) as any).modulePlan;
    let directo = crearPlanCloset("L", { alto: c.altoM, fondo: c.fondoM, largos: c.paredes.map((p) => p.largoM) });
    directo = setEsquina(directo, 0, { resolucion: "esquinero" });
    const quitarIds = (x: any) => JSON.parse(JSON.stringify(x, (k, v) => (k === "id" ? undefined : v)));
    expect(quitarIds(desdeLev)).toEqual(quitarIds(directo));
    [0, 1].forEach((i) => expect(quitarIds(distribucionPared(desdeLev, i))).toEqual(quitarIds(distribucionPared(directo, i))));
  });
  it("sugerir distribución sobre el plano del levantamiento llena las paredes sin pasarse", () => {
    const c = closetDeUnidad({ ...unidad, guardara: { cortas: 40, zapatos: 18, cajones: 8 } })!;
    const plan = (closetConfigDeLevantamiento(c) as any).modulePlan;
    const r = sugerirDistribucion(plan, c.guardara);
    r.plan.paredes.forEach((_, i) => expect(resumenPared(r.plan, i).libre).toBeGreaterThanOrEqual(-0.005));
    expect(esquemaCloset(r.plan)).not.toBeNull();
  });
  it("ventanas y obstáculos se pasan a metros con medidas por defecto", () => {
    const m = aberturasEnMetros(unidad.aberturas);
    expect(m[0]).toMatchObject({ pared: 0, tipo: "ventana", desde: 1, ancho: 1.2, alto: 1.1, antepecho: 0.95 });
    expect(m[1]).toMatchObject({ pared: 1, tipo: "puerta", ancho: 0.9, alto: 2.1, antepecho: 0 });
  });
});

describe("Closet 3D: PDF", () => {
  it("la hoja «Distribución del closet» lleva las fotos 3D guardadas en closetConfig.plano3d", async () => {
    const dir = ".local-uploads/quotations/plano3d"; mkdirSync(dir, { recursive: true });
    const nombres = ["prueba-closet-3d-a.jpg", "prueba-closet-3d-b.jpg", "prueba-closet-3d-c.jpg"];
    for (const [i, n] of nombres.entries()) writeFileSync(`${dir}/${n}`, await sharp({ create: { width: 1200, height: 800, channels: 3, background: { r: 40 + i * 30, g: 90, b: 110 } } }).jpeg().toBuffer());
    try {
      let plan = crearPlanCloset("L", { largos: [3, 2.5], alto: 2.4 });
      plan = agregarModulo(plan, 0, "colgaderoDoble"); plan = agregarModulo(plan, 1, "cajonera");
      const quotation: any = { id: 1, quotationNumber: "COT-TEST-C3D", clientId: 1, vendorName: "Martha", productType: "closet", status: "draft", validUntil: "2026-12-30", subtotal: "1000000", total: "1000000", transportCost: "0", discountPercent: "0", discountAmount: "0" };
      const item = (plano3d: any): any => ({ id: 1, itemNumber: 1, itemType: "closet", description: "Closet", quantity: "1", unitPrice: "1000000", totalPrice: "1000000", closetConfig: { type: "estandar", doorType: "corredizas", width: 5.5, height: 2.4, subtotal: 1000000, modulePlan: plan, ...(plano3d ? { plano3d } : {}) } });
      const con: any = await buildQuotationPdfData(quotation, { id: 1, name: "Cliente Prueba" }, [item({ urls: nombres.map((n) => `/local-uploads/quotations/plano3d/${n}`), hash: "x", at: "2026-12-05" })]);
      const sin: any = await buildQuotationPdfData(quotation, { id: 1, name: "Cliente Prueba" }, [item(null)]);
      expect(con.closetSchemes[0].imagenes3d).toHaveLength(3);
      expect(sin.closetSchemes[0].imagenes3d).toBeUndefined();
      const tmp = process.env.TMPDIR || "/tmp";
      await generateQuotationPDF(con, `${tmp}/closet-3d-con.pdf`); await generateQuotationPDF(sin, `${tmp}/closet-3d-sin.pdf`);
      expect(statSync(`${tmp}/closet-3d-con.pdf`).size).toBeGreaterThan(statSync(`${tmp}/closet-3d-sin.pdf`).size);
      rmSync(`${tmp}/closet-3d-con.pdf`, { force: true }); rmSync(`${tmp}/closet-3d-sin.pdf`, { force: true });
    } finally { nombres.forEach((n) => rmSync(`${dir}/${n}`, { force: true })); }
  });
});
