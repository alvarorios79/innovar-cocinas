import * as THREE from "three";
import type { ParamKey } from "@shared/closetModulePlan";

// Dibujo demostrativo de cada módulo del closet / vestier en 3D (carcasa abierta con lo que lleva dentro: colgaderos con ropa, cajones, repisas,
// cubículos, zapateros…). Son figuras simples (cajas y cilindros) para que no pese en la tablet. El «frente» mira hacia +z.
// Origen: centro de la base del módulo. Ancho en x, alto en y, fondo en z. Es la misma convención de muebles3d.ts (cocinas).

export interface OpcionesCloset { seleccionado?: boolean; claro?: boolean }
export interface ModuloCloset3D { grupo: THREE.Group; cuerpo: THREE.Mesh }
export type FrenteCloset3D = "corredizas" | "batientes" | "abierto";

const MAT: Record<string, THREE.MeshLambertMaterial> = {};
const mat = (color: number, opacity = 1): THREE.MeshLambertMaterial => {
  const k = `${color}-${opacity}`;
  return (MAT[k] ||= new THREE.MeshLambertMaterial({ color, transparent: opacity < 1, opacity, depthWrite: opacity >= 1 }));
};
export const C = {
  carcasa: 0xe4dccb, repisa: 0xefe8d9, puerta: 0xf1ece2, gola: 0x6e5f4c, tubo: 0xb9c0c6, zapato: 0x3b3f46, zapato2: 0x7a5a3c,
  sel: 0x00e5ff, espejo: 0xbfe3f0, maletero: 0xdcd3c0, libre: 0xffc107,
};
const ROPA = [0x5b7c99, 0xb85c5c, 0x6a8f6a, 0x9a8bb5, 0xd0b25a, 0x4e5d6c, 0xc98a5e, 0x8c9aa6, 0x2f4858, 0xa7b4a0];
const DOBLADA = [0xdfe6ea, 0xb7c9d6, 0xe8d9c4, 0xc9d3b8, 0xd7c0c0];

const T = 0.018;   // grosor de los paneles

const caja = (g: THREE.Group, w: number, h: number, d: number, x: number, y: number, z: number, color: number, op = 1) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color, op));
  m.position.set(x, y, z); g.add(m); return m;
};
const tubo = (g: THREE.Group, largo: number, x: number, y: number, z: number) => {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, largo, 10), mat(C.tubo));
  m.rotation.z = Math.PI / 2; m.position.set(x, y, z); g.add(m);
};
/** Ropa colgada: prendas delgadas (de frente se ven como una hilera) desde el tubo hacia abajo */
const ropaColgada = (g: THREE.Group, wi: number, yTubo: number, largoPrenda: number, d: number, sembrar: number) => {
  const paso = 0.055, n = Math.max(1, Math.floor((wi - 0.06) / paso));
  for (let i = 0; i < n; i++) {
    const lp = largoPrenda * (0.85 + ((i * 7 + sembrar) % 5) * 0.04);
    caja(g, 0.034, lp, Math.min(0.42, d * 0.7), -wi / 2 + 0.04 + i * paso + paso / 2, yTubo - 0.03 - lp / 2, 0, ROPA[(i + sembrar) % ROPA.length]);
  }
};
const repisa = (g: THREE.Group, wi: number, y: number, d: number) => caja(g, wi, T, d - 0.01, 0, y, 0, C.repisa);
/** Zapatos sobre una repisa: cajitas oscuras en hilera */
const zapatos = (g: THREE.Group, wi: number, y: number, d: number, sembrar = 0) => {
  const n = Math.max(1, Math.min(4, Math.floor(wi / 0.2)));
  for (let i = 0; i < n; i++) caja(g, 0.17, 0.09, Math.min(0.3, d * 0.55), -wi / 2 + (wi / n) * (i + 0.5), y + T / 2 + 0.045, 0.02, (i + sembrar) % 2 ? C.zapato2 : C.zapato);
};
const dobladas = (g: THREE.Group, w: number, y: number, d: number, k: number) => {
  const pilas = Math.max(1, Math.floor(w / 0.3));
  for (let i = 0; i < pilas; i++) { const alto = 0.1 + ((i + k) % 3) * 0.05; caja(g, Math.min(0.26, w / pilas - 0.03), alto, Math.min(0.32, d * 0.6), -w / 2 + (w / pilas) * (i + 0.5), y + alto / 2, 0.03, DOBLADA[(i + k) % DOBLADA.length]); }
};
/** Cajón: frente con su gola (canal para los dedos, sin manijas) */
const cajon = (g: THREE.Group, w: number, h: number, d: number, y: number) => {
  caja(g, w - 0.01, h - 0.012, 0.018, 0, y + h / 2, d / 2 - 0.005, C.puerta);
  caja(g, w - 0.05, 0.02, 0.008, 0, y + h - 0.02, d / 2 + 0.006, C.gola);
};

