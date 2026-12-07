// ─────────────────────────────────────────────────────────────────────────────
// Redactor ÚNICO de la descripción de "Cocina integral" para cotizaciones.
// Lo usan: PDF (generar), vista previa del PDF, correo y página pública.
// Solo describe lo configurado; NO calcula precios.
//
// Convención de formato (texto plano):
//   - Línea en MAYÚSCULAS (opcionalmente terminada en ":") = encabezado de sección.
//   - "• " = viñeta;  "  - " = sub-viñeta.
// ─────────────────────────────────────────────────────────────────────────────

import { textoLavaplatos, cantLateralesIsla, textoLateralesIsla, textoPiedraBarra, precioHerrajeBarra, textoMesonPorPared } from "@shared/mesonPrecios";
import { computePlan, descriptiveFromPlan, kitchenModulesFromPlan, normalizePlan, lateralCount, EXTRA_PAINT } from "@shared/kitchenModulePlan";

const toQty = (v: any): number => (typeof v === "boolean" ? (v ? 1 : 0) : Number(v) || 0);
const ml = (n: any) => `${(Number(n) || 0).toFixed(2)} ml`;

const CLASS_LABEL: Record<string, string> = {
  estandar: "ESTÁNDAR", premium: "PREMIUM", deluxe: "DELUXE",
  // Valores antiguos (cotizaciones anteriores)
  L: "ESTÁNDAR", U: "PREMIUM", lineal: "DELUXE",
  frente_pll: "FRENTE DE MESÓN (SOLO INFERIORES)",
  solo_superiores: "SOLO MUEBLES SUPERIORES",
  solo_inferiores: "SOLO MUEBLES INFERIORES",
  puertas_tapas: "PUERTAS Y TAPAS",
  solo_acabados: "ACABADOS ESPECIALES",
};

const LAYOUT_LABEL: Record<string, string> = {
  L: "en L", U: "en U", lineal: "lineal / recta", paralela: "paralela (dos paredes enfrentadas)", cuadrada: "cuadrada / paralela", isla: "con isla central", otra: "otra",
};

const STONE: Record<string, string> = { quarzone: "Quarzone", granito: "Granito", sinterizado: "Porcelanato sinterizado", acero: "Acero inoxidable" };
const stoneName = (type: string, imported?: boolean) =>
  `${STONE[type] || type}${imported && type !== "acero" ? " importado" : ""}`;

const FULL_KITCHEN = new Set(["estandar", "premium", "deluxe", "L", "U", "lineal"]);
const PREMIUM_CLASS = new Set(["premium", "deluxe", "U", "lineal"]);

function depthText(s?: string): string {
  if (s === "30percent") return "fondo especial 61–90 cm";
  if (s === "40percent") return "fondo especial 91–100 cm";
  if (s === "double") return "fondo especial 91–120 cm";
  return "";
}

const r2 = (n: number) => (Math.round((Number(n) || 0) * 100 + 1e-9) / 100).toFixed(2); // 0.245 -> 0.25
// Texto de acabados especiales (puertas de aluminio con vidrio + LED de alacenas).
// ÚNICA fuente: la usan la cocina integral, el ítem independiente "Acabados especiales" y la página pública.
export function specialFinishesLines(rawSf: any): string[] {
  const sf: any = typeof rawSf === "string" ? (() => { try { return JSON.parse(rawSf); } catch { return {}; } })() : (rawSf || {});
  const out: string[] = [];
  const doors: any[] = Array.isArray(sf.aluminumGlassDoors) ? sf.aluminumGlassDoors : [];
  const hasLed = sf.ledLighting && sf.ledLighting.enabled && sf.ledLighting.meters > 0;
  if (doors.length > 0) {
    const q = (d: any) => Math.max(1, Math.floor(Number(d.qty) || 1));
    const total = doors.reduce((s, d) => s + q(d), 0);
    const sqm = doors.reduce((s, d) => s + (Number(d.height) || 0) * (Number(d.width) || 0) * q(d), 0);
    out.push(`• Puertas en marco de aluminio con vidrio ahumado: ${total} ${total === 1 ? "puerta" : "puertas"} (${r2(sqm)} m²)`);
    doors.forEach((d, i) => {
      const h = Number(d.height) || 0, w = Number(d.width) || 0, n = q(d);
      const hinges = (h > 1.4 ? 2 : (h > 0.8 ? 1 : 0)) * n;
      const bis = hinges ? ` (+${hinges} par${hinges > 1 ? "es" : ""} de bisagras adicionales)` : "";
      if (n > 1) out.push(`  - ${n} puertas de ${h.toFixed(2)} m × ${w.toFixed(2)} m = ${r2(h * w)} m² c/u · ${r2(h * w * n)} m² en total${bis}`);
      else out.push(`  - Puerta ${i + 1}: ${h.toFixed(2)} m × ${w.toFixed(2)} m = ${r2(h * w)} m²${bis}`);
    });
  }
  if (hasLed) out.push(`• Iluminación LED para alacenas: ${ml(sf.ledLighting.meters)}`);
  return out;
}

