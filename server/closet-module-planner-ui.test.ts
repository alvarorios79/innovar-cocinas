import React from "react"; (globalThis as any).React = React;
import { it, expect } from "vitest";
import { renderToString } from "react-dom/server";
import { createElement } from "react";
import { ClosetModulePlanner } from "../client/src/components/ClosetModulePlanner";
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
