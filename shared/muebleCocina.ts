// Piezas de Cocina (muebles sueltos: isla, barra, altos, bajos, nichos, frente…): tipos, valores por defecto y CÁLCULO.
// Movido tal cual desde MuebleCocinaConfigurator.tsx para que la pantalla y el servidor MCP usen el MISMO cálculo.
// ── Precios ─────────────────────────────────────────────────────────────────
export const PRECIOS = {
  // Madera
  ISLA_MADERA_ML:         1200000,
  MUEBLE_ALTO_ML:          1000000,
  MUEBLE_ALTO_LED_ML:     1000000,
  MUEBLE_BAJO_ML:         1100000,
  // LED
  LED_ML:                  180000,
  // Barra
  BARRA_PEDESTAL:          250000,
  BARRA_HERRAJE:           380000,
  // Mesón materiales
  MESON_GRANITO:           750000,
  MESON_CUARZO:            850000,
  MESON_SINTERIZADO:      1200000,
  // Recargos mesón
  RECARGO_FONDO_30:            1.3,
  RECARGO_FONDO_DOBLE:         2.0,
  // Lavaplatos
  PEGADO_LAVAPLATOS:        50000,
  // Piezas fijas
  NICHO_NEVECON:          1200000,
  NICHO_NEVERA:           1200000,
  ALACENA_ENTREPANOS:     1250000,
  ALACENA_HERRAJE:         900000,
  TORRE_HORNOS:           1350000,
  // Frente de Cocina (Tapas) — precios por unidad
  PUERTA_SUP_70:           120000,
  PUERTA_SUP_90:           150000,
  PUERTA_SUP_100:          180000,
  PUERTA_INF:              150000,
  PUERTA_ALACENA:          180000,
  TAPA_CAJON_FC:            90000,
  TAPA_PEQUENA_FC:          45000,
  // Frente Pollo
  FRENTE_POLLO_ML:         750000,
  // Pintado alto brillo
  PINTADO_SUPERIOR:        120000,
  PINTADO_INFERIOR:        150000,
  PINTADO_ALACENA:         250000,
  PINTADO_CAJON:            80000,
  PINTADO_ESPECIERO:       100000,
  PINTADO_GOLA:             45000,
};

// Valores por defecto (fallback). Se pueden sobrescribir desde el Motor de Cotización
// creando precios con código PIEZA_<NOMBRE> (ej. PIEZA_MUEBLE_ALTO_ML).
export const PRECIOS_DEFAULT: Record<string, number> = { ...PRECIOS } as any;

import { precioPiedraML, multiplicadorFondoCm, precioLavaplatos, piedraBarra, hierrosBarra, LATERAL_ML, type LavaplatosTipo } from "./mesonPrecios";
import { CATEGORIAS_PIEZA, DERIVADAS, applyCocinaBase, precioLedPieza, precioPintadoPieza, precioMuebleSuelto, recargoSueltaPct, precioPiezaFija, precioFrentePollo, type CategoriaPieza } from "./piezasCocinaPrecios";
export { CATEGORIAS_PIEZA, DERIVADAS, precioMuebleSuelto, recargoSueltaPct, precioPiezaFija, precioFrentePollo };
export type { CategoriaPieza };

export function applyPiezaPrices(getDbPrice: (code: string) => number | undefined) {
  (Object.keys(PRECIOS_DEFAULT) as string[]).forEach((k) => {
    if (k.startsWith("RECARGO_") || DERIVADAS.has(k)) return;
    const v = getDbPrice(`PIEZA_${k}`);
    (PRECIOS as any)[k] = (typeof v === "number" && v > 0) ? v : PRECIOS_DEFAULT[k];
  });
  applyCocinaBase(getDbPrice);
}


// ── Tipos ────────────────────────────────────────────────────────────────────
export type TipoPieza =
  | "isla"
  | "barra"
  | "mueble_alto"
  | "mueble_bajo"
  | "frente_cocina"
  | "frente_pollo"
  | "nicho_nevecon"
  | "nicho_nevera"
  | "alacena_entrepanos"
  | "alacena_herraje"
  | "torre_hornos";

export type MaterialMeson = "granito" | "cuarzo" | "sinterizado";
export type TipoBarra    = "con_lateral" | "solo_arriba";

export interface PintadoPuertas {
  superiores: number;
  inferiores: number;
  alacena:    number;
  cajon:      number;
  especiero:  number;
  gola:       number;
}

