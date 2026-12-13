/**
 * Productos de una cotización para el servidor MCP (todos menos la cocina, que está en mcp-cocina.ts).
 * El PRECIO sale SIEMPRE de `shared/motorCotizacion.ts`, `shared/muebleCocina.ts` y `shared/mesonesSolos.ts`: las mismas
 * funciones que usan los configuradores de la pantalla Cotizaciones. Aquí solo se traducen las opciones a la configuración.
 */
import { z } from "zod";
import { cargarPrecios } from "./mcp-cocina";
import { calcularCloset, calcularPuerta, calcularTVv2, calcularBano, calcularHerrajes } from "../shared/motorCotizacion";
import { calcularMuebleCocina, defaultMuebleCocinaConfig } from "../shared/muebleCocina";
import { createDefaultSubMeson, calcularSubMeson, totalMesones } from "../shared/mesonesSolos";
import { closetsDeLevantamiento, closetConfigDeLevantamiento } from "../shared/closetLevantamiento";
import { PIEDRA_NOMBRE, normalizarPiedra, precioPiedraML } from "../shared/mesonPrecios";

const gama = z.enum(["estandar", "premium", "deluxe", "especial"]);
const piedra = z.enum(["granito", "cuarzo", "sinterizado"]);
const transporte = z.boolean().optional().describe("true para sumar transporte e imprevistos a este ítem ($600.000 por defecto del Motor)");

export const productoSchema = z.discriminatedUnion("tipo", [
  z.object({
    tipo: z.literal("closet"),
    levantamiento_id: z.number().int().optional().describe("Levantamiento del que salen las medidas del closet (forma, paredes, alto). Si no se da, hay que dar ancho_m y alto_m"),
    closet_numero: z.number().int().min(1).optional().describe("Si el levantamiento trae varios closets, cuál (1 = el primero). Por defecto TODOS, cada uno como un ítem"),
    ancho_m: z.number().positive().optional(), alto_m: z.number().positive().optional(),
    gama: gama.describe("estandar, premium, deluxe o especial (fondo menor a 40 cm)"),
    puertas: z.enum(["corredizas", "batientes", "abierto"]).describe("«abierto» = vestier sin puertas (se cobra como deluxe)"),
    led_metros: z.number().nonnegative().optional(), desmonte: z.boolean().optional(),
    adicionales: z.record(z.string(), z.number()).optional().describe("Cantidades de adicionales cobrados aparte, por clave (ver closetExtras). Opcional"),
    transporte,
  }),
  z.object({
    tipo: z.literal("puertas"),
    puertas: z.array(z.object({
      tipo: z.enum(["batiente", "corrediza"]), ancho_cm: z.number().min(50).max(110), alto_m: z.number().positive().default(2.1), cantidad: z.number().int().min(1).default(1),
      ubicacion: z.string().optional(), color_herraje: z.enum(["negro", "plata"]).optional(),
    })).min(1), transporte,
  }),
  z.object({
    tipo: z.literal("centro_tv"),
    ancho_m: z.number().min(1.2).max(2.4).describe("1,20 a 2,40 m, de 20 en 20 cm (1,60 es el base)"),
    tv_pulgadas: z.number().optional(), repisas: z.number().int().min(0).default(2), alistonado_lados: z.number().int().min(0).max(2).default(1),
    puertas: z.number().int().min(0).default(0), tapas_cajon: z.number().int().min(0).default(0),
    pintura: z.boolean().optional().describe("Pintura poliuretano en puertas, tapas y repisas"), acabado_pintura: z.enum(["alto_brillo", "mate"]).optional(),
    led_metros: z.number().nonnegative().optional(), soporte_tv: z.boolean().optional(),
    puertas_aluminio: z.array(z.object({ alto_m: z.number(), ancho_m: z.number() })).optional(), transporte,
  }),
  z.object({
    tipo: z.literal("mueble_bano"),
    ancho_cm: z.number().positive(), fondo_cm: z.number().positive().default(45), alto_cm: z.number().positive().default(55), cantidad: z.number().int().min(1).default(1),
    tipo_mueble: z.enum(["flotante", "piso"]).optional(),
    lavabo: z.enum(["sobreponer", "meson", "excavado"]).default("sobreponer"), piedra: piedra.optional().describe("Piedra del mesón o del excavado"),
    pocetas: z.number().int().min(1).max(2).optional().describe("2 solo desde 1,30 m de ancho con excavado"), incluye_madera: z.boolean().optional(), transporte,
  }),
  z.object({
    tipo: z.literal("mesones"),
    mesones: z.array(z.object({
      tipo: z.enum(["meson", "isla", "barra"]), material: piedra, metros: z.number().positive(), fondo_cm: z.number().positive().optional(),
      lavaplatos: z.enum(["ninguno", "sencillo", "doble"]).optional(), laterales: z.number().int().min(0).max(2).optional().describe("Isla: laterales de 0,90 m"),
      regrueso: z.boolean().optional(), salpicadero_alto: z.boolean().optional(), altura_barra_cm: z.number().optional(), pedestales: z.number().int().optional(), herraje: z.boolean().optional(),
    })).min(1), transporte,
  }),
  z.object({
    tipo: z.literal("pieza_cocina"),
    pieza: z.enum(["isla", "barra", "mueble_alto", "mueble_bajo", "nicho_nevecon", "nicho_nevera", "alacena_entrepanos", "alacena_herraje", "torre_hornos", "frente_pollo"]),
    metros_madera: z.number().nonnegative().optional(), categoria: z.enum(["estandar", "premium", "deluxe"]).optional(),
    piedra: piedra.optional(), metros_meson: z.number().nonnegative().optional(), fondo_meson_cm: z.number().optional(),
    laterales: z.number().int().min(0).max(2).optional(), regrueso: z.boolean().optional(), salpicadero_alto: z.boolean().optional(),
    lavaplatos: z.enum(["ninguno", "sencillo", "doble"]).optional(), led_metros: z.number().optional(), pedestales: z.number().int().optional(), herraje: z.boolean().optional(),
    altura_barra_cm: z.number().optional(), notas: z.string().optional(), transporte,
  }),
  z.object({
    tipo: z.literal("herrajes"),
    herrajes: z.array(z.object({ nombre: z.string(), cantidad: z.number().int().min(1), precio_unitario: z.number().nonnegative() })).min(1).describe("Herrajes con su precio unitario"), transporte,
  }),
]);
export type Producto = z.infer<typeof productoSchema>;
export type ItemArmado = { itemType: string; description: string; quantity: string; totalPrice: number; includesFixedCosts?: boolean; fixedCostsAmount?: number; unitPrice?: string; [k: string]: any };

