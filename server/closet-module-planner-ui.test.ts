import React from "react"; (globalThis as any).React = React;
import { it, expect } from "vitest";
import { renderToString } from "react-dom/server";
import { createElement } from "react";
import { ClosetModulePlanner } from "../client/src/components/ClosetModulePlanner";
import { ClosetLevantamientoForm } from "../client/src/components/ClosetLevantamientoForm";
import { crearPlanCloset, agregarModulo } from "../shared/closetModulePlan";
it("el editor de módulos del closet se dibuja (en U con sus dos esquinas) y sin distribución ofrece armarla", () => {
  let p = crearPlanCloset("U", { largos: [2.5, 3, 2.5], alto: 2.4 });
  for (const k of ["colgaderoDoble", "cajonera", "cubiculos", "zapatero", "cajoneraRepisas"]) p = agregarModulo(p, 1, k);
  const html = renderToString(createElement(ClosetModulePlanner as any, { plan: p, alto: 2.4, anchoTotal: 8, onChange: () => {} })).replace(/<!-- -->/g, "");
  expect(html).toContain("Esquina entre Pared A y Pared B");
  expect(html).toContain("Esquina entre Pared B y Pared C");
  expect(html).toContain("<svg");
  const vacio = renderToString(createElement(ClosetModulePlanner, { plan: null, alto: 2.4, anchoTotal: 3, onChange: () => {} }));
  expect(vacio).toContain("Armar distribución");
});

it("el formulario del medidor para closets se dibuja con sus paredes, esquinas y secciones", () => {
  const html = renderToString(createElement(ClosetLevantamientoForm as any, {
    unit: { forma: "U", paredes: [{ largo: 250, alto: 240 }, { largo: 300 }, { largo: 250 }], frente: "abierto", aberturas: [{ pared: 1, tipo: "ventana", ancho: 100 }], guardara: { cortas: 30 } },
    onPatch: () => {},
  })).replace(/<!-- -->/g, "");
  for (const t of ["Forma del closet", "Pared A", "Pared B", "Pared C", "Esquina entre Pared A y Pared B", "Esquina entre Pared B y Pared C", "¿Qué frente lleva?", "Ventanas, puertas y obstáculos", "¿Qué va a guardar el cliente?", "los herrajes se cobran aparte"]) expect(html).toContain(t);
});
