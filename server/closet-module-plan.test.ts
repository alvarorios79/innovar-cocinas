import { describe, it, expect } from "vitest";
import { lineasCloset } from "../shared/closetTexto";
import { buildQuotationPdfData } from "./quotation-pdf-data";
import { generateQuotationPDF } from "./pdf-generator-pdfkit";
import { readFileSync, rmSync } from "fs";
import {
  crearPlanCloset, normalizarPlanCloset, agregarModulo, quitarModulo, moverModulo, setAnchoModulo, setParamModulo, setLargoPared, setEsquina,
  resumenPared, descuentosParedes, lineasDistribucion, esquemaCloset,
} from "../shared/closetModulePlan";

describe("Plano de módulos del closet", () => {
  it("cada forma trae las paredes y esquinas de las cocinas", () => {
    expect(crearPlanCloset("Lineal").paredes.length).toBe(1);
    expect(crearPlanCloset("Lineal").esquinas.length).toBe(0);
    const l = crearPlanCloset("L"); expect(l.paredes.length).toBe(2); expect(l.esquinas.length).toBe(1);
    const u = crearPlanCloset("U"); expect(u.paredes.length).toBe(3); expect(u.esquinas.length).toBe(2);
    const par = crearPlanCloset("Paralela"); expect(par.paredes.length).toBe(2); expect(par.esquinas.length).toBe(0);
  });

  it("vestier 1 del cliente: 3,15 m en 4 módulos suma exacto", () => {
    let p = crearPlanCloset("Lineal", { largos: [3.15], alto: 2.4 });
    p = agregarModulo(p, 0, "estanteriaAbierta");
    p = agregarModulo(p, 0, "colgaderoDoble");
    p = agregarModulo(p, 0, "cajoneraRepisas");
    p = agregarModulo(p, 0, "torreRepisas");
    const ids = p.paredes[0].modulos.map((m) => m.id);
    p = setAnchoModulo(p, 0, ids[0], 0.45); p = setAnchoModulo(p, 0, ids[1], 1.2); p = setAnchoModulo(p, 0, ids[2], 0.85); p = setAnchoModulo(p, 0, ids[3], 0.65);
    const r = resumenPared(p, 0);
    expect(r.suma).toBe(3.15);
    expect(r.estado).toBe("ok");
    const t = lineasDistribucion(p).join("\n");
    expect(t).toContain("Colgadero doble");
    expect(t).toContain("Cajonera de 4 cajones con 3 repisas abiertas arriba (0,85 m)");
    expect(t).toContain("Torre de 7 repisas abiertas (0,65 m)");
  });

  it("avisa lo que falta o sobra", () => {
    let p = crearPlanCloset("Lineal", { largos: [2] });
    p = agregarModulo(p, 0, "colgaderoDoble");
    expect(resumenPared(p, 0).estado).toBe("falta");
    expect(lineasDistribucion(p).join("\n")).toContain("por definir");
    p = agregarModulo(p, 0, "cubiculos"); p = agregarModulo(p, 0, "zapatero");
    expect(resumenPared(p, 0).estado).toBe("sobra");
    expect(lineasDistribucion(p).join("\n")).toContain("exceden la pared");
  });

  it("esquina en L con esquinero: ocupa su lado en las dos paredes", () => {
    let p = crearPlanCloset("L", { largos: [3, 2.5] });
    expect(descuentosParedes(p)).toEqual([{ ini: 0, fin: 1 }, { ini: 1, fin: 0 }]);   // el esquinero nuevo es de 1,00 × 1,00
    expect(resumenPared(p, 0).util).toBe(2);
    expect(resumenPared(p, 1).util).toBe(1.5);
    p = setEsquina(p, 0, { lado: 0.9 });
    expect(resumenPared(p, 0).util).toBe(2.1);
    expect(lineasDistribucion(p).join("\n")).toContain("Esquinero cuadrado abierto de 5 niveles (0,90 m, esquina con Pared B)");
  });

  it("esquina «cruza»: una pared pasa por la esquina y la otra se acorta el fondo", () => {
    let p = crearPlanCloset("L", { largos: [3, 2.5], fondo: 0.6 });
    p = setEsquina(p, 0, { resolucion: "cruza_a" });
    expect(descuentosParedes(p)).toEqual([{ ini: 0, fin: 0 }, { ini: 0.6, fin: 0 }]);
    p = setEsquina(p, 0, { resolucion: "cruza_b" });
    expect(descuentosParedes(p)).toEqual([{ ini: 0, fin: 0.6 }, { ini: 0, fin: 0 }]);
    expect(p.esquinas[0].modulo).toBeUndefined();
  });

  it("en U hay dos esquinas y en paralelo ninguna", () => {
    const u = crearPlanCloset("U", { largos: [2.5, 3, 2.5] });
    expect(descuentosParedes(u)[1]).toEqual({ ini: 1, fin: 1 });
    expect(descuentosParedes(crearPlanCloset("Paralela"))).toEqual([{ ini: 0, fin: 0 }, { ini: 0, fin: 0 }]);
  });

  it("cambiar de forma conserva lo armado y arma lo que falta", () => {
    let p = crearPlanCloset("Lineal", { largos: [3] });
    p = agregarModulo(p, 0, "colgaderoDoble");
    const l = normalizarPlanCloset({ ...p, forma: "L" }, {});
    expect(l.paredes.length).toBe(2);
    expect(l.paredes[0].modulos.length).toBe(1);
    expect(l.esquinas.length).toBe(1);
    const back = normalizarPlanCloset({ ...l, forma: "Lineal" }, {});
    expect(back.paredes.length).toBe(1);
    expect(back.esquinas.length).toBe(0);
  });

  it("agregar achica el módulo al espacio libre y los esquineros no se agregan como módulos sueltos", () => {
    let p = crearPlanCloset("Lineal", { largos: [1.3] });
    p = agregarModulo(p, 0, "colgaderoDoble");           // 1,00 m
    p = agregarModulo(p, 0, "cajonera");                  // quedan 0,30 m: se queda en su mínimo (0,40)
    expect(p.paredes[0].modulos[1].ancho).toBe(0.4);
    expect(agregarModulo(p, 0, "esquineroCuadrado")).toBe(p);
  });

  it("parámetros, orden y borrado de módulos", () => {
    let p = crearPlanCloset("Lineal", { largos: [4] });
    p = agregarModulo(p, 0, "cajonera"); p = agregarModulo(p, 0, "zapatero");
    const [a, b] = p.paredes[0].modulos.map((m) => m.id);
    p = setParamModulo(p, 0, a, "cajones", 3);
    expect(lineasDistribucion(p).join("\n")).toContain("Cajonero triple");
    p = setParamModulo(p, 0, a, "cajones", 99);
    expect(p.paredes[0].modulos[0].params?.cajones).toBe(6);
    p = moverModulo(p, 0, b, -1);
    expect(p.paredes[0].modulos[0].key).toBe("zapatero");
    p = quitarModulo(p, 0, a);
    expect(p.paredes[0].modulos.length).toBe(1);
    p = setLargoPared(p, 0, 5);
    expect(resumenPared(p, 0).util).toBe(5);
  });

  it("la descripción del closet incluye la distribución y no repite lo que ya dice el plano", () => {
    let p = crearPlanCloset("Lineal", { largos: [3.15], alto: 2.4 });
    p = agregarModulo(p, 0, "colgaderoDoble"); p = agregarModulo(p, 0, "cajonera");
    const cc: any = { type: "deluxe", doorType: "abierto", width: 3.15, height: 2.4, squareMeters: 7.56, accessories: { dobleColgadero: true, cajonero4: true, maletero: true }, modulePlan: p };
    const t = lineasCloset(cc).join("\n");
    expect(t).toContain("Distribución (closet en línea");
    expect(t).toContain("• Maletero");                        // lo que el plano no cubre sigue en «Incluye»
    expect(t.match(/Doble colgadero|Colgadero doble/gi)?.length).toBe(1); // no se repite
  });

  it("el PDF lleva la hoja «Distribución del closet» (L con esquinero) y el esquema trae las esquinas", async () => {
    let p = crearPlanCloset("L", { largos: [3, 2.5], alto: 2.4 });
    p = agregarModulo(p, 0, "colgaderoDoble"); p = agregarModulo(p, 0, "cajonera"); p = agregarModulo(p, 1, "cubiculos"); p = agregarModulo(p, 1, "zapatero");
    const esq = esquemaCloset(p)!;
    expect(esq.paredes[0].modulos.map((m) => m.short)).toContain("Esq. cuadrado");  // el esquinero cierra la pared A
    expect(esq.esquinas[0]).toContain("Esquina Pared A – Pared B");
    const quotation: any = { id: 1, quotationNumber: "COT-2026-0001", clientId: 1, vendorName: "Martha", productType: "closet", status: "draft", validUntil: "2026-12-05", subtotal: "1000000", total: "1000000", fixedCosts: "0", createdAt: new Date().toISOString() };
    const item: any = { id: 1, itemNumber: 1, itemType: "closet", description: "x", quantity: "1", unitPrice: "1000000", totalPrice: "1000000", closetConfig: { type: "deluxe", doorType: "abierto", width: 5.5, height: 2.4, squareMeters: 13.2, accessories: {}, modulePlan: p } };
    const data: any = await buildQuotationPdfData(quotation, { id: 1, name: "Cliente Prueba" }, [item]);
    expect(data.closetSchemes.length).toBe(1);
    const out = `${process.env.TMPDIR || "/tmp"}/closet-plan-test.pdf`;
    await generateQuotationPDF(data, out);
    const buf = readFileSync(out);
    expect(buf.length).toBeGreaterThan(5000);
    rmSync(out, { force: true });
  });
});