/** Bloque de cajones apilados desde la altura y0 hasta y0+H. */
const bloqueCajones = (g: THREE.Group, wi: number, d: number, y0: number, H: number, c: number) => { for (let i = 0; i < c; i++) cajon(g, wi, H / c, d, y0 + (i * H) / c); };
/** Repisa inclinada (zapatero): cae hacia el frente. */
const repisaInclinada = (g: THREE.Group, wi: number, y: number, d: number) => {
  const m = caja(g, wi, T, d * 0.9, 0, y, 0, C.repisa); m.rotation.x = -0.28; caja(g, wi, 0.03, 0.012, 0, y - 0.07, d * 0.42, C.repisa);
};

/** Carcasa abierta: dos costados, tapa, base y fondo. Devuelve el ancho útil interior. */
function carcasa(g: THREE.Group, w: number, h: number, d: number, color: number) {
  caja(g, T, h, d, -w / 2 + T / 2, h / 2, 0, color);
  caja(g, T, h, d, w / 2 - T / 2, h / 2, 0, color);
  caja(g, w, T, d, 0, h - T / 2, 0, color);
  caja(g, w - 2 * T, T, d, 0, T / 2, 0, color);
  caja(g, w - 2 * T, h - 2 * T, 0.006, 0, h / 2, -d / 2 + 0.003, 0xf2eee4);
  return w - 2 * T;
}

