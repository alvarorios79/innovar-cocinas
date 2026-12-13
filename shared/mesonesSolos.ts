// Mesones solos (mesón, isla y barra sueltos): tipos y CÁLCULO. Movido tal cual desde CountertopConfigurator.tsx para que
// la pantalla y el servidor MCP usen el MISMO cálculo. Las reglas de piedra viven en ./mesonPrecios.ts.
import { precioPiedraML, multiplicadorFondoCm, precioLavaplatos, hierrosBarra, LATERAL_ML, type LavaplatosTipo } from "./mesonPrecios";

// Constantes
export const LAVAPLATOS_COST_ANTIGUO = 130000; // solo para sub-mesones guardados antes del 17 nov 2026

// Configuración de un sub-mesón individual
export interface SubMesonConfig {
  id: string;
  material: "granito" | "quarzo" | "sinterizado";
  tipo: "meson" | "isla" | "barra";
  metrosLineales: number;
  fondo: number;
  precioML: number;
  /** Importado: el precio por ml se escribe a mano porque es distinto al del Motor */
  esImportado?: boolean;
  // Isla
  incluyeLaterales: boolean;      // antiguo: marcada = 2 laterales
  cantLaterales?: number;         // 0, 1 o 2 laterales de 0,90 ml
  incluyeRegrueso: boolean;
  // Barra (regla del 17 nov 2026): herraje = lateral + regrueso interior; pedestal = solo mesón superior
  alturaLateral: number;          // altura de la barra en cm
  incluyeHerraje?: boolean;
  incluyePedestal?: boolean;
  cantPedestales?: number;
  // Mesón estándar: lavaplatos sencillo / doble / otro
  lavaplatosTipo?: LavaplatosTipo;
  lavaprecio?: number;
  /** true = sub-mesón creado/actualizado con las reglas nuevas; los antiguos conservan su cálculo hasta que se editen */
  reglaV2?: boolean;
  // Salpicadero alto (duplica metraje)
  incluyeSalpicaderoAlto: boolean;
  // Calculados
  subtotalMeson: number;
  subtotalLaterales: number;
  subtotalRegrueso: number;
  subtotalLavaplatos: number;
  subtotalSalpicaderoAlto: number;
  subtotalHierros?: number;
  subtotal: number;
}

// Configuración principal que contiene múltiples mesones
export interface CountertopConfig {
  mesones: SubMesonConfig[];
  total: number;
  // Extras globales
  notes: string;
  includeTransport: boolean;
  transportCost: number;
}