/** Si el Motor no tiene un precio que el producto necesita, NO se crea nada en $0: se avisa cuál falta. */
function exigir(getPrice: (c: string) => number, producto: string, codigos: string[]) {
  const faltan = codigos.filter((c) => !(getPrice(c) > 0));
  if (faltan.length) throw new Error(`Faltan precios en el Motor de cotización para ${producto}: ${faltan.join(", ")}. No se creó nada.`);
}
const m2 = (n: number) => String(Math.round(n * 100) / 100).replace(".", ",");

export async function armarProducto(p: Producto, leerLev: (id: number) => Promise<any>): Promise<ItemArmado[]> {
  const getPrice = await cargarPrecios();
  const costo = p.transporte ? (getPrice("TRANSPORTE_IMPREVISTOS") || 600000) : 0;
  const fijo = (it: ItemArmado) => ({ ...it, includesFixedCosts: !!costo, fixedCostsAmount: costo || 600000, totalPrice: Math.round(it.totalPrice + costo) });

  if (p.tipo === "closet") {
    if ((p.led_metros || 0) > 0) exigir(getPrice, "closet con LED", ["LED_ML"]);
    if (p.desmonte) exigir(getPrice, "closet con desmonte", ["DESMONTE_CLOSET"]);
    let cierres: Array<{ ancho: number; alto: number; lev: any | null; plan: any }> = [];
    if (p.levantamiento_id) {
      const v = await leerLev(p.levantamiento_id);
      const cl = closetsDeLevantamiento(v.measurements || {});
      if (!cl.length) throw new Error("Ese levantamiento no tiene closets medidos.");
      const sel = p.closet_numero ? [cl[p.closet_numero - 1]].filter(Boolean) : cl;
      if (!sel.length) throw new Error(`El levantamiento tiene ${cl.length} closet(s); closet_numero fuera de rango.`);
      cierres = sel.map((c) => ({ ancho: c.anchoTotalM, alto: c.altoM, lev: c, plan: closetConfigDeLevantamiento(c) }));
    } else {
      if (!p.ancho_m || !p.alto_m) throw new Error("Falta ancho_m y alto_m (o levantamiento_id).");
      cierres = [{ ancho: p.ancho_m, alto: p.alto_m, lev: null, plan: {} }];
    }
    return cierres.map((c) => {
      const tipoCloset = p.puertas === "abierto" ? "deluxe" : p.gama;
      const calc = calcularCloset({ type: tipoCloset, width: c.ancho, height: c.alto, doorType: p.puertas, includeDismantle: p.desmonte, incluyeLed: (p.led_metros || 0) > 0, ledMetros: p.led_metros, extrasCant: p.adicionales }, getPrice);
      const closetConfig: any = {
        ...c.plan, type: tipoCloset, width: c.ancho, height: c.alto, doorType: p.puertas, squareMeters: calc.squareMeters, pricePerSquareMeter: calc.pricePerSquareMeter, subtotal: calc.subtotal,
        includeTransport: false, transportCost: 0, includeDismantle: !!p.desmonte, dismantlePrice: calc.dismantlePrice,
        incluyeLed: (p.led_metros || 0) > 0, ledML: p.led_metros || 0, ledPrice: calc.ledPrice, extrasCant: p.puertas === "abierto" ? {} : (p.adicionales || {}),
        extras: calc.extras, extrasTotal: calc.extrasTotal, reglaIncluido: p.puertas !== "abierto", fromLevantamiento: c.lev, notes: "",
      };
      return fijo({ itemType: "closet", description: `Closet ${tipoCloset} ${m2(c.ancho)} m × ${m2(c.alto)} m, puertas ${p.puertas}${calc.extras.length ? ", con adicionales" : ""}${(p.led_metros || 0) > 0 ? `, LED ${p.led_metros} m` : ""}`, quantity: "1", totalPrice: calc.subtotal, closetConfig });
    });
  }

  if (p.tipo === "puertas") {
    exigir(getPrice, "puertas", Array.from(new Set(p.puertas.map((d) => `PUERTA_${d.tipo === "batiente" ? "BATIENTE" : "CORREDIZA"}_${d.ancho_cm <= 85 ? "50_85" : "85_110"}`))));
    const doors = p.puertas.map((d, i) => {
      const c = calcularPuerta({ type: d.tipo, width: d.ancho_cm, height: d.alto_m, quantity: d.cantidad }, getPrice);
      return { id: `puerta${i}`, type: d.tipo, width: d.ancho_cm, height: d.alto_m, quantity: d.cantidad, hardwareColor: d.color_herraje || "negro", hasLintel: false, location: d.ubicacion, ...c };
    });
    const subtotal = doors.reduce((a, d) => a + d.lineTotal, 0);
    const n = doors.reduce((a, d) => a + d.quantity, 0);
    return [fijo({ itemType: "puerta", description: `${n} puerta${n > 1 ? "s" : ""}: ` + doors.map((d) => `${d.quantity} ${d.type} de ${d.width} cm${d.location ? ` (${d.location})` : ""}`).join(", "), quantity: "1", totalPrice: subtotal, doorConfig: { doors, subtotal, includeTransport: false, transportCost: 0, notes: "" } })];
  }

  if (p.tipo === "centro_tv") {
    exigir(getPrice, "centro de TV", ["TV2_BASE", "TV2_PER_20CM", ...(p.alistonado_lados ? ["TV2_ALISTONADO_LADO"] : []), ...(p.repisas > 2 ? ["TV_CENTER_REPISA"] : []), ...(p.pintura ? ["PINTADO_INF", "PINTADO_CAJON", "TV2_PINTADO_REPISA"] : []), ...((p.led_metros || 0) > 0 ? ["LED_ML"] : []), ...(p.soporte_tv ? ["TV2_SOPORTE_INSTALACION"] : []), ...((p.puertas_aluminio || []).length ? ["ACABADO_ALUMINIO_VIDRIO_M2", "ACABADO_BISAGRA_PAR"] : [])]);
    const glassList = (p.puertas_aluminio || []).map((d, i) => ({ id: `v${i}`, height: d.alto_m, width: d.ancho_m }));
    const hasLed = (p.led_metros || 0) > 0;
    const c = calcularTVv2({ width: p.ancho_m, alistonadoSides: p.alistonado_lados, floatingShelves: p.repisas, doors: p.puertas, drawerFronts: p.tapas_cajon, hasPainting: !!p.pintura, glassList, hasLedLights: hasLed, ledMeters: p.led_metros || 0, includeTvBracket: !!p.soporte_tv, includeTransport: false, transportCost: 0 }, getPrice);
    const tvCenterConfig: any = {
      pricingVersion: 2, width: p.ancho_m, tvInches: p.tv_pulgadas, basePrice: c.basePrice, alistonadoSides: p.alistonado_lados, alistonadoPrice: c.alistonadoPrice, doors: p.puertas, drawerFronts: p.tapas_cajon,
      hasPainting: !!p.pintura, paintFinish: p.acabado_pintura || "alto_brillo", paintPrice: c.paintPrice, hasHighGloss: false, highGlossPrice: 0, hasLedLights: hasLed, ledLightsPrice: c.ledLightsPrice, ledMeters: p.led_metros || 0,
      floatingShelves: p.repisas, extraShelvesPrice: c.extraShelvesPrice, equipmentSpaces: 0, equipmentSpacesPrice: 0, includeTvBracket: !!p.soporte_tv, tvBracketPrice: c.tvBracketPrice,
      aluminumGlassDoors: glassList, aluminumGlassPrice: c.aluminumGlassPrice, includeTransport: false, transportCost: 0, notes: "", subtotal: c.subtotal,
    };
    const partes = [`Centro de TV ${m2(p.ancho_m)} m`, p.pintura ? (p.acabado_pintura === "mate" ? "pintura mate" : "alto brillo") : "", hasLed ? `luces LED (${p.led_metros} ml)` : "", `${p.repisas} repisas`].filter(Boolean);
    return [fijo({ itemType: "centro_tv", description: partes.join(", "), quantity: "1", totalPrice: c.subtotal, tvCenterConfig })];
  }

  if (p.tipo === "mueble_bano") {
    const cfg: any = {
      furnitureType: p.tipo_mueble || "flotante", width: p.ancho_cm, depth: p.fondo_cm, height: p.alto_cm, widthRange: p.ancho_cm <= 60 ? "50-60" : p.ancho_cm <= 80 ? "60-80" : p.ancho_cm <= 100 ? "80-100" : "100-120",
      sinkType: p.lavabo === "excavado" ? "excavado" : "lavamanos_sobreponer", includeMadera: p.incluye_madera !== false,
      hasExcavado: p.lavabo === "excavado", excavadoMaterial: p.lavabo === "excavado" ? (p.piedra || "cuarzo") : "",
      hasMeson: p.lavabo === "meson", mesonMaterial: p.lavabo === "meson" ? (p.piedra || "granito") : "", pocetas: p.pocetas || 1, quantity: p.cantidad,
    };
    const c = calcularBano(cfg, getPrice);
    cfg.pocetas = c.pocetas; cfg.pricePerUnit = c.pricePerUnit; cfg.subtotal = c.subtotal;
    const lav = p.lavabo === "excavado" ? `excavado en ${p.piedra || "cuarzo"}${c.pocetas === 2 ? " (2 pocetas)" : ""}` : p.lavabo === "meson" ? `mesón de ${p.piedra || "granito"}` : "lavamanos de sobreponer";
    return [fijo({ itemType: "baño", description: `Mueble de baño ${m2(p.ancho_cm / 100)} × ${m2(p.fondo_cm / 100)} m, ${lav}${p.cantidad > 1 ? ` (x${p.cantidad})` : ""}`, quantity: "1", totalPrice: c.subtotal, bathroomConfig: cfg })];
  }

  if (p.tipo === "mesones") {
    const lista = p.mesones.map((m) => {
      const b: any = createDefaultSubMeson(m.tipo);
      b.material = m.material === "cuarzo" ? "quarzo" : m.material; b.metrosLineales = m.metros; if (m.fondo_cm) b.fondo = m.fondo_cm;
      b.precioML = precioPiedraML(b.material, m.tipo === "barra");
      if (m.lavaplatos && m.tipo === "meson") b.lavaplatosTipo = m.lavaplatos;
      if (m.tipo === "isla") { b.cantLaterales = m.laterales ?? 2; if (m.regrueso !== undefined) b.incluyeRegrueso = m.regrueso; }
      if (m.tipo === "barra") { if (m.altura_barra_cm) b.alturaLateral = m.altura_barra_cm; if (m.herraje !== undefined) b.incluyeHerraje = m.herraje; if (m.pedestales) { b.incluyePedestal = true; b.cantPedestales = m.pedestales; } }
      b.incluyeSalpicaderoAlto = !!m.salpicadero_alto;
      return calcularSubMeson(b);
    });
    const total = totalMesones(lista, false, 0);
    const nombre = (t: string) => (t === "meson" ? "Mesón" : t === "isla" ? "Isla" : "Barra");
    const desc = lista.map((m: any) => `${nombre(m.tipo)} en ${PIEDRA_NOMBRE[normalizarPiedra(m.material)]} ${m.metrosLineales}ML x ${m.fondo}cm${m.incluyeSalpicaderoAlto ? ", salpicadero alto" : ""}`).join(" + ");
    return [fijo({ itemType: "mesones", description: desc, quantity: String(lista.length), totalPrice: total, countertopConfig: { mesones: lista, total, notes: "", includeTransport: false, transportCost: 0 } })];
  }

  if (p.tipo === "pieza_cocina") {
    exigir(getPrice, "pieza de cocina", p.pieza === "isla" ? ["PIEZA_ISLA_MADERA_ML"] : []);
    const cfg: any = defaultMuebleCocinaConfig(p.pieza as any);
    if (p.metros_madera !== undefined) cfg.madreraML = p.metros_madera;
    if (p.categoria) cfg.categoria = p.categoria;
    if (p.piedra) { cfg.incluyeMeson = true; cfg.mesonMaterial = p.piedra; }
    if (p.metros_meson !== undefined) cfg.mesonML = p.metros_meson;
    if (p.fondo_meson_cm) cfg.mesonFondo = p.fondo_meson_cm / 100;
    if (p.laterales !== undefined) { cfg.mesonCantLaterales = p.laterales; cfg.mesonIncluyeLaterales = p.laterales > 0; }
    if (p.regrueso !== undefined) cfg.mesonIncluyeRegrueso = p.regrueso;
    if (p.salpicadero_alto !== undefined) cfg.mesonIncluyeSalpicaderoAlto = p.salpicadero_alto;
    if (p.lavaplatos) cfg.lavaplatosTipo = p.lavaplatos;
    if (p.led_metros) { cfg.incluyeLed = true; cfg.ledML = p.led_metros; }
    if (p.pedestales) { cfg.incluyePedestal = true; cfg.cantPedestales = p.pedestales; }
    if (p.herraje !== undefined) cfg.incluyeHerraje = p.herraje;
    if (p.altura_barra_cm) cfg.barraAlturaLateral = p.altura_barra_cm;
    if (p.pieza === "frente_pollo" && p.metros_madera !== undefined) cfg.frentePolloML = p.metros_madera;
    if (p.notas) cfg.notas = p.notas;
    const c = calcularMuebleCocina(cfg);
    const etiquetas: Record<string, string> = { isla: "Isla", barra: "Barra", mueble_alto: "Muebles altos", mueble_bajo: "Muebles bajos", nicho_nevecon: "Nicho nevecón (100 cm)", nicho_nevera: "Nicho nevera (75 cm)", alacena_entrepanos: "Alacena entrepaños (50 cm)", alacena_herraje: "Alacena herraje (50 cm)", torre_hornos: "Torre de hornos (70 cm)", frente_pollo: "Frente de mesón" };
    const partes = [etiquetas[p.pieza], c.madreraML > 0 && !["barra", "frente_pollo"].includes(p.pieza) && !["nicho_nevecon", "nicho_nevera", "alacena_entrepanos", "alacena_herraje", "torre_hornos"].includes(p.pieza) ? `${c.madreraML} ml madera` : "", c.incluyeMeson ? `mesón ${p.piedra} ${c.mesonML} ml` : "", p.notas || ""].filter(Boolean);
    return [fijo({ itemType: "mueble_cocina", description: partes.join(" · "), quantity: "1", totalPrice: c.total, kitchenConfig: c })];
  }

  // herrajes
  const sel = calcularHerrajes(p.herrajes.map((h) => ({ price: h.precio_unitario, quantity: h.cantidad })));
  const total = sel.reduce((a, s) => a + s.subtotal, 0);
  return [fijo({ itemType: "herrajes", description: p.herrajes.map((h) => `${h.nombre} x${h.cantidad}`).join(", "), quantity: String(p.herrajes.reduce((a, h) => a + h.cantidad, 0)), totalPrice: total,
    hardwareSelections: p.herrajes.map((h, i) => ({ hardwareId: 0, name: h.nombre, price: String(h.precio_unitario), quantity: h.cantidad, subtotal: sel[i].subtotal })) })];
}