export interface ModulosDescriptivos {
  // Muebles altos
  esquineroSuperior?:    boolean;
  moduloExtractor?:      boolean;
  moduloMicroondas?:     boolean;
  moduloPlatero?:        boolean;
  especiero?:            boolean;
  botellero?:            boolean;
  moduloRepisa?:         boolean;
  moduloAlmacSup?:       boolean;
  // Muebles bajos
  esquinero1x1?:         boolean;
  cajoneroTriple?:       boolean;
  cajoneroDoble?:        boolean;
  basurero?:             boolean;
  moduloEstufaHorno?:    boolean;
  moduloAlmacInf?:       boolean;
}

export interface MuebleCocinaConfig {
  tipoPieza: TipoPieza;

  // Categoría de la cocina cuyo precio por ml se toma (+ recargo) en muebles altos/bajos sueltos
  categoria?: CategoriaPieza;

  // Alacena con herraje — precio editable del herraje
  alacenaHerrajePrecio: number;

  // Madera (isla, muebles altos, muebles bajos)
  madreraML: number;

  // LED (muebles altos)
  incluyeLed:  boolean;
  ledML:       number;

  // Mesón (isla, barra)
  incluyeMeson:              boolean;
  mesonMaterial:             MaterialMeson;
  mesonEsImportado?:         boolean;       // cuarzo/sinterizado importado
  mesonPrecioImportadoML?:   number;        // precio/ml cuando es importado
  mesonML:                   number;
  mesonFondo:                number;
  mesonIncluyeLaterales:     boolean;       // antiguo: marcada = 2 laterales
  mesonCantLaterales?:       number;        // isla: 0, 1 o 2 laterales de 0,90 ml
  mesonIncluyeRegrueso:      boolean;
  mesonIncluyeSalpicaderoAlto: boolean;

  // Barra
  barraTipo:          TipoBarra;
  barraAlturaLateral: number;

  // Lavaplatos (isla, barra, mesón)
  incluyeLavaplatos: boolean;               // antiguo (solo casilla)
  lavaplatosTipo?:   LavaplatosTipo;        // ninguno · sencillo · doble · otro
  lavaprecio:        number;                // precio del lavaplatos «otro»

  // Barra estructura
  incluyePedestal: boolean;   // pata metálica (por unidad)
  cantPedestales?: number;
  incluyeHerraje:  boolean;   // armazón de hierro (marcado por defecto)
  reglaBarraV2?:   boolean;   // regla de barra del 17 nov 2026

  // Módulos descriptivos (sin precio propio)
  modulosDescriptivos: ModulosDescriptivos;

  // Pintado puertas alto brillo
  incluyePintado: boolean;
  pintadoPuertas: PintadoPuertas;

  notas: string;

  // Frente de Cocina — conteo puertas y tapas
  puertas: {
    superiores70:  number;
    superiores90:  number;
    superiores100: number;
    inferiores:    number;
    alacena:       number;
    tapasCarjon:   number;
    tapasPequenas: number;
  };

  // Frente Pollo — metros lineales + cajonero opcional
  frentePolloML:              number;
  frentePolloIncluyeCajonero: boolean;
  frentePolloCajoneroPrecio:  number;
  frentePolloCajoneroNombre:  string;

  // Calculados
  subtotalMadera:    number;
  subtotalLed:       number;
  subtotalMeson:     number;
  subtotalLavaplatos: number;
  subtotalPedestal:  number;
  subtotalHerraje:   number;
  subtotalPintado:   number;
  total:             number;
}

// ── Valores por defecto ──────────────────────────────────────────────────────
export function defaultMuebleCocinaConfig(tipo: TipoPieza = "isla"): MuebleCocinaConfig {
  return {
    tipoPieza:   tipo,
    categoria:   "estandar",
    alacenaHerrajePrecio: 0,
    madreraML:   1,
    incluyeLed:  false,
    ledML:       1,
    incluyeMeson:              tipo === "isla" || tipo === "barra",
    mesonMaterial:             "cuarzo",
    mesonEsImportado:          false,
    mesonPrecioImportadoML:    0,
    mesonML:                   1,
    mesonFondo:                0.60,
    mesonIncluyeLaterales:     tipo === "isla",
    mesonCantLaterales:        tipo === "isla" ? 2 : 0,
    mesonIncluyeRegrueso:      tipo === "isla",
    mesonIncluyeSalpicaderoAlto: false,
    barraTipo:          "con_lateral",
    barraAlturaLateral: 90,
    incluyeLavaplatos: false,
    lavaplatosTipo:    "ninguno",
    lavaprecio:        0,
    incluyePedestal: false,
    cantPedestales:  1,
    incluyeHerraje:  tipo === "barra",
    reglaBarraV2:    true,
    modulosDescriptivos: {},
    incluyePintado: false,
    pintadoPuertas: { superiores: 0, inferiores: 0, alacena: 0, cajon: 0, especiero: 0, gola: 0 },
    notas: "",
    puertas: { superiores70: 0, superiores90: 0, superiores100: 0, inferiores: 0, alacena: 0, tapasCarjon: 0, tapasPequenas: 0 },
    frentePolloML: 1,
    frentePolloIncluyeCajonero: false,
    frentePolloCajoneroPrecio: 0,
    frentePolloCajoneroNombre: "",
    subtotalMadera:    0,
    subtotalLed:       0,
    subtotalMeson:     0,
    subtotalLavaplatos: 0,
    subtotalPedestal:  0,
    subtotalHerraje:   0,
    subtotalPintado:   0,
    total:             0,
  };
}

