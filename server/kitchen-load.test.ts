import { describe, it, expect } from "vitest";
import { cargarMesonPrincipal, cargarIsla, cargarBarra } from "../shared/kitchenLoad";
import { piedraIsla, piedraMesonPrincipal } from "../shared/mesonPrecios";

// Al abrir una cotización para editarla NO se puede perder nada de lo que traía: si se pierde el recargo por fondo o los laterales, la cotización deja de cobrar ese material.
describe("Abrir una cotización de cocina para editar conserva todo lo que traía", () => {
  const isla = { enabled: true, meters: 2, countertopType: "granito", depthSurcharge: "30percent", cantLateralesIsla: 2, incluyeRegrueso: true,
    lavaplatosTipo: "sencillo", lavaprecio: 180000, esImportado: true, precioImportadoML: 900000, incluyeSalpicaderoBajo: true, ledMLIsla: 1.5, incluyeLedIsla: true };

  it("la isla conserva el fondo del mesón (recargo), los laterales, el lavaplatos y la piedra importada", () => {
    const c = cargarIsla(isla);
    for (const [k, v] of Object.entries(isla)) expect(c[k], k).toEqual(v);
    expect(c.modulosDescriptivos).toEqual({});
  });

  it("el valor de la piedra de la isla es IGUAL antes y después de abrirla (antes se perdía el recargo por fondo y los laterales)", () => {
    expect(piedraIsla(cargarIsla(isla))).toBe(piedraIsla(isla));
    const sinRecargo = piedraIsla({ ...isla, depthSurcharge: "none", cantLateralesIsla: 0 });
    expect(piedraIsla(isla)).toBeGreaterThan(sinRecargo);   // y hay algo que perder: el recargo y los laterales suman
  });

  it("el mesón principal conserva laterales, regrueso, salpicadero alto y lavaplatos", () => {
    const ct = { type: "granito", depthSurcharge: "double", incluyeLaterales: true, cantLaterales: 2, incluyeRegrueso: true, incluyeSalpicaderoAlto: true, cantLateralesSalpicadero: 1, lavaplatosTipo: "doble", esImportado: false };
    const c = cargarMesonPrincipal(ct);
    for (const [k, v] of Object.entries(ct)) expect(c[k], k).toEqual(v);
    expect(piedraMesonPrincipal(c, 4)).toBe(piedraMesonPrincipal(ct, 4));
  });

  it("la barra conserva su piedra y sus datos; lo que falte se rellena con los valores de siempre", () => {
    const barra = { enabled: true, meters: 1.5, countertopType: "cuarzo", incluyeHerraje: true, cantPedestales: 2, reglaV2: true, esImportado: true, precioImportadoML: 1000000, depthSurcharge: "30percent" };
    const c = cargarBarra(barra);
    for (const [k, v] of Object.entries(barra)) expect(c[k], k).toEqual(v);
    expect(cargarBarra(undefined)).toMatchObject({ enabled: false, meters: 0, countertopType: "", barraAlturaLateral: 90, incluyePedestal: false, cantPedestales: 1 });
  });

  it("una cotización antigua sin esos datos sigue abriendo con los valores por defecto", () => {
    expect(cargarIsla({ enabled: true, meters: 1.2, countertopType: "granito", hasLaterals: true })).toMatchObject({ incluyeLateralesIsla: true, incluyeRegrueso: true, incluyeSalpicaderoAlto: false });
    expect(cargarMesonPrincipal({ type: "cuarzo" })).toMatchObject({ meters: 0, depthSurcharge: "none", sinMeson: false });
  });
});