// Crear un nuevo sub-mesón con valores por defecto
export function createDefaultSubMeson(tipo: "meson" | "isla" | "barra" = "meson"): SubMesonConfig {
  const id = `meson-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
  return {
    id,
    material: "quarzo",
    tipo,
    metrosLineales: 1,
    fondo: tipo === "barra" ? 40 : 60,
    precioML: precioPiedraML("quarzo", tipo === "barra"),
    esImportado: false,
    incluyeLaterales: false,
    cantLaterales: tipo === "isla" ? 2 : 0,
    incluyeRegrueso: tipo === "isla",
    alturaLateral: tipo === "barra" ? 90 : 0,
    incluyeHerraje: tipo === "barra",
    incluyePedestal: false,
    cantPedestales: 1,
    lavaplatosTipo: tipo === "meson" ? "sencillo" : "ninguno",
    lavaprecio: 0,
    reglaV2: true,
    incluyeSalpicaderoAlto: false,
    subtotalMeson: 0,
    subtotalLaterales: 0,
    subtotalRegrueso: 0,
    subtotalLavaplatos: 0,
    subtotalSalpicaderoAlto: 0,
    subtotalHierros: 0,
    subtotal: 0,
  };
}

const mesonInicial = calcularSubMeson(createDefaultSubMeson("meson"));
export const defaultCountertopConfig: CountertopConfig = {
  mesones: [mesonInicial],
  total: mesonInicial.subtotal,
  notes: "",
  includeTransport: false,
  transportCost: 150000,
};

// ── Cálculo ANTIGUO (sub-mesones guardados antes del 17 nov 2026): se conserva igual hasta que se editen ──
export function multiplicadorFondoAntiguo(fondo: number, tipo: string): number {
  if (tipo === "barra" && fondo >= 35 && fondo <= 45) return 1;
  if (fondo >= 55 && fondo <= 65) return 1;
  if (fondo >= 66 && fondo <= 90) return 1.3;
  if (fondo >= 91 && fondo <= 120) return 2;
  return 1;
}
function calcularSubMesonAntiguo(meson: SubMesonConfig): SubMesonConfig {
  const multiplicador = multiplicadorFondoAntiguo(meson.fondo, meson.tipo);
  const precioBase = meson.precioML;
  meson.subtotalMeson = meson.metrosLineales * precioBase * multiplicador;
  meson.subtotalHierros = 0;
  if (meson.tipo === "isla") {
    meson.subtotalLaterales = meson.incluyeLaterales ? 1.8 * precioBase * multiplicador : 0;
    meson.subtotalRegrueso = meson.incluyeRegrueso ? 0.9 * precioBase : 0;
    meson.subtotalLavaplatos = 0;
    meson.subtotalSalpicaderoAlto = 0;
  } else if (meson.tipo === "barra") {
    meson.subtotalLaterales = meson.alturaLateral > 0 ? (meson.alturaLateral / 100) * precioBase * multiplicador : 0;
    meson.subtotalRegrueso = 0;
    meson.subtotalLavaplatos = 0;
    meson.subtotalSalpicaderoAlto = meson.incluyeSalpicaderoAlto ? meson.metrosLineales * precioBase * multiplicador : 0;
  } else {
    meson.subtotalLaterales = 0;
    meson.subtotalRegrueso = 0;
    meson.subtotalLavaplatos = LAVAPLATOS_COST_ANTIGUO;
    meson.subtotalSalpicaderoAlto = meson.incluyeSalpicaderoAlto ? meson.metrosLineales * precioBase * multiplicador : 0;
  }
  meson.subtotal = meson.subtotalMeson + meson.subtotalLaterales + meson.subtotalRegrueso + meson.subtotalLavaplatos + meson.subtotalSalpicaderoAlto;
  return meson;
}

// ── Cálculo NUEVO (reglas del 17 nov 2026) ──
function calcularSubMesonNuevo(meson: SubMesonConfig): SubMesonConfig {
  const esBarra = meson.tipo === "barra";
  // Barra: siempre angosta, sin recargo de fondo. Mesón/isla: fondo ≤65 sin recargo · 66–90 +30 % · más de 90 ×2.
  const mult = esBarra ? 1 : multiplicadorFondoCm(meson.fondo);
  const precioBase = meson.precioML; // del Motor, o escrito a mano si es importado
  meson.subtotalMeson = meson.metrosLineales * precioBase * mult;
  meson.subtotalRegrueso = 0;
  meson.subtotalLaterales = 0;
  meson.subtotalLavaplatos = 0;
  meson.subtotalSalpicaderoAlto = 0;
  meson.subtotalHierros = 0;
  if (meson.tipo === "isla") {
    const nLat = typeof meson.cantLaterales === "number" ? meson.cantLaterales : (meson.incluyeLaterales ? 2 : 0);
    meson.subtotalLaterales = nLat * LATERAL_ML * precioBase * mult;
    meson.subtotalRegrueso = meson.incluyeRegrueso ? LATERAL_ML * precioBase : 0;
  } else if (esBarra) {
    // Con herraje: lateral + regrueso interior (misma medida = altura de la barra). Con pedestal solo el mesón superior.
    if (meson.incluyeHerraje) {
      const alturaM = (meson.alturaLateral > 0 ? meson.alturaLateral : 90) / 100;
      meson.subtotalLaterales = 2 * alturaM * precioBase;
    }
    meson.subtotalSalpicaderoAlto = meson.incluyeSalpicaderoAlto ? meson.metrosLineales * precioBase : 0;
    meson.subtotalHierros = hierrosBarra({ reglaV2: true, incluyePedestal: meson.incluyePedestal, cantPedestales: meson.cantPedestales, incluyeHerraje: meson.incluyeHerraje, meters: meson.metrosLineales });
  } else {
    meson.subtotalLavaplatos = precioLavaplatos(meson);
    meson.subtotalSalpicaderoAlto = meson.incluyeSalpicaderoAlto ? meson.metrosLineales * precioBase * mult : 0;
  }
  meson.subtotal = meson.subtotalMeson + meson.subtotalLaterales + meson.subtotalRegrueso + meson.subtotalLavaplatos + meson.subtotalSalpicaderoAlto + (meson.subtotalHierros || 0);
  return meson;
}

export function calcularSubMeson(meson: SubMesonConfig): SubMesonConfig {
  return meson.reglaV2 ? calcularSubMesonNuevo(meson) : calcularSubMesonAntiguo(meson);
}


/** Total de la cotización de mesones: suma de los sub-mesones + transporte si está marcado. */
export function totalMesones(mesones: SubMesonConfig[], includeTransport: boolean, transportCost: number): number {
  return mesones.reduce((sum, m) => sum + m.subtotal, 0) + (includeTransport ? transportCost : 0);
}