// ── Helpers ──────────────────────────────────────────────────────────────────
export function getMultiplicadorFondo(fondo: number): number {
  // fondo en metros (valores legacy en cm se normalizan antes de llegar aqui)
  if (fondo >= 0.66 && fondo <= 0.90) return PRECIOS.RECARGO_FONDO_30;
  if (fondo > 0.90 && fondo <= 1.20)  return PRECIOS.RECARGO_FONDO_DOBLE;
  return 1;
}

export function precioMesonML(material: MaterialMeson): number {
  if (material === "granito")     return PRECIOS.MESON_GRANITO;
  if (material === "sinterizado") return PRECIOS.MESON_SINTERIZADO;
  return PRECIOS.MESON_CUARZO;
}

export function esPiezaFija(tipo: TipoPieza): boolean {
  return precioPiezaFija(tipo) !== undefined;
}

// ── Cálculo principal ────────────────────────────────────────────────────────
export function calcularMuebleCocina(cfg: MuebleCocinaConfig): MuebleCocinaConfig {
  const c = { ...cfg };

  // Piezas fijas (precio estático)
  if (esPiezaFija(c.tipoPieza)) {
    c.subtotalMadera    = 0;
    c.subtotalLed       = 0;
    c.subtotalMeson     = 0;
    c.subtotalLavaplatos = 0;
    c.subtotalPedestal  = 0;
    c.subtotalHerraje   = 0;
    c.subtotalPintado   = 0;
    const basePrice = precioPiezaFija(c.tipoPieza) ?? 0;
    // Alacena herraje: base + precio editable del herraje
    const extraHerraje = (c.tipoPieza === "alacena_herraje" && c.alacenaHerrajePrecio > 0)
      ? c.alacenaHerrajePrecio : 0;
    c.subtotalHerraje = extraHerraje;
    c.total = basePrice + extraHerraje;
    return c;
  }

  // Compatibilidad: si mesonFondo > 5 asumimos que esta en cm (legacy) y convertimos a metros
  if (c.mesonFondo > 5) c.mesonFondo = c.mesonFondo / 100;
  const esBarraPieza = c.tipoPieza === "barra";
  // Barra: siempre precio «angosta» y sin recargo de fondo. Isla/otros: recargo por fondo (66–90 cm +30 %, más de 90 cm ×2). Importado = precio escrito a mano.
  const mult     = esBarraPieza ? 1 : multiplicadorFondoCm(c.mesonFondo * 100);
  const precioMat = (c.mesonEsImportado && c.mesonPrecioImportadoML)
    ? c.mesonPrecioImportadoML
    : precioPiedraML(c.mesonMaterial, esBarraPieza);

  // Madera
  if (c.tipoPieza === "isla") {
    c.subtotalMadera = c.madreraML * PRECIOS.ISLA_MADERA_ML;
  } else if (c.tipoPieza === "mueble_alto") {
    c.subtotalMadera = c.madreraML * precioMuebleSuelto(c.categoria);
  } else if (c.tipoPieza === "mueble_bajo") {
    c.subtotalMadera = c.madreraML * precioMuebleSuelto(c.categoria);
  } else if (c.tipoPieza === "frente_cocina") {
    const p = c.puertas || {} as any;
    c.subtotalMadera =
      (p.superiores70  || 0) * PRECIOS.PUERTA_SUP_70  +
      (p.superiores90  || 0) * PRECIOS.PUERTA_SUP_90  +
      (p.superiores100 || 0) * PRECIOS.PUERTA_SUP_100 +
      (p.inferiores    || 0) * PRECIOS.PUERTA_INF     +
      (p.alacena       || 0) * PRECIOS.PUERTA_ALACENA +
      (p.tapasCarjon   || 0) * PRECIOS.TAPA_CAJON_FC  +
      (p.tapasPequenas || 0) * PRECIOS.TAPA_PEQUENA_FC;
  } else if (c.tipoPieza === "frente_pollo") {
    c.subtotalMadera = (c.frentePolloML || 0) * precioFrentePollo();
  } else {
    c.subtotalMadera = 0; // barra
  }

  // LED
  c.subtotalLed = (c.tipoPieza === "mueble_alto" && c.incluyeLed) ? c.ledML * precioLedPieza() : 0;

  // Mesón (piedra): reglas únicas en shared/mesonPrecios.ts
  if (c.incluyeMeson || c.tipoPieza === "barra") {
    const base = c.mesonML * precioMat * mult;

    if (c.tipoPieza === "isla") {
      // Isla: laterales por separado (0, 1 o 2 de 0,90 ml, con recargo de fondo); regrueso 0,90 ml sin recargo
      const nLat = typeof c.mesonCantLaterales === "number" ? c.mesonCantLaterales : (c.mesonIncluyeLaterales ? 2 : 0);
      const lat  = nLat * LATERAL_ML * precioMat * mult;
      const reg  = c.mesonIncluyeRegrueso ? LATERAL_ML * precioMat : 0;
      c.subtotalMeson = base + lat + reg;
    } else if (c.tipoPieza === "barra") {
      const salp = c.mesonIncluyeSalpicaderoAlto ? base : 0;
      if (c.reglaBarraV2) {
        // Con herraje: largo + lateral + regrueso interior (según la altura); con pedestal solo el mesón superior
        c.subtotalMeson = piedraBarra({
          reglaV2: true, countertopType: c.mesonMaterial, meters: c.mesonML, esImportado: c.mesonEsImportado,
          precioImportadoML: c.mesonPrecioImportadoML, incluyeHerraje: c.incluyeHerraje, barraAlturaLateral: c.barraAlturaLateral,
        }) + salp;
      } else {
        let lateral = 0;
        if (c.barraTipo === "con_lateral" && c.barraAlturaLateral > 0) {
          lateral = (c.barraAlturaLateral / 100) * precioMat * mult;
        }
        c.subtotalMeson = base + lateral + salp;
      }
    } else {
      const salp = c.mesonIncluyeSalpicaderoAlto ? base : 0;
      c.subtotalMeson = base + salp;
    }
  } else {
    c.subtotalMeson = 0;
  }

  // Lavaplatos: sencillo / doble / otro. Las cotizaciones antiguas (solo casilla) conservan su cálculo.
  c.subtotalLavaplatos = c.lavaplatosTipo === undefined
    ? (c.incluyeLavaplatos ? c.lavaprecio + PRECIOS.PEGADO_LAVAPLATOS : 0)
    : precioLavaplatos(c);

  // Barra / Cajonero frente pollo
  if (c.tipoPieza === "barra") {
    // Hierros: pedestales por unidad + herraje proporcional al largo (cotizaciones antiguas: precio fijo de cada uno)
    const hierros = hierrosBarra({ reglaV2: c.reglaBarraV2, incluyePedestal: c.incluyePedestal, cantPedestales: c.cantPedestales, incluyeHerraje: false, meters: c.mesonML });
    const herraje = hierrosBarra({ reglaV2: c.reglaBarraV2, incluyePedestal: false, incluyeHerraje: c.incluyeHerraje, meters: c.mesonML });
    c.subtotalPedestal = hierros;
    c.subtotalHerraje  = herraje;
  } else if (c.tipoPieza === "frente_pollo") {
    c.subtotalPedestal = 0;
    c.subtotalHerraje  = c.frentePolloIncluyeCajonero ? (c.frentePolloCajoneroPrecio || 0) : 0;
  } else {
    c.subtotalPedestal = 0;
    c.subtotalHerraje  = 0;
  }

  // Pintado
  if (c.incluyePintado) {
    const p = c.pintadoPuertas;
    c.subtotalPintado =
      (p.superiores * precioPintadoPieza("superior")) +
      (p.inferiores * precioPintadoPieza("inferior")) +
      (p.alacena    * precioPintadoPieza("alacena"))  +
      (p.cajon      * precioPintadoPieza("cajon"))    +
      (p.especiero  * precioPintadoPieza("especiero")) +
      (p.gola       * precioPintadoPieza("gola"));
  } else {
    c.subtotalPintado = 0;
  }

  c.total =
    c.subtotalMadera +
    c.subtotalLed    +
    c.subtotalMeson  +
    c.subtotalLavaplatos +
    c.subtotalPedestal +
    c.subtotalHerraje +
    c.subtotalPintado;

  return c;
}