/** Un módulo del closet. `key` es la clave del catálogo (shared/closetModulePlan). */
export function crearModuloCloset3D(key: string, params: Partial<Record<ParamKey, number>>, w: number, h: number, d: number, op: OpcionesCloset = {}): ModuloCloset3D {
  const g = new THREE.Group();
  const n = (k: ParamKey, def: number) => Math.max(0, Math.round(Number(params?.[k] ?? def)));
  const color = op.seleccionado ? 0xbdeff5 : C.carcasa;
  let cuerpo: THREE.Mesh;

  if (key === "espacioLibre") {
    // Un espacio sin mueble: solo se insinúa con una caja casi transparente y un borde
    cuerpo = caja(g, w, h, d, 0, h / 2, 0, C.libre, 0.07);
    const e = new THREE.LineSegments(new THREE.EdgesGeometry(cuerpo.geometry), new THREE.LineBasicMaterial({ color: C.libre, transparent: true, opacity: 0.55 })); cuerpo.add(e);
  } else if (key === "panelCierre") {
    cuerpo = caja(g, w, h, d, 0, h / 2, 0, color);
  } else {
    const wi = carcasa(g, w, h, d, color);
    cuerpo = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(0xffffff, 0.001));   // caja casi invisible: es lo que se toca
    cuerpo.position.set(0, h / 2, 0); g.add(cuerpo);
    switch (key) {
      case "colgaderoDoble": {
        const yA = h - 0.2, yB = h * 0.46;
        tubo(g, wi, 0, yA, 0); tubo(g, wi, 0, yB, 0);
        ropaColgada(g, wi, yA, Math.min(0.85, yA - yB - 0.1), d, 1); ropaColgada(g, wi, yB, Math.min(0.9, yB - 0.25), d, 4);
        break;
      }
      case "colgaderoSencillo": case "colgaderoElevador": {
        const yA = h - 0.2; tubo(g, wi, 0, yA, 0);
        ropaColgada(g, wi, yA, Math.min(1.45, yA - 0.2), d, 2);
        if (key === "colgaderoElevador") caja(g, wi - 0.04, 0.05, 0.05, 0, yA + 0.06, -d / 2 + 0.05, 0x4a4f55);
        break;
      }
      case "colgaderoZapatos": {
        const yA = h - 0.2; tubo(g, wi, 0, yA, 0);
        ropaColgada(g, wi, yA, Math.min(1.1, yA - 0.7), d, 3);
        [0.28, 0.5].forEach((y, i) => { repisa(g, wi, y, d); zapatos(g, wi, y, d, i); });
        break;
      }
      case "cajonera": case "cajoneraRepisas": {
        const c = Math.max(1, n("cajones", 4));
        const H = key === "cajonera" ? Math.min(h * 0.6, c * 0.22) : Math.min(h * 0.4, c * 0.2);
        for (let i = 0; i < c; i++) cajon(g, wi, H / c, d, T + (i * (H - T)) / c);
        repisa(g, wi, H + T / 2, d);
        if (key === "cajoneraRepisas") { const r = Math.max(1, n("repisas", 3)); for (let i = 1; i <= r; i++) { const y = H + ((h - H - T) * i) / (r + 1); repisa(g, wi, y, d); dobladas(g, wi, y + T / 2, d, i); } }
        break;
      }
      case "torreRepisas": case "entrepanos": {
        const r = Math.max(1, n("repisas", key === "torreRepisas" ? 7 : 5));
        for (let i = 1; i <= r; i++) { const y = (h * i) / (r + 1); repisa(g, wi, y, d); if (i % 2) dobladas(g, wi, y + T / 2, d, i); }
        break;
      }
      case "estanteriaAbierta": case "esquineroCuadrado": {
        const r = Math.max(2, n("niveles", key === "estanteriaAbierta" ? 4 : 5));
        for (let i = 1; i < r; i++) repisa(g, wi, (h * i) / r, d);
        break;
      }
      case "cubiculos": {
        const c = Math.max(1, n("columnas", 2)), r = Math.max(2, n("niveles", 6));
        for (let i = 1; i < r; i++) repisa(g, wi, (h * i) / r, d);
        for (let i = 1; i < c; i++) caja(g, T, h - 2 * T, d - 0.01, -wi / 2 + (wi * i) / c, h / 2, 0, C.repisa);
        for (let i = 0; i < r; i++) for (let j = 0; j < c; j++) if ((i + j) % 2 === 0) dobladas(g, wi / c - 0.03, T + (h * i) / r, d, i + j);
        break;
      }
      case "zapatero": case "zapateroRiel": {
        const r = Math.max(2, n("niveles", key === "zapatero" ? 6 : 5)), tope = h * 0.62;
        for (let i = 0; i < r; i++) { const y = T + ((tope - T) * i) / r + 0.04; repisa(g, wi, y, d); zapatos(g, wi, y, d, i); }
        if (key === "zapateroRiel") caja(g, wi - 0.04, 0.012, 0.012, 0, tope + 0.04, d / 2 - 0.03, C.tubo);
        break;
      }
      case "cajoneraColgadero": {
        const c = Math.max(1, n("cajones", 3)), H = Math.min(h * 0.5, c * 0.22);
        bloqueCajones(g, wi, d, T, H - T, c); repisa(g, wi, H, d);
        const yA = h - 0.2; tubo(g, wi, 0, yA, 0); ropaColgada(g, wi, yA, Math.min(1.2, yA - H - 0.1), d, 6);
        break;
      }
      case "cajoneraRepisasAbajo": {
        const c = Math.max(1, n("cajones", 3)), r = Math.max(1, n("repisas", 3)), rb = Math.max(1, n("niveles", 1));
        const H = Math.min(h * 0.32, c * 0.2), yb = T + rb * 0.3;
        for (let i = 1; i <= rb; i++) { repisa(g, wi, (yb * i) / rb, d); zapatos(g, wi, (yb * i) / rb, d, i); }
        bloqueCajones(g, wi, d, yb, H, c); repisa(g, wi, yb + H + T / 2, d);
        for (let i = 1; i <= r; i++) { const y = yb + H + ((h - yb - H - T) * i) / (r + 1); repisa(g, wi, y, d); dobladas(g, wi, y + T / 2, d, i); }
        break;
      }
      case "cajoneraBandeja": {
        const c = Math.max(1, n("cajones", 2)), H = Math.min(h * 0.3, c * 0.2);
        bloqueCajones(g, wi, d, T, H, c);
        caja(g, wi - 0.04, 0.02, d * 0.85, 0, H + 0.04, d * 0.12, C.repisa); caja(g, wi - 0.04, 0.012, 0.02, 0, H + 0.05, d / 2 - 0.02, C.gola);
        const yA = h - 0.2; tubo(g, wi, 0, yA, 0); ropaColgada(g, wi, yA, Math.min(1.1, yA - H - 0.2), d, 7);
        break;
      }
      case "torreMixta": {
        const c = Math.max(1, n("cajones", 2)), r = Math.max(1, n("repisas", 4)), rb = Math.max(0, n("niveles", 1));
        const yb = rb ? T + rb * 0.3 : T, H = Math.min(h * 0.28, c * 0.2);
        for (let i = 1; i <= rb; i++) repisa(g, wi, (yb * i) / rb - 0.0, d);
        bloqueCajones(g, wi, d, yb, H, c); repisa(g, wi, yb + H + T / 2, d);
        for (let i = 1; i <= r; i++) { const y = yb + H + ((h - yb - H - T) * i) / (r + 1); repisa(g, wi, y, d); if (i % 2) dobladas(g, wi, y + T / 2, d, i); }
        break;
      }
      case "cubiculosCajones": {
        const col = Math.max(1, n("columnas", 2)), r = Math.max(2, n("niveles", 3)), c = Math.max(1, n("cajones", 4));
        const filas = Math.max(1, Math.ceil(c / col)), H = Math.min(h * 0.36, filas * 0.2), top = h - H;
        // cajones anchos, de a `col` por fila, abajo
        for (let f = 0; f < filas; f++) for (let j = 0; j < col; j++) if (f * col + j < c) {
          const ww = wi / col, y0 = T + (f * (H - T)) / filas;
          caja(g, ww - 0.01, (H - T) / filas - 0.012, 0.018, -wi / 2 + ww * (j + 0.5), y0 + (H - T) / filas / 2, d / 2 - 0.005, C.puerta);
          caja(g, ww - 0.05, 0.02, 0.008, -wi / 2 + ww * (j + 0.5), y0 + (H - T) / filas - 0.02, d / 2 + 0.006, C.gola);
        }
        repisa(g, wi, H, d);
        const hc = h - H;
        for (let i = 1; i < r; i++) repisa(g, wi, H + (hc * i) / r, d);
        for (let i = 1; i < col; i++) caja(g, T, hc - T, d - 0.01, -wi / 2 + (wi * i) / col, H + hc / 2, 0, C.repisa);
        for (let i = 0; i < r; i++) for (let j = 0; j < col; j++) if ((i + j) % 2 === 0) dobladas(g, wi / col - 0.03, H + T / 2 + (hc * i) / r, d, i + j);
        void top;
        break;
      }
      case "zapateroInclinado": {
        const r = Math.max(3, n("niveles", 7)), tope = h * 0.8;
        for (let i = 0; i < r; i++) { const y = T + 0.12 + ((tope - T) * i) / r; repisaInclinada(g, wi, y, d); caja(g, 0.17, 0.09, Math.min(0.28, d * 0.5), -wi / 4, y + 0.06, 0.02, i % 2 ? C.zapato2 : C.zapato); if (wi > 0.5) caja(g, 0.17, 0.09, Math.min(0.28, d * 0.5), wi / 4, y + 0.06, 0.02, i % 2 ? C.zapato : C.zapato2); }
        break;
      }
      case "zapateroExtraible": {
        const r = Math.max(2, n("niveles", 3)), H = Math.min(h * 0.6, r * 0.3);
        for (let i = 0; i < r; i++) {
          const y = T + 0.02 + (i * (H - 0.02)) / r;
          const b = caja(g, wi - 0.04, 0.05, d * 0.7, 0, y + 0.03, d * 0.22, C.repisa); b.rotation.x = 0.35;
          caja(g, wi - 0.04, 0.02, 0.012, 0, y + 0.06, d / 2 - 0.01, C.gola);
          caja(g, 0.17, 0.08, 0.26, -wi / 4, y + 0.1, d * 0.2, C.zapato); caja(g, 0.17, 0.08, 0.26, wi / 4, y + 0.1, d * 0.2, C.zapato2);
        }
        break;
      }
      case "panelColgadores": {
        const nGanchos = Math.max(2, Math.floor(h / 0.35));
        for (let i = 0; i < nGanchos; i++) for (let j = 0; j < Math.max(1, Math.floor(wi / 0.18)); j++) {
          const gx = -wi / 2 + (wi / Math.max(1, Math.floor(wi / 0.18))) * (j + 0.5);
          caja(g, 0.02, 0.02, 0.05, gx, 0.35 + i * 0.3 < h - 0.1 ? 0.35 + i * 0.3 : h - 0.1, d / 2 - 0.03, C.tubo);
        }
        break;
      }
      case "bancaBaja": {
        caja(g, wi, T * 1.5, d - 0.02, 0, 0.4, 0, C.repisa);
        caja(g, 0.08, 0.4, 0.08, -wi / 2 + 0.06, 0.2, d / 2 - 0.08, C.carcasa); caja(g, 0.08, 0.4, 0.08, wi / 2 - 0.06, 0.2, d / 2 - 0.08, C.carcasa);
        zapatos(g, wi, 0.4, d, 1);
        break;
      }
      case "maletero": {
        const hm = Math.min(0.45, h * 0.2);
        repisa(g, wi, h - hm, d);
        caja(g, wi - 0.01, hm - 0.012, 0.018, 0, h - hm / 2, d / 2 - 0.005, C.maletero);
        caja(g, wi - 0.05, 0.02, 0.008, 0, h - hm + 0.03, d / 2 + 0.006, C.gola);
        break;
      }
      case "esquineroColgadero": {
        const yA = h - 0.2; tubo(g, wi, 0, yA, 0);
        ropaColgada(g, wi, yA, Math.min(1.4, yA - 0.2), d, 5);
        break;
      }
      default: break;
    }
  }
  if (op.seleccionado) {
    const e = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(w, h, d)), new THREE.LineBasicMaterial({ color: C.sel, depthTest: false, transparent: true }));
    e.position.set(0, h / 2, 0); e.renderOrder = 8; g.add(e);
  } else if (key !== "espacioLibre") {
    const e = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(w, h, d)), new THREE.LineBasicMaterial({ color: 0x0b1215, transparent: true, opacity: op.claro ? 0.4 : 0.3 }));
    e.position.set(0, h / 2, 0); g.add(e);
  }
  return { grupo: g, cuerpo };
}