export function buildKitchenQuoteDescription(rawConfig: any, manualDescription?: string | null): string {
  const config: any = typeof rawConfig === "string" ? JSON.parse(rawConfig) : (rawConfig || {});
  const shape: string = config.shape || "";
  const isFull = FULL_KITCHEN.has(shape);
  const isOnlyFinishes = shape === "solo_acabados";
  const isDoorsOnly = shape === "puertas_tapas";
  const lines: string[] = [];
  const push = (s = "") => lines.push(s);
  const section = (title: string) => { push(""); push(title); };

  // ── Título ──────────────────────────────────────────────────────────────
  const claseLabel = CLASS_LABEL[shape] || String(shape).toUpperCase();
  push(isOnlyFinishes ? "ACABADOS ESPECIALES PARA COCINA" : `COCINA INTEGRAL ${isFull ? "" : "- "}${claseLabel}`.replace("  ", " ").trim());
  if (config.layout && LAYOUT_LABEL[config.layout]) push(`Forma de la cocina: ${LAYOUT_LABEL[config.layout]}`);
  // Resumen de una línea para quien abre la cotización (forma, isla o barra, sistema de apertura y material del mesón)
  if (isFull && !isOnlyFinishes) {
    const partes: string[] = [];
    if (config.layout && LAYOUT_LABEL[config.layout]) partes.push(`cocina ${LAYOUT_LABEL[config.layout]}`);
    else partes.push("cocina integral");
    if (config.island?.enabled && Number(config.island?.meters) > 0) partes.push(config.bar?.enabled ? "con isla y barra" : "con isla");
    else if (config.bar?.enabled) partes.push("con barra");
    partes.push(config.modulePlan?.conManijas ? "con manijas" : "sistema gola (sin manijas)");
    if (config.countertop?.type) partes.push(`mesón en ${stoneName(config.countertop.type, config.countertop.esImportado).toLowerCase()}`);
    push(`En resumen: ${partes.join(" · ")}.`);
  }
  const totalMeters = Number(config.totalMeters) || 0;
  if (!isOnlyFinishes && !isDoorsOnly && totalMeters > 0) {
    if (config.independentMeters && (config.lowerMeters !== undefined || config.upperMeters !== undefined)) {
      push(`Medido en la obra (muebles): inferiores ${ml(config.lowerMeters)} · superiores ${ml(config.upperMeters)}`);
    } else {
      push(`Metraje total: ${ml(totalMeters)}`);
    }
  }

  // Metros útiles después de módulos especiales que descuentan ml
  const sm = config.specialModules || {};
  let deductions = 0;
  if (isFull) {
    if (sm.nichoNevecon) deductions += 1.0;
    if (sm.nichoNevera) deductions += 0.75;
    if (sm.alacenaEntrepanos) deductions += 0.5;
    if (sm.alacenaHerraje) deductions += 0.5;
    if (sm.torreHornos) deductions += 0.7;
  }
  const resulting = Math.max(0, totalMeters - deductions);

  // Muebles que lleva la cocina (casillas descriptivas). No incluye los que ya salen en "Módulos y equipamiento".
  // Con el plano de módulos activo, los muebles y módulos salen del plano (siempre coinciden con lo dibujado)
  const planOn = !!config.modulePlan?.enabled;
  const DM: any = planOn ? descriptiveFromPlan(config.modulePlan) : (config.descriptiveModules || {});
  const kmQ: any = planOn ? kitchenModulesFromPlan(config.modulePlan, config) : (config.kitchenModules || {});
  const DM_SUP: Array<[string, string]> = [
    ["esquineroSuperior", "esquinero superior"], ["moduloExtractor", "módulo para extractor"], ["moduloMicroondas", "módulo para microondas"],
    ["moduloExtractorMicroondas", "módulo para extractor y microondas"], ["moduloPlatero", "platero"], ["moduloRepisa", "repisas"], ["moduloAlmacSup", "módulo de almacenamiento"],
  ];
  const DM_INF: Array<[string, string]> = [
    ["esquinero1x1", "esquinero 1×1"], ["cajoneroTriple", "cajonero triple"], ["cajoneroDoble", "cajonero doble"], ["especiero", "especiero"],
    ["botellero", "botellero"], ["basurero", "basurero integrado"], ["moduloLavaplatos", "módulo para lavaplatos"],
    ["moduloEstufaPuerta", "módulo para estufa (con doble puerta inferior)"], ["moduloEstufaHorno", "módulo para estufa y horno"], ["moduloAlmacInf", "módulo de almacenamiento"],
  ];
  const includesLine = (kind: "sup" | "inf"): string | null => {
    const list = (kind === "sup" ? DM_SUP : DM_INF)
      .filter(([k]) => DM[k] && !(Number(typeof kmQ[k] === "boolean" ? (kmQ[k] ? 1 : 0) : kmQ[k]) > 0))
      .map(([, l]) => l);
    return list.length ? `  - Incluyen: ${list.join(", ")}` : null;
  };

  // ── Muebles ─────────────────────────────────────────────────────────────
  if (!isOnlyFinishes) {
    const mueble: string[] = [];
    if (shape === "frente_pll") {
      mueble.push(`• Frente de mesón (muebles inferiores): ${ml(totalMeters)}`);
      if (config.includeUpperModule && config.upperModuleMeters > 0) mueble.push(`• Muebles superiores: ${ml(config.upperModuleMeters)}`);
    } else if (shape === "solo_superiores") {
      mueble.push(`• Muebles superiores: ${ml(totalMeters)}`);
      { const ls = includesLine("sup"); if (ls) mueble.push(ls); }
    } else if (shape === "solo_inferiores") {
      mueble.push(`• Muebles inferiores: ${ml(totalMeters)}`);
      { const li = includesLine("inf"); if (li) mueble.push(li); }
    } else if (isDoorsOnly) {
      const dc = config.doorsAndCovers || {};
      if (dc.upperDoors70 > 0) mueble.push(`• Puertas superiores hasta 70 cm: ${dc.upperDoors70} und`);
      if (dc.upperDoors90 > 0) mueble.push(`• Puertas superiores hasta 90 cm: ${dc.upperDoors90} und`);
      if (dc.upperDoors100 > 0) mueble.push(`• Puertas superiores de 100 cm o más: ${dc.upperDoors100} und`);
      if (dc.lowerDoors > 0) mueble.push(`• Puertas inferiores: ${dc.lowerDoors} und`);
      if (dc.pantryDoors > 0) mueble.push(`• Puertas de alacena: ${dc.pantryDoors} und`);
      if (dc.drawerCovers > 0) mueble.push(`• Tapas de cajón: ${dc.drawerCovers} und`);
      if (dc.smallCovers > 0) mueble.push(`• Tapas pequeñas: ${dc.smallCovers} und`);
    } else {
      if (config.includeLower !== false) {
        const lower = config.independentMeters && config.lowerMeters !== undefined ? Math.max(0, (config.lowerMeters || 0) - deductions) : resulting;
        mueble.push(`• Muebles inferiores: ${ml(lower)}`);
        if (deductions > 0 && config.independentMeters && config.lowerMeters !== undefined) mueble.push(`  - Ya descuenta ${ml(deductions)} de módulos de piso a techo (nevecón, nevera, alacena o torre), que van aparte`);
        const li = includesLine("inf"); if (li) mueble.push(li);
      }
      if (config.includeUpper !== false) {
        const upper = config.independentMeters && config.upperMeters !== undefined ? Math.max(0, (config.upperMeters || 0) - (config.upperPlena ? deductions : 0)) : resulting;
        mueble.push(`• Muebles superiores: ${ml(upper)}`);
        const ls = includesLine("sup"); if (ls) mueble.push(ls);
      }
    }
    if (mueble.length) { section("MUEBLES:"); lines.push(...mueble); }
  }

  // ── Módulos de la cocina (agrupados: abajo, arriba y de piso a techo; en una frase por grupo, fácil de leer para el cliente) ──
  if (!isOnlyFinishes) {
    const km: any = kmQ;
    const fila = (pares: Array<[string, string]>): string[] => pares.flatMap(([k, label]) => { const q = toQty(km[k]); return q > 0 ? [`${q > 1 ? `${q} × ` : ""}${label}`] : []; });
    const abajo = fila([
      ["esquinero1x1", "esquinero inferior 1×1"], ["cajoneroTriple", "cajonero triple"], ["cajoneroDoble", "cajonero doble"], ["basurero", "basurero integrado"],
      ["moduloEstufaHorno", "módulo para estufa y horno"], ["moduloEstufaPuerta", "módulo para estufa (con doble puerta inferior)"], ["moduloLavaplatos", "módulo para lavaplatos"],
      ["moduloAlmacInf", "almacenamiento inferior"], ["especiero", "especiero"], ["botellero", "botellero"],
    ]);
    const arriba = fila([
      ["esquineroSuperior", "esquinero superior"], ["moduloAlmacSup", "almacenamiento superior"], ["moduloExtractor", "módulo para extractor"],
      ["moduloMicroondas", "módulo para microondas"], ["moduloExtractorMicroondas", "módulo para extractor y microondas"], ["moduloPlatero", "platero (2 puertas)"], ["moduloRepisa", "espacio de repisas"],
    ]);
    const altos: string[] = [];
    // Si hay plano de módulos, se aclara cuántos laterales lleva cada nicho (uno a cada lado, o solo uno porque el otro costado va contra una pared) para que no haya confusión
    const planNicho = config.modulePlan?.enabled ? normalizePlan(config.modulePlan, config) : null;
    const lateralesTexto = (key: string): string => {
      if (!planNicho) return "";
      const n = lateralCount(planNicho, key);
      return n >= 2 ? " con 2 laterales (uno a cada lado)" : n === 1 ? " con 1 lateral (el otro costado queda contra la pared)" : " sin laterales (queda entre muros)";
    };
    if (sm.nichoNevecon) altos.push(`nicho para nevecón (100 cm)${lateralesTexto("nichoNevecon")}`);
    if (sm.nichoNevera) altos.push(`nicho para nevera (75 cm)${lateralesTexto("nichoNevera")}`);
    if (sm.alacenaEntrepanos) altos.push("alacena con entrepaños (50 cm)");
    if (sm.alacenaHerraje) altos.push("alacena para herraje (50 cm)");
    if (sm.torreHornos) altos.push("torre de hornos (70 cm)");
    const latNN = toQty(km.lateralNichoNevera), latSup = toQty(km.lateralMuebleSuperior), latInf = toQty(km.lateralMuebleInferior);
    const laterales: string[] = [];
    if (latNN > 0) laterales.push(`${latNN} del nicho de la nevera`);
    if (latSup > 0) laterales.push(`${latSup} de mueble superior`);
    if (latInf > 0) laterales.push(`${latInf} de mueble inferior`);
    const mods: string[] = [];
    if (abajo.length) mods.push(`• Abajo: ${abajo.join(", ")}`);
    if (arriba.length) mods.push(`• Arriba: ${arriba.join(", ")}`);
    if (altos.length) mods.push(`• De piso a techo: ${altos.join(", ")}`);
    if (laterales.length) mods.push(`• Laterales (piezas que cierran los costados): ${laterales.join(", ")}`);
    if (mods.length) { section("MÓDULOS DE LA COCINA:"); lines.push(...mods); }
  }

  // ── Mesón ───────────────────────────────────────────────────────────────
  const ct = config.countertop;
  if (!isOnlyFinishes && ct && ct.type) {
    const mesonBase = config.independentMeters && config.lowerMeters !== undefined ? Math.max(0, (config.lowerMeters || 0) - deductions) : resulting;
    // Descuento de esquinas L/U: solo el mesón (la madera se cobra plena). Mismo cálculo que el cotizador.
    const esEspecial = ['frente_pll', 'solo_superiores', 'solo_inferiores', 'puertas_tapas', 'solo_acabados'].includes(config.shape);
    const mesonML = Math.max(0, mesonBase - (esEspecial ? 0 : Math.max(0, Number(config.cornerDiscountMeters) || 0)));
    section("MESÓN:");
    const depth = depthText(ct.depthSurcharge);
    push(`• Mesón en ${stoneName(ct.type, ct.esImportado)}: ${ml(mesonML)}${depth ? ` (${depth})` : ""}`);
    if (!esEspecial && (Number(config.cornerDiscountMeters) || 0) > 0) push(`  - El mesón mide menos que los muebles inferiores porque se descuenta el rincón de la esquina`);
    if (ct.incluyeSalpicaderoAlto) {
      push(`  - Salpicadero alto en ${stoneName(ct.type, ct.esImportado)} (${ml(mesonML)}) y regrueso en el visto`);
      const nl = Number(ct.cantLateralesSalpicadero) || 0;
      if (nl > 0) push(`  - ${nl} lateral${nl > 1 ? "es" : ""} de cierre del salpicadero (0.62 × 0.60 m)`);
    } else {
      push("  - Incluye salpicadero de 10 cm y regrueso en el visto");
    }
    { // Piedra por pared (mesón ancho y salpicadero alto elegidos pared por pared)
      const nombres: Record<string, string> = {};
      ((config as any).modulePlan?.tramos || []).filter((t: any) => !t.isIsland).forEach((t: any, i: number) => { nombres[String(i)] = String(t.name || "").replace(/^Pared\s*/i, "") || String.fromCharCode(65 + i); });
      for (const l of textoMesonPorPared(ct, nombres)) push(`  - ${l}`);
    }
    if (ct.incluyeLaterales) push(`  - ${ct.cantLaterales || 1} lateral${(ct.cantLaterales || 1) > 1 ? "es" : ""} en piedra (${((ct.cantLaterales || 1) * 0.9).toFixed(2)} ml)`);
    if (ct.incluyeRegrueso) push("  - Regrueso adicional (0.90 ml)");
    { const lv = textoLavaplatos(ct); if (lv) push(`  - ${lv}`); }
  } else if (!isOnlyFinishes && ct && (ct as any).sinMeson && !['solo_superiores', 'puertas_tapas'].includes(config.shape)) {
    section("MESÓN:");
    push("• Mesón no incluido");
  }

  // ── Isla ────────────────────────────────────────────────────────────────
  const isl = config.island;
  if (!isOnlyFinishes && isl && isl.enabled && isl.meters > 0) {
    section("ISLA:");
    push(`• Isla con muebles en madera: ${ml(isl.meters)}`);
    const mods: string[] = [];
    const IM: Array<[string, string]> = [["moduloAlmacInf", "Almacenamiento"], ["especiero", "Especiero"], ["botellero", "Botellero"], ["cajoneroTriple", "Cajonero triple"], ["cajoneroDoble", "Cajonero doble"], ["basurero", "Basurero"]];
    for (const [k, label] of IM) if (isl.modulosDescriptivos && isl.modulosDescriptivos[k]) mods.push(label);
    if (mods.length) push(`  - Incluye: ${mods.join(", ")}`);
    if (isl.countertopType) {
      const d = depthText(isl.depthSurcharge);
      push(`• Mesón de isla en ${stoneName(isl.countertopType, isl.esImportado)}${d ? ` (${d})` : ""}`);
      // La isla no lleva salpicadero. Si va pegada a un muro: salpicadero bajo de 10 cm (incluido) o salpicadero alto de 60 cm (se cobra aparte)
      push(isl.incluyeSalpicaderoAlto ? "  - Salpicadero alto de 60 cm y regrueso en el visto"
        : isl.incluyeSalpicaderoBajo ? "  - Incluye salpicadero de 10 cm y regrueso en el visto"
        : "  - Regrueso en el visto");
      const latTxt = textoLateralesIsla(cantLateralesIsla(isl));
      if (latTxt) push(`  - ${latTxt}`);
      if (isl.incluyeRegrueso ?? isl.hasLaterals) push("  - Regrueso adicional");
    }
    { const lv = textoLavaplatos(isl); if (lv) push(`  - ${lv}`); }
    if (isl.incluyeLedIsla && isl.ledMLIsla > 0) push(`• Iluminación LED en isla: ${ml(isl.ledMLIsla)}`);
  }

  // ── Barra ───────────────────────────────────────────────────────────────
  const bar = config.bar;
  if (!isOnlyFinishes && bar && bar.enabled && bar.meters > 0) {
    section("BARRA:");
    push(`• Barra con muebles en madera: ${ml(bar.meters)}`);
    if (bar.countertopType) {
      push(`• Mesón de barra en ${stoneName(bar.countertopType, bar.esImportado)}`);
      push(bar.incluyeSalpicaderoBajo ? "  - Incluye salpicadero de 10 cm y regrueso en el visto" : "  - Regrueso en el visto");   // el salpicadero de 10 cm solo si va pegada a un muro
      textoPiedraBarra(bar).forEach((t) => push(`  - ${t}`));
    }
    if (bar.incluyeHerraje) push(`• Herraje de hierro para barra de ${ml(bar.meters)} (armazón anclado a pared y suelo)`);
    if (bar.incluyePedestal) {
      const n = bar.reglaV2 ? Math.max(1, Math.round(bar.cantPedestales || 1)) : 1;
      push(`• ${n > 1 ? `${n} pedestales metálicos` : "Pedestal metálico"} (pata de soporte)${bar.reglaV2 && !bar.incluyeHerraje ? " — mesón superior sin lateral" : ""}`);
    }
  }

  // ── Iluminación LED (general) ───────────────────────────────────────────
  const km2: any = config.kitchenModules || {};
  if (!isOnlyFinishes && (config.ledLighting > 0 || km2.luzLed)) {
    section("ILUMINACIÓN LED:");
    push(config.ledLighting > 0 ? `• Luz LED: ${ml(config.ledLighting)}` : "• Luz LED");
  }

  // ── Acabados especiales ─────────────────────────────────────────────────
  const sf = config.specialFinishes;
  if (sf && sf.enabled) {
    const sfLines = specialFinishesLines(sf);
    if (sfLines.length > 0) {
      section("ACABADOS ESPECIALES:");
      sfLines.forEach((l) => push(l));
    }
  }

  // ── Desmonte de cocina existente (servicio opcional) ───────────────────
  if (config.dismantle) {
    section("SERVICIO ADICIONAL:");
    push("• Desmonte y desarmado de la cocina existente. No incluye el retiro de escombros del domicilio.");
  }

  // ── Pintado alto brillo ─────────────────────────────────────────────────
  let pd = config.paintedDoors;
  if (pd && pd.enabled && planOn) {
    const res = computePlan(config.modulePlan, config);
    const pr = res.priced;
    pd = { enabled: true, upperQty: pr.up, lowerQty: pr.lo, pantryQty: pr.al, drawerQty: pr.ca, spiceQty: pr.es, golaQty: pr.go, lateralQty: pr.lat, extra: res.extraPaint };
  }
  if (pd && pd.enabled) {
    const items: Array<[number, string]> = [
      [pd.upperQty, "Puertas superiores"], [pd.lowerQty, "Puertas inferiores"], [pd.pantryQty, "Puertas de alacena"],
      [pd.drawerQty, "Tapas de cajón"], [pd.spiceQty, "Tapas de especiero"], [pd.golaQty, "Tapas gola / pequeñas"],
      [pd.lateralQty, "Laterales grandes"],
      ...EXTRA_PAINT.map((e): [number, string] => [(pd.extra && pd.extra[e.key]) || 0, e.label]),
    ];
    const present = items.filter(([q]) => q > 0);
    if (present.length) {
      section("PINTADO ALTO BRILLO:");
      for (const [q, label] of present) push(`• ${label}: ${q} und`);
    }
  }

  // ── Materiales y herrajes (estándar de la casa) ─────────────────────────
  if (!isOnlyFinishes) {
    section("MATERIALES Y HERRAJES:");
    push("• Aglomerado de alta presión tipo RH de 15 mm (resistente a la humedad)");
    push(`• Color exterior: ${config.boardFinish || "a elegir por el cliente"}`);
    push(`• Color interior: ${config.interiorFinish || "a elegir por el cliente"}`);
    // Herrajes incluidos según el tipo de cocina: Estándar = bisagras normales con cierre lento y rieles full extensión normales;
    // Premium = rieles con cierre lento; Deluxe = bisagras en acero inoxidable con cierre lento y rieles con cierre lento.
    const isDeluxeClass = shape === "deluxe" || shape === "lineal";
    push(`• Bisagras ${(config.hardware?.bisagras === "inox" || isDeluxeClass) ? "en acero inoxidable " : ""}de cierre lento`);
    if (shape !== "solo_superiores" && !isDoorsOnly) {
      const explicit = config.hardware?.rieles;
      const premium = PREMIUM_CLASS.has(shape);
      if (explicit === "peso_alto") push("• Rieles telescópicos full extensión de peso alto");
      else if (explicit === "cierre_lento") push("• Rieles telescópicos full extensión con cierre lento");
      else push(premium ? "• Rieles telescópicos full extensión con cierre lento" : "• Rieles telescópicos full extensión");
    }
    if (isFull || config.incluyePlatero) {
      push(`• Platero en acero inoxidable incluido${config.plateroDesc ? ` — ${config.plateroDesc}` : ""}`);
    }
    const ap = config.appliances;
    if (ap) {
      const list: string[] = [];
      if (ap.estufa) list.push("estufa");
      if (ap.horno) list.push("horno empotrable");
      if (ap.extractor) list.push("extractor");
      if (ap.llaveLavaplatos) list.push("llave de lavaplatos");
      if (ap.nevera) list.push("nevera");
      if (ap.microondas) list.push("microondas");
      if (ap.lavaVajillas) list.push("lavavajillas");
      if (list.length) push(`• Espacios para electrodomésticos (no suministrados): ${list.join(", ")}`);
    }
  }

  // ── Diseño ──────────────────────────────────────────────────────────────
  section("DISEÑO:");
  push("• Diseño por definir: al aprobar la cotización se desarrolla el diseño con las medidas reales de su espacio y se presenta con render para su aprobación.");

  // ── Notas ───────────────────────────────────────────────────────────────
  if (config.notes && String(config.notes).trim()) {
    section("NOTAS ADICIONALES:");
    push(String(config.notes).trim());
  }

  // Texto manual escrito a mano por el usuario (se conserva), salvo el resumen automático antiguo
  const manual = typeof manualDescription === "string" ? manualDescription.trim() : "";
  const isAutoSummary = /^Cocina integral/i.test(manual) && /color a elegir por el cliente/i.test(manual);
  if (manual && manual !== "Item" && !isAutoSummary && !manual.startsWith("COCINA INTEGRAL")) {
    push("");
    push(manual);
  }

  return lines.join("\n");
}

