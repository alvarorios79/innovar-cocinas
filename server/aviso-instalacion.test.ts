import { describe, it, expect } from "vitest";
import { mensajeAvisoInstalacion } from "../shared/avisoInstalacion";
describe("Aviso de instalación", () => {
  it("es corto e incluye día, horario, baño, escoba, recogedor y bolsas", () => {
    const m = mensajeAvisoInstalacion({ nombre: "CARLOS ENRIQUE", producto: "cocina", dia: "martes 23 de diciembre", hora: "8:00 a. m." });
    expect(m).toContain("Hola Carlos");
    expect(m).toContain("martes 23 de diciembre");
    expect(m).toMatch(/baño/); expect(m).toMatch(/[Ee]scoba/); expect(m).toMatch(/recogedor/); expect(m).toMatch(/bolsas de basura/);
    expect(m.length).toBeLessThan(700);
  });
});