/** Puertas de UN módulo con puertas batientes: una hoja (módulos angostos) o dos, con su gola. `opac` baja para ver el interior. */
export function crearPuertasBatientes(w: number, h: number, d: number, opac: number): THREE.Group {
  const g = new THREE.Group();
  const hojas = w > 0.55 ? 2 : 1, pw = w / hojas;
  for (let i = 0; i < hojas; i++) {
    const cx = -w / 2 + pw * (i + 0.5);
    caja(g, pw - 0.008, h - 0.012, 0.018, cx, h / 2, d / 2 + 0.012, C.puerta, opac);
    caja(g, 0.012, 0.35, 0.01, cx + (i === 0 ? 1 : -1) * (pw / 2 - 0.03) * (hojas === 1 ? 1 : 1), h / 2, d / 2 + 0.026, C.gola, Math.max(opac, 0.6));
  }
  return g;
}

/** Puertas corredizas de una pared: paneles que se traslapan (dos rieles), de `largo` metros. `espejo` = paneles de espejo. */
export function crearPuertasCorredizas(largo: number, h: number, d: number, opac: number, espejo: boolean): THREE.Group {
  const g = new THREE.Group();
  const n = Math.max(2, Math.ceil(largo / 0.95)), pw = largo / n, tras = 0.04;
  for (let i = 0; i < n; i++) {
    const cx = -largo / 2 + pw * (i + 0.5);
    caja(g, pw + tras, h - 0.04, 0.018, cx, h / 2, d / 2 + (i % 2 ? 0.05 : 0.015), espejo ? C.espejo : C.puerta, espejo ? Math.max(opac, 0.5) : opac);
    if (!espejo) caja(g, 0.012, 0.3, 0.01, cx + (pw / 2 - 0.04) * (i % 2 ? -1 : 1), h / 2, d / 2 + (i % 2 ? 0.065 : 0.03), C.gola, Math.max(opac, 0.6));
  }
  return g;
}
