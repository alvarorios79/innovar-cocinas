import { describe, it, expect } from "vitest";
import { normalizePlan } from "@shared/kitchenModulePlan";

const largos = (p: any) => p.tramos.filter((t: any) => !t.isIsland).map((t: any) => t.length);
const suma = (p: any) => Math.round(largos(p).reduce((a: number, x: number) => a + x, 0) * 100) / 100;

describe("Largo de las paredes en cotización directa: sale del metraje", () => {
  it("lineal: la pared sigue al metraje, aunque el plano ya esté guardado", () => {
    const p1 = normalizePlan({ enabled: true, tramos: [] }, { layout: "lineal", totalMeters: 3 });
    expect(largos(p1)).toEqual([3]);
    expect(largos(normalizePlan(p1, { layout: "lineal", totalMeters: 5 }))).toEqual([5]);
  });
  it("plano activado antes de escribir el metraje: al escribirlo, la pared lo toma", () => {
    const p0 = normalizePlan({ enabled: true, tramos: [] }, { layout: "lineal", totalMeters: 0 });
    expect(largos(normalizePlan(p0, { layout: "lineal", totalMeters: 4.5 }))).toEqual([4.5]);
  });
  it("L y U: NO se inventa un reparto; cada pared queda en 0 hasta que se escribe su largo real", () => {
    expect(largos(normalizePlan({ enabled: true, tramos: [] }, { layout: "L", totalMeters: 6.4 }))).toEqual([0, 0]);
    expect(largos(normalizePlan({ enabled: true, tramos: [] }, { layout: "U", independentMeters: true, lowerMeters: 7, upperMeters: 6 }))).toEqual([0, 0, 0]);
  });
  it("lo escrito en cada pared se respeta tal cual, aunque cambie el metraje", () => {
    const base = normalizePlan({ enabled: true, tramos: [] }, { layout: "L", totalMeters: 6.4 });
    base.tramos[0].length = 3.6; base.tramos[1].length = 2.8;
    const luego = normalizePlan(base, { layout: "L", totalMeters: 9 });
    expect(largos(luego)).toEqual([3.6, 2.8]);
    expect(suma(luego)).toBe(6.4);
  });
  it("planes viejos (sin marca) no se tocan: ni el largo escrito ni el 0", () => {
    const viejo: any = { enabled: true, tramos: [{ name: "Pared A", length: 3.5, upper: [], lower: [] }, { name: "Pared B", length: 0, upper: [], lower: [] }] };
    expect(largos(normalizePlan(viejo, { layout: "L", totalMeters: 9 }))).toEqual([3.5, 0]);
  });
  it("la isla sigue tomando sus metros", () => {
    const p = normalizePlan({ enabled: true, tramos: [] }, { layout: "lineal", totalMeters: 4, island: { enabled: true, meters: 2 } });
    expect(p.tramos.map((t) => t.length)).toEqual([4, 2]);
  });
});