// ─────────────────────────────────────────────────────────────────────────────
// Estándares de la casa para productos que NO son cocina integral (closet,
// puertas, centro de TV, baño, mueble de cocina). Solo AGREGA un bloque al final
// de la descripción ya existente; no cambia precios ni lo que ya se describía.
// ─────────────────────────────────────────────────────────────────────────────
const STD_DESIGN = "• Diseño por definir: al aprobar la cotización se desarrolla el diseño con las medidas reales de su espacio y se presenta con render para su aprobación.";

export function appendHouseStandards(itemType: string | undefined | null, description: string | undefined | null, item?: any): string {
  const base = String(description ?? "");
  if (!itemType) return base;
  if (/MATERIALES Y HERRAJES|Diseño por definir/i.test(base)) return base; // ya lo trae
  const mat = "• Aglomerado de alta presión tipo RH de 15 mm (resistente a la humedad)";
  const color = /color/i.test(base) ? null : "• Color: a elegir por el cliente"; // no contradecir un color ya descrito
  const hinges = "• Bisagras de cierre lento";
  const rails = "• Rieles telescópicos full extensión con cierre lento";
  let lines: string[] | null = null;
  switch (itemType) {
    case "closet": {
      // Herrajes incluidos según el tipo de closet: Estándar = rieles full extensión normales; Premium en adelante = rieles con cierre lento.
      let cc: any = item?.closetConfig;
      if (typeof cc === "string") { try { cc = JSON.parse(cc); } catch { cc = null; } }
      const t = cc?.type;
      const closetRails = t === "estandar" ? "• Rieles telescópicos full extensión" : rails;
      // Bisagras solo con puertas batientes (las corredizas no llevan); acero inoxidable únicamente en Deluxe.
      const corredizas = cc?.doorType === "corredizas";
      const closetHinges = t === "deluxe" ? "• Bisagras en acero inoxidable de cierre lento" : hinges;
      const abierto = cc?.doorType === "abierto";
      // El material y el color ya van en el texto fijo del closet (con puertas o abierto): aquí solo los herrajes
      lines = [...(corredizas || abierto ? [] : [closetHinges]), closetRails].filter((x): x is string => !!x);
      // Deluxe: el sistema corredizo es Ducasse (parte del plus de la gama, junto con el espaldar)
      if (corredizas) lines.push(t === "deluxe" ? "• Herraje y sistema de puertas corredizas Ducasse incluido" : "• Herraje y sistema de puertas corredizas incluido");
      break;
    }
    case "baño": {
      // Cajones llevan rieles; las puertas de almacenamiento llevan bisagras en acero inoxidable de cierre lento.
      // Las cotizaciones anteriores (sin cajones/puertas) conservan sus dos líneas de siempre.
      let bc: any = item?.bathroomConfig;
      if (typeof bc === "string") { try { bc = JSON.parse(bc); } catch { bc = null; } }
      const cajones = Number(bc?.cajones) || 0, puertas = Number(bc?.puertas) || 0;
      const nuevo = bc && (bc.cajones !== undefined || bc.puertas !== undefined || bc.entrepanos !== undefined);
      const bisagras = puertas > 0 || bc?.bisagrasInox ? "• Bisagras en acero inoxidable de cierre lento" : (nuevo ? null : hinges);
      const rieles = nuevo && cajones === 0 && !bc?.rielesFull ? null : rails;
      lines = [mat, color, bisagras, rieles].filter((x): x is string => !!x); break;
    }
    case "mueble_cocina":
    case "centro_tv":
      lines = [mat, color, hinges, rails].filter((x): x is string => !!x); break;
    case "puerta":
      lines = [mat, color, ...(/omega/i.test(base) ? [] : ["• Bisagras omega", "• Tope de puerta", "• Chapa gama alta"])].filter((x): x is string => !!x); break;
    default:
      return base;
  }
  const block = ["MATERIALES Y HERRAJES:", ...lines, "", "DISEÑO:", STD_DESIGN].join("\n");
  return base.trim() ? `${base.replace(/\s+$/, "")}\n\n${block}` : block;
}
