import { describe, it, expect } from "vitest";
import { closetsDeLevantamiento, closetConfigDeLevantamiento, planClosetDeLevantamiento, sugerirDistribucion } from "../shared/closetLevantamiento";
import { resumenPared, crearPlanCloset } from "../shared/closetModulePlan";

describe("Levantamiento del medidor para closets", () => {
  it("los dos vestieres del cliente (3,15 m y 5 m, en línea, concepto abierto)", () => {
    const cs = closetsDeLevantamiento({ _tipo_closet: true, _closet_unidades: [
      { forma: "Lineal", paredes: [{ largo: 315, alto: 240 }], profundo: 60, frente: "abierto" },
      { forma: "Lineal", paredes: [{ largo: 500, alto: 240 }], profundo: 60, frente: "abierto", accesorios: { led: true, pantalonero: true }, ledMl: 600 },
    ] });
    expect(cs.length).toBe(2);
    expect(cs[0].anchoTotalM).toBe(3.15);
    const cfg = closetConfigDeLevantamiento(cs[1]);
    expect(cfg).toMatchObject({ type: "deluxe", doorType: "abierto", width: 5, height: 2.4, incluyeLed: true, ledML: 6 });   // abierto = gama más alta; LED aparte
    expect(cfg.modulePlan.paredes[0].largo).toBe(5);
    expect([...cs[1].accesorios].sort()).toEqual(["led", "pantalonero"]);   // el pantalonero es un herraje (se cobra aparte)
  });

  it("formato anterior (solo ancho × alto × fondo) sigue funcionando como closet en línea", () => {
    const cs = closetsDeLevantamiento({ _tipo_closet: true, _closet_unidades: [{ ancho: 250, alto: 240, profundo: 60 }] });
    expect(cs.length).toBe(1);
    expect(cs[0].soloMedidas).toBe(true);
    expect(cs[0].forma).toBe("Lineal");
    expect(cs[0].anchoTotalM).toBe(2.5);
    expect(closetsDeLevantamiento({ _tipo_closet: true, _closet_ancho: 300, _closet_alto: 240 })[0].anchoTotalM).toBe(3);
    expect(closetsDeLevantamiento({ _closet_unidades: [{ ancho: 250 }] })).toEqual([]);   // sin marcar closet en la visita
    expect(closetsDeLevantamiento({ _tipo_closet: true, _closet_unidades: [{}] })).toEqual([]);
  });

  it("closet en L con una pared que cruza la esquina, ventana anotada y fondo reducido", () => {
    const [c] = closetsDeLevantamiento({ _tipo_closet: true, _closet_unidades: [{
      forma: "L", paredes: [{ largo: 300, alto: 250 }, { largo: 220 }], profundo: 35, esquinas: ["cruza_a"], frente: "batientes",
      aberturas: [{ pared: 1, tipo: "ventana", desde: 40, ancho: 100, alto: 120, antepecho: 90 }],
    }] });
    expect(c.paredes[1].altoM).toBe(2.5);   // si no se midió el alto de la pared B, hereda el general
    expect(c.aberturas[0].paredNombre).toBe("Pared B");
    const cfg = closetConfigDeLevantamiento(c);
    expect(cfg.type).toBe("especial");   // fondo menor de 40 cm
    expect(cfg.doorType).toBe("batientes");
    expect(planClosetDeLevantamiento(c).esquinas[0].resolucion).toBe("cruza_a");
    expect(resumenPared(planClosetDeLevantamiento(c), 1).util).toBe(1.85);   // 2,20 − 0,35 de fondo (la pared A pasa por la esquina)
  });

  it("sugerir distribución: reparte lo que va a guardar sin pasarse del espacio", () => {
    const plan = crearPlanCloset("Lineal", { largos: [5], alto: 2.4 });
    const s = sugerirDistribucion(plan, { cortas: 48, largas: 12, zapatos: 18, dobladas: 70, cajones: 8, maletas: 1 });
    const claves = s.plan.paredes[0].modulos.map((m) => m.key);
    expect(claves.filter((k) => k === "colgaderoDoble").length).toBe(2);   // 48 cortas ÷ 24 por doble
    expect(claves).toContain("colgaderoSencillo");
    expect(claves.filter((k) => k === "cajonera").length).toBeGreaterThanOrEqual(1);   // 8 cajones ÷ 4 (la segunda puede no caber)
    expect(s.resumen.length).toBeGreaterThan(3);
    expect(resumenPared(s.plan, 0).estado).not.toBe("sobra");
    expect(s.sinCupo.length).toBeGreaterThan(0);   // en 5 m no cabe todo: lo avisa, no lo mete a la fuerza
  });

  it("si cabe todo, no queda nada sin cupo y no toca lo que ya estaba armado", () => {
    const base = crearPlanCloset("Lineal", { largos: [6], alto: 2.4 });
    const s = sugerirDistribucion(base, { cortas: 24, zapatos: 18 });
    expect(s.sinCupo).toEqual([]);
    expect(s.plan.paredes[0].modulos.map((m) => m.key)).toEqual(["colgaderoDoble", "zapatero"]);
    const otra = sugerirDistribucion(s.plan, { largas: 12 });
    expect(otra.plan.paredes[0].modulos.slice(0, 2).map((m) => m.key)).toEqual(["colgaderoDoble", "zapatero"]);
  });
});
