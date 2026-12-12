import { fechaValidezCotizacion } from "@shared/validezCotizacion";
import { useState, useMemo, useEffect, useRef } from "react";
import { useAuth } from "@/_core/hooks/useAuth";
import { useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import { HardwareSelectorForQuotation } from "@/components/HardwareSelectorForQuotation";
import { ClosetConfigurator, ClosetConfig } from "@/components/ClosetConfigurator";
import { DoorConfigurator, DoorConfig } from "@/components/DoorConfigurator";
import { TVCenterConfigurator, TVCenterConfig } from "@/components/TVCenterConfigurator";
import type { KitchenConfig } from "@/components/kitchenTypes";
import { DESCRIPTIVE_UPPER_MODULES, DESCRIPTIVE_LOWER_MODULES } from "@/components/kitchenTypes";
import { CountertopConfigurator, CountertopConfig, defaultCountertopConfig } from "@/components/CountertopConfigurator";
import { cocinaDeLevantamiento, esquinasDeForma, FONDO_INFERIOR_CM } from "@shared/cocinaParedes";
import { componentesMarcados } from "@shared/closetComponentes";
import { conservarDescripcionBano } from "@shared/banoPrecios";
import { cargarMesonPrincipal, cargarIsla, cargarBarra } from "@shared/kitchenLoad";
import { closetsDeLevantamiento, closetConfigDeLevantamiento } from "@shared/closetLevantamiento";
import { TEXTO_VESTIER, TEXTO_CLOSET } from "@shared/closetTexto";
import { mesonMetrosPorPared } from "@shared/cocinaParedes";
import { FONDO_MUEBLE_CM, textoMesonPorPared } from "@shared/mesonPrecios";
import { piedraMesonPrincipal, piedraIsla, piedraBarra, hierrosBarra, precioHerrajeBarra, textoLavaplatos, PIEDRA_NOMBRE, normalizarPiedra, cantLateralesIsla, precioPiedraML } from "@shared/mesonPrecios";
import { LavaplatosSelector } from "@/components/LavaplatosSelector";
import { MuebleCocinaConfigurator, MuebleCocinaConfig, defaultMuebleCocinaConfig, calcularMuebleCocina, applyPiezaPrices } from "@/components/MuebleCocinaConfigurator";
import { BathroomConfigurator, BathroomConfig } from "@/components/BathroomConfigurator";
import { PDFPreviewBeforeSave } from "@/components/PDFPreviewBeforeSave";
import { PDFContentEditor } from "@/components/PDFContentEditor";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

import { Plus, Trash2, FileText, Send, Eye, Pencil, Mail, Search, X, UserPlus, FolderPlus, ChefHat, Ruler, Package, Sofa, DoorOpen, Tv, Wrench, LayoutGrid, Calendar, User, Building2, Truck, Sparkles, CircleDollarSign, Lightbulb, Palette, Edit3, Lock, Unlock, ArrowLeft, Copy, Archive, SlidersHorizontal, MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { formatPrice } from "@/lib/formatters";
import { CreateQuickClientDialog } from "@/components/CreateQuickClientDialog";
import { ClientCombobox } from "@/components/ClientCombobox";
import { usePricing, getPriceFromMap } from "@/hooks/usePricing";
import { QuotationGroupCard } from "@/components/QuotationGroupCard";
import { ArchiveFilterTabs } from "@/components/ArchiveFilterTabs";
import { InitialPaymentModal } from "@/components/InitialPaymentModal";
import { PageHeader } from "@/components/PageHeader";
import { ReportExportButtons } from "@/components/ReportExportButtons";
import { buildQuotationsListReport } from "@shared/businessReports";
import { KitchenModulePlanner } from "@/components/KitchenModulePlanner";
import { PlanoCocinaLectura } from "@/components/PlanoCocinaLectura";
import { descriptiveFromPlan, computePlan, normalizePlan, round2, kitchenModulesFromPlan, ventanasDeLevantamiento, EXTRA_PAINT } from "@shared/kitchenModulePlan";


import { confirmAction } from "@/lib/confirm";
import { SeguimientoCotizaciones, usePorEnviarSeguimiento } from "@/components/SeguimientoCotizaciones";
interface HardwareSelection {
  hardwareId: number;
  name: string;
  price: string;
  quantity: number;
  subtotal: number;
}

interface AcabadosConfig {
  aluminumGlassDoors?: Array<{ height: number; width: number; qty?: number }>;
  ledLighting?: {
    enabled: boolean;
    meters: number;
  };
  notes?: string;
}

interface QuotationItem {
  _id?: string; // ID estable para React key — evita bugs de reconciliación
  itemNumber: number;
  itemType: string;
  description: string;
  quantity: string;
  unitPrice?: string;
  totalPrice: number;
  includesFixedCosts?: boolean;
  fixedCostsAmount?: number; // Monto de transporte e imprevistos (editable)
  kitchenConfig?: KitchenConfig;
  hardwareSelections?: HardwareSelection[];
  closetConfig?: ClosetConfig;
  doorConfig?: DoorConfig;
  tvCenterConfig?: TVCenterConfig;
  countertopConfig?: CountertopConfig;
  muebleCocinaConfig?: MuebleCocinaConfig;
  bathroomConfig?: BathroomConfig;
  acabadosConfig?: AcabadosConfig;
}

// ─── Notas estándar INNOVAR ───────────────────────────────────────────────────
const INNOVAR_NOTAS_DEFAULT = `• Los precios están sujetos a cambio si los materiales sufren variación antes de la aprobación del diseño.
• Incluye fabricación, transporte e instalación. No incluye obra civil, electricidad, plomería, instalación de gas, electrodomésticos ni grifos o llaves.
• El color, veta y textura exacta del material pueden variar levemente según disponibilidad del proveedor.
• La medición final se realizará después del anticipo. Pequeñas variaciones de medida no generan ajuste de precio.
• El valor del mesón (Granito, Quarzone y Sinterizado) corresponde a modelos estándar nacionales. Vetas especiales, modelos importados o de colección tienen costos adicionales que se cotizan por separado según la selección del cliente.
• El cliente se compromete a garantizar acceso al lugar de instalación en jornada completa (8:00 a.m. – 12:00 m. y 1:00 p.m. – 5:00 p.m.) durante todos los días requeridos para la instalación. Interrupciones, restricciones de horario o condiciones del sitio que impidan el trabajo normal podrán generar costos adicionales por desplazamiento, reprogramación o tiempos improductivos del equipo instalador.`;

// ─── Generadores de descripción automática ────────────────────────────────────
// Campo numérico que permite escribir libremente (ej. "0.", "0.7") sin que el valor guardado (0) borre lo tecleado.
function NumberField(props: React.ComponentProps<typeof Input>) {
  const { value, onChange, ...rest } = props;
  const toText = (v: any) => (v === undefined || v === null || v === "" || Number(v) === 0 ? "" : String(v));
  const [txt, setTxt] = useState<string>(toText(value));
  useEffect(() => {
    // Solo sincronizar desde fuera si el número guardado difiere de lo que muestra el campo
    if ((parseFloat(txt) || 0) !== (Number(value) || 0)) setTxt(toText(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return (
    <Input
      {...rest}
      value={txt}
      onChange={(e) => { setTxt(e.target.value); onChange?.(e); }}
    />
  );
}

// Levantamiento del medidor dentro de la cotización: llega CERRADO (solo el resumen) y se despliega cuando se quiere ver el 3D y las medidas
function LevantamientoDelMedidor({ medidas }: { medidas: Record<string, any> }) {
  const [abierto, setAbierto] = useState(false);
  const c = cocinaDeLevantamiento(medidas);
  const m = (x: number) => x.toFixed(2).replace(".", ",");
  return (
    <div className="rounded-lg border border-primary/30 bg-primary/5">
      <button type="button" onClick={() => setAbierto((v) => !v)} aria-expanded={abierto}
        className="w-full flex items-center justify-between gap-3 p-3 text-left min-h-[48px]">
        <span>
          <span className="block text-sm font-semibold text-white">Levantamiento del medidor</span>
          {c && <span className="block text-xs text-white/60">Cocina {c.layout === "paralela" ? "paralela" : c.layout === "lineal" ? "lineal" : c.layout ? `en ${c.layout}` : ""} · inferiores {m(c.lowerMeters)} m · superiores {m(c.upperMeters)} m</span>}
        </span>
        <span className="shrink-0 text-xs font-semibold text-primary">{abierto ? "Cerrar ▲" : "Ver 3D y medidas ▼"}</span>
      </button>
      {abierto && <div className="p-3 pt-0 space-y-2"><PlanoCocinaLectura measurements={medidas} /></div>}
    </div>
  );
}

// Cantidades de pintura alto brillo para cobrar: con el plano de módulos activo salen del plano; si no, de lo que se escribió
function planPaintedQtys(config: any): any {
  if (config?.modulePlan?.enabled) {
    const res = computePlan(config.modulePlan, config);
    const pr = res.priced;
    return { upperQty: pr.up, lowerQty: pr.lo, pantryQty: pr.al, drawerQty: pr.ca, spiceQty: pr.es, golaQty: pr.go, lateralQty: pr.lat, extra: res.extraPaint };
  }
  return config?.paintedDoors || {};
}

// Con el plano activo el cobro de pintura alto brillo se enciende solo si hay piezas pintadas en el plano (sin casilla aparte)
function syncPlanPaint(config: any) {
  if (!config?.modulePlan?.enabled) return;
  // Planos antiguos sin ajuste de pintura: si el cobro estaba apagado, nada va pintado; si estaba encendido, todo (como antes)
  if (config.modulePlan.paintAll === undefined) config.modulePlan.paintAll = config.paintedDoors?.enabled === true;
  const q = planPaintedQtys(config);
  const n = (q.upperQty || 0) + (q.lowerQty || 0) + (q.pantryQty || 0) + (q.drawerQty || 0) + (q.spiceQty || 0) + (q.golaQty || 0) + (q.lateralQty || 0) + EXTRA_PAINT.reduce((a, e) => a + ((q.extra && q.extra[e.key]) || 0), 0);
  config.paintedDoors = { upperQty: 0, lowerQty: 0, pantryQty: 0, drawerQty: 0, spiceQty: 0, golaQty: 0, ...(config.paintedDoors || {}), ...q, enabled: n > 0 };
}

const r2 = (n: number) => (Math.round((Number(n) || 0) * 100 + 1e-9) / 100).toFixed(2); // 0.245 -> 0.25
function buildKitchenDescription(config: KitchenConfig): string {
  // Tipos de cocina completa (Estándar / Premium / Deluxe)
  const classNames: Record<string, string> = {
    estandar: "Estándar", premium: "Premium", deluxe: "Deluxe",
    // Configuraciones especiales
    frente_pll: "Frente / PLL", solo_superiores: "solo muebles superiores",
    solo_inferiores: "solo muebles inferiores", puertas_tapas: "puertas y tapas (solo cambio)",
    solo_acabados: "solo acabados especiales",
    // Legado (por si existen cotizaciones antiguas)
    L: "Estándar", U: "Estándar", lineal: "Estándar",
  };
  const clase = classNames[config.shape] || config.shape || "";
  const meters = config.totalMeters > 0 ? ` ${config.totalMeters}ml` : "";

  const parts: string[] = [];
  const km = (config as any).modulePlan?.enabled ? kitchenModulesFromPlan((config as any).modulePlan, config) : (config.kitchenModules || {});
  const sm = config.specialModules || {};
  const kmQ = (v: any) => typeof v === 'boolean' ? (v ? 1 : 0) : (v || 0);
  if (kmQ(km.esquinero1x1) > 0)      parts.push(`${kmQ(km.esquinero1x1) > 1 ? kmQ(km.esquinero1x1)+"× " : ""}esquinero 1×1`);
  if (kmQ(km.esquineroSuperior) > 0) parts.push(`${kmQ(km.esquineroSuperior) > 1 ? kmQ(km.esquineroSuperior)+"× " : ""}esquinero superior`);
  if (kmQ(km.cajoneroTriple) > 0)    parts.push(`${kmQ(km.cajoneroTriple) > 1 ? kmQ(km.cajoneroTriple)+"× " : ""}cajonero triple`);
  if (kmQ(km.cajoneroDoble) > 0)     parts.push(`${kmQ(km.cajoneroDoble) > 1 ? kmQ(km.cajoneroDoble)+"× " : ""}cajonero doble`);
  if (kmQ(km.basurero) > 0)          parts.push(`${kmQ(km.basurero) > 1 ? kmQ(km.basurero)+"× " : ""}basurero integrado`);
  if (kmQ(km.moduloEstufaHorno) > 0 || sm.torreHornos) parts.push("módulo para estufa y horno");
  if (kmQ(km.moduloAlmacInf) > 0)   parts.push(`${kmQ(km.moduloAlmacInf) > 1 ? kmQ(km.moduloAlmacInf)+"× " : ""}alm. inferior`);
  if (kmQ(km.moduloAlmacSup) > 0 || sm.alacenaEntrepanos || sm.alacenaHerraje) parts.push("alm. superior");
  if (kmQ(km.moduloExtractor) > 0)  parts.push("módulo para extractor");
  if (kmQ(km.moduloMicroondas) > 0) parts.push("módulo para microondas");
  if (kmQ(km.especiero) > 0)        parts.push(`${kmQ(km.especiero) > 1 ? kmQ(km.especiero)+"× " : ""}especiero`);
  if (kmQ(km.botellero) > 0)        parts.push(`${kmQ(km.botellero) > 1 ? kmQ(km.botellero)+"× " : ""}botellero`);
  if (kmQ(km.moduloRepisa) > 0)     parts.push(`${kmQ(km.moduloRepisa) > 1 ? kmQ(km.moduloRepisa)+"× " : ""}repisa`);
  if (kmQ((km as any).lateralNichoNevera) > 0)    parts.push(`${kmQ((km as any).lateralNichoNevera)}× lat. nicho nevera`);
  if (kmQ((km as any).lateralMuebleSuperior) > 0) parts.push(`${kmQ((km as any).lateralMuebleSuperior)}× lat. sup.`);
  if (kmQ((km as any).lateralMuebleInferior) > 0) parts.push(`${kmQ((km as any).lateralMuebleInferior)}× lat. inf.`);
  if (km.luzLed || config.ledLighting > 0) parts.push("luz LED");
  if (sm.nichoNevecon)        parts.push("nicho para nevecón");
  if (sm.nichoNevera)         parts.push("nicho para nevera");
  if (config.island?.enabled && config.island.meters > 0) {
    const islandCtNames: Record<string, string> = { quarzone: "Quarzone", sinterizado: "sinterizado", granito: "granito" };
    const islandMesonText = config.island.countertopType ? ` con mesón en ${islandCtNames[config.island.countertopType] || config.island.countertopType}` : "";
    const nLat = cantLateralesIsla(config.island);
    const islandLateralsText = nLat > 0 ? (nLat === 1 ? " y 1 lateral" : " y 2 laterales") : "";
    parts.push(`isla ${config.island.meters}ml${islandMesonText}${islandLateralsText}`);
  }
  if (config.bar?.enabled && config.bar.meters > 0)       parts.push(`barra ${config.bar.meters}ml`);

  const modulosText = parts.length > 0 ? ` Módulos: ${parts.join(", ")}.` : "";

  const countertopNames: Record<string, string> = {
    quarzone: "Quarzone", sinterizado: "porcelanato sinterizado",
    granito: "granito", acero: "acero inoxidable",
  };
  const ct = config.countertop;
  let mesonText = "";
  if (ct?.type) {
    const mesonNombre = countertopNames[ct.type] || ct.type;
    const mesonExtras: string[] = [];
    if (ct.incluyeLaterales) mesonExtras.push(`${ct.cantLaterales || 1} lateral${(ct.cantLaterales || 1) > 1 ? 'es' : ''}`);
    if (ct.incluyeRegrueso) mesonExtras.push("regrueso");
    if (ct.incluyeSalpicaderoAlto) mesonExtras.push(`salpicadero alto${ct.cantLateralesSalpicadero ? ` con ${ct.cantLateralesSalpicadero} lateral${ct.cantLateralesSalpicadero > 1 ? 'es' : ''}` : ''}`);
    { const lv = textoLavaplatos(ct); if (lv) mesonExtras.push(lv.toLowerCase()); }
    if (ct.depthSurcharge === "30percent") mesonExtras.push("fondo 61-90cm (+30%)");
    if (ct.depthSurcharge === "double") mesonExtras.push("fondo 91-120cm (×2)");
    mesonText = ` Mesón en ${mesonNombre}${mesonExtras.length > 0 ? ' con ' + mesonExtras.join(', ') : ''}.`;
    { const porPared = textoMesonPorPared(ct, nombresParedesDe(config)); if (porPared.length) mesonText += ` ${porPared.join('. ')}.`; }
  }  else if ((ct as any)?.sinMeson && !['solo_superiores', 'puertas_tapas', 'solo_acabados'].includes(config.shape)) {
    mesonText = " Mesón no incluido.";
  }

  return `Cocina integral ${clase}${meters}. Material aglomerado tipo RH, color a elegir por el cliente.${modulosText}${mesonText} (Diseño por definir)`;
}

function buildClosetDescription(config: import("@/components/ClosetConfigurator").ClosetConfig): string {
  const typeNames: Record<string, string> = {
    estandar: "Estándar", premium: "Premium", deluxe: "Deluxe",
    especial: "Especial (fondo reducido)",
    // legado
    empotrado: "Premium",
  };
  const dims = config.width > 0 && config.height > 0 ? ` ${config.width}m × ${config.height}m` : "";
  const parts: string[] = [];
  parts.push(...componentesMarcados(config.accessories as any, (config as any).cantidades, (config as any).medidasCm).map((x) => x.charAt(0).toLowerCase() + x.slice(1)));
  const accesText = parts.length > 0 ? ` Incluye: ${parts.join(", ")}.` : "";
  const doorText = config.doorType === "corredizas" ? " Puertas corredizas." : " Puertas batientes.";
  const ledText = config.incluyeLed && (config.ledML || 0) > 0 ? ` Iluminación LED interior (${config.ledML} ml).` : "";
  const dismantleText = config.includeDismantle ? " Incluye desmonte y desarmado del closet existente (no incluye el retiro de escombros del domicilio)." : "";
  if (config.doorType === "abierto") return `Vestier en concepto abierto (Closet ${typeNames[config.type] || config.type})${dims}. ${TEXTO_VESTIER}${accesText}${ledText}${dismantleText}`;
  return `Closet ${typeNames[config.type] || config.type}${dims}. ${TEXTO_CLOSET}${accesText}${doorText}${ledText}${dismantleText}`;
}

function buildDoorDescription(config: import("@/components/DoorConfigurator").DoorConfig): string {
  if (!config.doors || config.doors.length === 0) return "";
  // Determinar color de herrajes del primer ítem (todos suelen ser iguales)
  const colorHerrajesRaw = config.doors[0]?.hardwareColor || "negro";
  const colorHerrajesLabel = colorHerrajesRaw === "plata" ? "Plata" : "Negro";
  const totalPuertas = config.doors.reduce((sum, d) => sum + (d.quantity || 1), 0);
  const countText = totalPuertas > 1 ? `${totalPuertas} ` : "";
  return `${countText}Puerta(s) en material aglomerado tipo RH, color a elegir por el cliente, puertas macizas con marco, chapa gama alta, bisagras y tope de puerta totalmente instalada y funcional. Herrajes en color ${colorHerrajesLabel}.`;
}

function buildTVDescription(_config: import("@/components/TVCenterConfigurator").TVCenterConfig): string {
  const c: any = _config;
  if (c && c.pricingVersion === 2) {
    const parts = ["mueble flotante", "panel para TV", "instalación del mueble"];
    if (c.alistonadoSides > 0) parts.push(`alistonado (${c.alistonadoSides} lado${c.alistonadoSides > 1 ? "s" : ""})`);
    parts.push(`${c.floatingShelves} repisas`);
    if (c.doors > 0) parts.push(`${c.doors} puertas`);
    if (c.drawerFronts > 0) parts.push(`${c.drawerFronts} cajones`);
    const extras: string[] = [];
    if (c.aluminumGlassDoors?.length > 0) extras.push(`${c.aluminumGlassDoors.length} puerta(s) de aluminio con vidrio`);
    if (c.hasPainting) extras.push(`pintura poliuretano ${c.paintFinish === "mate" ? "mate" : "alto brillo"}`);
    if (c.hasLedLights) extras.push("luces LED");
    if (c.includeTvBracket) extras.push("soporte e instalación del TV");
    return `Centro de TV ${Number(c.width).toFixed(2)} m${c.tvInches ? ` para TV de ${c.tvInches}"` : ""}: ${parts.join(", ")}.` +
      (extras.length ? ` Adicionales: ${extras.join(", ")}.` : "") +
      (c.includeTvBracket ? "" : " No incluye soporte del TV ni su instalación.");
  }
  return "Material aglomerado tipo RH, color a elegir por el cliente con: mueble flotante, pantalla para soporte TV, alistonado, repisas. (Diseño por definir)";
}

function buildBathroomDescription(config: BathroomConfig): string {
  const typeLabel = config.furnitureType === 'flotante' ? 'Mueble de Baño Flotante' : 'Mueble de Baño de Piso con Pata';
  const qty = config.quantity > 1 ? `${config.quantity} unidades — ` : '';
  const piedraNombre: Record<string, string> = { granito: 'granito', cuarzo: 'cuarzo', sinterizado: 'sinterizado' };
  const mts = (cm: number) => (Math.round(Number(cm) || 0) / 100).toFixed(2).replace('.', ',');
  let desc = `${qty}${typeLabel} — ${mts(config.width)} m ancho × ${mts(config.depth)} m fondo × ${mts(config.height)} m alto. `;
  if (config.includeMadera !== false) {
    desc += 'Madera aglomerada tipo RH de alta presión, cantos rígidos en puertas y tapas. ';
  }
  // Detalles opcionales (casillas del cotizador): solo se escribe lo que se marcó
  const cajones = Number(config.cajones) || 0, puertas = Number(config.puertas) || 0, entrepanos = Number(config.entrepanos) || 0;
  if (cajones > 0 || puertas > 0 || entrepanos > 0) {
    const partes: string[] = [];
    if (cajones > 0) partes.push(`${cajones} cajón${cajones > 1 ? 'es' : ''}`);
    if (puertas > 0) partes.push(`${puertas} puerta${puertas > 1 ? 's' : ''} de almacenamiento`);
    if (entrepanos > 0) partes.push(`${entrepanos} entrepaño${entrepanos > 1 ? 's' : ''}`);
    desc += `Distribución: ${partes.join(', ')}. `;
  } else if (config.frentes && config.frentes > 0) {
    desc += `${config.frentes} frente${config.frentes > 1 ? 's' : ''} (cajones o puertas). `; // cotizaciones anteriores
  }
  if (config.gola) desc += 'Sistema gola (sin manijas). ';
  if (config.rielesFull) desc += 'Rieles de extensión total (full extension). ';
  if (puertas > 0 || config.bisagrasInox) desc += 'Puertas con bisagras en acero inoxidable de cierre lento. ';
  if (config.hasExcavado && config.excavadoMaterial) {
    const n = config.pocetas === 2 ? 'dos lavamanos excavados' : 'lavamanos excavado';
    desc += `Con ${n} en ${piedraNombre[config.excavadoMaterial] || config.excavadoMaterial}, integrados en la piedra, con regrueso en los vistos y salpicadero de 10 cm. Llave/grifería no incluida. `;
    if (config.caladoU) desc += 'Cajones superiores con calado en U para desagües y llaves de paso. ';
  } else if (config.sinkType === 'excavado') {
    desc += 'Con lavamanos excavado integrado. ';
  } else if (!(config.hasMeson && config.mesonMaterial)) {
    desc += 'Para lavamanos de sobreponer. ';
  }
  if (config.hasMeson && config.mesonMaterial) {
    desc += `Mesón en ${piedraNombre[config.mesonMaterial] || config.mesonMaterial} para lavamanos de sobreponer, con regrueso en los vistos, salpicadero de 10 cm y perforación para el lavamanos. Lavamanos y grifería no incluidos. `;
  }
  return desc.trim();
}

// Cotizaciones guardadas antes del 17 nov 2026 podían llevar el transporte DENTRO del closet o de la puerta (y el del closet se multiplicaba
// por la cantidad). Ahora el transporte se marca una sola vez en la casilla del ítem: se pasa aquí el valor antiguo a esa casilla.
function migrarTransporteAntiguo(items: any[]): any[] {
  return items.map((it: any) => {
    const cfg = it.itemType === "closet" ? it.closetConfig : it.itemType === "puerta" ? it.doorConfig : null;
    const legT = cfg && cfg.includeTransport ? Number(cfg.transportCost) || 0 : 0;
    if (!cfg || legT <= 0) return it;
    const itemT = it.includesFixedCosts ? Number(it.fixedCostsAmount) || 0 : 0;
    const subtotal = Math.max(0, (Number(cfg.subtotal) || 0) - legT);
    const qty = it.itemType === "closet" ? Math.max(1, parseInt(it.quantity || "1") || 1) : 1;
    const amount = itemT + legT;
    return { ...it, [it.itemType === "closet" ? "closetConfig" : "doorConfig"]: { ...cfg, subtotal, includeTransport: false }, includesFixedCosts: true, fixedCostsAmount: amount, totalPrice: subtotal * qty + amount };
  });
}

/** Largo total de las paredes de una cocina en L, U o paralela (m); 0 si no se ha escrito ninguna */
// Metros de piedra de cada pared (para cobrar el mesón ancho y el salpicadero por pared). Salen del plano de módulos (largo de cada pared) menos las esquinas.
function mesonMetrosPorParedDe(config: any): Record<string, number> | undefined {
  if (!config?.countertop?.porPared) return undefined;
  const largos = (config.modulePlan?.tramos || []).filter((t: any) => !t.isIsland).map((t: any) => Number(t.length) || 0);
  if (!largos.length) return undefined;
  const d = Number(config.cornerDiscountMeters);
  return mesonMetrosPorPared(config.layout, largos, Number.isFinite(d) ? d : undefined);
}
function nombresParedesDe(config: any): Record<string, string> {
  const out: Record<string, string> = {};
  (config?.modulePlan?.tramos || []).filter((t: any) => !t.isIsland).forEach((t: any, i: number) => { out[String(i)] = String(t.name || "").replace(/^Pared\s*/i, "") || String.fromCharCode(65 + i); });
  return out;
}
function sumaParedesCocina(kc: any): number {
  if (!kc) return 0;
  return round2(normalizePlan(kc.modulePlan, kc).tramos.filter((t) => !t.isIsland).reduce((a, t) => a + (t.length || 0), 0));
}
/** Metraje calculado por las paredes (cotización directa nueva en L/U/paralela con paredes escritas): el campo de metraje queda bloqueado */
function metrajeBloqueadoPorParedes(kc: any): boolean {
  return !!kc && kc.metrajePorParedes === true && ['L', 'U', 'paralela'].includes(kc.layout || '') && !kc.fromLevantamiento
    && !['frente_pll', 'puertas_tapas', 'solo_acabados'].includes(kc.shape || '') && sumaParedesCocina(kc) > 0;
}

export default function Quotations() {
  const utils = trpc.useUtils();
  const { user } = useAuth();
  const [location] = useLocation();
  
  // Hook para precios dinámicos desde la base de datos
  const { prices, isLoading: isPricingLoading, isError: isPricingError, missing: missingPrices, getPrice } = usePricing();
  const { data: allPricing } = trpc.pricing.getAll.useQuery();
  // Precios de "Piezas de cocina" (PIEZA_*) vienen del Motor de Cotización; si no existen, se usan los valores por defecto
  // (usa los precios públicos del Motor: así también los ve «comercial», que no puede leer pricing.getAll)
  applyPiezaPrices((code) => prices[code]?.value);
  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [fromVisitId, setFromVisitId] = useState<number | null>(null);
  const [pendingWaUrl, setPendingWaUrl] = useState<string | null>(null);
  const [lockConfirmDialog, setLockConfirmDialog] = useState<{ open: boolean; quotationId: number | null; isLocking: boolean }>({ open: false, quotationId: null, isLocking: false });
  
  // Abrir diálogo automáticamente si viene con ?new en la URL
  // También pre-llena clientId y workType si vienen de un levantamiento técnico
  // Nota: useLocation() de Wouter solo devuelve el path — los query params se leen de window.location.search
  useEffect(() => {
    const search = window.location.search;
    if (!search) return;
    const params = new URLSearchParams(search);
    const hasNew = params.has("new");
    const visitIdParam = params.get("fromVisit");
    if (visitIdParam) setFromVisitId(parseInt(visitIdParam));
    if (hasNew || visitIdParam) {
      setShowCreateDialog(true);
      const clientId = params.get("clientId");
      const wt = params.get("workType");
      const workTypesParam = params.get("workTypes");
      if (clientId) {
        setSelectedClient(parseInt(clientId));
      } else {
        const clientNameParam = params.get("clientName");
        if (clientNameParam) {
          const decoded = decodeURIComponent(clientNameParam);
          const found = (clients as any[]).find((cl: any) =>
            cl.name?.toLowerCase().trim() === decoded.toLowerCase().trim()
          );
          if (found) {
            setSelectedClient(found.id);
          } else {
            setPendingClientName(decoded);
          }
        }
      }
      if (wt) setWorkType(wt);
      else if (workTypesParam) setWorkType(workTypesParam.split(",")[0]);
    }
  }, [location]);

  const [editingQuotation, setEditingQuotation] = useState<number | null>(null);
  const [selectedClient, setSelectedClient] = useState<number | null>(null);
  const VENDOR_OPTIONS = ["Alvaro Ríos", "Martha Serna"];
  const resolveVendor = (name?: string | null) =>
    name && VENDOR_OPTIONS.includes(name) ? name : "Alvaro Ríos";
  const [vendorName, setVendorName] = useState(() => resolveVendor(user?.name));
  const [workType, setWorkType] = useState("");

  // Sync vendorName when auth loads asynchronously — solo si NO hay cotización en edición
  useEffect(() => {
    if (user?.name && !editingQuotation) setVendorName(resolveVendor(user.name));
  }, [user?.name]);
  
  // Estados para vista previa antes de guardar
  const [previewBeforeSaveOpen, setPreviewBeforeSaveOpen] = useState(false);
  const [previewBeforeSaveUrl, setPreviewBeforeSaveUrl] = useState("");
  const [previewQuotationNumber, setPreviewQuotationNumber] = useState("");
  
  // Estados para filtros
  const [filterClient, setFilterClient] = useState<string>("");
  const [filterStatus, setFilterStatus] = useState<string>("all");
  const [quotationPage, setQuotationPage] = useState(1);
  const QUOTATIONS_PER_PAGE = 500; // Cargar todo — clasificación por tabs no funciona con paginación parcial
  const [filterDateFrom, setFilterDateFrom] = useState<string>("");
  const [filterDateTo, setFilterDateTo] = useState<string>("");
  const [filterAmountMin, setFilterAmountMin] = useState<string>("");
  const [filterAmountMax, setFilterAmountMax] = useState<string>("");
  const [filterHasProject, setFilterHasProject] = useState<string>("all"); // all | yes | no
  const [activeGroup, setActiveGroup] = useState<"activas" | "pendientes" | "completadas" | "rechazadas" | "sin_respuesta" | "cerradas" | "seguimiento">(() => (typeof window !== "undefined" && new URLSearchParams(window.location.search).get("seguimiento") ? "seguimiento" : "activas"));
  const porEnviarSeguimiento = usePorEnviarSeguimiento();
  const [destacarSeguimiento] = useState<number | null>(() => { try { const v = new URLSearchParams(window.location.search).get("seguimiento"); return v ? Number(v) || null : null; } catch { return null; } });
  const [showFilters, setShowFilters] = useState(false);
  const [modulosOpenSet, setModulosOpenSet] = useState<Set<number>>(new Set());
  
  // Estados para editor de contenido PDF
  const [pdfEditorOpen, setPdfEditorOpen] = useState(false);
  const [pdfEditorQuotationId, setPdfEditorQuotationId] = useState<number | null>(null);
  const [pdfEditorItems, setPdfEditorItems] = useState<any[]>([]);
  const [pdfEditorDescriptions, setPdfEditorDescriptions] = useState<Record<number, string>>({});
  const [pdfEditorNotes, setPdfEditorNotes] = useState("");
  const [pdfEditorClientName, setPdfEditorClientName] = useState("");
  const [pdfEditorQuotationNumber, setPdfEditorQuotationNumber] = useState("");
  
  // Estados para modal de pago inicial
  const [initialPaymentModalOpen, setInitialPaymentModalOpen] = useState(false);
  const [pendingQuotationForProject, setPendingQuotationForProject] = useState<any | null>(null);
  
  // Estado para descuento
  const [discountPercent, setDiscountPercent] = useState<number>(0);
  const [includeIva, setIncludeIva] = useState<boolean>(false);

  // Notas y condiciones
  const [generalNotes, setGeneralNotes] = useState<string>(INNOVAR_NOTAS_DEFAULT);
  const [paymentTerms, setPaymentTerms] = useState<string>("60% anticipo — 40% a la entrega de la obra");
  const [deliveryTime, setDeliveryTime] = useState<string>("25 días hábiles a partir de la aprobación del render final");

  // ── Levantamiento → cotización: forma, metros (inferiores y superiores aparte), isla y paredes del plano ──
  const { data: visitaLevantamiento } = trpc.technicalVisits.getById.useQuery(
    { visitId: fromVisitId ?? 0 },
    { enabled: !!fromVisitId, refetchOnWindowFocus: false }
  );
  const levantamientoAplicado = useRef<number | null>(null);

  const [items, setItems] = useState<QuotationItem[]>([
    { 
      itemNumber: 1, 
      itemType: "", 
      description: "", 
      quantity: "", 
      totalPrice: 0, 
      includesFixedCosts: false,
      fixedCostsAmount: 600000, // Valor por defecto
      kitchenConfig: {
        shape: "",
        totalMeters: 0,
        includeUpperModule: false,
        upperModuleMeters: 0,
        specialModules: {
          nichoNevecon: false,
          nichoNevera: false,
          alacenaEntrepanos: false,
          alacenaHerraje: false,
          torreHornos: false,
        },
          countertop: {
            type: "",
            depthSurcharge: "none",
          },
        island: {
          enabled: false,
          meters: 0,
          countertopType: "",
          hasLaterals: false,
          incluyeLateralesIsla: false,
          incluyeRegrueso: false,
          incluyeSalpicaderoAlto: false,
          incluyeLavaplatos: false,
          incluyeLedIsla: false,
          ledMLIsla: 0,
          modulosDescriptivos: {},
        },
        bar: {
          enabled: false,
          meters: 0,
          countertopType: "",
          hasLateral: false,
          barraAlturaLateral: 90,
          incluyePedestal: false,
          cantPedestales: 1,
          incluyeHerraje: true, // el herraje de hierro viene marcado en todas las barras
          reglaV2: true,
          esImportado: false,
          precioImportadoML: undefined,
        },
        ledLighting: 0,
        modulePlan: { enabled: true, paintAll: false } as any,
        paintedDoors: {
          enabled: false,
          upperQty: 0,
          lowerQty: 0,
          pantryQty: 0,
          drawerQty: 0,
          spiceQty: 0,
          golaQty: 0,
        },
        specialFinishes: {
          enabled: false,
          aluminumGlassDoors: [] as { id: string; height: number; width: number; squareMeters: number; extraHinges: number }[],
          ledLighting: {
            enabled: false,
            meters: 0,
          },
        },
      }
    },
  ]);

  const { data: quotationsData, isLoading } = trpc.quotations.listPaginatedGrouped.useQuery({
    page: quotationPage,
    limit: QUOTATIONS_PER_PAGE,
    status: filterStatus !== "all" ? filterStatus : undefined,
  }, { refetchInterval: 10 * 60 * 1000 }); // refresco silencioso cada 10 min
  const quotations = quotationsData?.data || [];
  const { data: clients = [] } = trpc.clients.list.useQuery();
  const [pendingClientName, setPendingClientName] = useState<string | null>(null);

  // Resolución diferida de cliente por nombre (cuando clients no estaba listo al llegar URL param)
  useEffect(() => {
    if (!pendingClientName || !(clients as any[]).length) return;
    const found = (clients as any[]).find((cl: any) =>
      cl.name?.toLowerCase().trim() === pendingClientName.toLowerCase().trim()
    );
    if (found) {
      setSelectedClient(found.id);
      setPendingClientName(null);
    }
  }, [clients, pendingClientName]);

  // Filtrar cotizaciones
  const filteredQuotations = quotations.filter((quot: any) => {
    // Filtro por cliente (nombre)
    if (filterClient && !quot.client?.name?.toLowerCase().includes(filterClient.toLowerCase())) {
      return false;
    }
    // Filtro por estado (aplica a la versión activa del grupo)
    if (filterStatus !== "all" && quot.activeVersion?.status !== filterStatus && quot.status !== filterStatus) {
      return false;
    }
    // Filtro por fecha desde
    if (filterDateFrom) {
      const quotDate = new Date(quot.createdAt || quot.activeVersion?.createdAt);
      const fromDate = new Date(filterDateFrom);
      if (quotDate < fromDate) return false;
    }
    // Filtro por fecha hasta
    if (filterDateTo) {
      const quotDate = new Date(quot.createdAt || quot.activeVersion?.createdAt);
      const toDate = new Date(filterDateTo);
      toDate.setHours(23, 59, 59, 999);
      if (quotDate > toDate) return false;
    }
    // Filtro por monto mínimo
    if (filterAmountMin) {
      const total = Number(quot.total || quot.activeVersion?.total || 0);
      if (total < Number(filterAmountMin)) return false;
    }
    // Filtro por monto máximo
    if (filterAmountMax) {
      const total = Number(quot.total || quot.activeVersion?.total || 0);
      if (total > Number(filterAmountMax)) return false;
    }
    // Filtro por tiene proyecto
    if (filterHasProject === "yes" && !quot.hasProject) return false;
    if (filterHasProject === "no" && quot.hasProject) return false;
    return true;
  });

  const clearFilters = () => {
    setFilterClient("");
    setFilterStatus("all");
    setFilterDateFrom("");
    setFilterDateTo("");
    setFilterAmountMin("");
    setFilterAmountMax("");
    setFilterHasProject("all");
  };

  const hasActiveFilters =
    !!filterClient ||
    filterStatus !== "all" ||
    !!filterDateFrom ||
    !!filterDateTo ||
    !!filterAmountMin ||
    !!filterAmountMax ||
    filterHasProject !== "all";

  // Clasificación automática en 5 grupos
  const getQuotationGroup = (group: any): 'pendientes' | 'sin_respuesta' | 'rechazadas' | 'activas' | 'completadas' | 'cerradas' => {
    const av = group.activeVersion;
    if (!av) return 'pendientes';
    // Rechazadas — antes que isArchived
    if (av.status === 'rejected') return 'rechazadas';
    // Cerradas — proyecto en cierre contable confirmado
    if (!!group.projectAccountingClosureId) return 'cerradas';
    // Una versión nueva (V2, V3…) de una cotización que YA tiene proyecto y alguna versión aprobada es un
    // AJUSTE de lo aprobado, no una cotización nueva: se clasifica como aprobada aunque la versión esté en borrador.
    const esAjusteDeAprobada = !!group.hasProject && av.status !== 'approved' &&
      (group.versions ?? []).some((v: any) => v.status === 'approved');
    const aprobada = av.status === 'approved' || esAjusteDeAprobada;
    // Completadas — aprobada y proyecto entregado
    if (aprobada && group.projectStatus === 'entregado') return 'completadas';
    // Activas — aprobadas con proyecto en curso
    if (aprobada) return 'activas';
    // isArchived=1 — descartadas manualmente (después de verificar approved)
    if (av.isArchived === 1) return 'sin_respuesta';
    const createdDate = new Date(av.createdAt);
    const validUntilDate = av.validUntil ? new Date(av.validUntil) : fechaValidezCotizacion(createdDate);
    const isExpired = validUntilDate < new Date();
    if (isExpired) return 'sin_respuesta';
    return 'pendientes';
  };

  const groupedQuotations = {
    pendientes: filteredQuotations.filter((g: any) => getQuotationGroup(g) === 'pendientes'),
    sin_respuesta: filteredQuotations.filter((g: any) => getQuotationGroup(g) === 'sin_respuesta'),
    rechazadas: filteredQuotations.filter((g: any) => getQuotationGroup(g) === 'rechazadas'),
    activas: filteredQuotations.filter((g: any) => getQuotationGroup(g) === 'activas'),
    completadas: filteredQuotations.filter((g: any) => getQuotationGroup(g) === 'completadas'),
    cerradas: filteredQuotations.filter((g: any) => getQuotationGroup(g) === 'cerradas'),
  };

  // Fotos del plano en 3D (distribución de la cocina): se piden al visor de cada cocina al guardar y se suben una sola vez por cada cambio del plano
  const uploadPlano3d = trpc.quotations.uploadPlano3d.useMutation();
  const capturasPlano = useRef<Record<string, { current: null | (() => string[]) }>>({});
  const capturaDe = (id: string) => (capturasPlano.current[id] ??= { current: null });
  const createQuotation = trpc.quotations.create.useMutation({
    onSuccess: () => {
      utils.quotations.list.invalidate();
      utils.quotations.listPaginatedGrouped.invalidate();
      toast.success("Cotización creada exitosamente");
      setShowCreateDialog(false);
      resetForm();
      setFromVisitId(null);
    },
    onError: (error) => {
      toast.error(error.message || "Error al crear cotización");
    },
  });

  const updateQuotation = trpc.quotations.update.useMutation({
    onSuccess: () => {
      utils.quotations.list.invalidate();
      utils.quotations.listPaginatedGrouped.invalidate();
      toast.success("Cotización actualizada exitosamente");
      setShowCreateDialog(false);
      resetForm();
    },
    onError: (error: any) => {
      toast.error(error.message || "Error al actualizar cotización");
    },
  });

  const updateStatus = trpc.quotations.updateStatus.useMutation({
    onSuccess: () => {
      utils.quotations.list.invalidate();
      utils.quotations.listPaginatedGrouped.invalidate();
      toast.success("Estado actualizado");
    },
  });

  const deleteQuotation = trpc.quotations.delete.useMutation({
    onSuccess: () => {
      utils.quotations.list.invalidate();
      utils.quotations.listPaginatedGrouped.invalidate();
      toast.success("Cotización eliminada");
    },
  });

  const toggleLock = trpc.quotations.toggleLock.useMutation({
    onSuccess: (data) => {
      utils.quotations.list.invalidate();
      utils.quotations.listPaginatedGrouped.invalidate();
      toast.success(data.message);
    },
    onError: (error) => {
      toast.error(error.message);
    },
  });

  const generatePDF = trpc.quotations.generatePDF.useMutation({
    onSuccess: (data) => {
      // Detectar si es iOS
      const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
      
      if (isIOS) {
        // En iOS, abrir en nueva pestana
        window.open(data.downloadUrl, '_blank');
      } else {
        // En desktop, descargar directamente
        const link = document.createElement("a");
        link.href = data.downloadUrl;
        link.download = data.filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      }
      toast.success("PDF generado exitosamente");
    },
    onError: (error) => {
      toast.error(error.message || "Error al generar PDF");
    },
  });

  const sendWhatsApp = trpc.quotations.sendByWhatsApp.useMutation({
    onSuccess: (data) => {
      utils.quotations.list.invalidate();
      utils.quotations.listPaginatedGrouped.invalidate();
      toast.success('PDF generado y cotización marcada como enviada ✅');
    },
    onError: (error) => {
      toast.error(error.message || "Error al preparar el envío por WhatsApp");
    },
  });

  const sendByEmail = trpc.quotations.sendByEmail.useMutation();

  const previewPDF = trpc.quotations.previewPDF.useMutation({
    onSuccess: (data) => {
      // Usar & para no romper el query string existente (downloadUrl ya tiene ?name=...)
      const previewUrl = `${data.downloadUrl}&preview=true`;
      setPreviewBeforeSaveUrl(previewUrl);
      setPreviewBeforeSaveOpen(true);
    },
    onError: (error) => {
      toast.error(error.message || "Error al generar vista previa");
    },
  });

  const createProjectFromQuotation = trpc.quotations.createProject.useMutation({
    onSuccess: (data) => {
      toast.success(`Proyecto #${data.projectId} creado exitosamente`);
      utils.quotations.list.invalidate();
    },
    onError: (error) => {
      toast.error(error.message || "Error al crear el proyecto");
    },
  });

  const handleCreateProjectWithPayment = (paymentData: { amount: number; method: string }) => {
    if (!pendingQuotationForProject) return;
    createProjectFromQuotation.mutate({
      quotationId: pendingQuotationForProject.id,
      initialPayment: {
        amount: paymentData.amount,
        method: paymentData.method,
      },
    });
  };

  // Mutación para crear nueva versión de cotización
  const createVersion = trpc.quotationsVersioning.createVersion.useMutation({
    onSuccess: async (data) => {
      toast.success(`Nueva versión creada exitosamente`);
      // Invalidar queries y esperar a que se refresquen
      await utils.quotations.list.invalidate();
      await utils.quotations.listPaginatedGrouped.invalidate();
      
      // Esperar un poco para que React actualice el estado
      setTimeout(() => {
        handleEdit(data.newQuotationId);
      }, 500);
    },
    onError: (error: any) => {
      toast.error(error.message || "Error al crear nueva versión");
    },
  });

  const handlePreviewClick = (quotationId: number, quotationNumber: string) => {
    setPreviewQuotationNumber(quotationNumber);
    previewPDF.mutate({ id: quotationId });
  };

  const handleEmailClick = async (quotationId: number, clientEmail: string, quotationNumber: string, clientName: string) => {
    if (!clientEmail) {
      toast.error("El cliente no tiene email configurado");
      return;
    }
    
    try {
      await sendByEmail.mutateAsync({ id: quotationId });
      toast.success("Cotizacion enviada correctamente");
      
      // Invalidar cache
      utils.quotations.list.invalidate();
      utils.quotations.listPaginatedGrouped.invalidate();
    } catch (error) {
      toast.error((error as any)?.message || "Error al enviar la cotizacion");
    }
  };


  // Función para abrir el editor de contenido PDF
  const handleOpenPdfEditor = async (quotationId: number) => {
    try {
      const quotationData: any = await utils.client.quotations.getById.query({ id: quotationId });
      if (quotationData) {
        const client = clients?.find(c => c.id === quotationData.clientId);
        setPdfEditorQuotationId(quotationId);
        setPdfEditorItems(quotationData.items || []);
        setPdfEditorDescriptions(quotationData.customDescriptions || {});
        setPdfEditorNotes(quotationData.generalNotes || "");
        setPdfEditorClientName(client?.name || "");
        setPdfEditorQuotationNumber(quotationData.quotationNumber || "");
        setPdfEditorOpen(true);
      }
    } catch (error) {
      toast.error("Error al cargar la cotización");
    }
  };

  // Función para guardar las descripciones del PDF
  const handleSavePdfDescriptions = async (descriptions: Record<number, string>, notes: string) => {
    if (!pdfEditorQuotationId) return;
    
    try {
      await updateQuotation.mutateAsync({
        id: pdfEditorQuotationId,
        customDescriptions: descriptions,
        generalNotes: notes,
      });
      toast.success("Descripciones guardadas exitosamente");
      setPdfEditorOpen(false);
    } catch (error) {
      toast.error("Error al guardar las descripciones");
    }
  };

  const resetForm = () => {
    setEditingQuotation(null);
    setSelectedClient(null);
    setVendorName(user?.name || "Alvaro Ríos");
    setWorkType("");
    setDiscountPercent(0);
    setGeneralNotes(INNOVAR_NOTAS_DEFAULT);
    setPaymentTerms("60% anticipo — 40% a la entrega de la obra");
    setDeliveryTime("25 días hábiles a partir de la aprobación del render final");
    setItems([{
      _id: `item_${Date.now()}_${Math.random()}`,
      itemNumber: 1,
      itemType: "",
      description: "",
      quantity: "",
      totalPrice: 0,
      includesFixedCosts: false,
      fixedCostsAmount: 600000, // Valor por defecto
      kitchenConfig: {
        shape: "",
        totalMeters: 0,
        includeUpperModule: false,
        upperModuleMeters: 0,
        specialModules: {
          nichoNevecon: false,
          nichoNevera: false,
          alacenaEntrepanos: false,
          alacenaHerraje: false,
          torreHornos: false,
        },
        countertop: {
          type: "",
          depthSurcharge: "none",
        },
        island: {
          enabled: false,
          meters: 0,
          countertopType: "",
          hasLaterals: false,
          incluyeLateralesIsla: false,
          incluyeRegrueso: false,
          incluyeSalpicaderoAlto: false,
          incluyeLavaplatos: false,
          incluyeLedIsla: false,
          ledMLIsla: 0,
          modulosDescriptivos: {},
        },
        bar: {
          enabled: false,
          meters: 0,
          countertopType: "",
          hasLateral: false,
          barraAlturaLateral: 90,
          incluyePedestal: false,
          cantPedestales: 1,
          incluyeHerraje: true, // el herraje de hierro viene marcado en todas las barras
          reglaV2: true,
          esImportado: false,
          precioImportadoML: undefined,
        },
        ledLighting: 0,
        modulePlan: { enabled: true, paintAll: false } as any,
        paintedDoors: {
          enabled: false,
          upperQty: 0,
          lowerQty: 0,
          pantryQty: 0,
          drawerQty: 0,
          spiceQty: 0,
          golaQty: 0,
        },
      }
    }]);
  };

  const handleEdit = async (quotationId: number) => {
    // Buscar la versión en todos los grupos
    let selectedVersion = null;
    let quotationGroup = null;
    
    for (const group of quotations) {
      const version = group.versions?.find((v: any) => v.id === quotationId);
      if (version) {
        selectedVersion = version;
        quotationGroup = group;
        break;
      }
    }
    
    if (!selectedVersion || !quotationGroup) {
      toast.error("No se encontró la versión de la cotización");
      return;
    }

    // Verificar si la cotización está bloqueada
    if (selectedVersion.isLocked) {
      toast.error("No se puede editar una cotización bloqueada. Desblóqueala primero.");
      return;
    }

    try {
      // Cargar items de la cotización usando el endpoint getById
      const quotationData: any = await new Promise((resolve, reject) => {
        utils.client.quotations.getById.query({ id: quotationId })
          .then(resolve)
          .catch(reject);
      });
      
      setEditingQuotation(quotationId);
      // Usar selectedVersion (el row real de la cotización) — quotationGroup no tiene estos campos directamente
      setSelectedClient(selectedVersion.clientId ?? quotationData?.clientId ?? null);
      setVendorName(resolveVendor(selectedVersion.vendorName ?? quotationData?.vendorName));
      setWorkType(selectedVersion.productType ?? quotationData?.productType ?? "otro");
      
      // Cargar descuento si existe
      const quotationDiscount = (quotationData as any)?.discountPercent;
      setDiscountPercent(quotationDiscount ? parseFloat(quotationDiscount) : 0);
      setIncludeIva((quotationData as any)?.includeIva === 1);

      // Cargar notas y condiciones
      // generalNotes en DB puede tener "Condiciones de pago:" y "Tiempo de entrega:" ya appended
      // (se concatenaron al guardar). Al cargar, separamos para evitar duplicación.
      const loadedNotes = (quotationData as any)?.generalNotes;
      if (loadedNotes && loadedNotes.trim()) {
        const SEP = '\n\nCondiciones de pago:';
        const sepIdx = loadedNotes.lastIndexOf(SEP);
        if (sepIdx !== -1) {
          // Extraer notas limpias (antes del separador)
          const cleanNotes = loadedNotes.substring(0, sepIdx);
          const condPart = loadedNotes.substring(sepIdx + 2); // "\nCondiciones de pago:..."
          const pagoMatch = condPart.match(/Condiciones de pago:\s*(.+?)(?:\n|$)/);
          const entregaMatch = condPart.match(/Tiempo de entrega:\s*(.+?)(?:\n|$)/);
          setGeneralNotes(cleanNotes.trim() || INNOVAR_NOTAS_DEFAULT);
          setPaymentTerms(pagoMatch?.[1]?.trim() || "60% anticipo — 40% a la entrega de la obra");
          setDeliveryTime(entregaMatch?.[1]?.trim() || "25 días hábiles a partir de la aprobación del render final");
        } else {
          setGeneralNotes(loadedNotes);
          setPaymentTerms("60% anticipo — 40% a la entrega de la obra");
          setDeliveryTime("25 días hábiles a partir de la aprobación del render final");
        }
      } else {
        setGeneralNotes(INNOVAR_NOTAS_DEFAULT);
        setPaymentTerms("60% anticipo — 40% a la entrega de la obra");
        setDeliveryTime("25 días hábiles a partir de la aprobación del render final");
      }
      
      // Cargar items si existen
      if (quotationData && quotationData.items && Array.isArray(quotationData.items)) {
        // Aviso si la cotización tiene closets, puertas o centro TV
        const hasAutoCalcItems = quotationData.items.some((it: any) =>
          ['closet', 'puerta', 'centro_tv'].includes(it.itemType)
        );
        if (hasAutoCalcItems) {
          toast.info("Esta cotización tiene closets, puertas o centros de TV. Si modificas su configuración, el precio se recalculará con las tarifas actuales.");
        }
        setItems(migrarTransporteAntiguo(quotationData.items.map((item: any, idx: number) => ({
          _id: `db_${item.id || idx}_${Date.now()}`,
          itemNumber: item.itemNumber,
          itemType: item.itemType || "",
          description: item.description,
          quantity: item.quantity,
          unitPrice: item.unitPrice || "",
          totalPrice: typeof item.totalPrice === 'string' ? parseFloat(item.totalPrice) : item.totalPrice,
          includesFixedCosts: item.includesFixedCosts || false,
          fixedCostsAmount: typeof item.fixedCostsAmount === 'string' ? parseFloat(item.fixedCostsAmount) : (item.fixedCostsAmount || 600000),
          hardwareSelections: item.hardwareSelections || [],
          closetConfig: item.closetConfig ? {
            ...item.closetConfig,   // se conserva TODO lo que traía (distribución, adicionales, levantamiento…); abajo solo se rellena lo que falte
            type: item.closetConfig.type || "estandar",
            width: item.closetConfig.width || 0,
            height: item.closetConfig.height || 0,
            doorType: item.closetConfig.doorType || "corredizas",
            squareMeters: typeof item.closetConfig.squareMeters === 'string' ? parseFloat(item.closetConfig.squareMeters) : (item.closetConfig.squareMeters || 0),
            pricePerSquareMeter: typeof item.closetConfig.pricePerSquareMeter === 'string' ? parseFloat(item.closetConfig.pricePerSquareMeter) : (item.closetConfig.pricePerSquareMeter || 750000),
            subtotal: typeof item.closetConfig.subtotal === 'string' ? parseFloat(item.closetConfig.subtotal) : (item.closetConfig.subtotal || 0),
            notes: item.closetConfig.notes || "",
            includeTransport: item.closetConfig.includeTransport ?? false,
            transportCost: item.closetConfig.transportCost ?? 150000,
            includeDismantle: item.closetConfig.includeDismantle ?? false,
            dismantlePrice: item.closetConfig.dismantlePrice ?? 0,
            incluyeLed: item.closetConfig.incluyeLed ?? false,
            ledML: item.closetConfig.ledML ?? 0,
            ledPrice: item.closetConfig.ledPrice ?? 0,
            accessories: { ...(item.closetConfig.accessories || {}) },
            cantidades: { ...((item.closetConfig as any).cantidades || {}) },
            medidasCm: { ...((item.closetConfig as any).medidasCm || {}) },
            modulePlan: (item.closetConfig as any).modulePlan ?? null,
            fromLevantamiento: (item.closetConfig as any).fromLevantamiento ?? null,
            extrasCant: { ...((item.closetConfig as any).extrasCant || {}) },
            extras: (item.closetConfig as any).extras ?? [],
            extrasTotal: (item.closetConfig as any).extrasTotal ?? 0,
            reglaIncluido: (item.closetConfig as any).reglaIncluido ?? false,
          } : undefined,
          tvCenterConfig: item.tvCenterConfig ? {
            ...item.tvCenterConfig, // conserva pricingVersion y campos de la versión 2
            width: typeof item.tvCenterConfig.width === 'string' ? parseFloat(item.tvCenterConfig.width) : (item.tvCenterConfig.width ?? 1.60),
            basePrice: item.tvCenterConfig.basePrice ?? 2800000,
            hasHighGloss: item.tvCenterConfig.hasHighGloss ?? false,
            highGlossPrice: item.tvCenterConfig.highGlossPrice ?? 0,
            hasLedLights: item.tvCenterConfig.hasLedLights ?? false,
            ledLightsPrice: item.tvCenterConfig.ledLightsPrice ?? 0,
            ledMeters: item.tvCenterConfig.ledMeters,
            floatingShelves: item.tvCenterConfig.floatingShelves ?? 2,
            extraShelvesPrice: item.tvCenterConfig.extraShelvesPrice ?? 0,
            equipmentSpaces: item.tvCenterConfig.equipmentSpaces ?? 0,
            equipmentSpacesPrice: item.tvCenterConfig.equipmentSpacesPrice ?? 0,
            includeTransport: item.tvCenterConfig.includeTransport ?? false,
            transportCost: item.tvCenterConfig.transportCost ?? 150000,
            notes: item.tvCenterConfig.notes || "",
            subtotal: item.tvCenterConfig.subtotal ?? 2800000,
          } : undefined,
          doorConfig: item.doorConfig ? {
            ...item.doorConfig,   // se conserva todo lo que traía; abajo solo se rellena lo que falte
            // Soporte para estructura antigua (puerta única) y nueva (lista de puertas)
            doors: item.doorConfig.doors && Array.isArray(item.doorConfig.doors) 
              ? item.doorConfig.doors.map((door: any) => ({
                  ...door,   // incluye el recargo por puerta alta (tallDoorSurcharge): antes se perdía al abrir la cotización para editarla
                  id: door.id || Math.random().toString(36).substr(2, 9),
                  type: door.type || "batiente",
                  widthRange: door.widthRange || "50-85",
                  width: door.width ?? 80,
                  height: door.height ?? 2.10,
                  quantity: door.quantity ?? 1,
                  hardwareColor: door.hardwareColor || "negro",
                  hasLintel: door.hasLintel ?? true,
                  location: door.location || "",
                  notes: door.notes || "",
                  pricePerUnit: door.pricePerUnit ?? 890000,
                  tallDoorSurcharge: door.tallDoorSurcharge ?? 0,
                  lineTotal: door.lineTotal ?? (door.pricePerUnit ?? 890000) * (door.quantity ?? 1),
                }))
              : [{
                  // Convertir estructura antigua a nueva
                  id: Math.random().toString(36).substr(2, 9),
                  type: item.doorConfig.type || "batiente",
                  widthRange: item.doorConfig.widthRange || "50-85",
                  width: item.doorConfig.width ?? 80,
                  height: item.doorConfig.height ?? 2.10,
                  quantity: item.doorConfig.quantity ?? 1,
                  hardwareColor: item.doorConfig.hardwareColor || "negro",
                  hasLintel: true,
                  location: "",
                  notes: "",
                  pricePerUnit: item.doorConfig.pricePerUnit ?? 890000,
                  lineTotal: (item.doorConfig.pricePerUnit ?? 890000) * (item.doorConfig.quantity ?? 1),
                }],
            subtotal: item.doorConfig.subtotal ?? 890000,
            includeTransport: item.doorConfig.includeTransport ?? false,
            transportCost: item.doorConfig.transportCost ?? 150000,
            notes: item.doorConfig.notes || "",
          } : undefined,
          bathroomConfig: item.bathroomConfig || undefined,
          countertopConfig: item.countertopConfig ? {
            mesones: item.countertopConfig.mesones || [{
              id: `meson-legacy-${Date.now()}`,
              material: (item.countertopConfig as any).material || "quarzo",
              tipo: (item.countertopConfig as any).tipo || "meson",
              metrosLineales: (item.countertopConfig as any).metrosLineales ?? 1,
              fondo: (item.countertopConfig as any).fondo ?? 60,
              precioML: (item.countertopConfig as any).precioML ?? 850000,
              incluyeLaterales: (item.countertopConfig as any).incluyeLaterales ?? false,
              incluyeRegrueso: (item.countertopConfig as any).incluyeRegrueso ?? false,
              alturaLateral: (item.countertopConfig as any).alturaLateral ?? 0,
              incluyeSalpicaderoAlto: (item.countertopConfig as any).incluyeSalpicaderoAlto ?? false,
              subtotalMeson: (item.countertopConfig as any).subtotalMeson ?? 0,
              subtotalLaterales: (item.countertopConfig as any).subtotalLaterales ?? 0,
              subtotalRegrueso: (item.countertopConfig as any).subtotalRegrueso ?? 0,
              subtotalLavaplatos: (item.countertopConfig as any).subtotalLavaplatos ?? 130000,
              subtotalSalpicaderoAlto: (item.countertopConfig as any).subtotalSalpicaderoAlto ?? 0,
              subtotal: (item.countertopConfig as any).total ?? 0,
            }],
            total: item.countertopConfig.total ?? 0,
            notes: item.countertopConfig.notes || "",
            includeTransport: item.countertopConfig.includeTransport ?? false,
            transportCost: item.countertopConfig.transportCost ?? 150000,
          } : undefined,
          kitchenConfig: item.kitchenConfig ? {
            ...item.kitchenConfig, // preserva notes, mlPriceCode, layout, paintedDoors, specialFinishes, doorsAndCovers
            shape: item.kitchenConfig.shape ?? "",
            totalMeters: item.kitchenConfig.totalMeters ?? 0,
            includeUpperModule: item.kitchenConfig.includeUpperModule ?? false,
            upperModuleMeters: item.kitchenConfig.upperModuleMeters ?? 0,
            specialModules: {
              nichoNevecon: item.kitchenConfig.specialModules?.nichoNevecon ?? false,
              nichoNevera: item.kitchenConfig.specialModules?.nichoNevera ?? false,
              alacenaEntrepanos: item.kitchenConfig.specialModules?.alacenaEntrepanos ?? false,
              alacenaHerraje: item.kitchenConfig.specialModules?.alacenaHerraje ?? false,
              torreHornos: item.kitchenConfig.specialModules?.torreHornos ?? false,
            },
            // Se conserva TODO lo que traía la cotización (recargo por fondo, laterales, regrueso, lavaplatos, piedra importada…): shared/kitchenLoad.ts
            countertop: cargarMesonPrincipal(item.kitchenConfig.countertop) as any,
            island: cargarIsla(item.kitchenConfig.island) as any,
            bar: cargarBarra(item.kitchenConfig.bar) as any,
            ledLighting: item.kitchenConfig.ledLighting ?? 0,
            kitchenModules: item.kitchenConfig.kitchenModules ? (() => {
              const km = item.kitchenConfig.kitchenModules!;
              const toNum = (v: any) => typeof v === 'boolean' ? (v ? 1 : 0) : (v ?? 0);
              return {
                ...(km as any),   // conserva también los módulos que no estaban en esta lista (platero, lavaplatos, estufa con puerta, extractor y microondas…)
                esquineroSuperior:     toNum(km.esquineroSuperior),
                moduloAlmacSup:        toNum(km.moduloAlmacSup),
                moduloExtractor:       toNum(km.moduloExtractor),
                moduloMicroondas:      toNum(km.moduloMicroondas),
                especiero:             toNum(km.especiero),
                botellero:             toNum(km.botellero),
                moduloRepisa:          toNum(km.moduloRepisa),
                esquinero1x1:          toNum(km.esquinero1x1),
                cajoneroTriple:        toNum(km.cajoneroTriple),
                cajoneroDoble:         toNum(km.cajoneroDoble),
                basurero:              toNum(km.basurero),
                moduloEstufaHorno:     toNum(km.moduloEstufaHorno),
                moduloAlmacInf:        toNum(km.moduloAlmacInf),
                lateralNichoNevera:    toNum((km as any).lateralNichoNevera),
                lateralMuebleSuperior: toNum((km as any).lateralMuebleSuperior),
                lateralMuebleInferior: toNum((km as any).lateralMuebleInferior),
                luzLed: km.luzLed ?? false,
              };
            })() : undefined,
          } : {
            shape: "",
            totalMeters: 0,
            lowerCabinets: 0,
            upperCabinets: 0,
            includeUpperModule: false,
            upperModuleMeters: 0,
            specialModules: {
              nichoNevecon: false,
              nichoNevera: false,
              alacenaEntrepanos: false,
              alacenaHerraje: false,
              torreHornos: false,
            },
            countertop: {
              type: "",
              meters: 0,
              depthSurcharge: "none",
            },
            island: {
              enabled: false,
              meters: 0,
              countertopType: "",
              hasLaterals: false,
              incluyeLateralesIsla: false,
              incluyeRegrueso: false,
              incluyeSalpicaderoAlto: false,
              incluyeLavaplatos: false,
              incluyeLedIsla: false,
              ledMLIsla: 0,
              modulosDescriptivos: {},
            },
            bar: {
              enabled: false,
              meters: 0,
              countertopType: "",
              hasLateral: false,
              barraAlturaLateral: 90,
              incluyePedestal: false,
              cantPedestales: 1,
              incluyeHerraje: true,
              reglaV2: true,
              esImportado: false,
              precioImportadoML: undefined,
            },
            ledLighting: 0,
            modulePlan: { enabled: true, paintAll: false } as any,
            paintedDoors: {
              enabled: false,
              upperQty: 0,
              lowerQty: 0,
              pantryQty: 0,
              drawerQty: 0,
              spiceQty: 0,
              golaQty: 0,
            },
          },
          // Para mueble_cocina: la config se guardó dentro de kitchenConfig — restaurarla aquí
          muebleCocinaConfig: item.itemType === 'mueble_cocina' && item.kitchenConfig && (item.kitchenConfig as any).tipoPieza
            ? item.kitchenConfig as any
            : undefined,
          // Para acabados_especiales: la config también se guardó dentro de kitchenConfig
          acabadosConfig: item.itemType === 'acabados_especiales' && item.kitchenConfig
            ? item.kitchenConfig as any
            : undefined,
        }))));
      }
      
      setShowCreateDialog(true);
    } catch (error) {
      toast.error("Error al cargar la cotización");
    }
  };

  useEffect(() => {
    if (!fromVisitId || !visitaLevantamiento || levantamientoAplicado.current === fromVisitId || editingQuotation) return;
    const coc = cocinaDeLevantamiento((visitaLevantamiento as any).measurements);
    if (!coc) return;
    levantamientoAplicado.current = fromVisitId;
    const igual = Math.abs(coc.lowerMeters - coc.upperMeters) < 0.005;
    setItems((prev) => {
      // Se usa el primer renglón si está vacío; si no, se agrega uno nuevo de cocina
      const vacio = prev.length > 0 && !prev[0].itemType;
      const base: any = vacio ? prev[0] : { ...prev[0], _id: `item_${Date.now()}_${Math.random()}`, itemNumber: prev.length + 1, itemType: "", description: "", quantity: "", totalPrice: 0 };
      const kc: any = structuredClone(base.kitchenConfig);
      kc.layout = coc.layout || kc.layout;
      kc.independentMeters = !igual;
      kc.lowerMeters = coc.lowerMeters;
      kc.cornerDiscountMeters = coc.descMesonM || 0;   // solo el mesón se descuenta en las esquinas L/U
      kc.upperMeters = coc.upperMeters;
      kc.upperPlena = true;   // ancho completo de las paredes: si hay módulos altos, también se restan de los superiores
      kc.totalMeters = igual ? coc.lowerMeters : coc.lowerMeters + coc.upperMeters;
      if (coc.isla) {
        // Isla: el ancho son los metros; el profundo define el recargo por fondo del mesón (≤62 sin recargo · 63–90 +30% · 91–100 +40% · más ×2)
        const p = coc.isla.profundoCm;
        kc.island = { ...kc.island, enabled: true, meters: coc.isla.anchoCm / 100, ...(p > 0 ? { depthSurcharge: p <= 62 ? "none" : p <= 90 ? "30percent" : p <= 100 ? "40percent" : "double" } : {}) };
      }
      if (coc.barra) {
        // Barra: el ancho son los metros; la altura define el lateral y el regrueso interior (herraje)
        kc.bar = { ...kc.bar, enabled: true, meters: coc.barra.anchoCm / 100, ...(coc.barra.altoCm > 0 ? { barraAlturaLateral: coc.barra.altoCm } : {}) };
      }
      kc.modulePlan = {
        ...(kc.modulePlan || { paintAll: false }), enabled: true,
        // Las ventanas que marcó el medidor entran al plano en la misma pared y a la misma distancia (bloqueadas)
        tramos: (() => { const vent = ventanasDeLevantamiento(coc.aberturas, coc.paredesM.length); return coc.paredesM.map((p, i) => ({ name: `Pared ${p.nombre}`, length: Math.max(p.inf, p.sup) || p.ancho, upper: vent[i], lower: [] })); })(),
      };
      // Se guarda también lo medido (paredes, ventanas, isla, barra, alturas) para dibujar el 3D del medidor dentro de la cotización, incluso al editarla después
      const medidasVisita: Record<string, any> = (visitaLevantamiento as any).measurements || {};
      const medidasCocina = Object.fromEntries(Object.entries(medidasVisita).filter(([k]) => k === "_tipo_cocina" || k.startsWith("_cocina_")));
      kc.fromLevantamiento = { forma: coc.layout, paredes: coc.paredesM, aproximado: coc.aproximado, isla: coc.isla, barra: coc.barra, aberturas: coc.aberturas, medidas: medidasCocina };
      const nuevo = { ...base, itemType: "cocina", kitchenConfig: kc };
      return vacio ? [nuevo, ...prev.slice(1)] : [...prev, nuevo];
    });
    toast.success(`Medidas del levantamiento cargadas: inferiores ${coc.lowerMeters.toFixed(2)} m · superiores ${coc.upperMeters.toFixed(2)} m${coc.ventanasSupM > 0 ? ` (ya sin ${coc.ventanasSupM.toFixed(2)} m de ventanas)` : ""}${coc.descMesonM > 0 ? ` · mesón −${coc.descMesonM.toFixed(2)} m por esquina` : ""}${coc.aproximado ? " (aproximado: levantamiento antiguo sin paredes)" : ""}. Revísalas y elige el tipo de cocina.`);
  }, [fromVisitId, visitaLevantamiento, editingQuotation]);

  // Closets del levantamiento del medidor: un ítem por closet de la visita (forma, paredes, alto, frente, LED y plano de módulos inicial)
  const closetLevantamientoAplicado = useRef<number | null>(null);
  useEffect(() => {
    if (!fromVisitId || !visitaLevantamiento || closetLevantamientoAplicado.current === fromVisitId || editingQuotation) return;
    const cls = closetsDeLevantamiento((visitaLevantamiento as any).measurements);
    if (!cls.length) return;
    closetLevantamientoAplicado.current = fromVisitId;
    setItems((prev) => {
      let out = [...prev];
      cls.forEach((c) => {
        const hayVacio = out.findIndex((it) => !it.itemType);
        const base: any = { ...(out[0] || {}), _id: `item_${Date.now()}_${Math.random()}`, itemNumber: out.length + 1, itemType: "closet", description: "", quantity: "1", totalPrice: 0, closetConfig: { ...closetConfigDeLevantamiento(c), fromLevantamiento: c } };
        if (hayVacio >= 0) out[hayVacio] = { ...out[hayVacio], itemType: "closet", quantity: "1", closetConfig: base.closetConfig } as any;
        else out.push(base);
      });
      return out;
    });
    toast.success(`Closet${cls.length > 1 ? "s" : ""} del levantamiento cargado${cls.length > 1 ? "s" : ""}: ${cls.map((c) => `${c.anchoTotalM.toFixed(2)} m × ${c.altoM.toFixed(2)} m`).join(" y ")}`);
  }, [fromVisitId, visitaLevantamiento, editingQuotation]);

  const addItem = () => {
    setItems([
      ...items,
      {
        _id: `item_${Date.now()}_${Math.random()}`,
        itemNumber: items.length + 1,
        itemType: "",
        description: "",
        quantity: "",
        totalPrice: 0,
        includesFixedCosts: false,
        fixedCostsAmount: 600000,
        kitchenConfig: {
          shape: "",
          totalMeters: 0,
          includeUpperModule: false,
          upperModuleMeters: 0,
          specialModules: {
            nichoNevecon: false,
            nichoNevera: false,
            alacenaEntrepanos: false,
            alacenaHerraje: false,
            torreHornos: false,
          },
          countertop: {
            type: "",
            depthSurcharge: "none",
          },
          island: {
            enabled: false,
            meters: 0,
            countertopType: "",
            hasLaterals: false,
            incluyeLateralesIsla: false,
            incluyeRegrueso: false,
            incluyeSalpicaderoAlto: false,
            incluyeLavaplatos: false,
            incluyeLedIsla: false,
            ledMLIsla: 0,
            modulosDescriptivos: {},
          },
          bar: {
            enabled: false,
            meters: 0,
            countertopType: "",
            hasLateral: false,
            barraAlturaLateral: 90,
            incluyePedestal: false,
            cantPedestales: 1,
            incluyeHerraje: true,
            reglaV2: true,
            esImportado: false,
            precioImportadoML: undefined,
          },
          ledLighting: 0,
          modulePlan: { enabled: true, paintAll: false } as any,
          paintedDoors: {
            enabled: false,
            upperQty: 0,
            lowerQty: 0,
            pantryQty: 0,
            drawerQty: 0,
            spiceQty: 0,
            golaQty: 0,
          },
        },
        hardwareSelections: [],
      },
    ]);
  };

  const removeItem = (index: number) => {
    if (items.length === 1) {
      toast.error("Debe haber al menos un ítem");
      return;
    }
    // Bug A fix: usar map inmutable en lugar de forEach con mutación directa
    setItems(
      items
        .filter((_, i) => i !== index)
        .map((item, i) => ({ ...item, itemNumber: i + 1 }))
    );
  };

  const updateItem = (index: number, field: keyof QuotationItem, value: any) => {
    const newItems = [...items];
    newItems[index] = { ...newItems[index], [field]: value };
    
    // Auto-calcular total para items "Otro" cuando cambia cantidad o precio unitario

    if (newItems[index].itemType === "otro" && (field === "quantity" || field === "unitPrice")) {
      // Obtener cantidad: si es el campo que cambió, usar el nuevo valor; si no, usar el existente
      let quantity = 0;
      if (field === "quantity") {
        // Extraer número de la cantidad (puede ser "8" o "8 unidades")
        const quantityStr = ((value as string) || "").replace(",", ".");
        quantity = parseFloat(quantityStr.match(/\d+(\.\d+)?/)?.[0] || "0") || 0;
      } else {
        const quantityStr = ((newItems[index].quantity as string) || "").replace(",", ".");
        quantity = parseFloat(quantityStr.match(/\d+(\.\d+)?/)?.[0] || "0") || 0;
      }
      
      // Obtener precio unitario
      let unitPrice = 0;
      if (field === "unitPrice") {
        unitPrice = parseFloat((value as string) || "0") || 0;
      } else {
        unitPrice = parseFloat((newItems[index].unitPrice as string) || "0") || 0;
      }
      
      // Calcular total
      // El transporte marcado se conserva: total = cantidad × precio + transporte
      newItems[index].totalPrice = quantity * unitPrice + (newItems[index].includesFixedCosts ? (newItems[index].fixedCostsAmount || 0) : 0);
    }
    
    setItems(newItems);
  };

  const updateKitchenConfig = (index: number, field: string, value: any) => {
    const newItems = [...items];
    // Bug E fix: deep copy para no mutar el estado anidado original
    const config = structuredClone(newItems[index].kitchenConfig!);
    newItems[index] = { ...newItems[index], kitchenConfig: config };
    
    // Actualizar campo específico usando notación de punto
    // field === '__multi': value es { "ruta.del.campo": valor, ... } (varios cambios en una sola actualización)
    const entries: Array<[string, any]> = field === '__multi' ? Object.entries(value) : [[field, value]];
    for (const [fieldPath, fieldValue] of entries) {
      const fields = fieldPath.split('.');
      let current: any = config;
      for (let i = 0; i < fields.length - 1; i++) {
        if (current[fields[i]] === undefined || current[fields[i]] === null) current[fields[i]] = {};
        current = current[fields[i]];
      }
      current[fields[fields.length - 1]] = fieldValue;
    }

    // Descuento de esquina del MESÓN (solo L y U; la madera se cobra plena). Cotización directa nueva: se pone solo según la forma (0,60 m por esquina).
    // Las cotizaciones que ya existían NO se tocan, ni las que vienen de un levantamiento (traen su propio valor). Si se escribe a mano, queda fijo.
    if (field === 'layout' && !(config as any).fromLevantamiento) {
      if ((config as any).cornerAuto === undefined && !editingQuotation) (config as any).cornerAuto = true;
      if ((config as any).cornerAuto === true) {
        const lay = String(value || "");
        const nEsq = esquinasDeForma(lay === "L" ? "L" : lay === "U" ? "U" : undefined).length;
        (config as any).cornerDiscountMeters = Math.round(nEsq * FONDO_INFERIOR_CM) / 100;
      }
    }
    if (field === 'cornerDiscountMeters') (config as any).cornerAuto = false;
    // Cotización directa NUEVA en L/U/paralela: el metraje sale de la suma de las paredes (una sola fuente de verdad; las cotizaciones viejas no se tocan)
    if (field === 'layout' && !(config as any).fromLevantamiento && (config as any).metrajePorParedes === undefined && !editingQuotation) (config as any).metrajePorParedes = true;
    if ((config as any).metrajePorParedes === true && ['L', 'U', 'paralela'].includes((config as any).layout || '') && !(config as any).fromLevantamiento
      && !['frente_pll', 'puertas_tapas', 'solo_acabados'].includes((config as any).shape || '')) {
      const suma = sumaParedesCocina(config);
      if (suma > 0) {
        if (config.independentMeters) { config.lowerMeters = suma; config.totalMeters = round2(suma + (config.upperMeters || 0)); }
        else config.totalMeters = suma;
      }
    }

    // Con el plano de módulos activo, "Muebles que lleva la cocina" (descripción) se arma solo desde el plano
    const planNuevo = field === 'modulePlan' ? value : (field === '__multi' ? value?.modulePlan : undefined);
    if (planNuevo?.enabled) {
      (config as any).descriptiveModules = descriptiveFromPlan(planNuevo);
    }

    // Al desmarcar el salpicadero alto del mesón, limpiar sus laterales en la misma operación
    if (field === 'countertop.incluyeSalpicaderoAlto' && value === false && config.countertop) {
      config.countertop.cantLateralesSalpicadero = 0;
    }

    // Cuando se desmarca medidas independientes, limpiar ML de superiores/inferiores en una sola operación
    if (field === 'independentMeters' && value === false) {
      config.upperMeters = undefined;
      config.lowerMeters = undefined;
      // totalMeters vuelve al valor base (campo ml general)
    }

    // Auto-suma: cuando cambia lowerMeters o upperMeters, actualizar totalMeters
    if (field === 'upperMeters') (config as any).upperPlena = false;   // lo escribió a mano: ya es el valor final
    if (field === 'lowerMeters' || field === 'upperMeters') {
      config.totalMeters = (config.lowerMeters || 0) + (config.upperMeters || 0);
    }
    
    // Autocompletar descripcion si se selecciona shape y la descripcion esta vacia
    if (field === 'shape' && (!newItems[index].description || newItems[index].description.trim() === '')) {
      const shapeToCode: Record<string, string> = {
        'L': 'COCINA_ML_L',
        'U': 'COCINA_ML_U',
        'lineal': 'COCINA_ML_LINEAL',
      };
      
      const code = shapeToCode[value];
      if (code && allPricing) {
        const pricingItem = allPricing.find(p => p.code === code);
        if (pricingItem && pricingItem.descriptionTemplate) {
          newItems[index].description = pricingItem.descriptionTemplate;
        }
      }
    }
    
    // Guardar código de precio explícito al cambiar el tipo de cocina.
    // Soporta valores nuevos (estandar/premium/deluxe) y legacy (L/U/lineal).
    // El campo layout (forma física) no afecta el precio.
    if (field === 'shape') {
      config.mlPriceCode =
        (value === 'premium' || value === 'U')      ? 'COCINA_ML_PREMIUM' :
        (value === 'deluxe'  || value === 'lineal') ? 'COCINA_ML_DELUXE'  :
                                                      'COCINA_ML_ESTANDAR';
    }
    
    // Con el plano de módulos activo y el pintado alto brillo marcado, las cantidades del pintado salen del plano
    // El plano va siempre activo en cocinas completas; en formas parciales (solo superiores, puertas y tapas…) se apaga y no estorba
    if (field === 'shape' && (config as any).modulePlan) {
      (config as any).modulePlan.enabled = !['frente_pll', 'solo_superiores', 'solo_inferiores', 'puertas_tapas', 'solo_acabados'].includes(value);
    }
    syncPlanPaint(config);

    // Recalcular automaticamente con el item actualizado
    calculateKitchenTotal(index, newItems);
  };

  // ── Transporte e imprevistos: UNA sola casilla por ítem (closet, puerta, baño…). Se suma una vez, no se multiplica por la cantidad. ──
  const baseTotalOf = (it: QuotationItem): number => {
    if (it.itemType === "closet") return (it.closetConfig?.subtotal || 0) * (Math.max(1, parseInt(it.quantity || "1") || 1));
    if (it.itemType === "puerta") return it.doorConfig?.subtotal || 0;
    if (it.itemType === "baño") return it.bathroomConfig?.subtotal || 0;
    return it.totalPrice;
  };
  const setTransporte = (index: number, include: boolean, amount?: number) => {
    const newItems = [...items];
    const it = { ...newItems[index] };
    it.includesFixedCosts = include;
    if (amount !== undefined) it.fixedCostsAmount = amount;
    else if (it.fixedCostsAmount === undefined) it.fixedCostsAmount = 600000;
    it.totalPrice = baseTotalOf(it) + (include ? (it.fixedCostsAmount || 0) : 0);
    newItems[index] = it;
    setItems(newItems);
  };
  const renderTransporte = (index: number) => {
    const it = items[index];
    return (
      <div className="flex items-center space-x-2 mt-4 flex-wrap gap-2">
        <input
          type="checkbox"
          id={`fixedCosts-${it.itemType}-${index}`}
          checked={it.includesFixedCosts || false}
          onChange={(e) => setTransporte(index, e.target.checked)}
          className="h-4 w-4 rounded border-white/[0.15] text-primary focus:ring-primary"
        />
        <Label htmlFor={`fixedCosts-${it.itemType}-${index}`} className="text-sm font-normal cursor-pointer">
          Incluye transporte e imprevistos
        </Label>
        {it.includesFixedCosts && (
          <>
            <Input
              type="number"
              value={it.fixedCostsAmount ?? 600000}
              onChange={(e) => setTransporte(index, true, e.target.value === "" ? 0 : parseFloat(e.target.value))}
              className="w-32 h-8"
              placeholder="Valor"
              min="0"
            />
            {!(it.fixedCostsAmount && it.fixedCostsAmount > 0) && <span className="text-xs text-red-400">Escribe el valor del transporte (debe ser mayor a 0)</span>}
          </>
        )}
      </div>
    );
  };

  const calculateHardwareTotal = (index: number) => {
    const item = items[index];
    if (!item.hardwareSelections || item.hardwareSelections.length === 0) {
      updateItem(index, "totalPrice", 0);
      return;
    }

    const total = item.hardwareSelections.reduce((sum, selection) => sum + selection.subtotal, 0);
    updateItem(index, "totalPrice", total);
  };

  // Desglose del último cálculo de cada cocina (solo para mostrar en pantalla, no se guarda)
  const [kitchenBreakdown, setKitchenBreakdown] = useState<Record<number, Array<{ label: string; amount: number }>>>({});

  // Función para calcular el total de acabados especiales
  const calculateAcabadosTotal = (item: QuotationItem): number => {
    let total = 0;
    const config = item.acabadosConfig;
    
    if (config) {
      // Puertas de aluminio con vidrio
      if (config.aluminumGlassDoors && config.aluminumGlassDoors.length > 0) {
        for (const door of config.aluminumGlassDoors) {
          const sqm = (door.height || 0) * (door.width || 0);
          total += sqm * ((door as any).qty || 1) * getPrice('ACABADO_ALUMINIO_VIDRIO_M2');
          
          // Bisagras adicionales
          const extraHinges = door.height > 1.4 ? 2 : (door.height > 0.8 ? 1 : 0);
          total += extraHinges * ((door as any).qty || 1) * getPrice('ACABADO_BISAGRA_PAR');
        }
      }
      
      // LED para alacenas
      if (config.ledLighting?.enabled && config.ledLighting.meters > 0) {
        total += config.ledLighting.meters * getPrice('LED_ML');
      }
    }
    
    // Transporte e imprevistos
    if (item.includesFixedCosts) {
      total += (item.fixedCostsAmount || 600000);
    }
    
    return total;
  };

  // Solo superiores / solo inferiores: precio por ml de la categoría elegida + recargo de pieza suelta (Motor: RECARGO_PIEZA_SUELTA, 15 %)
  const mlSuelto = (config: any): number => {
    const code = ['COCINA_ML_PREMIUM', 'COCINA_ML_DELUXE'].includes(config.mlPriceCode) ? config.mlPriceCode : 'COCINA_ML_ESTANDAR';
    return getPrice(code) * (1 + getPrice('RECARGO_PIEZA_SUELTA') / 100);
  };

  // soloDesglose: calcula el desglose SIN tocar el total ni nada más (se usa al abrir una cotización ya guardada); solo se guarda si su suma coincide con el total que ya tenía
  const calculateKitchenTotal = (index: number, itemsArray: typeof items = items, soloDesglose = false) => {
    const item = itemsArray[index];
    const config = item.kitchenConfig!;
    if (!soloDesglose) syncPlanPaint(config);
    let total = 0;
    let _last = 0;
    const bd: Array<{ label: string; amount: number }> = [];
    const mark = (label: string) => { const a = total - _last; if (a !== 0) bd.push({ label, amount: a }); _last = total; };

    // 1. Calcular metraje resultante después de descontar muebles especiales
    // Solo aplica para cocinas completas (no para frente_pll, solo_superiores, solo_inferiores)
    let deductions = 0;
    const isSpecialShape = ['frente_pll', 'solo_superiores', 'solo_inferiores', 'puertas_tapas', 'solo_acabados'].includes(config.shape);
    
    if (!isSpecialShape) {
      if (config.specialModules?.nichoNevecon) deductions += 1.0; // 100cm
      if (config.specialModules?.nichoNevera) deductions += 0.75; // 75cm
      if (config.specialModules?.alacenaEntrepanos) deductions += 0.5; // 50cm
      if (config.specialModules?.alacenaHerraje) deductions += 0.5; // 50cm
      if (config.specialModules?.torreHornos) deductions += 0.7; // 70cm
    }

    const resultingMeters = Math.max(0, config.totalMeters - deductions);
    
    // 2. Muebles lineales según la forma (precios dinámicos)
    if (config.shape === 'frente_pll') {
      // Frente PLL
      total += config.totalMeters * getPrice('COCINA_ML_FRENTE_PLL');
      // Módulo superior opcional
      if (config.includeUpperModule && config.upperModuleMeters) {
        total += config.upperModuleMeters * getPrice('MUEBLE_SUPERIOR_ML');
      }
    } else if (config.shape === 'solo_superiores') {
      // Solo muebles superiores
      total += config.totalMeters * mlSuelto(config);
    } else if (config.shape === 'solo_inferiores') {
      // Solo muebles inferiores
      total += config.totalMeters * mlSuelto(config);
    } else if (config.shape === 'puertas_tapas') {
      // Puertas y Tapas (solo cambio) - precios dinámicos
      const dc = (config.doorsAndCovers || {}) as any;
      total += (dc.upperDoors70 || 0) * getPrice('PUERTA_SUP_70');
      total += (dc.upperDoors90 || 0) * getPrice('PUERTA_SUP_90');
      total += (dc.upperDoors100 || 0) * getPrice('PUERTA_SUP_100');
      total += (dc.lowerDoors || 0) * getPrice('PUERTA_INF');
      total += (dc.pantryDoors || 0) * getPrice('PUERTA_ALACENA');
      total += (dc.drawerCovers || 0) * getPrice('TAPA_CAJON');
      total += (dc.smallCovers || 0) * getPrice('TAPA_PEQUENA');
    } else {
      // Cocinas completas: inferior y superior cobrados por separado al mismo precio/ml
      // Precio/ml: usa mlPriceCode guardado (si existe).
      // Fallback: soporta valores nuevos (premium/deluxe) y legacy (U/lineal).
      // El layout físico (L/U/lineal como forma) NO afecta el precio — solo el tipo lo hace.
      const mlPriceCode = config.mlPriceCode || (
        (config.shape === 'premium' || config.shape === 'U')      ? 'COCINA_ML_PREMIUM' :
        (config.shape === 'deluxe'  || config.shape === 'lineal') ? 'COCINA_ML_DELUXE'  :
                                                                    'COCINA_ML_ESTANDAR'
      );
      const mlPrice = getPrice(mlPriceCode);
      if (config.independentMeters && (config.lowerMeters !== undefined || config.upperMeters !== undefined)) {
        // Modo medidas independientes: inferiores y superiores con ML distintos
        const lowerR = Math.max(0, (config.lowerMeters || 0) - deductions);
        const upperR = Math.max(0, (config.upperMeters || 0) - ((config as any).upperPlena ? deductions : 0)); // upperPlena = viene del levantamiento (ancho completo): los módulos altos también se restan
        if (config.includeLower !== false) total += lowerR * mlPrice;
        if (config.includeUpper !== false) total += upperR * mlPrice;
      } else {
        if (config.includeLower !== false) total += resultingMeters * mlPrice; // mueble inferior
        if (config.includeUpper !== false) total += resultingMeters * mlPrice; // mueble superior
      }
    }

    mark("Muebles inferiores y superiores");
    // 3. Muebles especiales (para cocinas completas y puertas_tapas) - precios dinámicos
    if (!isSpecialShape || config.shape === 'puertas_tapas') {
      if (config.specialModules?.nichoNevecon) total += getPrice('NICHO_NEVECON');
      if (config.specialModules?.nichoNevera) total += getPrice('NICHO_NEVERA');
      if (config.specialModules?.alacenaEntrepanos) total += getPrice('ALACENA_ENTREPANOS');
      if (config.specialModules?.alacenaHerraje) total += getPrice('ALACENA_HERRAJE');
      if (config.specialModules?.torreHornos) total += getPrice('TORRE_HORNOS');
    }

    mark("Módulos especiales");
    // 4. Mesón principal (usa metraje resultante automáticamente) - precios dinámicos
    // No aplica para solo_superiores ni puertas_tapas
    if (config.shape !== 'solo_superiores' && config.shape !== 'puertas_tapas' && config.countertop.type) {
      // Metraje resultante automáticamente (o totalMeters para formas especiales)
      const metersForCountertop = Math.max(0, (isSpecialShape ? config.totalMeters
      : (config.independentMeters && config.lowerMeters !== undefined)
        ? Math.max(0, (config.lowerMeters || 0) - deductions)
        : resultingMeters) - (isSpecialShape ? 0 : Math.max(0, Number((config as any).cornerDiscountMeters) || 0))); // descuento de esquinas L/U: solo el mesón (la madera se cobra plena)
      // Piedra, fondo, laterales, regrueso, lavaplatos y salpicadero: reglas únicas en shared/mesonPrecios.ts
      total += piedraMesonPrincipal(config.countertop, metersForCountertop, mesonMetrosPorParedDe(config));
    }

    mark("Mesón principal (incluye salpicadero alto y laterales)");
    // 5. Isla (para cocinas completas y puertas_tapas) - precios dinámicos
    if ((!isSpecialShape || config.shape === 'puertas_tapas') && config.island.enabled && config.island.meters > 0) {
      // Muebles de isla: la isla siempre lleva cajoneras (más trabajo e insumos), por eso la madera va a un precio propio (Motor: PIEZA_ISLA_MADERA_ML) y no al de la categoría
      total += config.island.meters * getPrice('PIEZA_ISLA_MADERA_ML');
      
      // LED de isla
      if (config.island.incluyeLedIsla && config.island.ledMLIsla && config.island.ledMLIsla > 0) {
        total += config.island.ledMLIsla * getPrice('LED_ML');
      }

      // Piedra de la isla: mesón, laterales (0/1/2), regrueso, salpicadero y lavaplatos (shared/mesonPrecios.ts)
      total += piedraIsla(config.island);
    }

    mark("Isla");
    // 6. Barra (para cocinas completas y puertas_tapas) - precios dinámicos
    if ((!isSpecialShape || config.shape === 'puertas_tapas') && config.bar.enabled && config.bar.meters > 0) {
      // Muebles de barra
      total += config.bar.meters * getPrice('BARRA_ML');
      
      // Hierros de la barra (pedestales por unidad + herraje proporcional al largo) y piedra angosta (shared/mesonPrecios.ts)
      total += hierrosBarra(config.bar);
      total += piedraBarra(config.bar);
    }

    mark("Barra");
    // 7. Luz LED (no aplica para solo_inferiores ni puertas_tapas) - precio dinámico
    if (config.shape !== 'solo_inferiores' && config.shape !== 'puertas_tapas' && config.ledLighting > 0) {
      total += config.ledLighting * getPrice('LED_ML');
    }

    mark("Luz LED");
    // 8. Pintado Puertas Alto Brillo - precios dinámicos
    if (config.paintedDoors?.enabled) {
      const pdq: any = planPaintedQtys(config);
      total += (pdq.upperQty || 0) * getPrice('PINTADO_SUP');
      total += (pdq.lowerQty || 0) * getPrice('PINTADO_INF');
      total += (pdq.pantryQty || 0) * getPrice('PINTADO_ALACENA');
      total += (pdq.drawerQty || 0) * getPrice('PINTADO_CAJON');
      total += (pdq.spiceQty || 0) * getPrice('PINTADO_ESPECIERO');
      total += (pdq.golaQty || 0) * getPrice('PINTADO_GOLA');
      total += (pdq.lateralQty || 0) * getPrice('PINTADO_LATERAL');
      for (const e of EXTRA_PAINT) total += ((pdq.extra && pdq.extra[e.key]) || 0) * getPrice(e.code);
    }

    mark("Pintado alto brillo");
    // 9. Acabados Especiales - Puertas Aluminio + Vidrio y LED Alacenas
    if (config.specialFinishes?.enabled) {
      // Puertas de aluminio + vidrio ahumado (precio desde configuración)
      if (config.specialFinishes.aluminumGlassDoors && config.specialFinishes.aluminumGlassDoors.length > 0) {
        config.specialFinishes.aluminumGlassDoors.forEach(door => {
          const sqm = door.height * door.width;
          // Bisagras adicionales: >0.8m = 1 par, >1.4m = 2 pares
          const extraHinges = door.height > 1.4 ? 2 : (door.height > 0.8 ? 1 : 0);
          total += sqm * ((door as any).qty || 1) * getPrice('ACABADO_ALUMINIO_VIDRIO_M2');
          total += extraHinges * ((door as any).qty || 1) * getPrice('ACABADO_BISAGRA_PAR');
        });
      }
      // LED para alacenas (precio desde configuración)
      if (config.specialFinishes.ledLighting?.enabled && config.specialFinishes.ledLighting.meters > 0) {
        total += config.specialFinishes.ledLighting.meters * getPrice('LED_ML');
      }
    }

    mark("Acabados especiales");
    // Desmonte de cocina existente - OPCIONAL (checkbox)
    if ((config as any).dismantle) {
      total += getPrice('DESMONTE_COCINA');
    }
    mark("Desmonte de cocina");
    // 10. Transporte e imprevistos - OPCIONAL (se maneja con checkbox)
    // Solo incluir si el checkbox está marcado
    if (item.includesFixedCosts) {
      total += (item.fixedCostsAmount ?? 600000);
    }

    mark("Transporte e imprevistos");
    if (soloDesglose) {
      if (Math.abs(total - (Number(item.totalPrice) || 0)) <= 1) { (config as any).desglose = bd; setKitchenBreakdown(prev => ({ ...prev, [index]: bd })); }
      return;
    }
    setKitchenBreakdown(prev => ({ ...prev, [index]: bd }));
    // El desglose se guarda con la cocina: el PDF lo puede mostrar al cliente (solo si su suma coincide con el total)
    (config as any).desglose = bd;
    // Actualizar total e descripción del item
    const finalItems = [...itemsArray];
    finalItems[index].totalPrice = total;
    // Auto-generar descripción si está vacía
    if (!finalItems[index].description?.trim()) {
      finalItems[index].description = buildKitchenDescription(finalItems[index].kitchenConfig!);
    }
    setItems(finalItems);
  };

  const calculateTotal = () => {
    return items.reduce((sum, item) => sum + item.totalPrice, 0);
  };

  // Al abrir una cotización ya guardada que no tiene desglose, se calcula (sin cambiar el total) para que quede listo al guardar
  useEffect(() => {
    if (!showCreateDialog || !editingQuotation) return;
    items.forEach((it, i) => {
      if (it.itemType === "cocina" && it.kitchenConfig && !(it.kitchenConfig as any).desglose && !kitchenBreakdown[i]) {
        try { calculateKitchenTotal(i, items, true); } catch { /* sin desglose */ }
      }
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showCreateDialog, editingQuotation, items.length]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!selectedClient) {
      toast.error("Selecciona un cliente");
      return;
    }

    // Filtrar items vacíos (sin itemType) antes de validar
    const validItems = items.filter(item => item.itemType);
    
    if (validItems.length === 0) {
      toast.error("Debes agregar al menos un producto a la cotización");
      return;
    }

    // Bug G fix: validación anterior `item.itemType && !item.itemType` siempre era false (eliminada)
    // Validar campos obligatorios según tipo de item
    // Solo se validan los ítems con tipo (un renglón vacío ya no impide guardar)
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (!item.itemType) continue;

      // Transporte: si se marca la casilla, el valor debe ser mayor a 0
      if (item.includesFixedCosts && !(Number(item.fixedCostsAmount) > 0)) {
        toast.error(`Item ${i + 1}: escribe el valor del transporte e imprevistos (mayor a 0) o desmarca la casilla`);
        return;
      }
      
      if (item.itemType === "cocina") {
        // Para cocinas: validar campos específicos
        if (!item.kitchenConfig?.shape) {
          toast.error(`Item ${i + 1}: Selecciona el tipo de cocina`);
          return;
        }
        // Metraje solo requerido para formas que no sean puertas_tapas ni solo_acabados
        if (!['puertas_tapas', 'solo_acabados'].includes(item.kitchenConfig?.shape || '')) {
          if (!item.kitchenConfig?.totalMeters || item.kitchenConfig.totalMeters <= 0) {
            toast.error(`Item ${i + 1}: Ingresa el metraje total de la cocina`);
            return;
          }
        }
        // Para solo_acabados, validar que tenga al menos un acabado especial
        if (item.kitchenConfig?.shape === 'solo_acabados') {
          const sf = item.kitchenConfig?.specialFinishes;
          const hasDoors = sf?.aluminumGlassDoors && sf.aluminumGlassDoors.length > 0;
          const hasLed = sf?.ledLighting?.enabled && sf.ledLighting.meters > 0;
          if (!sf?.enabled || (!hasDoors && !hasLed)) {
            toast.error(`Item ${i + 1}: Agrega al menos una puerta de aluminio o metros de LED`);
            return;
          }
        }
        // Mesón es opcional - el cliente puede no necesitar mesón
        // (ya tiene uno o solo quiere la madera)
      } else if (item.itemType === "herrajes") {
        // Para herrajes: validar que haya al menos un herraje seleccionado y que el total sea mayor a 0
        if (!item.hardwareSelections || item.hardwareSelections.length === 0) {
          toast.error(`Item ${i + 1}: Selecciona al menos un herraje`);
          return;
        }
        if (item.hardwareSelections.reduce((sum, h) => sum + (h.subtotal || 0), 0) <= 0) {
          toast.error(`Item ${i + 1}: los herrajes elegidos no tienen precio; ponles precio o quítalos`);
          return;
        }
      } else if (item.itemType === "baño") {
        if (!item.bathroomConfig || !(item.bathroomConfig.subtotal > 0)) {
          toast.error(`Item ${i + 1}: Configura el mueble de baño (el total debe ser mayor a 0)`);
          return;
        }
      } else if (item.itemType === "closet") {
        // Para closets: validar que tenga configuración
        if (!item.closetConfig || !item.closetConfig.width || !item.closetConfig.height) {
          toast.error(`Item ${i + 1}: Configura las medidas del closet`);
          return;
        }
        if (item.closetConfig.subtotal <= 0) {
          toast.error(`Item ${i + 1}: El subtotal del closet debe ser mayor a 0`);
          return;
        }
      } else if (item.itemType === "puerta") {
        // Para puertas: validar que tenga al menos una puerta configurada
        if (!item.doorConfig || !item.doorConfig.doors || item.doorConfig.doors.length === 0) {
          toast.error(`Item ${i + 1}: Agrega al menos una puerta`);
          return;
        }
        // Validar cada puerta individual
        for (let j = 0; j < item.doorConfig.doors.length; j++) {
          const door = item.doorConfig.doors[j];
          if (!door.width || door.width < 50 || door.width > 110) {
            toast.error(`Item ${i + 1}, Puerta ${j + 1}: El ancho debe estar entre 50cm y 110cm`);
            return;
          }
        }
        if (item.doorConfig.subtotal <= 0) {
          toast.error(`Item ${i + 1}: El subtotal de las puertas debe ser mayor a 0`);
          return;
        }
      } else if (item.itemType === "centro_tv") {
        // Para centro de TV: validar que tenga configuración
        if (!item.tvCenterConfig || !item.tvCenterConfig.width) {
          toast.error(`Item ${i + 1}: Configura el centro de TV`);
          return;
        }
        if (item.tvCenterConfig.subtotal <= 0) {
          toast.error(`Item ${i + 1}: El subtotal del centro de TV debe ser mayor a 0`);
          return;
        }
      } else if (item.itemType === "mesones") {
        // Para mesones: validar que tenga configuración
        if (!item.countertopConfig || !item.countertopConfig.mesones || item.countertopConfig.mesones.length === 0) {
          toast.error(`Item ${i + 1}: Configura el mesón`);
          return;
        }
        if (item.countertopConfig.total <= 0) {
          toast.error(`Item ${i + 1}: El total del mesón debe ser mayor a 0`);
          return;
        }
      } else if (item.itemType === "mueble_cocina") {
        // Backward compat: cotizaciones antiguas sin muebleCocinaConfig en DB → permitir si hay precio
        if ((!item.muebleCocinaConfig || item.muebleCocinaConfig.total <= 0) && item.totalPrice <= 0) {
          toast.error(`Item ${i + 1}: Configura el mueble de cocina`);
          return;
        }
      } else if (item.itemType === "acabados_especiales") {
        const config = item.acabadosConfig;
        const hasDoors = config?.aluminumGlassDoors && config.aluminumGlassDoors.length > 0;
        const hasLed = config?.ledLighting?.enabled && config.ledLighting.meters > 0;
        // Backward compat: cotizaciones antiguas sin config en DB → permitir si hay precio
        if (!hasDoors && !hasLed && item.totalPrice <= 0) {
          toast.error(`Item ${i + 1}: Agrega al menos una puerta de aluminio o metros de LED`);
          return;
        }
        if (item.totalPrice <= 0) {
          toast.error(`Item ${i + 1}: El total de acabados especiales debe ser mayor a 0`);
          return;
        }
      } else {
        // Para otros tipos: validar description y quantity
        if (!item.description) {
          toast.error(`Item ${i + 1}: Ingresa la descripción`);
          return;
        }
        if (!item.quantity || (parseFloat(String(item.quantity).replace(",", ".").match(/\d+(\.\d+)?/)?.[0] || "0") || 0) <= 0) {
          toast.error(`Item ${i + 1}: Ingresa la cantidad`);
          return;
        }
        if (!(item.totalPrice > 0)) {
          toast.error(`Item ${i + 1}: el total debe ser mayor a 0`);
          return;
        }
      }
    }

    // Recalcular totales de items de cocina antes de enviar
    // Usar solo items válidos (con itemType)
    const itemsWithUpdatedPrices = validItems.map((item, index) => {
      if (item.itemType === "cocina" && item.kitchenConfig) {
        // Asegurar que campos requeridos tengan valores para items de cocina
        const description = item.description || "Cocina integral";
        const quantity = item.quantity || "1";
        // Recalcular el total basado en la configuración actual
        const config = item.kitchenConfig;
        syncPlanPaint(config);
        let total = 0;

        // Calcular metraje resultante después de descontar muebles especiales
        // Solo aplica para cocinas completas (no para frente_pll, solo_superiores, solo_inferiores)
        let deductions = 0;
        const isSpecialShape = ['frente_pll', 'solo_superiores', 'solo_inferiores', 'puertas_tapas', 'solo_acabados'].includes(config.shape);
        
        if (!isSpecialShape) {
          if (config.specialModules?.nichoNevecon) deductions += 1.0; // 100cm
          if (config.specialModules?.nichoNevera) deductions += 0.75; // 75cm
          if (config.specialModules?.alacenaEntrepanos) deductions += 0.5; // 50cm
          if (config.specialModules?.alacenaHerraje) deductions += 0.5; // 50cm
          if (config.specialModules?.torreHornos) deductions += 0.7; // 70cm
        }

        const resultingMeters = Math.max(0, config.totalMeters - deductions);
        
        // Muebles lineales según la forma (precios dinámicos)
        if (config.shape === 'frente_pll') {
          // Frente PLL
          total += config.totalMeters * getPrice('COCINA_ML_FRENTE_PLL');
          // Módulo superior opcional
          if (config.includeUpperModule && config.upperModuleMeters) {
            total += config.upperModuleMeters * getPrice('MUEBLE_SUPERIOR_ML');
          }
        } else if (config.shape === 'solo_superiores') {
          // Solo muebles superiores
          total += config.totalMeters * mlSuelto(config);
        } else if (config.shape === 'solo_inferiores') {
          // Solo muebles inferiores
          total += config.totalMeters * mlSuelto(config);
        } else if (config.shape === 'puertas_tapas') {
          // Puertas y Tapas (solo cambio) - precios dinámicos
          const dc = (config.doorsAndCovers || {}) as any;
          total += (dc.upperDoors70 || 0) * getPrice('PUERTA_SUP_70');
          total += (dc.upperDoors90 || 0) * getPrice('PUERTA_SUP_90');
          total += (dc.upperDoors100 || 0) * getPrice('PUERTA_SUP_100');
          total += (dc.lowerDoors || 0) * getPrice('PUERTA_INF');
          total += (dc.pantryDoors || 0) * getPrice('PUERTA_ALACENA');
          total += (dc.drawerCovers || 0) * getPrice('TAPA_CAJON');
          total += (dc.smallCovers || 0) * getPrice('TAPA_PEQUENA');
        } else {
          // Cocinas completas: inferior y superior al mismo precio/ml según tipo.
          // Fallback soporta valores nuevos (estandar/premium/deluxe) y legacy (L/U/lineal).
          const mlPriceCode2 = config.mlPriceCode || (
            (config.shape === 'premium' || config.shape === 'U')      ? 'COCINA_ML_PREMIUM' :
            (config.shape === 'deluxe'  || config.shape === 'lineal') ? 'COCINA_ML_DELUXE'  :
                                                                        'COCINA_ML_ESTANDAR'
          );
          const mlPrice2 = getPrice(mlPriceCode2);
          if (config.independentMeters && (config.lowerMeters !== undefined || config.upperMeters !== undefined)) {
            const lowerR2 = Math.max(0, (config.lowerMeters || 0) - deductions);
            const upperR2 = Math.max(0, (config.upperMeters || 0) - ((config as any).upperPlena ? deductions : 0));
            if (config.includeLower !== false) total += lowerR2 * mlPrice2;
            if (config.includeUpper !== false) total += upperR2 * mlPrice2;
          } else {
            if (config.includeLower !== false) total += resultingMeters * mlPrice2; // mueble inferior
            if (config.includeUpper !== false) total += resultingMeters * mlPrice2; // mueble superior
          }
        }

        // Muebles especiales (para cocinas completas y puertas_tapas) - precios dinámicos
        if (!isSpecialShape || config.shape === 'puertas_tapas') {
          if (config.specialModules?.nichoNevecon) total += getPrice('NICHO_NEVECON');
          if (config.specialModules?.nichoNevera) total += getPrice('NICHO_NEVERA');
          if (config.specialModules?.alacenaEntrepanos) total += getPrice('ALACENA_ENTREPANOS');
          if (config.specialModules?.alacenaHerraje) total += getPrice('ALACENA_HERRAJE');
          if (config.specialModules?.torreHornos) total += getPrice('TORRE_HORNOS');
        }

        // Mesón principal (usa metraje resultante automáticamente) - precios dinámicos
        // No aplica para solo_superiores ni puertas_tapas
        if (config.shape !== 'solo_superiores' && config.shape !== 'puertas_tapas' && config.countertop.type) {
          const metersForCountertop = Math.max(0, (isSpecialShape ? config.totalMeters
      : (config.independentMeters && config.lowerMeters !== undefined)
        ? Math.max(0, (config.lowerMeters || 0) - deductions)
        : resultingMeters) - (isSpecialShape ? 0 : Math.max(0, Number((config as any).cornerDiscountMeters) || 0))); // descuento de esquinas L/U: solo el mesón (la madera se cobra plena)
          total += piedraMesonPrincipal(config.countertop, metersForCountertop, mesonMetrosPorParedDe(config));
        }

        // Isla (para cocinas completas y puertas_tapas) - precios dinámicos
        if ((!isSpecialShape || config.shape === 'puertas_tapas') && config.island.enabled && config.island.meters > 0) {
          // Muebles de isla: la isla siempre lleva cajoneras (más trabajo e insumos), por eso la madera va a un precio propio (Motor: PIEZA_ISLA_MADERA_ML) y no al de la categoría
          total += config.island.meters * getPrice('PIEZA_ISLA_MADERA_ML');
          
          // LED de isla
          if (config.island.incluyeLedIsla && config.island.ledMLIsla && config.island.ledMLIsla > 0) {
            total += config.island.ledMLIsla * getPrice('LED_ML');
          }

          // Piedra de la isla (misma función que calculateKitchenTotal)
          total += piedraIsla(config.island);
        }

        // Barra (para cocinas completas y puertas_tapas) - precios dinámicos
        if ((!isSpecialShape || config.shape === 'puertas_tapas') && config.bar.enabled && config.bar.meters > 0) {
          // Muebles de barra
          total += config.bar.meters * getPrice('BARRA_ML');
          
          // Hierros de la barra y piedra angosta (misma función que calculateKitchenTotal)
          total += hierrosBarra(config.bar);
          total += piedraBarra(config.bar);
        }

        // Luz LED (no aplica para solo_inferiores ni puertas_tapas) - precio dinámico
        if (config.shape !== 'solo_inferiores' && config.shape !== 'puertas_tapas' && config.ledLighting > 0) {
          total += config.ledLighting * getPrice('LED_ML');
        }

        // Pintado Puertas Alto Brillo - precios dinámicos
        if (config.paintedDoors?.enabled) {
          const pdq: any = planPaintedQtys(config);
          total += (pdq.upperQty || 0) * getPrice('PINTADO_SUP');
          total += (pdq.lowerQty || 0) * getPrice('PINTADO_INF');
          total += (pdq.pantryQty || 0) * getPrice('PINTADO_ALACENA');
          total += (pdq.drawerQty || 0) * getPrice('PINTADO_CAJON');
          total += (pdq.spiceQty || 0) * getPrice('PINTADO_ESPECIERO');
          total += (pdq.golaQty || 0) * getPrice('PINTADO_GOLA');
          total += (pdq.lateralQty || 0) * getPrice('PINTADO_LATERAL');
          for (const e of EXTRA_PAINT) total += ((pdq.extra && pdq.extra[e.key]) || 0) * getPrice(e.code);
        }

        // Acabados Especiales - Puertas Aluminio + Vidrio y LED Alacenas (misma lógica que calculateKitchenTotal)
        if (config.specialFinishes?.enabled) {
          if (config.specialFinishes.aluminumGlassDoors && config.specialFinishes.aluminumGlassDoors.length > 0) {
            config.specialFinishes.aluminumGlassDoors.forEach(door => {
              const sqm = door.height * door.width;
              // Bisagras adicionales: >0.8m = 1 par, >1.4m = 2 pares
              const extraHinges = door.height > 1.4 ? 2 : (door.height > 0.8 ? 1 : 0);
              total += sqm * ((door as any).qty || 1) * getPrice('ACABADO_ALUMINIO_VIDRIO_M2');
              total += extraHinges * ((door as any).qty || 1) * getPrice('ACABADO_BISAGRA_PAR');
            });
          }
          if (config.specialFinishes.ledLighting?.enabled && config.specialFinishes.ledLighting.meters > 0) {
            total += config.specialFinishes.ledLighting.meters * getPrice('LED_ML');
          }
        }

        // Desmonte de cocina existente - OPCIONAL (misma lógica que calculateKitchenTotal)
        if ((config as any).dismantle) {
          total += getPrice('DESMONTE_COCINA');
        }

        // Transporte e imprevistos - OPCIONAL (se maneja con checkbox)
        // Solo incluir si el checkbox está marcado
        if (item.includesFixedCosts) {
          total += (item.fixedCostsAmount ?? 600000);
        }

        return { ...item, description, quantity, totalPrice: total, includesFixedCosts: item.includesFixedCosts };
      }
      // Para centro de TV: generar descripción automática
      if (item.itemType === "centro_tv" && item.tvCenterConfig) {
        const config = item.tvCenterConfig;
        const parts: string[] = [`Centro de TV ${config.width}m`];
        if (config.hasHighGloss) parts.push("alto brillo");
        if (config.hasLedLights) parts.push(config.ledMeters ? `luces LED (${config.ledMeters} ml)` : "luces LED");
        if (config.equipmentSpaces > 0) parts.push(`${config.equipmentSpaces} espacios equipos`);
        parts.push(`${config.floatingShelves} repisas`);
        const description = parts.join(", ");
        return {
          ...item,
          description,
          quantity: "1",
          totalPrice: config.subtotal,
        };
      }
      // Para mesones: generar descripción automática basada en múltiples mesones
      if (item.itemType === "mesones" && item.countertopConfig && item.countertopConfig.mesones) {
        const config = item.countertopConfig;
        const getTipoTexto = (tipo: string) => tipo === "meson" ? "Mesón" : tipo === "isla" ? "Isla" : "Barra";
        const getMaterialTexto = (material: string) => PIEDRA_NOMBRE[normalizarPiedra(material)];
        
        const descriptions = config.mesones.map((meson, idx) => {
          const parts: string[] = [`${getTipoTexto(meson.tipo)} en ${getMaterialTexto(meson.material)} ${meson.metrosLineales}ML x ${meson.fondo}cm`];
          if (meson.tipo === "isla") { const nl = typeof meson.cantLaterales === "number" ? meson.cantLaterales : (meson.incluyeLaterales ? 2 : 0); if (nl > 0) parts.push(nl === 1 ? "con 1 lateral" : "con 2 laterales"); }
          if (meson.esImportado) parts.push("importado");
          if (meson.tipo === "barra" && (meson.reglaV2 ? meson.incluyeHerraje : meson.alturaLateral > 0)) parts.push(`lateral ${meson.alturaLateral || 90}cm`);
          if (meson.incluyeSalpicaderoAlto) parts.push("salpicadero alto");
          return parts.join(", ");
        });
        
        const description = descriptions.join(" + ");
        return {
          ...item,
          description,
          quantity: config.mesones.length.toString(),
          totalPrice: config.total,
        };
      }
      // Para mueble_cocina (Piezas de Cocina): generar descripción automática
      if (item.itemType === "mueble_cocina" && item.muebleCocinaConfig) {
        const cfg = item.muebleCocinaConfig;
        const LABELS: Record<string, string> = {
          isla: "Isla", barra: "Barra", mueble_alto: "Muebles Altos", mueble_bajo: "Muebles Bajos",
          nicho_nevecon: "Nicho Nevecón (100cm)", nicho_nevera: "Nicho Nevera (75cm)",
          alacena_entrepanos: "Alacena Entrepaños (50cm)", alacena_herraje: "Alacena Herraje (50cm)",
          torre_hornos: "Torre de Hornos (70cm)",
          frente_pollo: "Frente de mesón", frente_cocina: "Frente de cocina (puertas y tapas)",
        };
        const labelMat: Record<string, string> = { granito: "Granito", cuarzo: "Cuarzo", sinterizado: "Sinterizado" };
        const piezasFijas = ["nicho_nevecon","nicho_nevera","alacena_entrepanos","alacena_herraje","torre_hornos"];
        const parts: string[] = [LABELS[cfg.tipoPieza] || cfg.tipoPieza];
        if (!piezasFijas.includes(cfg.tipoPieza)) {
          if (cfg.tipoPieza === "frente_pollo") parts.push(`${cfg.frentePolloML || 0} ml`);
          else if (cfg.tipoPieza !== "barra" && cfg.tipoPieza !== "frente_cocina" && cfg.madreraML > 0) parts.push(`${cfg.madreraML}ml madera`);
          if (cfg.incluyeMeson || cfg.tipoPieza === "barra") parts.push(`mesón ${labelMat[cfg.mesonMaterial]} ${cfg.mesonML}ml`);
          if (cfg.tipoPieza === "mueble_alto" && cfg.incluyeLed) parts.push("con LED");
          { const lv = cfg.lavaplatosTipo === undefined ? (cfg.incluyeLavaplatos ? "lavaplatos" : null) : textoLavaplatos(cfg); if (lv) parts.push(lv.toLowerCase()); }
          if (cfg.tipoPieza === "barra") { if (cfg.incluyePedestal) parts.push("pedestal"); if (cfg.incluyeHerraje) parts.push("herraje"); }
          if (cfg.incluyePintado && cfg.subtotalPintado > 0) parts.push("pintado alto brillo");
          // Módulos descriptivos
          const mods = cfg.modulosDescriptivos || {};
          const modActivos = Object.entries(mods).filter(([,v]) => v).map(([k]) => {
            const MAP: Record<string,string> = {
              esquineroSuperior:"esquinero sup", moduloExtractor:"extractor", moduloMicroondas:"microondas",
              especiero:"especiero", botellero:"botellero", moduloRepisa:"repisa", moduloAlmacSup:"almac. sup",
              esquinero1x1:"esquinero 1×1", cajoneroTriple:"cajonero triple", cajoneroDoble:"cajonero doble",
              basurero:"basurero", moduloEstufaHorno:"estufa/horno", moduloAlmacInf:"almac. inf",
            };
            return MAP[k] || k;
          });
          if (modActivos.length) parts.push(modActivos.join(", "));
        }
        if (cfg.notas) parts.push(cfg.notas);
        // Guardamos muebleCocinaConfig dentro de kitchenConfig (campo JSON existente en DB)
        return { ...item, description: parts.join(" · "), quantity: "1", totalPrice: cfg.total, kitchenConfig: cfg };
      }
      // Para herrajes: generar descripción automática y cantidad basada en selecciones
      if (item.itemType === "herrajes" && item.hardwareSelections && item.hardwareSelections.length > 0) {
        const description = item.hardwareSelections.map(s => `${s.name} x${s.quantity}`).join(", ");
        const totalQuantity = item.hardwareSelections.reduce((sum, s) => sum + s.quantity, 0);
        let totalPrice = item.hardwareSelections.reduce((sum, s) => sum + s.subtotal, 0);
        // Incluir transporte si está marcado (usar el monto editable)
        if (item.includesFixedCosts) {
          totalPrice += (item.fixedCostsAmount || 600000);
        }
        return { 
          ...item, 
          description, 
          quantity: totalQuantity.toString(),
          totalPrice,
          includesFixedCosts: item.includesFixedCosts,
          fixedCostsAmount: item.fixedCostsAmount
        };
      }
      // Para acabados especiales: generar descripción automática
      if (item.itemType === "acabados_especiales" && item.acabadosConfig) {
        const parts: string[] = [];
        const config = item.acabadosConfig;
        
        // Puertas de aluminio
        if (config.aluminumGlassDoors && config.aluminumGlassDoors.length > 0) {
          const totalSqm = config.aluminumGlassDoors.reduce((sum, d) => sum + (d.height * d.width * (d.qty || 1)), 0);
          const totalDoors = config.aluminumGlassDoors.reduce((sum, d) => sum + (d.qty || 1), 0);
          parts.push(`Puertas aluminio+vidrio: ${totalDoors} puerta(s) (${r2(totalSqm)} m²)`);
        }
        
        // LED
        if (config.ledLighting?.enabled && config.ledLighting.meters > 0) {
          parts.push(`LED alacenas: ${config.ledLighting.meters.toFixed(2)} ml`);
        }
        
        const description = parts.length > 0 ? parts.join(" + ") : "Acabados especiales";
        return {
          ...item,
          description,
          kitchenConfig: config as any, // se guarda la config para que el PDF detalle cada puerta y para poder reabrir la cotización
          quantity: "1",
          // Igual que la cocina: el total se recalcula al guardar con los precios vigentes del Motor
          totalPrice: ((config.aluminumGlassDoors?.length || 0) > 0 || (config.ledLighting?.enabled && config.ledLighting.meters > 0))
            ? calculateAcabadosTotal(item)
            : item.totalPrice,
          includesFixedCosts: item.includesFixedCosts,
          fixedCostsAmount: item.fixedCostsAmount
        };
      }
      return item;
    });

    // Generar descripciones automáticas para cocina, closet, puerta, tv si están vacías
    const itemsWithDescriptions = itemsWithUpdatedPrices.map((item) => {
      if (item.itemType === "cocina" && item.kitchenConfig) {
        const desc = item.description?.trim() || buildKitchenDescription(item.kitchenConfig);
        return { ...item, description: desc, quantity: item.quantity || "1" };
      }
      if (item.itemType === "closet" && item.closetConfig) {
        const desc = item.description?.trim() || buildClosetDescription(item.closetConfig);
        const qty = parseInt(item.quantity || "1") || 1;
        const transport = item.includesFixedCosts ? (item.fixedCostsAmount ?? 600000) : 0;
        const correctedTotal = item.closetConfig.subtotal * qty + transport;
        return { ...item, description: desc, quantity: String(qty), totalPrice: correctedTotal };
      }
      if (item.itemType === "puerta" && item.doorConfig) {
        const desc = item.description?.trim() || buildDoorDescription(item.doorConfig);
        return { ...item, description: desc, quantity: item.quantity || String(item.doorConfig.doors?.length || 1) };
      }
      if (item.itemType === "centro_tv" && item.tvCenterConfig) {
        const desc = item.description?.trim() || buildTVDescription(item.tvCenterConfig);
        return { ...item, description: desc, quantity: item.quantity || "1" };
      }
      return item;
    });

    // Distribución de la cocina en 3D: fotos del plano para el PDF (última hoja) y para el diseñador. Si algo falla, la cotización se guarda igual.
    const hashPlano = (c: any) => { const t = JSON.stringify([c?.modulePlan?.tramos, c?.layout, c?.island?.meters, c?.bar?.meters, c?.modulePlan?.specialTramo, c?.specialModules, c?.espacioAltoM, c?.espacioSeparacionM]); let h = 5381; for (let i = 0; i < t.length; i++) h = ((h << 5) + h + t.charCodeAt(i)) | 0; return String(h); };
    // Closets: el mismo dibujo 3D de la distribución (closetConfig.modulePlan), venga el closet del levantamiento o de la cotización directa
    const hashCloset = (c: any) => { const t = JSON.stringify([c?.modulePlan, c?.doorType, !!c?.accessories?.espejo]); let h = 5381; for (let k = 0; k < t.length; k++) h = ((h << 5) + h + t.charCodeAt(k)) | 0; return String(h); };
    for (let i = 0; i < itemsWithDescriptions.length; i++) {
      const it: any = itemsWithDescriptions[i];
      if (it.itemType !== "closet" || !it.closetConfig?.modulePlan || it.closetConfig.modulePlan.enabled === false) continue;
      const plan = it.closetConfig.modulePlan;
      const tieneModulos = (plan.paredes || []).some((p: any) => (p.modulos?.length || 0) > 0) || (plan.esquinas || []).some((e: any) => e.resolucion === "esquinero");
      if (!tieneModulos) continue;
      const h = hashCloset(it.closetConfig);
      if (it.closetConfig.plano3d?.hash === h && it.closetConfig.plano3d?.urls?.length) continue;   // no cambió: se reutilizan las fotos
      try {
        const fotos = capturasPlano.current[(items[i] as any)?._id]?.current?.() || [];
        if (fotos.length) {
          const { urls } = await uploadPlano3d.mutateAsync({ images: fotos });
          it.closetConfig = { ...it.closetConfig, plano3d: { urls, hash: h, at: new Date().toISOString() } };
        }
      } catch (err) {
        console.warn("[closet 3D → fotos]", err);
        toast.warning("No se pudo guardar el dibujo 3D del closet; la cotización se guarda igual");
      }
    }
    for (let i = 0; i < itemsWithDescriptions.length; i++) {
      const it: any = itemsWithDescriptions[i];
      if (it.itemType !== "cocina" || !it.kitchenConfig?.modulePlan?.enabled) continue;
      const tieneModulos = (it.kitchenConfig.modulePlan.tramos || []).some((t: any) => (t.upper?.length || 0) + (t.lower?.length || 0) > 0);
      if (!tieneModulos) continue;
      const h = hashPlano(it.kitchenConfig);
      if (it.kitchenConfig.plano3d?.hash === h && it.kitchenConfig.plano3d?.urls?.length) continue;   // no cambió: se reutilizan las fotos
      try {
        const fotos = capturasPlano.current[(items[i] as any)?._id]?.current?.() || [];
        if (fotos.length) {
          const { urls } = await uploadPlano3d.mutateAsync({ images: fotos });
          it.kitchenConfig = { ...it.kitchenConfig, plano3d: { urls, hash: h, at: new Date().toISOString() } };
        }
      } catch (err) {
        console.warn("[plano 3D → fotos]", err);
        toast.warning("No se pudo guardar el dibujo 3D de la cocina; la cotización se guarda igual");
      }
    }

    // Texto completo de condiciones para las notas del PDF
    const notesWithTerms = `${generalNotes}\n\nCondiciones de pago: ${paymentTerms}\nTiempo de entrega: ${deliveryTime}`;

    if (editingQuotation) {
      // Actualizar cotización existente
      updateQuotation.mutate({
        id: editingQuotation,
        clientId: selectedClient,
        vendorName,
        productType: (() => { const validTypes = ["cocina","closet","puerta","centro_tv","herrajes","mesones","mueble_cocina","acabados_especiales","otro"] as const; const pt = workType || items[0]?.itemType || "otro"; return (validTypes.includes(pt as any) ? pt : "otro") as typeof validTypes[number]; })(),
        discountPercent,
        includeIva,
        generalNotes: notesWithTerms,
        items: itemsWithDescriptions,
      });
    } else {
      // Crear nueva cotización
      createQuotation.mutate({
        clientId: selectedClient,
        vendorName,
        productType: (() => { const validTypes = ["cocina","closet","puerta","centro_tv","herrajes","mesones","mueble_cocina","acabados_especiales","otro"] as const; const pt = workType || items[0]?.itemType || "otro"; return (validTypes.includes(pt as any) ? pt : "otro") as typeof validTypes[number]; })(),
        discountPercent,
        includeIva,
        generalNotes: notesWithTerms,
        items: itemsWithDescriptions,
        technicalVisitId: fromVisitId ?? undefined,
      });
    }
  };



  const getStatusBadge = (status: string) => {
    const badges = {
      draft: <span className="px-2 py-1 bg-white/[0.10] text-foreground rounded text-xs">Borrador</span>,
      sent: <span className="px-2 py-1 bg-blue-500/20 text-blue-300 rounded text-xs">Enviada</span>,
      approved: <span className="px-2 py-1 bg-green-500/20 text-green-300 rounded text-xs">Aprobada</span>,
      rejected: <span className="px-2 py-1 bg-red-200 text-red-300 rounded text-xs">Rechazada</span>,
    };
    return badges[status as keyof typeof badges] || status;
  };

  return (
    <div className="container mx-auto py-6 pb-20 md:pb-6">
      <PageHeader
        title="Cotizaciones"
        subtitle="Gestiona y controla las cotizaciones de proyectos"
        icon={<FileText className="h-5 w-5" />}
        showBack={true}
        actions={
          <div className="flex gap-2 flex-wrap">
            <ReportExportButtons
              filename={`Cotizaciones_INNOVAR_${new Date().toISOString().slice(0, 10)}`}
              emptyMessage="No hay cotizaciones con los filtros actuales"
              load={async () => {
                const status = filterStatus && filterStatus !== 'all' ? filterStatus : undefined;
                const rows = await utils.quotations.exportList.fetch({ status, dateFrom: filterDateFrom || undefined, dateTo: filterDateTo || undefined });
                if (!rows.length) return null;
                const statusText: Record<string, string> = { draft: 'Borradores', sent: 'Enviadas', approved: 'Aprobadas', rejected: 'Rechazadas' };
                const parts = [status ? statusText[status] || status : '', filterDateFrom ? `desde ${filterDateFrom}` : '', filterDateTo ? `hasta ${filterDateTo}` : ''].filter(Boolean);
                return buildQuotationsListReport(rows, parts.join(' · '));
              }}
            />
            <div className="hidden sm:block">
              <CreateQuickClientDialog
                onClientCreated={() => utils.clients.list.invalidate()}
                trigger={
                  <Button variant="outline" size="sm" className="gap-2">
                    <UserPlus className="h-4 w-4" />
                    Crear Cliente
                  </Button>
                }
              />
            </div>
            <Button
              onClick={() => setShowCreateDialog(true)}
              style={{ background: "var(--brand-gradient)" }}
              className="text-white font-medium shadow-sm hover:opacity-90"
            >
              <Plus className="h-4 w-4 mr-1.5" />
              Nueva Cotización
            </Button>
          </div>
        }
      />

      {/* Filtros */}
      <div className="mb-4">
        {/* Barra de búsqueda rápida + toggle filtros */}
        <div className="flex gap-2 mb-2">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-white/40" />
            <Input
              placeholder="Buscar cliente..."
              value={filterClient}
              onChange={(e) => { setFilterClient(e.target.value); setQuotationPage(1); }}
              className="pl-9 h-9"
            />
            {filterClient && (
              <button onClick={() => setFilterClient("")} className="absolute right-2 top-1/2 -translate-y-1/2 text-white/40 hover:text-white/60">
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <Button
            variant={showFilters ? "default" : "outline"}
            size="sm"
            className={`gap-1.5 h-9 shrink-0 ${showFilters ? "bg-primary hover:bg-[#0D9B8F] text-white" : ""}`}
            onClick={() => setShowFilters(s => !s)}
          >
            <SlidersHorizontal className="h-4 w-4" />
            Filtros
            {hasActiveFilters && !showFilters && (
              <span className="ml-1 bg-primary text-white rounded-full w-4 h-4 text-[10px] flex items-center justify-center">
                {[filterStatus !== "all", !!filterDateFrom, !!filterDateTo, !!filterAmountMin, !!filterAmountMax, filterHasProject !== "all"].filter(Boolean).length}
              </span>
            )}
          </Button>
          {hasActiveFilters && (
            <Button variant="ghost" size="sm" className="h-9 text-white/45 gap-1" onClick={clearFilters}>
              <X className="h-3.5 w-3.5" />
              Limpiar
            </Button>
          )}
        </div>

        {/* Panel de filtros avanzados */}
        {showFilters && (
          <Card className="border-primary/20">
            <CardContent className="pt-4 pb-4">
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
                {/* Estado */}
                <div>
                  <Label className="text-xs font-medium mb-1.5 block text-white/60">Estado</Label>
                  <Select value={filterStatus} onValueChange={(v) => { setFilterStatus(v); setQuotationPage(1); }}>
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue placeholder="Todos" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Todos</SelectItem>
                      <SelectItem value="draft">Borrador</SelectItem>
                      <SelectItem value="sent">Enviada</SelectItem>
                      <SelectItem value="approved">Aprobada</SelectItem>
                      <SelectItem value="rejected">Rechazada</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {/* Fecha desde */}
                <div>
                  <Label className="text-xs font-medium mb-1.5 block text-white/60">Fecha desde</Label>
                  <Input
                    type="date"
                    value={filterDateFrom}
                    onChange={(e) => { setFilterDateFrom(e.target.value); setQuotationPage(1); }}
                    className="h-8 text-xs"
                  />
                </div>

                {/* Fecha hasta */}
                <div>
                  <Label className="text-xs font-medium mb-1.5 block text-white/60">Fecha hasta</Label>
                  <Input
                    type="date"
                    value={filterDateTo}
                    onChange={(e) => { setFilterDateTo(e.target.value); setQuotationPage(1); }}
                    className="h-8 text-xs"
                  />
                </div>

                {/* Monto mínimo */}
                <div>
                  <Label className="text-xs font-medium mb-1.5 block text-white/60">Monto mín.</Label>
                  <Input
                    type="number"
                    placeholder="0"
                    value={filterAmountMin}
                    onChange={(e) => { setFilterAmountMin(e.target.value); setQuotationPage(1); }}
                    className="h-8 text-xs"
                  />
                </div>

                {/* Monto máximo */}
                <div>
                  <Label className="text-xs font-medium mb-1.5 block text-white/60">Monto máx.</Label>
                  <Input
                    type="number"
                    placeholder="∞"
                    value={filterAmountMax}
                    onChange={(e) => { setFilterAmountMax(e.target.value); setQuotationPage(1); }}
                    className="h-8 text-xs"
                  />
                </div>

                {/* Tiene proyecto */}
                <div>
                  <Label className="text-xs font-medium mb-1.5 block text-white/60">Proyecto</Label>
                  <Select value={filterHasProject} onValueChange={(v) => { setFilterHasProject(v); setQuotationPage(1); }}>
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue placeholder="Todos" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Todos</SelectItem>
                      <SelectItem value="yes">Con proyecto</SelectItem>
                      <SelectItem value="no">Sin proyecto</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Chips de filtros activos + contador */}
        {hasActiveFilters && (
          <div className="flex items-center gap-2 mt-2 flex-wrap">
            <span className="text-xs text-white/45">{filteredQuotations.length} resultado{filteredQuotations.length !== 1 ? "s" : ""}</span>
            {filterStatus !== "all" && (
              <span className="flex items-center gap-1 text-xs bg-indigo-500/10 text-indigo-300 border border-indigo-100 rounded-full px-2 py-0.5">
                Estado: {filterStatus === "draft" ? "Borrador" : filterStatus === "sent" ? "Enviada" : filterStatus === "approved" ? "Aprobada" : "Rechazada"}
                <button onClick={() => setFilterStatus("all")}><X className="h-3 w-3" /></button>
              </span>
            )}
            {filterDateFrom && (
              <span className="flex items-center gap-1 text-xs bg-blue-500/10 text-blue-300 border border-blue-100 rounded-full px-2 py-0.5">
                Desde: {new Date(filterDateFrom + "T00:00:00").toLocaleDateString("es-CO")}
                <button onClick={() => setFilterDateFrom("")}><X className="h-3 w-3" /></button>
              </span>
            )}
            {filterDateTo && (
              <span className="flex items-center gap-1 text-xs bg-blue-500/10 text-blue-300 border border-blue-100 rounded-full px-2 py-0.5">
                Hasta: {new Date(filterDateTo + "T00:00:00").toLocaleDateString("es-CO")}
                <button onClick={() => setFilterDateTo("")}><X className="h-3 w-3" /></button>
              </span>
            )}
            {filterAmountMin && (
              <span className="flex items-center gap-1 text-xs bg-green-500/10 text-green-300 border border-green-100 rounded-full px-2 py-0.5">
                Min: ${Number(filterAmountMin).toLocaleString("es-CO")}
                <button onClick={() => setFilterAmountMin("")}><X className="h-3 w-3" /></button>
              </span>
            )}
            {filterAmountMax && (
              <span className="flex items-center gap-1 text-xs bg-green-500/10 text-green-300 border border-green-100 rounded-full px-2 py-0.5">
                Max: ${Number(filterAmountMax).toLocaleString("es-CO")}
                <button onClick={() => setFilterAmountMax("")}><X className="h-3 w-3" /></button>
              </span>
            )}
            {filterHasProject !== "all" && (
              <span className="flex items-center gap-1 text-xs bg-amber-500/10 text-amber-300 border border-amber-100 rounded-full px-2 py-0.5">
                {filterHasProject === "yes" ? "Con proyecto" : "Sin proyecto"}
                <button onClick={() => setFilterHasProject("all")}><X className="h-3 w-3" /></button>
              </span>
            )}
          </div>
        )}
      </div>

      {isLoading ? (
        <p>Cargando...</p>
      ) : filteredQuotations.length === 0 ? (
        <Card>
          <CardContent className="py-8 text-center text-muted-foreground">
            {hasActiveFilters ? "No hay cotizaciones que coincidan con los filtros" : "No hay cotizaciones creadas"}
          </CardContent>
        </Card>
      ) : (
        <div>
          {/* Pestañas de navegación */}
          <div className="flex gap-1 flex-wrap mb-6 bg-white/[0.04] p-1 rounded-xl w-fit">
            <button
              onClick={() => setActiveGroup('seguimiento')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-semibold transition-colors ${
                porEnviarSeguimiento > 0
                  ? "bg-amber-500/25 text-amber-100 border border-amber-400/70 animate-pulse ring-2 ring-amber-400/40"
                  : activeGroup === 'seguimiento' ? "bg-card text-foreground border border-white/[0.08] shadow-sm" : "text-muted-foreground hover:text-foreground hover:bg-white/[0.04]"
              }`}
              title={porEnviarSeguimiento > 0 ? "Hay mensajes de seguimiento por enviar" : "Seguimiento de cotizaciones"}
            >
              💬 Seguimiento
              <span className={`text-xs px-1.5 py-0.5 rounded-full ${porEnviarSeguimiento > 0 ? "bg-amber-400 text-black font-bold" : "bg-white/[0.06] text-white/40"}`}>{porEnviarSeguimiento}</span>
            </button>
            {([
              { key: 'activas',       label: 'Activas',        dot: 'bg-primary'  },
              { key: 'pendientes',    label: 'Pendientes',     dot: 'bg-blue-400'  },
              { key: 'completadas',   label: 'Completadas',    dot: 'bg-green-400' },
              { key: 'rechazadas',    label: 'Rechazadas',     dot: 'bg-red-400'   },
              { key: 'cerradas',      label: 'Cerradas',       dot: 'bg-purple-400'},
              { key: 'sin_respuesta', label: 'Sin respuesta',  dot: 'bg-gray-400'  },
            ] as const).map(({ key, label, dot }) => {
              const count = groupedQuotations[key].length;
              const isActive = activeGroup === key;
              return (
                <button
                  key={key}
                  onClick={() => setActiveGroup(key)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                    isActive
                      ? "bg-card text-foreground border border-white/[0.08] shadow-sm"
                      : "text-muted-foreground hover:text-foreground hover:bg-white/[0.04]"
                  }`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${dot}`} />
                  {label}
                  <span className={`text-xs px-1.5 py-0.5 rounded-full ${isActive ? "bg-white/10 text-white/70" : "bg-white/[0.06] text-white/30"}`}>
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Contenido de la pestaña activa */}
          {activeGroup === 'seguimiento' && (
            <SeguimientoCotizaciones destacarId={destacarSeguimiento} onAbrir={(_numero, cliente, tipo) => { setFilterClient(cliente); setQuotationPage(1); setActiveGroup(tipo === 'anticipo' ? 'activas' : 'pendientes'); }} />
          )}
          {activeGroup !== 'seguimiento' && <div className="grid gap-4">
            {groupedQuotations[activeGroup].length === 0 ? (
              <Card>
                <CardContent className="py-8 text-center text-muted-foreground">
                  No hay cotizaciones en este grupo
                </CardContent>
              </Card>
            ) : (
              groupedQuotations[activeGroup].map((group: any) => (
                <QuotationGroupCard
                  key={group.baseQuotationId}
                  group={group}
                  client={group.client}
                  onEdit={(quotation) => handleEdit(quotation.id)}
                  onViewPDF={(quotation) => handlePreviewClick(quotation.id, `${group.quotationNumber} - ${group.client?.name || 'Cliente'}`)}
                  onSend={(quotation) => handleEmailClick(quotation.id, group.client?.email || "", group.quotationNumber, group.client?.name || "Cliente")}
                  onCreateVersion={async (quotation) => {
                    if ((await confirmAction(`¿Crear nueva versión de la cotización ${group.quotationNumber}?`))) {
                      createVersion.mutate({ quotationId: quotation.id });
                    }
                  }}
                  onCreateProject={(quotation) => {
                    setPendingQuotationForProject(quotation);
                    setInitialPaymentModalOpen(true);
                  }}
                  onEditPDF={(quotation) => handleOpenPdfEditor(quotation.id)}
                  onToggleLock={(quotation) => {
                    toggleLock.mutate({ id: quotation.id });
                  }}
                  onDelete={async (quotation) => {
                    if ((await confirmAction(`¿Eliminar la cotización ${group.quotationNumber}?\n\nEsta acción no se puede deshacer.`))) {
                      deleteQuotation.mutate({ id: quotation.id });
                    }
                  }}
                />
              ))
            )}
          </div>}
        </div>
      )}


      {/* WhatsApp: se abre via toast action */}

      {/* Dialog para crear cotización */}
      <Dialog open={showCreateDialog} onOpenChange={setShowCreateDialog}>
        <DialogContent className="w-[95vw] sm:w-[90vw] md:max-w-3xl lg:max-w-4xl max-h-[95vh] sm:max-h-[90vh] overflow-y-auto p-0"
          // la pantalla completa del 3D vive fuera de la ventana (portal): tocarla no debe cerrar la cotización
          onPointerDownOutside={(e) => { if ((e.target as HTMLElement | null)?.closest?.("[data-pantalla-completa]")) e.preventDefault(); }}
          onInteractOutside={(e) => { if ((e.target as HTMLElement | null)?.closest?.("[data-pantalla-completa]")) e.preventDefault(); }}>
          {/* Header con gradiente */}
          <div className="bg-gradient-to-r from-[oklch(0.72_0.14_180)] to-[oklch(0.60_0.14_180)] p-4 sm:p-6 rounded-t-lg relative">
            <DialogHeader>
              <DialogTitle className="text-white text-lg sm:text-xl flex items-center gap-2 sm:gap-3 pr-8">
                <FileText className="h-5 w-5 sm:h-6 sm:w-6" />
                {editingQuotation ? "Editar Cotización" : "Nueva Cotización"}
              </DialogTitle>
              <p className="text-white/80 text-xs sm:text-sm mt-1">Complete los datos para generar la cotización</p>
            </DialogHeader>
          </div>

          <form onSubmit={handleSubmit} className="p-3 sm:p-4 md:p-6 space-y-4 sm:space-y-6">
            {/* Sección: Información General */}
            <div className="bg-[rgba(106,207,199,0.05)] rounded-lg sm:rounded-xl p-3 sm:p-4 md:p-5 border border-[rgba(106,207,199,0.12)] shadow-sm">
              <h3 className="text-sm sm:text-base font-semibold text-white/85 flex items-center gap-2 mb-3 sm:mb-4">
                <User className="h-4 w-4 sm:h-5 sm:w-5 text-[oklch(0.72_0.14_180)]" />
                Información General
              </h3>
              <div className="grid grid-cols-1 gap-3 sm:gap-4">
                <div className="space-y-2">
                  <Label className="text-sm font-medium text-white/60 flex items-center gap-2">
                    <Building2 className="h-4 w-4" />
                    Cliente
                  </Label>
                  <div className="flex gap-2">
                    <ClientCombobox clients={clients as any[]} value={selectedClient} onChange={setSelectedClient} />
                    <CreateQuickClientDialog
                      trigger={
                        <Button type="button" variant="outline" size="icon" title="Crear nuevo cliente" className="border-[oklch(0.72_0.14_180)] text-[oklch(0.72_0.14_180)] hover:bg-[oklch(0.72_0.14_180)] hover:text-white transition-colors">
                          <UserPlus className="h-4 w-4" />
                        </Button>
                      }
                      onClientCreated={(client) => {
                        utils.clients.list.invalidate();
                        setSelectedClient(client.id);
                      }}
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label className="text-sm font-medium text-white/60 flex items-center gap-2">
                    <User className="h-4 w-4" />
                    Vendedor
                  </Label>
                  <Select value={vendorName} onValueChange={setVendorName}>
                    <SelectTrigger className="bg-card border-[rgba(106,207,199,0.18)] hover:border-[oklch(0.72_0.14_180)] transition-colors">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Alvaro Ríos">
                        Alvaro Ríos
                      </SelectItem>
                      <SelectItem value="Martha Serna">Martha Serna</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>

            {/* Sección: Fechas */}
            <div className="bg-[rgba(106,207,199,0.05)] rounded-lg sm:rounded-xl p-3 sm:p-4 md:p-5 border border-[rgba(106,207,199,0.12)] shadow-sm">
              <h3 className="text-sm sm:text-base font-semibold text-white/85 flex items-center gap-2 mb-3 sm:mb-4">
                <Calendar className="h-4 w-4 sm:h-5 sm:w-5 text-blue-400" />
                Fechas de la Cotización
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 sm:gap-3 md:gap-4">
                <div className="bg-card rounded-lg p-3 sm:p-4 border border-[rgba(106,207,199,0.12)]">
                  <div className="flex items-center gap-2 mb-1 sm:mb-2">
                    <div className="w-6 h-6 sm:w-8 sm:h-8 rounded-full bg-[rgba(106,207,199,0.15)] flex items-center justify-center">
                      <Calendar className="h-3 w-3 sm:h-4 sm:w-4 text-blue-400" />
                    </div>
                    <Label className="text-[10px] sm:text-xs font-medium text-blue-400 uppercase tracking-wide">Creación</Label>
                  </div>
                  <p className="text-xs sm:text-sm font-semibold text-white/85">
                    {new Date().toLocaleDateString('es-CO', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}
                  </p>
                </div>
                <div className="bg-card rounded-lg p-3 sm:p-4 border border-[rgba(106,207,199,0.12)]">
                  <div className="flex items-center gap-2 mb-1 sm:mb-2">
                    <div className="w-6 h-6 sm:w-8 sm:h-8 rounded-full bg-[rgba(106,207,199,0.15)] flex items-center justify-center">
                      <Calendar className="h-3 w-3 sm:h-4 sm:w-4 text-amber-400" />
                    </div>
                    <Label className="text-[10px] sm:text-xs font-medium text-amber-400 uppercase tracking-wide">Validez</Label>
                  </div>
                  <p className="text-xs sm:text-sm font-semibold text-white/85">
                    {(() => {
                      const validUntil = fechaValidezCotizacion(new Date());
                      return validUntil.toLocaleDateString('es-CO', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
                    })()}
                  </p>
                  <span className="text-xs text-amber-400">15 días (máx. 15 dic.)</span>
                </div>
                <div className="bg-card rounded-lg p-3 sm:p-4 border border-[rgba(106,207,199,0.12)]">
                  <div className="flex items-center gap-2 mb-1 sm:mb-2">
                    <div className="w-6 h-6 sm:w-8 sm:h-8 rounded-full bg-[rgba(106,207,199,0.15)] flex items-center justify-center">
                      <Truck className="h-3 w-3 sm:h-4 sm:w-4 text-red-400" />
                    </div>
                    <Label className="text-[10px] sm:text-xs font-medium text-red-400 uppercase tracking-wide">Entrega Est.</Label>
                  </div>
                  <p className="text-xs sm:text-sm font-semibold text-white/85">
                    25 días hábiles
                  </p>
                  <span className="text-xs text-red-500">Desde la aprobación del render (sin sábados, domingos ni festivos)</span>
                </div>
              </div>
            </div>

            {/* Cartel rojo: precios que el Motor no tiene (se usa el respaldo) */}
            {(isPricingError || missingPrices.length > 0) && (
              <div className="rounded-lg border border-red-500/50 bg-red-500/10 p-3 text-xs sm:text-sm text-red-200">
                {isPricingError
                  ? "No se pudieron cargar los precios del Motor de Cotización: los totales usan valores de respaldo y pueden estar desactualizados. Recarga la página antes de enviar."
                  : <>Estos precios no están en el Motor de Cotización y se están usando valores de respaldo: <span className="font-mono">{missingPrices.join(", ")}</span>. Revísalos en «Motor de cotización».</>}
              </div>
            )}

            {/* Sección: Productos */}
            <div className="bg-[rgba(106,207,199,0.05)] rounded-lg sm:rounded-xl p-3 sm:p-4 md:p-5 border border-[rgba(106,207,199,0.12)] shadow-sm">
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 sm:gap-0 mb-3 sm:mb-4">
                <h3 className="text-sm sm:text-base font-semibold text-white/85 flex items-center gap-2">
                  <Package className="h-4 w-4 sm:h-5 sm:w-5 text-green-400" />
                  Productos a Cotizar
                </h3>
                <Button 
                  type="button" 
                  size="sm" 
                  onClick={addItem}
                  className="bg-green-600 hover:bg-green-700 text-white shadow-sm text-xs sm:text-sm w-full sm:w-auto"
                >
                  <Plus className="h-3 w-3 sm:h-4 sm:w-4 mr-1" />
                  Agregar Producto
                </Button>
              </div>

              <div className="space-y-3 sm:space-y-4">
                {items.map((item, index) => (
                  // Bug B fix: usar _id estable en lugar de index — evita que React reutilice
                  // nodos DOM incorrectos al eliminar items (causa del "selecciona 1 marca 2")
                  <div key={item._id || `fallback_${item.itemNumber}`} className="bg-card rounded-lg sm:rounded-xl border border-[rgba(106,207,199,0.12)] shadow-sm overflow-hidden">
                    {/* Header del Item */}
                    <div className="bg-[rgba(106,207,199,0.07)] px-3 sm:px-4 py-2 sm:py-3 flex justify-between items-center border-b border-[rgba(106,207,199,0.12)]">
                      <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
                        <div className="w-6 h-6 sm:w-8 sm:h-8 rounded-full bg-green-500/15 flex items-center justify-center text-green-300 font-bold text-xs sm:text-sm">
                          {item.itemNumber}
                        </div>
                        <span className="font-semibold text-white/85 text-sm sm:text-base">
                          {item.itemType === 'cocina' ? 'Cocina Integral' :
                           item.itemType === 'closet' ? 'Closet' :
                           item.itemType === 'puerta' ? 'Puerta' :
                           item.itemType === 'centro_tv' ? 'Centro de TV' :
                           item.itemType === 'mesones' ? 'Mesón Solo' :
                           item.itemType === 'mueble_cocina' ? 'Piezas de Cocina' :
                           item.itemType === 'baño' ? 'Mueble de Baño' :
                           item.itemType === 'herrajes' ? 'Herrajes' :
                           item.itemType === 'acabados_especiales' ? 'Acabados Especiales' :
                           item.itemType === 'otro' ? 'Otro' : 'Nuevo Producto'}
                        </span>
                        {item.totalPrice > 0 && (
                          <span className="text-sm font-bold text-green-400 bg-green-500/10 px-2 py-1 rounded">
                            {formatPrice(item.totalPrice)}
                          </span>
                        )}
                      </div>
                      {items.length > 1 && (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => removeItem(index)}
                          className="text-red-500 hover:text-red-300 hover:bg-red-500/10"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      )}
                    </div>

                    <div className="p-3 sm:p-4">
                      <div className="grid gap-3 sm:gap-4">
                        <div>
                          <Label className="text-xs sm:text-sm font-medium text-white/60 flex items-center gap-2 mb-1 sm:mb-2">
                            <LayoutGrid className="h-3 w-3 sm:h-4 sm:w-4" />
                            Tipo de Producto
                          </Label>
                          <Select 
                            value={item.itemType} 
                            onValueChange={(value) => {
                              updateItem(index, "itemType", value);
                            }}
                          >
                            <SelectTrigger className="bg-card border-[rgba(106,207,199,0.18)] hover:border-green-500 transition-colors">
                              <SelectValue placeholder="Selecciona el tipo de producto" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="cocina">
                                <span className="flex items-center gap-2"><ChefHat className="h-4 w-4 text-orange-500" /> Cocina Integral</span>
                              </SelectItem>
                              <SelectItem value="closet">
                                <span className="flex items-center gap-2"><Sofa className="h-4 w-4 text-purple-500" /> Closet</span>
                              </SelectItem>
                              <SelectItem value="puerta">
                                <span className="flex items-center gap-2"><DoorOpen className="h-4 w-4 text-amber-500" /> Puerta</span>
                              </SelectItem>
                              <SelectItem value="baño">
                                <span className="flex items-center gap-2">🚿 Mueble de Baño</span>
                              </SelectItem>
                              <SelectItem value="centro_tv">
                                <span className="flex items-center gap-2"><Tv className="h-4 w-4 text-blue-500" /> Centro de TV</span>
                              </SelectItem>
                              <SelectItem value="mueble_cocina">
                                <span className="flex items-center gap-2"><ChefHat className="h-4 w-4 text-primary" /> Piezas de Cocina</span>
                              </SelectItem>
                              <SelectItem value="mesones">
                                <span className="flex items-center gap-2"><Ruler className="h-4 w-4 text-white/45" /> Mesón Solo</span>
                              </SelectItem>
                              <SelectItem value="herrajes">
                                <span className="flex items-center gap-2"><Wrench className="h-4 w-4 text-gray-500" /> Herrajes</span>
                              </SelectItem>
                              <SelectItem value="acabados_especiales">
                                <span className="flex items-center gap-2"><Sparkles className="h-4 w-4 text-primary" /> Acabados Especiales</span>
                              </SelectItem>
                              <SelectItem value="otro">
                                <span className="flex items-center gap-2"><Package className="h-4 w-4 text-primary" /> Otro</span>
                              </SelectItem>
                            </SelectContent>
                          </Select>
                        </div>

                        {/* Campos dinámicos para COCINA */}
                        {item.itemType === "cocina" && (
                          <div className="space-y-3 sm:space-y-4 p-3 sm:p-4 md:p-5 bg-[rgba(106,207,199,0.05)] rounded-lg sm:rounded-xl border border-[rgba(106,207,199,0.12)]">
                            <h3 className="font-semibold text-sm sm:text-base text-white/85 flex items-center gap-2">
                              <ChefHat className="h-4 w-4 sm:h-5 sm:w-5 text-orange-500" />
                              Configuración de Cocina Integral
                            </h3>

                            {/* Desmonte de cocina existente - Opcional */}
                            <div className={`flex items-center gap-3 p-3 rounded-lg border-2 ${(item.kitchenConfig as any)?.dismantle ? 'bg-green-500/15 border-green-400' : 'bg-white/[0.04] border-white/[0.15]'}`}>
                              <input
                                type="checkbox"
                                id={`dismantle-${index}`}
                                className="size-6 border-2 cursor-pointer accent-primary"
                                checked={!!(item.kitchenConfig as any)?.dismantle}
                                onChange={(e) => updateKitchenConfig(index, "dismantle", e.target.checked)}
                              />
                              <Label htmlFor={`dismantle-${index}`} className="text-xs sm:text-sm font-semibold text-white/85 cursor-pointer">
                                Desmonte de cocina existente ({formatPrice(getPrice('DESMONTE_COCINA'))})
                              </Label>
                            </div>

                            
                            {/* 1. Tipo de Cocina (define el precio) */}
                            <div className="space-y-2">
                              <Label className="text-sm font-medium text-white/60">Tipo de Cocina</Label>
                              <Select
                                value={item.kitchenConfig?.shape || ""}
                                onValueChange={(value) => updateKitchenConfig(index, "shape", value)}
                              >
                                <SelectTrigger className="bg-card border-[rgba(106,207,199,0.18)] hover:border-orange-500/40 transition-colors">
                                  <SelectValue placeholder="Selecciona el tipo" />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="estandar">Cocina Estándar</SelectItem>
                                  <SelectItem value="premium">Cocina Premium</SelectItem>
                                  <SelectItem value="deluxe">Cocina Deluxe</SelectItem>
                                  <SelectItem value="frente_pll">Frente de mesón ({formatPrice(getPrice('COCINA_ML_FRENTE_PLL'))}/ml)</SelectItem>
                                  <SelectItem value="solo_superiores">Solo Muebles Superiores (categoría + {getPrice('RECARGO_PIEZA_SUELTA')} %)</SelectItem>
                                  <SelectItem value="solo_inferiores">Solo Muebles Inferiores (categoría + {getPrice('RECARGO_PIEZA_SUELTA')} %)</SelectItem>
                                  <SelectItem value="puertas_tapas">Puertas y Tapas (solo cambio)</SelectItem>
                                  <SelectItem value="solo_acabados">Solo Acabados Especiales (Aluminio/Vidrio/LED)</SelectItem>
                                </SelectContent>
                              </Select>
                            </div>

                            {/* 1a. Categoría para muebles sueltos (solo superiores / solo inferiores) */}
                            {['solo_superiores', 'solo_inferiores'].includes(item.kitchenConfig?.shape || '') && (
                            <div className="space-y-2">
                              <Label className="text-sm font-medium text-white/60">Categoría de la cocina (precio por ml + {getPrice('RECARGO_PIEZA_SUELTA')} % por ser mueble suelto)</Label>
                              <Select
                                value={['COCINA_ML_PREMIUM', 'COCINA_ML_DELUXE'].includes(item.kitchenConfig?.mlPriceCode || '') ? item.kitchenConfig!.mlPriceCode! : 'COCINA_ML_ESTANDAR'}
                                onValueChange={(value) => updateKitchenConfig(index, "mlPriceCode", value)}
                              >
                                <SelectTrigger className="bg-card border-[rgba(106,207,199,0.18)]">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="COCINA_ML_ESTANDAR">Estándar — {formatPrice(Math.round(mlSuelto({ mlPriceCode: 'COCINA_ML_ESTANDAR' })))}/ml</SelectItem>
                                  <SelectItem value="COCINA_ML_PREMIUM">Premium — {formatPrice(Math.round(mlSuelto({ mlPriceCode: 'COCINA_ML_PREMIUM' })))}/ml</SelectItem>
                                  <SelectItem value="COCINA_ML_DELUXE">Deluxe — {formatPrice(Math.round(mlSuelto({ mlPriceCode: 'COCINA_ML_DELUXE' })))}/ml</SelectItem>
                                </SelectContent>
                              </Select>
                            </div>
                            )}

                            {/* 1b. Forma física (informativo, no afecta precio) */}
                            {!['puertas_tapas', 'solo_acabados'].includes(item.kitchenConfig?.shape || '') && (
                            <div className="space-y-2">
                              <Label className="text-sm font-medium text-white/60">Forma de la Cocina</Label>
                              <Select
                                value={item.kitchenConfig?.layout || ""}
                                onValueChange={(value) => updateKitchenConfig(index, "layout", value)}
                              >
                                <SelectTrigger className="bg-card border-[rgba(106,207,199,0.18)] hover:border-orange-500/40 transition-colors">
                                  <SelectValue placeholder="Selecciona la forma (opcional)" />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="L">En L</SelectItem>
                                  <SelectItem value="U">En U</SelectItem>
                                  <SelectItem value="lineal">Lineal / Recta</SelectItem>
                                  <SelectItem value="paralela">Paralela (dos paredes enfrentadas)</SelectItem>
                                  {/* Valores antiguos: solo se muestran si la cotización ya los traía (la isla es un extra, no una forma) */}
                                  {item.kitchenConfig?.layout === "cuadrada" && <SelectItem value="cuadrada">Cuadrada / Paralela (antigua)</SelectItem>}
                                  {item.kitchenConfig?.layout === "isla" && <SelectItem value="isla">Con isla central (antigua)</SelectItem>}
                                  <SelectItem value="otra">Otra</SelectItem>
                                </SelectContent>
                              </Select>
                            </div>
                            )}

                            {/* 1c. Módulos incluidos — checkboxes para inferiores y superiores */}
                            {!['puertas_tapas', 'solo_acabados', 'solo_superiores', 'solo_inferiores', 'frente_pll'].includes(item.kitchenConfig?.shape || '') && !item.kitchenConfig?.independentMeters && (
                            <div className="space-y-2">
                              <Label className="text-sm font-medium text-white/60">Módulos incluidos</Label>
                              <div className="flex gap-6">
                                <label className="flex items-center gap-2 text-sm text-white/80 cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={item.kitchenConfig?.includeLower !== false}
                                    onChange={(e) => updateKitchenConfig(index, "includeLower", e.target.checked)}
                                    className="h-4 w-4 accent-[#00BCD4]"
                                  />
                                  Muebles Inferiores
                                </label>
                                <label className="flex items-center gap-2 text-sm text-white/80 cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={item.kitchenConfig?.includeUpper !== false}
                                    onChange={(e) => updateKitchenConfig(index, "includeUpper", e.target.checked)}
                                    className="h-4 w-4 accent-[#00BCD4]"
                                  />
                                  Muebles Superiores
                                </label>
                              </div>
                            </div>
                            )}

                            {/* Toggle: superiores e inferiores con metraje distinto */}
                            {!['puertas_tapas', 'solo_acabados'].includes(item.kitchenConfig?.shape || '') && (
                            <div className="flex items-center gap-2 mt-1">
                              <input
                                type="checkbox"
                                id={`independentMeters-${index}`}
                                checked={item.kitchenConfig?.independentMeters || false}
                                onChange={(e) => {
                                  updateKitchenConfig(index, "independentMeters", e.target.checked);
                                }}
                                className="h-4 w-4 accent-[#00BCD4]"
                              />
                              <label htmlFor={`independentMeters-${index}`} className="text-sm text-white/70 cursor-pointer">
                                Superiores e inferiores con medidas distintas
                              </label>
                            </div>
                            )}

                            {/* 2. Metraje - No aplica para puertas_tapas ni solo_acabados */}
                            {!['puertas_tapas', 'solo_acabados'].includes(item.kitchenConfig?.shape || '') && (
                            !item.kitchenConfig?.independentMeters ? (
                            <div className="space-y-2">
                              <Label className="text-sm font-medium text-white/60 flex items-center gap-2">
                                <Ruler className="h-4 w-4" />
                                Metraje Total {item.kitchenConfig?.shape === 'frente_pll' ? 'del Frente PLL' : item.kitchenConfig?.shape === 'solo_superiores' ? 'Muebles Superiores' : item.kitchenConfig?.shape === 'solo_inferiores' ? 'Muebles Inferiores' : 'de la Cocina'} (ml)
                              </Label>
                              <NumberField
                                type="number"
                                step="0.01"
                                value={item.kitchenConfig?.totalMeters || ""}
                                onChange={(e) => updateKitchenConfig(index, "totalMeters", parseFloat(e.target.value) || 0)}
                                placeholder="Ej: 5.00"
                                readOnly={metrajeBloqueadoPorParedes(item.kitchenConfig)}
                                className={`bg-card border-[rgba(106,207,199,0.18)] hover:border-orange-500/40 transition-colors ${metrajeBloqueadoPorParedes(item.kitchenConfig) ? "opacity-70 cursor-not-allowed" : ""}`}
                              />
                              {metrajeBloqueadoPorParedes(item.kitchenConfig) && (
                                <p className="text-[11px] text-primary/80">Calculado con la suma de las paredes. Para cambiarlo, corrige el largo de la pared abajo.</p>
                              )}
                            </div>
                            ) : (
                            <div className="grid grid-cols-2 gap-4">
                              <div className="space-y-2">
                                <Label className="text-sm font-medium text-white/60 flex items-center gap-2">
                                  <Ruler className="h-4 w-4" />
                                  ML Inferiores
                                </Label>
                                <Input
                                  type="number"
                                  step="0.01"
                                  value={item.kitchenConfig?.lowerMeters ?? ""}
                                  onChange={(e) => updateKitchenConfig(index, "lowerMeters", parseFloat(e.target.value) || 0)}
                                  placeholder="Ej: 1.80"
                                  readOnly={metrajeBloqueadoPorParedes(item.kitchenConfig)}
                                  className={`bg-card border-[rgba(106,207,199,0.18)] hover:border-orange-500/40 transition-colors ${metrajeBloqueadoPorParedes(item.kitchenConfig) ? "opacity-70 cursor-not-allowed" : ""}`}
                                />
                                {metrajeBloqueadoPorParedes(item.kitchenConfig) && (
                                  <p className="text-[11px] text-primary/80">Suma de las paredes. Para cambiarlo, corrige el largo de la pared.</p>
                                )}
                              </div>
                              <div className="space-y-2">
                                <Label className="text-sm font-medium text-white/60 flex items-center gap-2">
                                  <Ruler className="h-4 w-4" />
                                  ML Superiores
                                </Label>
                                <Input
                                  type="number"
                                  step="0.01"
                                  value={item.kitchenConfig?.upperMeters ?? ""}
                                  onChange={(e) => updateKitchenConfig(index, "upperMeters", parseFloat(e.target.value) || 0)}
                                  placeholder="Ej: 1.88"
                                  className="bg-card border-[rgba(106,207,199,0.18)] hover:border-orange-500/40 transition-colors"
                                />
                              </div>
                            </div>
                            )
                            )}

                            {/* Largo REAL de cada pared (L, U y paralela): lo que se escribe aquí es lo que dibuja el 3D y suma el metraje de madera */}
                            {['L', 'U', 'paralela'].includes(item.kitchenConfig?.layout || '') && !(item.kitchenConfig as any)?.fromLevantamiento
                              && !['frente_pll', 'puertas_tapas', 'solo_acabados'].includes(item.kitchenConfig?.shape || '') && (() => {
                              const kc: any = item.kitchenConfig;
                              const paredes = normalizePlan(kc?.modulePlan, kc).tramos.filter((t) => !t.isIsland);
                              const suma = round2(paredes.reduce((a, t) => a + (t.length || 0), 0));
                              const cambiarPared = (i: number, v: number) => {
                                const plan: any = normalizePlan(kc?.modulePlan, kc);
                                plan.tramos[i].length = Math.max(0, round2(v));
                                plan.tramos[i].lengthAuto = false;
                                updateKitchenConfig(index, "modulePlan", plan);   // el metraje se recalcula solo con la suma de las paredes
                              };
                              return (
                                <div className="bg-card rounded-lg p-3 sm:p-4 border border-[rgba(106,207,199,0.12)] space-y-2">
                                  <Label className="text-sm font-medium text-white/60 flex items-center gap-2"><Ruler className="h-4 w-4" />Largo de cada pared (m)</Label>
                                  <div className={`grid gap-3 ${paredes.length === 3 ? "grid-cols-3" : "grid-cols-2"}`}>
                                    {paredes.map((t, i) => (
                                      <div key={i} className="space-y-1">
                                        <Label className="text-xs text-white/50">{t.name}</Label>
                                        <NumberField
                                          type="number" step="0.01" value={t.length || ""} placeholder="Ej: 3.60"
                                          onChange={(e) => cambiarPared(i, parseFloat(e.target.value) || 0)}
                                          className="bg-card border-[rgba(106,207,199,0.18)] hover:border-orange-500/40 transition-colors"
                                        />
                                      </div>
                                    ))}
                                  </div>
                                  <p className="text-[11px] text-white/45">
                                    {suma > 0
                                      ? <>Suma de las paredes: <b className="text-white/80">{suma.toFixed(2)} m</b> = metraje de madera (la esquina cuenta completa en las dos paredes). El 3D dibuja cada pared con su medida.</>
                                      : "Escribe el largo real de cada pared: el metraje de madera es la suma y el 3D dibuja la cocina con esas medidas."}
                                  </p>
                                </div>
                              );
                            })()}

                            {/* Checkbox módulo superior para Frente PLL */}
                            {item.kitchenConfig?.shape === 'frente_pll' && (
                              <div className="bg-amber-500/10 border border-amber-500/25 rounded-lg p-4 space-y-3">
                                <div className="flex items-center space-x-2">
                                  <input
                                    type="checkbox"
                                    id={`includeUpperModule-${index}`}
                                    checked={item.kitchenConfig?.includeUpperModule || false}
                                    onChange={(e) => updateKitchenConfig(index, "includeUpperModule", e.target.checked)}
                                    className="h-4 w-4"
                                  />
                                  <Label htmlFor={`includeUpperModule-${index}`} className="text-sm font-medium cursor-pointer">
                                    Incluir Módulo Superior (+$750,000/ml)
                                  </Label>
                                </div>
                                {item.kitchenConfig?.includeUpperModule && (
                                  <div className="mt-2">
                                    <Label className="text-sm">Metraje Módulo Superior (ml)</Label>
                                    <Input
                                      type="number"
                                      step="0.01"
                                      min="0"
                                      placeholder="Ej: 3.50"
                                      value={item.kitchenConfig?.upperModuleMeters || ''}
                                      onChange={(e) => updateKitchenConfig(index, "upperModuleMeters", parseFloat(e.target.value) || 0)}
                                      className="mt-1"
                                    />
                                    <p className="text-xs text-amber-300 mt-1">Ingrese los metros lineales del módulo superior (puede ser diferente al frente)</p>
                                  </div>
                                )}
                              </div>
                            )}

                            {/* Sección Puertas y Tapas */}
                            {item.kitchenConfig?.shape === 'puertas_tapas' && (
                              <div className="bg-purple-500/10 border border-purple-500/25 rounded-lg p-4 space-y-4">
                                <h4 className="font-semibold text-purple-300 flex items-center gap-2">
                                  <span>🚪</span> Puertas y Tapas (Solo Cambio)
                                </h4>
                                
                                {/* Puertas Superiores */}
                                <div className="space-y-2">
                                  <Label className="text-sm font-medium text-purple-300">Puertas Superiores</Label>
                                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                                    <div>
                                      <Label className="text-xs">Hasta 70cm ($120,000)</Label>
                                      <Input
                                        type="number"
                                        min="0"
                                        placeholder="Cantidad"
                                        value={item.kitchenConfig?.doorsAndCovers?.upperDoors70 || ''}
                                        onChange={(e) => {
                                          const current = item.kitchenConfig?.doorsAndCovers || {};
                                          updateKitchenConfig(index, "doorsAndCovers", { ...current, upperDoors70: parseInt(e.target.value) || 0 });
                                        }}
                                      />
                                    </div>
                                    <div>
                                      <Label className="text-xs">Hasta 90cm ($150,000)</Label>
                                      <Input
                                        type="number"
                                        min="0"
                                        placeholder="Cantidad"
                                        value={item.kitchenConfig?.doorsAndCovers?.upperDoors90 || ''}
                                        onChange={(e) => {
                                          const current = item.kitchenConfig?.doorsAndCovers || {};
                                          updateKitchenConfig(index, "doorsAndCovers", { ...current, upperDoors90: parseInt(e.target.value) || 0 });
                                        }}
                                      />
                                    </div>
                                    <div>
                                      <Label className="text-xs">Más de 100cm ($180,000)</Label>
                                      <Input
                                        type="number"
                                        min="0"
                                        placeholder="Cantidad"
                                        value={item.kitchenConfig?.doorsAndCovers?.upperDoors100 || ''}
                                        onChange={(e) => {
                                          const current = item.kitchenConfig?.doorsAndCovers || {};
                                          updateKitchenConfig(index, "doorsAndCovers", { ...current, upperDoors100: parseInt(e.target.value) || 0 });
                                        }}
                                      />
                                    </div>
                                  </div>
                                </div>

                                {/* Puertas Inferiores y de Alacena */}
                                <div className="space-y-2">
                                  <Label className="text-sm font-medium text-purple-300">Puertas Inferiores y Alacena</Label>
                                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                    <div>
                                      <Label className="text-xs">Puertas Inferiores ($150,000)</Label>
                                      <Input
                                        type="number"
                                        min="0"
                                        placeholder="Cantidad"
                                        value={item.kitchenConfig?.doorsAndCovers?.lowerDoors || ''}
                                        onChange={(e) => {
                                          const current = item.kitchenConfig?.doorsAndCovers || {};
                                          updateKitchenConfig(index, "doorsAndCovers", { ...current, lowerDoors: parseInt(e.target.value) || 0 });
                                        }}
                                      />
                                    </div>
                                    <div>
                                      <Label className="text-xs">Puertas de Alacena ($180,000)</Label>
                                      <Input
                                        type="number"
                                        min="0"
                                        placeholder="Cantidad"
                                        value={item.kitchenConfig?.doorsAndCovers?.pantryDoors || ''}
                                        onChange={(e) => {
                                          const current = item.kitchenConfig?.doorsAndCovers || {};
                                          updateKitchenConfig(index, "doorsAndCovers", { ...current, pantryDoors: parseInt(e.target.value) || 0 });
                                        }}
                                      />
                                    </div>
                                  </div>
                                </div>

                                {/* Tapas */}
                                <div className="space-y-2">
                                  <Label className="text-sm font-medium text-purple-300">Tapas</Label>
                                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                    <div>
                                      <Label className="text-xs">Tapas de Cajón ($90,000)</Label>
                                      <Input
                                        type="number"
                                        min="0"
                                        placeholder="Cantidad"
                                        value={item.kitchenConfig?.doorsAndCovers?.drawerCovers || ''}
                                        onChange={(e) => {
                                          const current = item.kitchenConfig?.doorsAndCovers || {};
                                          updateKitchenConfig(index, "doorsAndCovers", { ...current, drawerCovers: parseInt(e.target.value) || 0 });
                                        }}
                                      />
                                    </div>
                                    <div>
                                      <Label className="text-xs">Pequeñas y demás ($45,000)</Label>
                                      <Input
                                        type="number"
                                        min="0"
                                        placeholder="Cantidad"
                                        value={item.kitchenConfig?.doorsAndCovers?.smallCovers || ''}
                                        onChange={(e) => {
                                          const current = item.kitchenConfig?.doorsAndCovers || {};
                                          updateKitchenConfig(index, "doorsAndCovers", { ...current, smallCovers: parseInt(e.target.value) || 0 });
                                        }}
                                      />
                                    </div>
                                  </div>
                                </div>

                                {/* Resumen de Puertas y Tapas */}
                                {(() => {
                                  const dc = item.kitchenConfig?.doorsAndCovers || {} as any;
                                  const total = 
                                    (dc.upperDoors70 || 0) * 120000 +
                                    (dc.upperDoors90 || 0) * 150000 +
                                    (dc.upperDoors100 || 0) * 180000 +
                                    (dc.lowerDoors || 0) * 150000 +
                                    (dc.pantryDoors || 0) * 180000 +
                                    (dc.drawerCovers || 0) * 90000 +
                                    (dc.smallCovers || 0) * 45000;
                                  const hasItems = total > 0;
                                  return hasItems ? (
                                    <div className="bg-purple-500/15 rounded p-3 mt-2">
                                      <p className="text-sm font-semibold text-purple-300">Total Puertas y Tapas: ${total.toLocaleString('es-CO')}</p>
                                    </div>
                                  ) : null;
                                })()}
                              </div>
                            )}

                            {/* 3. Muebles especiales - Para cocinas completas y puertas_tapas */}
                            {!['frente_pll', 'solo_superiores', 'solo_inferiores'].includes(item.kitchenConfig?.shape || '') && (
                            <div className="bg-card rounded-lg p-3 sm:p-4 border border-[rgba(106,207,199,0.12)]">
                              <Label className="mb-2 sm:mb-3 block text-xs sm:text-sm font-semibold text-white/85 flex items-center gap-2">
                                <Package className="h-3 w-3 sm:h-4 sm:w-4 text-orange-500" />
                                Muebles Especiales (se descuentan del metraje)
                              </Label>
                              <div className="grid grid-cols-1 gap-2">
                                <div className="flex items-start space-x-2">
                                  <input
                                    type="checkbox"
                                    id={`nichoNevecon-${index}`}
                                    checked={item.kitchenConfig?.specialModules.nichoNevecon || false}
                                    onChange={(e) => {
                                      updateKitchenConfig(index, "specialModules.nichoNevecon", e.target.checked);
                                    }}
                                    className="h-4 w-4 mt-0.5"
                                  />
                                  <Label htmlFor={`nichoNevecon-${index}`} className="text-xs sm:text-sm font-normal cursor-pointer leading-tight">
                                    Nicho nevecon (100cm) - {formatPrice(getPrice('NICHO_NEVECON'))}
                                  </Label>
                                </div>
                                <div className="flex items-start space-x-2">
                                  <input
                                    type="checkbox"
                                    id={`nichoNevera-${index}`}
                                    checked={item.kitchenConfig?.specialModules.nichoNevera || false}
                                    onChange={(e) => {
                                      updateKitchenConfig(index, "specialModules.nichoNevera", e.target.checked);
                                    }}
                                    className="h-4 w-4 mt-0.5"
                                  />
                                  <Label htmlFor={`nichoNevera-${index}`} className="text-xs sm:text-sm font-normal cursor-pointer leading-tight">
                                    Nicho nevera estándar (75cm) - {formatPrice(getPrice('NICHO_NEVERA'))}
                                  </Label>
                                </div>
                                <div className="flex items-start space-x-2">
                                  <input
                                    type="checkbox"
                                    id={`alacenaEntrepanos-${index}`}
                                    checked={item.kitchenConfig?.specialModules.alacenaEntrepanos || false}
                                    onChange={(e) => {
                                      updateKitchenConfig(index, "specialModules.alacenaEntrepanos", e.target.checked);
                                    }}
                                    className="h-4 w-4 mt-0.5"
                                  />
                                  <Label htmlFor={`alacenaEntrepanos-${index}`} className="text-xs sm:text-sm font-normal cursor-pointer leading-tight">
                                    Alacena entrepaños (50cm) - {formatPrice(getPrice('ALACENA_ENTREPANOS'))}
                                  </Label>
                                </div>
                                <div className="flex items-start space-x-2">
                                  <input
                                    type="checkbox"
                                    id={`alacenaHerraje-${index}`}
                                    checked={item.kitchenConfig?.specialModules.alacenaHerraje || false}
                                    onChange={(e) => {
                                      updateKitchenConfig(index, "specialModules.alacenaHerraje", e.target.checked);
                                    }}
                                    className="h-4 w-4 mt-0.5"
                                  />
                                  <Label htmlFor={`alacenaHerraje-${index}`} className="text-xs sm:text-sm font-normal cursor-pointer leading-tight">
                                    Alacena herraje (50cm) - {formatPrice(getPrice('ALACENA_HERRAJE'))}
                                  </Label>
                                </div>
                                <div className="flex items-start space-x-2">
                                  <input
                                    type="checkbox"
                                    id={`torreHornos-${index}`}
                                    checked={item.kitchenConfig?.specialModules.torreHornos || false}
                                    onChange={(e) => {
                                      updateKitchenConfig(index, "specialModules.torreHornos", e.target.checked);
                                    }}
                                    className="h-4 w-4 mt-0.5"
                                  />
                                  <Label htmlFor={`torreHornos-${index}`} className="text-xs sm:text-sm font-normal cursor-pointer leading-tight">
                                    Torre hornos (70cm) - {formatPrice(getPrice('TORRE_HORNOS'))}
                                  </Label>
                                </div>
                              </div>
                            </div>
                            )}

                            {/* Mostrar metraje resultante y muebles - Solo para cocinas completas */}
                            {!['frente_pll', 'solo_superiores', 'solo_inferiores', 'puertas_tapas'].includes(item.kitchenConfig?.shape || '') && (
                            <div className="p-3 bg-blue-500/10 rounded space-y-1">
                              <p className="text-sm">
                                <span className="font-medium">Metraje resultante:</span>{" "}
                                {(() => {
                                  const config = item.kitchenConfig;
                                  if (!config) return "0.00";
                                  let deductions = 0;
                                  if (config.specialModules.nichoNevecon) deductions += 1.0;
                                  if (config.specialModules.nichoNevera) deductions += 0.75;
                                  if (config.specialModules.alacenaEntrepanos) deductions += 0.5;
                                  if (config.specialModules.alacenaHerraje) deductions += 0.5;
                                  if (config.specialModules.torreHornos) deductions += 0.7;
                                  return Math.max(0, config.totalMeters - deductions).toFixed(2);
                                })()} ml
                              </p>
                              <p className="text-sm text-muted-foreground">
                                • Muebles Inferiores: {(() => {
                                  const config = item.kitchenConfig;
                                  if (!config || !config.specialModules) return "0.00";
                                  let deductions = 0;
                                  if (config.specialModules.nichoNevecon) deductions += 1.0;
                                  if (config.specialModules.nichoNevera) deductions += 0.75;
                                  if (config.specialModules.alacenaEntrepanos) deductions += 0.5;
                                  if (config.specialModules.alacenaHerraje) deductions += 0.5;
                                  if (config.specialModules.torreHornos) deductions += 0.7;
                                  const resultingM = Math.max(0, config.totalMeters - deductions);
                                  return (config.independentMeters && config.lowerMeters !== undefined)
                                    ? Math.max(0, (config.lowerMeters || 0) - deductions).toFixed(2)
                                    : resultingM.toFixed(2);
                                })()} ml
                              </p>
                              <p className="text-sm text-muted-foreground">
                                • Muebles Superiores: {(() => {
                                  const config = item.kitchenConfig;
                                  if (!config || !config.specialModules) return "0.00";
                                  let deductions = 0;
                                  if (config.specialModules.nichoNevecon) deductions += 1.0;
                                  if (config.specialModules.nichoNevera) deductions += 0.75;
                                  if (config.specialModules.alacenaEntrepanos) deductions += 0.5;
                                  if (config.specialModules.alacenaHerraje) deductions += 0.5;
                                  if (config.specialModules.torreHornos) deductions += 0.7;
                                  const resultingM = Math.max(0, config.totalMeters - deductions);
                                  return (config.independentMeters && config.upperMeters !== undefined)
                                    ? Math.max(0, (config.upperMeters || 0) - ((config as any).upperPlena ? deductions : 0)).toFixed(2)
                                    : resultingM.toFixed(2);
                                })()} ml
                              </p>
                            </div>
                            )}

                            {/* Levantamiento del medidor: el dibujo 3D y las medidas que tomó, a la vista mientras se arma la cotización */}
                            {(item.kitchenConfig as any)?.fromLevantamiento?.medidas?._cocina_forma && (
                              <LevantamientoDelMedidor medidas={(item.kitchenConfig as any).fromLevantamiento.medidas} />
                            )}

                            {/* 3.4 Plano de módulos por tramos (etapa 1: informativo, no cambia el precio) */}
                            {!['frente_pll', 'solo_superiores', 'solo_inferiores', 'puertas_tapas', 'solo_acabados'].includes(item.kitchenConfig?.shape || '') && (
                              <KitchenModulePlanner
                                config={item.kitchenConfig}
                                onChange={(plan) => updateKitchenConfig(index, "modulePlan", plan)}
                                onSpecialToggle={(key, on) => updateKitchenConfig(index, `specialModules.${key}`, on)}
                                onPlanSpecial={(plan, key, on) => updateKitchenConfig(index, "__multi", { modulePlan: plan, [`specialModules.${key}`]: on })}
                                onRestaurar={(plan, especiales) => updateKitchenConfig(index, "__multi", { modulePlan: plan, specialModules: especiales })}
                                onMetraje={(m) => updateKitchenConfig(index, item.kitchenConfig?.independentMeters ? "lowerMeters" : "totalMeters", m)}
                                onEspacio={(campo, m) => updateKitchenConfig(index, campo, m)}
                                capturaRef={capturaDe(String(item._id))}
                              />
                            )}

                            {/* Pintado Puertas Alto Brillo — resumen del plano (se cobra solo si hay piezas pintadas) */}
                            {(item.kitchenConfig as any)?.modulePlan?.enabled && item.kitchenConfig?.paintedDoors?.enabled && (() => {
                              const q: any = planPaintedQtys(item.kitchenConfig);
                              const rows: Array<[string, number, string]> = [
                                ["Puertas superiores", q.upperQty, 'PINTADO_SUP'], ["Puertas inferiores", q.lowerQty, 'PINTADO_INF'],
                                ["Puertas de alacena / piso a techo", q.pantryQty, 'PINTADO_ALACENA'], ["Tapas de cajón", q.drawerQty, 'PINTADO_CAJON'],
                                ["Tapas de especiero", q.spiceQty, 'PINTADO_ESPECIERO'], ["Tapas pequeña / gola", q.golaQty, 'PINTADO_GOLA'],
                                ["Laterales grandes", q.lateralQty, 'PINTADO_LATERAL'],
                                ...EXTRA_PAINT.map(e => [e.label, (q.extra && q.extra[e.key]) || 0, e.code] as [string, number, string]),
                              ];
                              const extra = ((item.kitchenConfig as any)?.modulePlan?.extras?.especiales) || 0;
                              const present = rows.filter(([, n]) => (n || 0) > 0);
                              const tot = present.reduce((a, [, n, code]) => a + n * getPrice(code), 0);
                              return (
                                <div className="bg-card rounded-lg p-3 sm:p-4 border border-purple-500/30 space-y-2 text-xs sm:text-sm">
                                  <div className="flex items-center gap-2 font-semibold text-white/85">
                                    <Palette className="h-3 w-3 sm:h-4 sm:w-4 text-purple-500" />
                                    Pintado Puertas Alto Brillo (según el plano)
                                  </div>
                                  <p className="text-[11px] text-primary/80">Se cobra automáticamente lo que marcaste como pintado en el plano. Para cambiarlo, modifica el plano.</p>
                                  {present.map(([label, n, code]) => (
                                    <div key={code} className="flex justify-between rounded bg-black/20 px-2 py-1">
                                      <span className="text-purple-200">{label} <span className="text-white/40">(${getPrice(code).toLocaleString("es-CO")} c/u)</span></span>
                                      <span className="font-mono text-white">{n}</span>
                                    </div>
                                  ))}
                                  <div className="flex justify-between px-2 pt-1 border-t border-white/10 text-purple-200"><span>Total pintura</span><span className="font-mono text-white">${tot.toLocaleString("es-CO")}</span></div>
                                  {extra > 0 && <p className="text-[11px] text-amber-300/80">{extra} pieza(s) especial(es) de diseño: se cotizan aparte, no están en este cobro.</p>}
                                </div>
                              );
                            })()}

                            {/* 3.5 Módulos pintado de puertas y tapas (se oculta cuando el plano de módulos está activo: el plano lo reemplaza) */}
                            {!['frente_pll', 'solo_superiores', 'solo_inferiores', 'puertas_tapas', 'solo_acabados'].includes(item.kitchenConfig?.shape || '') && !(item.kitchenConfig as any)?.modulePlan?.enabled && (
                            <div className="bg-card rounded-lg p-3 sm:p-4 border border-[rgba(106,207,199,0.12)] space-y-2 sm:space-y-3">
                              <div className="flex items-center space-x-2">
                                <input
                                  type="checkbox"
                                  id={`modulosPintado-${index}`}
                                  checked={modulosOpenSet.has(index)}
                                  onChange={(e) => setModulosOpenSet(prev => {
                                    const next = new Set(prev);
                                    if (e.target.checked) next.add(index); else next.delete(index);
                                    return next;
                                  })}
                                  className="h-4 w-4 accent-primary"
                                />
                                <Label htmlFor={`modulosPintado-${index}`} className="text-xs sm:text-sm font-semibold text-white/85 cursor-pointer flex items-center gap-2">
                                  <Palette className="h-3 w-3 sm:h-4 sm:w-4 text-primary" />
                                  Módulos pintado de puertas y tapas
                                </Label>
                              </div>
                              {modulosOpenSet.has(index) && (
                              <div className="pl-4 sm:pl-6 space-y-3">
                              <p className="text-xs text-primary/70">Indica cuántos de cada módulo. Descuenta del ML disponible y calcula piezas de pintura automáticamente.</p>

                              {/* Tracker ML consumido */}
                              {(() => {
                                const kmT = (item.kitchenConfig?.kitchenModules || {}) as any;
                                const smT: Partial<NonNullable<typeof item.kitchenConfig>["specialModules"]> = item.kitchenConfig?.specialModules || {};
                                // Superiores e inferiores tracked por separado
                                const SUP_ML_DEFAULT: Record<string, number> = {
                                  esquineroSuperior:1.20, moduloAlmacSup:0.65, moduloExtractor:0.70,
                                  moduloMicroondas:0.60, moduloExtractorMicroondas:0.70, moduloRepisa:0.30, moduloPlatero:0.70,
                                };
                                const INF_ML_DEFAULT: Record<string, number> = {
                                  especiero:0.25, botellero:0.35, esquinero1x1:2.00, cajoneroTriple:0.70,
                                  cajoneroDoble:0.60, basurero:0.50, moduloLavaplatos:0.70, moduloEstufaPuerta:0.70, moduloEstufaHorno:0.70, moduloAlmacInf:0.60,
                                };
                                const customMLMap = (item.kitchenConfig as any)?.kitchenModulesML || {};
                                const toQ = (v: any) => typeof v==='boolean'?(v?1:0):(v||0);
                                const specialML = (smT.nichoNevecon?1.00:0)+(smT.nichoNevera?0.75:0)+(smT.alacenaEntrepanos?0.55:0)+(smT.alacenaHerraje?0.55:0)+(smT.torreHornos?0.70:0);
                                const supML = Object.entries(SUP_ML_DEFAULT).reduce((acc,[k,dflt])=>acc+toQ(kmT[k])*(customMLMap[k]??dflt), 0);
                                const modulesML = Object.entries(INF_ML_DEFAULT).reduce((acc,[k,dflt])=>acc+toQ(kmT[k])*(customMLMap[k]??dflt), 0);
                                const total = item.kitchenConfig?.totalMeters||0;
                                const remaining = total - specialML - modulesML;
                                return (
                                  <div className="flex flex-wrap gap-3 text-xs bg-black/20 rounded p-2">
                                    <span className="text-white/50">Total: <span className="text-white font-semibold">{total}ml</span></span>
                                    <span className="text-white/50">Especiales: <span className="text-amber-300">{specialML.toFixed(2)}ml</span></span>
                                    <span className="text-white/50">Sup: <span className="text-purple-300">{supML.toFixed(2)}ml</span></span>
                                    <span className="text-white/50">Inf: <span className="text-teal-300">{modulesML.toFixed(2)}ml</span></span>
                                    <span className="text-white/50">Restante: <span className={remaining<0?"text-red-400 font-bold":"text-green-400"}>{remaining.toFixed(2)}ml</span></span>
                                  </div>
                                );
                              })()}

                              {/* Superiores e Inferiores */}
                              {([
                                { title: "Superiores", mods: [
                                  { key:"esquineroSuperior",         label:"Esq. sup. (0.60×0.60)", ml:1.20, editable:true },
                                  { key:"moduloAlmacSup",            label:"Alm. superior",         ml:0.65, editable:true },
                                  { key:"moduloExtractor",           label:"Mód. para extractor",    ml:0.70, editable:true },
                                  { key:"moduloMicroondas",          label:"Mód. para microondas",   ml:0.60, editable:true },
                                  { key:"moduloExtractorMicroondas", label:"Mód. extractor y micro.", ml:0.70, editable:true },
                                  { key:"moduloRepisa",              label:"Repisa (6 pzas)",       ml:0.30, editable:true },
                                  { key:"moduloPlatero",             label:"Platero 2 puertas",     ml:0.70, editable:true },
                                ]},
                                { title: "Inferiores", mods: [
                                  { key:"especiero",         label:"Especiero",    ml:0.25, editable:true },
                                  { key:"botellero",         label:"Botellero",    ml:0.35, editable:true },
                                  { key:"esquinero1x1",      label:"Esq. 1×1",    ml:2.00, editable:true },
                                  { key:"cajoneroTriple",    label:"Caj. triple",  ml:0.70, editable:true },
                                  { key:"cajoneroDoble",     label:"Caj. doble",   ml:0.60, editable:true },
                                  { key:"basurero",          label:"Basurero",     ml:0.50, editable:true },
                                  { key:"moduloLavaplatos",   label:"Mód. para lavaplatos", ml:0.70, editable:true },
                                  { key:"moduloEstufaPuerta", label:"Mód. estufa (2 puertas)", ml:0.70, editable:true },
                                  { key:"moduloEstufaHorno",  label:"Mód. estufa y horno", ml:0.70, editable:true },
                                  { key:"moduloAlmacInf",    label:"Almacenamiento", ml:0.60, editable:true },
                                ]},
                              ] as {title:string, mods:{key:string,label:string,ml:number,editable?:boolean}[]}[]).map(group => (
                                <div key={group.title}>
                                  <p className="text-xs font-semibold text-white/40 uppercase tracking-wide mb-1.5">{group.title}</p>
                                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                                    {group.mods.map(({ key, label, ml, editable }) => {
                                      const raw = (item.kitchenConfig?.kitchenModules as any)?.[key];
                                      const qty = typeof raw==='boolean'?(raw?1:0):(raw||0);
                                      const curML = ((item.kitchenConfig as any)?.kitchenModulesML?.[key]) ?? ml;
                                      return (
                                        <div key={key} className={`flex ${editable?'flex-col':'items-center'} gap-0.5 rounded px-1.5 py-1 transition-colors ${qty>0?'bg-teal-900/40 border border-primary/40':'bg-black/25 border border-transparent'}`}>
                                          <div className="flex items-center gap-1">
                                            <button type="button"
                                              className="w-5 h-5 flex items-center justify-center text-white/40 hover:text-white hover:bg-white/10 rounded text-sm leading-none"
                                              onClick={() => {
                                                const ni=[...items]; const c=structuredClone(ni[index].kitchenConfig!);
                                                ni[index]={...ni[index],kitchenConfig:c};
                                                if(!c.kitchenModules)(c as any).kitchenModules={};
                                                (c.kitchenModules as any)[key]=Math.max(0,qty-1);
                                                calculateKitchenTotal(index,ni);
                                              }}>−</button>
                                            <span className={`text-xs font-mono w-5 text-center ${qty>0?'text-teal-300 font-bold':'text-white/60'}`}>{qty}</span>
                                            <button type="button"
                                              className="w-5 h-5 flex items-center justify-center text-white/40 hover:text-white hover:bg-white/10 rounded text-sm leading-none"
                                              onClick={() => {
                                                const ni=[...items]; const c=structuredClone(ni[index].kitchenConfig!);
                                                ni[index]={...ni[index],kitchenConfig:c};
                                                if(!c.kitchenModules)(c as any).kitchenModules={};
                                                (c.kitchenModules as any)[key]=qty+1;
                                                calculateKitchenTotal(index,ni);
                                              }}>+</button>
                                            <span className="text-xs text-white/60 flex-1 truncate">{label}</span>
                                            {!editable && ml>0 && <span className="text-white/25 text-xs">{ml}ml</span>}
                                          </div>
                                          {editable && (
                                            <div className="flex items-center gap-1 pl-1">
                                              <input type="number" step="0.05" min="0"
                                                className="text-xs text-teal-300 bg-transparent w-12 border-b border-teal-300/30 focus:outline-none text-right"
                                                value={curML}
                                                onChange={(e) => {
                                                  const ni=[...items]; const c=structuredClone(ni[index].kitchenConfig!);
                                                  ni[index]={...ni[index],kitchenConfig:c};
                                                  if(!(c as any).kitchenModulesML)(c as any).kitchenModulesML={};
                                                  (c as any).kitchenModulesML[key]=parseFloat(e.target.value)||0;
                                                  calculateKitchenTotal(index,ni);
                                                }}
                                              />
                                              <span className="text-xs text-teal-300/50">ml</span>
                                            </div>
                                          )}
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>
                              ))}

                              {/* Laterales — no descuentan ML */}
                              <div>
                                <p className="text-xs font-semibold text-white/40 uppercase tracking-wide mb-1.5">Laterales <span className="normal-case text-white/25">(no descuentan ML)</span></p>
                                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                                  {([
                                    { key:"lateralNichoNevera",    label:"Lat. nicho nevera" },
                                    { key:"lateralMuebleSuperior", label:"Lat. mueble sup."  },
                                    { key:"lateralMuebleInferior", label:"Lat. mueble inf."  },
                                  ] as {key:string,label:string}[]).map(({ key, label }) => {
                                    const raw2 = (item.kitchenConfig?.kitchenModules as any)?.[key];
                                    const qty2 = typeof raw2==='boolean'?(raw2?1:0):(raw2||0);
                                    return (
                                      <div key={key} className="flex items-center gap-1 bg-black/25 rounded px-1.5 py-1">
                                        <button type="button"
                                          className="w-5 h-5 flex items-center justify-center text-white/40 hover:text-white hover:bg-white/10 rounded text-sm leading-none"
                                          onClick={() => {
                                            const ni=[...items]; const c=structuredClone(ni[index].kitchenConfig!);
                                            ni[index]={...ni[index],kitchenConfig:c};
                                            if(!c.kitchenModules)(c as any).kitchenModules={};
                                            (c.kitchenModules as any)[key]=Math.max(0,qty2-1);
                                            calculateKitchenTotal(index,ni);
                                          }}>−</button>
                                        <span className="text-xs text-white font-mono w-5 text-center">{qty2}</span>
                                        <button type="button"
                                          className="w-5 h-5 flex items-center justify-center text-white/40 hover:text-white hover:bg-white/10 rounded text-sm leading-none"
                                          onClick={() => {
                                            const ni=[...items]; const c=structuredClone(ni[index].kitchenConfig!);
                                            ni[index]={...ni[index],kitchenConfig:c};
                                            if(!c.kitchenModules)(c as any).kitchenModules={};
                                            (c.kitchenModules as any)[key]=qty2+1;
                                            calculateKitchenTotal(index,ni);
                                          }}>+</button>
                                        <span className="text-xs text-white/60 flex-1 truncate">{label}</span>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                              </div>
                              )}
                            </div>
                            )}

                            {/* 3.6 Muebles que lleva la cocina — solo descriptivo (se oculta con el plano activo: sale del plano) */}
                            {!['frente_pll', 'puertas_tapas', 'solo_acabados'].includes(item.kitchenConfig?.shape || '') && !(item.kitchenConfig as any)?.modulePlan?.enabled && (
                            <div className="bg-card rounded-lg p-3 sm:p-4 border border-[rgba(106,207,199,0.12)] space-y-2">
                              <p className="text-xs sm:text-sm font-semibold text-white/85">
                                Muebles que lleva la cocina <span className="text-xs font-normal text-white/40">(para la descripción de la cotización, no cambia el precio)</span>
                              </p>
                              {(item.kitchenConfig as any)?.modulePlan?.enabled && (
                                <p className="text-[11px] text-primary/80">Se arma solo desde el plano de módulos: para cambiarlo, modifica el plano.</p>
                              )}
                              {([
                                { title: "Muebles superiores", show: item.kitchenConfig?.shape !== 'solo_inferiores', list: DESCRIPTIVE_UPPER_MODULES },
                                { title: "Muebles inferiores", show: item.kitchenConfig?.shape !== 'solo_superiores', list: DESCRIPTIVE_LOWER_MODULES },
                              ]).filter(g => g.show).map(g => (
                                <div key={g.title}>
                                  <p className="text-xs font-semibold text-white/40 uppercase tracking-wide mb-1">{g.title}</p>
                                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1">
                                    {g.list.filter(({ key }) => key !== "cajoneroDoble" && key !== "cajoneroTriple").map(({ key, label }) => (
                                      <label key={key} className="flex items-center gap-2 p-1.5 rounded bg-white/[0.03] text-xs text-white/70 cursor-pointer">
                                        <input
                                          type="checkbox"
                                          className="h-4 w-4 accent-primary"
                                          disabled={!!(item.kitchenConfig as any)?.modulePlan?.enabled}
                                          checked={!!((item.kitchenConfig as any)?.modulePlan?.enabled ? descriptiveFromPlan((item.kitchenConfig as any).modulePlan) : (item.kitchenConfig as any)?.descriptiveModules)?.[key]}
                                          onChange={(e) => updateKitchenConfig(index, "descriptiveModules", { ...((item.kitchenConfig as any)?.descriptiveModules || {}), [key]: e.target.checked })}
                                        />
                                        {label}
                                      </label>
                                    ))}
                                  </div>
                                  {g.title === "Muebles inferiores" && (
                                    <div className="flex items-center gap-2 mt-1.5">
                                      <span className="text-xs text-white/70">Cajonero:</span>
                                      <select
                                        className="h-7 rounded bg-background border border-white/15 text-xs text-white px-2"
                                        disabled={!!(item.kitchenConfig as any)?.modulePlan?.enabled}
                                        value={(() => {
                                          const dm = ((item.kitchenConfig as any)?.modulePlan?.enabled ? descriptiveFromPlan((item.kitchenConfig as any).modulePlan) : (item.kitchenConfig as any)?.descriptiveModules) || {};
                                          return dm.cajoneroDoble && dm.cajoneroTriple ? "ambos" : dm.cajoneroTriple ? "triple" : dm.cajoneroDoble ? "doble" : "ninguno";
                                        })()}
                                        onChange={(e) => {
                                          const v = e.target.value;
                                          const dm = { ...((item.kitchenConfig as any)?.descriptiveModules || {}) };
                                          dm.cajoneroDoble = v === "doble" || v === "ambos";
                                          dm.cajoneroTriple = v === "triple" || v === "ambos";
                                          updateKitchenConfig(index, "descriptiveModules", dm);
                                        }}
                                      >
                                        <option value="ninguno">Ninguno</option>
                                        <option value="doble">Cajonero doble</option>
                                        <option value="triple">Cajonero triple</option>
                                        <option value="ambos">Doble y triple (cocina grande)</option>
                                      </select>
                                    </div>
                                  )}
                                </div>
                              ))}
                            </div>
                            )}

                            {/* 4. Mesón principal - Solo para cocinas completas y solo_inferiores */}
                            {!['solo_superiores', 'puertas_tapas'].includes(item.kitchenConfig?.shape || '') && (
                            <div className="bg-card rounded-lg p-3 sm:p-4 border border-[rgba(106,207,199,0.12)] space-y-2 sm:space-y-3">
                              <Label className="text-xs sm:text-sm font-semibold text-white/85 flex items-center gap-2">
                                <Ruler className="h-3 w-3 sm:h-4 sm:w-4 text-orange-500" />
                                Mesón Principal
                              </Label>
                              <div className="grid grid-cols-1 gap-2 sm:gap-3">
                                <div>
                                  <Label>Tipo de Mesón</Label>
                                  <Select 
                                    value={item.kitchenConfig?.countertop.type || "ninguno"} 
                                    onValueChange={(value) => updateKitchenConfig(index, "__multi", { "countertop.type": value === "ninguno" ? "" : value, "countertop.sinMeson": value === "ninguno" })}
                                  >
                                    <SelectTrigger>
                                      <SelectValue placeholder="Selecciona tipo" />
                                    </SelectTrigger>
                                    <SelectContent>
                                      <SelectItem value="ninguno">Sin mesón</SelectItem>
                                      <SelectItem value="granito">Granito ({formatPrice(precioPiedraML("granito"))}/ml)</SelectItem>
                                      <SelectItem value="quarzone">Cuarzo ({formatPrice(precioPiedraML("quarzone"))}/ml)</SelectItem>
                                      <SelectItem value="sinterizado">Sinterizado ({formatPrice(precioPiedraML("sinterizado"))}/ml)</SelectItem>
                                    </SelectContent>
                                  </Select>
                                </div>
                                <div>
                                  <Label>Recargo por Fondo</Label>
                                  <Select 
                                    value={item.kitchenConfig?.countertop.depthSurcharge || "none"} 
                                    onValueChange={(value) => updateKitchenConfig(index, "countertop.depthSurcharge", value)}
                                  >
                                    <SelectTrigger>
                                      <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                      <SelectItem value="none">Sin recargo (≤60cm)</SelectItem>
                                      <SelectItem value="30percent">+30% (61-90cm)</SelectItem>
                                      <SelectItem value="double">×2 (91-120cm)</SelectItem>
                                    </SelectContent>
                                  </Select>
                                </div>
                                {(["L", "U"].includes(item.kitchenConfig?.layout || "") || Number((item.kitchenConfig as any)?.cornerDiscountMeters) > 0) && (
                                  <div>
                                    <Label>Descuento de esquina del mesón (m)</Label>
                                    <NumberField
                                      type="number"
                                      step="0.05"
                                      value={(item.kitchenConfig as any)?.cornerDiscountMeters ?? ""}
                                      onChange={(e) => updateKitchenConfig(index, "cornerDiscountMeters", Math.max(0, parseFloat(e.target.value) || 0))}
                                      placeholder="0.60"
                                      className="bg-card border-[rgba(106,207,199,0.18)]"
                                    />
                                    <p className="text-[11px] text-white/45 mt-1">
                                      {(item.kitchenConfig as any)?.cornerAuto === true ? "Automático: 0,60 m por cada esquina de la forma (fondo del mueble inferior). " : ""}
                                      Solo se resta del mesón; la madera se cobra con el ancho completo de las paredes. Si lo escribes tú, queda fijo.
                                    </p>
                                  </div>
                                )}
                              </div>
                              {/* Piedra por pared: mesón ancho (voladizo) y salpicadero alto elegidos pared por pared */}
                              {item.kitchenConfig?.countertop.type && (() => {
                                const kc: any = item.kitchenConfig;
                                const nom = nombresParedesDe(kc);
                                const ids = Object.keys(nom);
                                if (!ids.length) return null;
                                const largos = (kc.modulePlan?.tramos || []).filter((t: any) => !t.isIsland).map((t: any) => Number(t.length) || 0);
                                const dEsq = Number(kc.cornerDiscountMeters);
                                const mp = mesonMetrosPorPared(kc.layout, largos, Number.isFinite(dEsq) ? dEsq : undefined);
                                const legacy = !!kc.countertop.incluyeSalpicaderoAlto;
                                const altoEsp = Number(kc.espacioAltoM) > 0 ? Number(kc.espacioAltoM) : 2.4;
                                const set = (i: string, patch: Record<string, any>) => updateKitchenConfig(index, "__multi", Object.fromEntries(Object.entries(patch).map(([k, v]) => [`countertop.porPared.${i}.${k}`, v])));
                                return (
                                  <div className="rounded-lg border border-[rgba(106,207,199,0.18)] p-3 space-y-3 bg-black/10">
                                    <p className="text-xs font-semibold text-white/85">Piedra por pared</p>
                                    <p className="text-[11px] text-white/45">
                                      Son dos cosas independientes: el salpicadero alto (qué paredes lo llevan) y la profundidad del mesón (el mueble de abajo sigue en {FONDO_MUEBLE_CM} cm; crece solo la piedra).
                                    </p>
                                    {legacy && (
                                      <div className="text-[11px] text-amber-300 flex flex-wrap items-center gap-2">
                                        Esta cotización tiene el salpicadero alto en TODO el mesón.
                                        <button type="button" className="rounded bg-white/10 hover:bg-white/20 px-2 py-1 text-white/85"
                                          onClick={() => updateKitchenConfig(index, "__multi", { "countertop.incluyeSalpicaderoAlto": false, "countertop.cantLateralesSalpicadero": 0, ...Object.fromEntries(ids.map((i) => [`countertop.porPared.${i}.salpicaderoAlto`, true])) })}>
                                          Elegir por pared
                                        </button>
                                      </div>
                                    )}
                                    {/* BLOQUE 1: salpicadero alto (independiente de la profundidad del mesón) */}
                                    <div className="rounded border border-white/10 p-2 space-y-2">
                                      <p className="text-xs font-semibold text-white/85">Salpicadero alto (60 cm) <span className="font-normal text-white/45">· marca las paredes que lo llevan</span></p>
                                      {ids.map((i) => {
                                        const pp: any = kc.countertop.porPared?.[i] || {};
                                        return (
                                          <div key={i} className="flex flex-wrap items-center gap-3">
                                            <label className="flex items-center gap-2 text-xs text-white/85 cursor-pointer min-w-[190px]">
                                              <input type="checkbox" className="h-4 w-4 accent-green-500" disabled={legacy}
                                                checked={!!pp.salpicaderoAlto} onChange={(e) => set(i, { salpicaderoAlto: e.target.checked, ...(e.target.checked ? {} : { lateralesSalpicadero: 0 }) })} />
                                              Pared {nom[i]} <span className="text-white/45">· {String(mp[i] ?? 0)} m</span>
                                            </label>
                                            {pp.salpicaderoAlto && !legacy && (
                                              <label className="flex items-center gap-1 text-xs text-white/60">Laterales del salpicadero:
                                                <Select value={String(pp.lateralesSalpicadero || 0)} onValueChange={(v) => set(i, { lateralesSalpicadero: parseInt(v) || 0 })}>
                                                  <SelectTrigger className="h-7 w-24 text-xs"><SelectValue /></SelectTrigger>
                                                  <SelectContent>
                                                    <SelectItem value="0">Ninguno</SelectItem>
                                                    <SelectItem value="1">1 lateral</SelectItem>
                                                    <SelectItem value="2">2 laterales</SelectItem>
                                                  </SelectContent>
                                                </Select>
                                              </label>
                                            )}
                                          </div>
                                        );
                                      })}
                                    </div>
                                    {/* BLOQUE 2: profundidad del mesón (voladizo): solo crece la piedra */}
                                    <div className="rounded border border-white/10 p-2 space-y-2">
                                      <p className="text-xs font-semibold text-white/85">Profundidad del mesón <span className="font-normal text-white/45">· si pasa de {FONDO_MUEBLE_CM} cm la piedra sobresale como una isla pegada</span></p>
                                      {ids.map((i) => {
                                        const pp: any = kc.countertop.porPared?.[i] || {};
                                        const fondo = Number(pp.fondoCm) || 0;
                                        const ancho = fondo > FONDO_MUEBLE_CM;
                                        return (
                                          <div key={i} className="space-y-1">
                                            <div className="flex flex-wrap items-center gap-3">
                                              <span className="text-xs text-white/80 min-w-[190px]">Pared {nom[i]} <span className="text-white/45">· {String(mp[i] ?? 0)} m</span></span>
                                              <label className="flex items-center gap-1 text-xs text-white/60">Fondo de la piedra (cm):
                                                <NumberField type="number" step="5" placeholder={String(FONDO_MUEBLE_CM)} value={pp.fondoCm ?? ""}
                                                  onChange={(e) => { const v = parseFloat(e.target.value); set(i, { fondoCm: Number.isFinite(v) && v > 0 ? v : undefined }); }}
                                                  className="h-7 w-20 text-xs bg-card border-[rgba(106,207,199,0.18)]" />
                                              </label>
                                            </div>
                                            {ancho && (
                                              <div className="flex flex-wrap items-center gap-3 pl-1">
                                                <span className="text-[11px] text-white/45">Sobresale {Math.round((fondo - FONDO_MUEBLE_CM) * 10) / 10} cm del mueble. Marca lo que lleve:</span>
                                                <label className="flex items-center gap-1 text-xs text-white/60">Laterales en piedra:
                                                  <Select value={String(pp.laterales || 0)} onValueChange={(v) => set(i, { laterales: parseInt(v) || 0 })}>
                                                    <SelectTrigger className="h-7 w-24 text-xs"><SelectValue /></SelectTrigger>
                                                    <SelectContent>
                                                      <SelectItem value="0">Ninguno</SelectItem>
                                                      <SelectItem value="1">1 lateral</SelectItem>
                                                      <SelectItem value="2">2 laterales</SelectItem>
                                                    </SelectContent>
                                                  </Select>
                                                </label>
                                                <label className="flex items-center gap-2 text-xs text-white/85 cursor-pointer">
                                                  <input type="checkbox" className="h-4 w-4 accent-green-500" checked={!!pp.regrueso} onChange={(e) => set(i, { regrueso: e.target.checked })} />
                                                  Regrueso adicional
                                                </label>
                                              </div>
                                            )}
                                          </div>
                                        );
                                      })}
                                    </div>
                                    <p className="text-[11px] text-white/45">
                                      Los superiores van siempre sobre el salpicadero (llega a 1,50 m). Con un espacio de {altoEsp.toFixed(2)} m, la altura libre para superiores o para el diseño es de {Math.max(0, altoEsp - 1.5).toFixed(2)} m.
                                    </p>
                                  </div>
                                );
                              })()}
                              {/* Salpicadero alto + laterales del salpicadero (cotizaciones antiguas o sin plano de paredes: todo el mesón) */}
                              {item.kitchenConfig?.countertop.type && (Object.keys(nombresParedesDe(item.kitchenConfig)).length === 0) && (
                                <div className="flex flex-wrap items-center gap-3 pt-1">
                                  <label className="flex items-center gap-2 text-xs sm:text-sm text-white/85 cursor-pointer">
                                    <input
                                      type="checkbox"
                                      checked={item.kitchenConfig?.countertop.incluyeSalpicaderoAlto || false}
                                      onChange={(e) => {
                                        // Una sola actualización (dos seguidas se pisaban y no dejaban desmarcar)
                                        updateKitchenConfig(index, "countertop.incluyeSalpicaderoAlto", e.target.checked);
                                      }}
                                      className="h-4 w-4 accent-green-500"
                                    />
                                    Salpicadero alto (suma el metraje del mesón otra vez)
                                  </label>
                                  {item.kitchenConfig?.countertop.incluyeSalpicaderoAlto && (
                                    <div className="flex items-center gap-2">
                                      <Label className="text-xs text-white/60">Laterales del salpicadero (0.62 × 0.60 m):</Label>
                                      <Select
                                        value={String(item.kitchenConfig?.countertop.cantLateralesSalpicadero || 0)}
                                        onValueChange={(v) => updateKitchenConfig(index, "countertop.cantLateralesSalpicadero", parseInt(v) || 0)}
                                      >
                                        <SelectTrigger className="h-7 w-24 text-xs"><SelectValue /></SelectTrigger>
                                        <SelectContent>
                                          <SelectItem value="0">Ninguno</SelectItem>
                                          <SelectItem value="1">1 lateral</SelectItem>
                                          <SelectItem value="2">2 laterales</SelectItem>
                                        </SelectContent>
                                      </Select>
                                    </div>
                                  )}
                                </div>
                              )}
                              {/* Importado mesón — todos los materiales */}
                              {item.kitchenConfig?.countertop.type && (
                                <div className="flex flex-wrap items-center gap-2 pt-1">
                                  <Label className="text-xs text-white/60 mr-1">Variante:</Label>
                                  <button
                                    type="button"
                                    onClick={() => updateKitchenConfig(index, "countertop.esImportado", false)}
                                    className={`px-2 py-1 rounded text-xs font-medium transition-colors ${!item.kitchenConfig?.countertop.esImportado ? 'bg-green-600 text-white' : 'bg-background text-white/50 hover:text-white/70'}`}
                                  >Standard</button>
                                  <button
                                    type="button"
                                    onClick={() => updateKitchenConfig(index, "countertop.esImportado", true)}
                                    className={`px-2 py-1 rounded text-xs font-medium transition-colors ${item.kitchenConfig?.countertop.esImportado ? 'bg-amber-600 text-white' : 'bg-background text-white/50 hover:text-white/70'}`}
                                  >Importado</button>
                                  {item.kitchenConfig?.countertop.esImportado && (
                                    <div className="flex items-center gap-1">
                                      <span className="text-xs text-white/50">$/ml</span>
                                      <Input
                                        type="number"
                                        step="50000"
                                        min="0"
                                        placeholder="Precio/ml"
                                        value={item.kitchenConfig?.countertop.precioImportadoML || ""}
                                        onChange={(e) => updateKitchenConfig(index, "countertop.precioImportadoML", parseInt(e.target.value) || 0)}
                                        className="h-7 w-32 text-xs"
                                      />
                                    </div>
                                  )}
                                </div>
                              )}
                              {/* Lavaplatos del mesón principal */}
                              {item.kitchenConfig?.countertop.type && (
                                <LavaplatosSelector
                                  value={item.kitchenConfig?.countertop as any}
                                  onChange={(tipo, precio) => updateKitchenConfig(index, "__multi", { "countertop.lavaplatosTipo": tipo, "countertop.lavaprecio": precio })}
                                />
                              )}
                            </div>
                            )}

                            {/* 5. Isla - Para cocinas completas y puertas_tapas */}
                            {!['frente_pll', 'solo_superiores', 'solo_inferiores'].includes(item.kitchenConfig?.shape || '') && (
                            <div className="bg-card rounded-lg p-3 sm:p-4 border border-[rgba(106,207,199,0.12)] space-y-2 sm:space-y-3">
                              <div className="flex items-center space-x-2">
                                <input
                                  type="checkbox"
                                  id={`islandEnabled-${index}`}
                                  checked={item.kitchenConfig?.island.enabled || false}
                                  onChange={(e) => updateKitchenConfig(index, "island.enabled", e.target.checked)}
                                  className="h-4 w-4 accent-blue-500"
                                />
                                <Label htmlFor={`islandEnabled-${index}`} className="text-xs sm:text-sm font-semibold text-white/85 cursor-pointer flex items-center gap-2">
                                  <LayoutGrid className="h-3 w-3 sm:h-4 sm:w-4 text-blue-500" />
                                  Isla
                                </Label>
                              </div>
                              
                              {item.kitchenConfig?.island.enabled && (
                                <div className="pl-4 sm:pl-6 space-y-2">
                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                    <div>
                                      <Label>Metros de isla (ml)</Label>
                                      <NumberField
                                        type="number"
                                        step="0.01"
                                        value={item.kitchenConfig?.island.meters || ""}
                                        onChange={(e) => updateKitchenConfig(index, "island.meters", parseFloat(e.target.value) || 0)}
                                        placeholder="0.00"
                                      />
                                    </div>
                                    <div>
                                      <Label>Tipo de mesón</Label>
                                      <Select 
                                        value={item.kitchenConfig?.island.countertopType || ""} 
                                        onValueChange={(value) => updateKitchenConfig(index, "island.countertopType", value)}
                                      >
                                        <SelectTrigger>
                                          <SelectValue placeholder="Tipo" />
                                        </SelectTrigger>
                                        <SelectContent>
                                          <SelectItem value="granito">Granito</SelectItem>
                                          <SelectItem value="quarzone">Quarzone</SelectItem>
                                          <SelectItem value="sinterizado">Sinterizado</SelectItem>
                                        </SelectContent>
                                      </Select>
                                    </div>
                                  </div>
                                  {/* Fondo isla */}
                                  <div>
                                    <Label className="text-xs text-white/70">Profundidad (fondo) del mesón</Label>
                                    <Select
                                      value={item.kitchenConfig?.island.depthSurcharge || "none"}
                                      onValueChange={(value) => updateKitchenConfig(index, "island.depthSurcharge", value)}
                                    >
                                      <SelectTrigger className="h-8 text-xs">
                                        <SelectValue />
                                      </SelectTrigger>
                                      <SelectContent>
                                        <SelectItem value="none">≤62cm — sin recargo</SelectItem>
                                        <SelectItem value="30percent">63-90cm — +30%</SelectItem>
                                        <SelectItem value="40percent">91-100cm — +40%</SelectItem>
                                        <SelectItem value="double">101-120cm — ×2</SelectItem>
                                      </SelectContent>
                                    </Select>
                                  </div>
                                  {/* Importado isla */}
                                  {item.kitchenConfig?.island.countertopType && (
                                    <div className="flex flex-wrap items-center gap-2">
                                      <Label className="text-xs text-white/60 mr-1">Variante:</Label>
                                      <button
                                        type="button"
                                        onClick={() => updateKitchenConfig(index, "island.esImportado", false)}
                                        className={`px-2 py-1 rounded text-xs font-medium transition-colors ${!item.kitchenConfig?.island.esImportado ? 'bg-green-600 text-white' : 'bg-background text-white/50 hover:text-white/70'}`}
                                      >Standard</button>
                                      <button
                                        type="button"
                                        onClick={() => updateKitchenConfig(index, "island.esImportado", true)}
                                        className={`px-2 py-1 rounded text-xs font-medium transition-colors ${item.kitchenConfig?.island.esImportado ? 'bg-amber-600 text-white' : 'bg-background text-white/50 hover:text-white/70'}`}
                                      >Importado</button>
                                      {item.kitchenConfig?.island.esImportado && (
                                        <div className="flex items-center gap-1">
                                          <span className="text-xs text-white/50">$/ml</span>
                                          <Input
                                            type="number"
                                            step="50000"
                                            min="0"
                                            placeholder="Precio/ml"
                                            value={item.kitchenConfig?.island.precioImportadoML || ""}
                                            onChange={(e) => updateKitchenConfig(index, "island.precioImportadoML", parseInt(e.target.value) || 0)}
                                            className="h-7 w-32 text-xs"
                                          />
                                        </div>
                                      )}
                                    </div>
                                  )}
                                  {/* Laterales y regrueso separados */}
                                  <div className="grid grid-cols-2 gap-2">
                                    <div className="flex items-center space-x-2">
                                      <Label className="text-sm font-normal">Laterales (0,90 ml c/u):</Label>
                                      <Select
                                        value={String(cantLateralesIsla(item.kitchenConfig?.island))}
                                        onValueChange={(v) => updateKitchenConfig(index, "island.cantLateralesIsla", parseInt(v) || 0)}
                                      >
                                        <SelectTrigger className="h-7 w-28 text-xs"><SelectValue /></SelectTrigger>
                                        <SelectContent>
                                          <SelectItem value="0">Ninguno</SelectItem>
                                          <SelectItem value="1">1 lateral</SelectItem>
                                          <SelectItem value="2">2 laterales</SelectItem>
                                        </SelectContent>
                                      </Select>
                                    </div>
                                    <div className="flex items-center space-x-2">
                                      <input type="checkbox" id={`islandRegrueso-${index}`}
                                        checked={item.kitchenConfig?.island.incluyeRegrueso ?? false}
                                        onChange={(e) => updateKitchenConfig(index, "island.incluyeRegrueso", e.target.checked)}
                                        className="h-4 w-4" />
                                      <Label htmlFor={`islandRegrueso-${index}`} className="text-sm font-normal cursor-pointer">Regrueso (+0.90ml)</Label>
                                    </div>
                                  </div>
                                  <div className="flex items-center space-x-2">
                                    <input type="checkbox" id={`islandSalpicadero-${index}`}
                                      checked={item.kitchenConfig?.island.incluyeSalpicaderoAlto ?? false}
                                      onChange={(e) => updateKitchenConfig(index, "island.incluyeSalpicaderoAlto", e.target.checked)}
                                      className="h-4 w-4" />
                                    <Label htmlFor={`islandSalpicadero-${index}`} className="text-sm font-normal cursor-pointer">Salpicadero alto de 60 cm (se cobra aparte)</Label>
                                  </div>
                                  <div className="flex items-center space-x-2">
                                    <input type="checkbox" id={`islandSalpicaderoBajo-${index}`}
                                      checked={(item.kitchenConfig?.island as any)?.incluyeSalpicaderoBajo ?? false}
                                      onChange={(e) => updateKitchenConfig(index, "island.incluyeSalpicaderoBajo", e.target.checked)}
                                      className="h-4 w-4" />
                                    <Label htmlFor={`islandSalpicaderoBajo-${index}`} className="text-sm font-normal cursor-pointer">Salpicadero bajo de 10 cm (incluido; solo si va pegada a un muro)</Label>
                                  </div>
                                  {/* Lavaplatos isla */}
                                  <LavaplatosSelector
                                    value={item.kitchenConfig?.island as any}
                                    onChange={(tipo, precio) => updateKitchenConfig(index, "__multi", { "island.lavaplatosTipo": tipo, "island.lavaprecio": precio })}
                                  />
                                  {/* LED isla */}
                                  <div className="space-y-1">
                                    <div className="flex items-center space-x-2">
                                      <input type="checkbox" id={`islandLed-${index}`}
                                        checked={item.kitchenConfig?.island.incluyeLedIsla ?? false}
                                        onChange={(e) => updateKitchenConfig(index, "island.incluyeLedIsla", e.target.checked)}
                                        className="h-4 w-4" />
                                      <Label htmlFor={`islandLed-${index}`} className="text-sm font-normal cursor-pointer">Luz LED isla</Label>
                                    </div>
                                    {item.kitchenConfig?.island.incluyeLedIsla && (
                                      <div className="flex items-center gap-2 pl-6">
                                        <Input type="number" step="0.01"
                                          value={item.kitchenConfig?.island.ledMLIsla ?? ""}
                                          onChange={(e) => updateKitchenConfig(index, "island.ledMLIsla", parseFloat(e.target.value) || 0)}
                                          placeholder="0.00" className="h-7 w-20 text-xs" />
                                        <span className="text-xs text-white/60">ml</span>
                                      </div>
                                    )}
                                  </div>
                                  {/* Módulos descriptivos isla */}
                                  <div>
                                    <Label className="text-xs text-white/60 block mb-1">Módulos (solo descriptivos)</Label>
                                    <div className="grid grid-cols-3 gap-1">
                                      {([
                                        ['moduloAlmacInf', 'Almacenamiento'],   // la isla no lleva esquinero superior ni extractor
                                        ['moduloMicroondas', 'Microondas'],
                                        ['especiero', 'Especiero'],
                                        ['botellero', 'Botellero'],
                                        ['moduloRepisa', 'Repisa'],
                                        ['cajoneroTriple', 'Caj. triple'],
                                        ['cajoneroDoble', 'Caj. doble'],
                                        ['basurero', 'Basurero'],
                                      ] as [string, string][]).map(([key, label]) => (
                                        <div key={key} className="flex items-center gap-1">
                                          <input type="checkbox"
                                            id={`isla-mod-${index}-${key}`}
                                            checked={(item.kitchenConfig?.island.modulosDescriptivos as any)?.[key] ?? false}
                                            onChange={(e) => updateKitchenConfig(index, `island.modulosDescriptivos.${key}`, e.target.checked)}
                                            className="h-3 w-3" />
                                          <Label htmlFor={`isla-mod-${index}-${key}`} className="text-xs cursor-pointer">{label}</Label>
                                        </div>
                                      ))}
                                    </div>
                                  </div>
                                </div>
                              )}
                            </div>
                            )}

                            {/* 6. Barra - Para cocinas completas y puertas_tapas */}
                            {!['frente_pll', 'solo_superiores', 'solo_inferiores'].includes(item.kitchenConfig?.shape || '') && (
                            <div className="bg-card rounded-lg p-3 sm:p-4 border border-purple-500/20 space-y-2 sm:space-y-3">
                              <div className="flex items-center space-x-2">
                                <input
                                  type="checkbox"
                                  id={`barEnabled-${index}`}
                                  checked={item.kitchenConfig?.bar.enabled || false}
                                  onChange={(e) => updateKitchenConfig(index, "bar.enabled", e.target.checked)}
                                  className="h-4 w-4 accent-purple-500"
                                />
                                <Label htmlFor={`barEnabled-${index}`} className="text-xs sm:text-sm font-semibold text-white/85 cursor-pointer flex items-center gap-2">
                                  <Ruler className="h-3 w-3 sm:h-4 sm:w-4 text-purple-500" />
                                  Barra
                                </Label>
                              </div>
                              
                              {item.kitchenConfig?.bar.enabled && (
                                <div className="pl-4 sm:pl-6 space-y-2">
                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                    <div>
                                      <Label>Metros de barra (ml)</Label>
                                      <NumberField
                                        type="number"
                                        step="0.01"
                                        value={item.kitchenConfig?.bar.meters || ""}
                                        onChange={(e) => updateKitchenConfig(index, "bar.meters", parseFloat(e.target.value) || 0)}
                                        placeholder="0.00"
                                      />
                                    </div>
                                    <div>
                                      <Label>Tipo de mesón</Label>
                                      <Select 
                                        value={item.kitchenConfig?.bar.countertopType || ""} 
                                        onValueChange={(value) => updateKitchenConfig(index, "bar.countertopType", value)}
                                      >
                                        <SelectTrigger>
                                          <SelectValue placeholder="Tipo" />
                                        </SelectTrigger>
                                        <SelectContent>
                                          <SelectItem value="granito">Granito</SelectItem>
                                          <SelectItem value="quarzone">Quarzone</SelectItem>
                                          <SelectItem value="sinterizado">Sinterizado</SelectItem>
                                        </SelectContent>
                                      </Select>
                                    </div>
                                  </div>
                                  {/* Herraje de hierro: armazón anclado a pared y suelo que sostiene el mesón y el lateral (viene marcado) */}
                                  <div className="space-y-1">
                                    <div className="flex items-center space-x-2">
                                      <input
                                        type="checkbox"
                                        id={`barHerraje-${index}`}
                                        checked={item.kitchenConfig?.bar.incluyeHerraje || false}
                                        onChange={(e) => updateKitchenConfig(index, "bar.incluyeHerraje", e.target.checked)}
                                        className="h-4 w-4"
                                      />
                                      <Label htmlFor={`barHerraje-${index}`} className="text-sm font-normal cursor-pointer">
                                        Herraje de hierro (armazón a pared y suelo) — {formatPrice(getPrice('BARRA_HERRAJE'))} por 1,20 m (proporcional al largo)
                                      </Label>
                                    </div>
                                    {item.kitchenConfig?.bar.incluyeHerraje && (
                                      <div className="pl-6 space-y-1">
                                        <div className="flex items-center gap-2">
                                          <Label className="text-sm text-white/70">Altura de la barra:</Label>
                                          <Input
                                            type="number"
                                            step="1"
                                            value={item.kitchenConfig?.bar.barraAlturaLateral ?? 90}
                                            onChange={(e) => updateKitchenConfig(index, "bar.barraAlturaLateral", parseInt(e.target.value) || 90)}
                                            className="h-8 w-20"
                                          />
                                          <span className="text-sm text-white/60">cm</span>
                                        </div>
                                        <p className="text-[11px] text-white/45">
                                          Con herraje la piedra lleva: largo de la barra + lateral + regrueso interior (los dos de la altura indicada).
                                          Herraje de {item.kitchenConfig?.bar.meters || 0} ml: {formatPrice(precioHerrajeBarra(item.kitchenConfig?.bar.meters || 0))}.
                                        </p>
                                      </div>
                                    )}
                                  </div>
                                  <div className="flex items-center space-x-2">
                                    <input type="checkbox" id={`barSalpicaderoBajo-${index}`}
                                      checked={(item.kitchenConfig?.bar as any)?.incluyeSalpicaderoBajo ?? false}
                                      onChange={(e) => updateKitchenConfig(index, "bar.incluyeSalpicaderoBajo", e.target.checked)}
                                      className="h-4 w-4" />
                                    <Label htmlFor={`barSalpicaderoBajo-${index}`} className="text-sm font-normal cursor-pointer">Salpicadero bajo de 10 cm (incluido; solo si va pegada a un muro)</Label>
                                  </div>
                                  {/* Pedestal: una pata metálica que sostiene la barra; con pedestal solo lleva el mesón superior (sin lateral) */}
                                  <div className="space-y-1">
                                    <div className="flex items-center space-x-2">
                                      <input
                                        type="checkbox"
                                        id={`barPedestal-${index}`}
                                        checked={item.kitchenConfig?.bar.incluyePedestal || false}
                                        onChange={(e) => updateKitchenConfig(index, "bar.incluyePedestal", e.target.checked)}
                                        className="h-4 w-4"
                                      />
                                      <Label htmlFor={`barPedestal-${index}`} className="text-sm font-normal cursor-pointer">
                                        Pedestal (pata metálica) — {formatPrice(getPrice('BARRA_PEDESTAL'))} c/u
                                      </Label>
                                    </div>
                                    {item.kitchenConfig?.bar.incluyePedestal && (
                                      <div className="flex items-center gap-2 pl-6">
                                        <Label className="text-sm text-white/70">Cantidad:</Label>
                                        <Input
                                          type="number" min="1" step="1"
                                          value={item.kitchenConfig?.bar.cantPedestales ?? 1}
                                          onChange={(e) => updateKitchenConfig(index, "bar.cantPedestales", Math.max(1, parseInt(e.target.value) || 1))}
                                          className="h-8 w-20"
                                        />
                                      </div>
                                    )}
                                    {item.kitchenConfig?.bar.incluyePedestal && !item.kitchenConfig?.bar.incluyeHerraje && (
                                      <p className="pl-6 text-[11px] text-white/45">Con pedestal y sin herraje la barra lleva solo el mesón superior (sin lateral).</p>
                                    )}
                                  </div>
                                  {/* Mesón importado */}
                                  {item.kitchenConfig?.bar.countertopType && (
                                    <div className="space-y-1">
                                      <div className="flex items-center space-x-2">
                                        <input
                                          type="checkbox"
                                          id={`barImportado-${index}`}
                                          checked={item.kitchenConfig?.bar.esImportado || false}
                                          onChange={(e) => updateKitchenConfig(index, "bar.esImportado", e.target.checked)}
                                          className="h-4 w-4"
                                        />
                                        <Label htmlFor={`barImportado-${index}`} className="text-sm font-normal cursor-pointer">
                                          Mesón importado
                                        </Label>
                                      </div>
                                      {item.kitchenConfig?.bar.esImportado && (
                                        <div className="flex items-center gap-2 pl-6">
                                          <Label className="text-sm text-white/70">Precio/ml:</Label>
                                          <Input
                                            type="number"
                                            step="1000"
                                            value={item.kitchenConfig?.bar.precioImportadoML ?? ""}
                                            onChange={(e) => updateKitchenConfig(index, "bar.precioImportadoML", parseFloat(e.target.value) || undefined)}
                                            placeholder="precio/ml"
                                            className="h-8 w-32"
                                          />
                                        </div>
                                      )}
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                            )}

                            {/* 7. Luz LED (opcional) - Solo para cocinas completas, frente_pll y solo_superiores */}
                            {!['solo_inferiores', 'puertas_tapas'].includes(item.kitchenConfig?.shape || '') && (
                            <div className="bg-card rounded-lg p-3 sm:p-4 border border-[rgba(106,207,199,0.12)] space-y-2">
                              <Label className="text-xs sm:text-sm font-semibold text-white/85 flex items-center gap-2">
                                <Lightbulb className="h-3 w-3 sm:h-4 sm:w-4 text-amber-500" />
                                Luz LED - $180,000/ml
                              </Label>
                              <NumberField
                                type="number"
                                step="0.01"
                                value={item.kitchenConfig?.ledLighting || ""}
                                onChange={(e) => updateKitchenConfig(index, "ledLighting", parseFloat(e.target.value) || 0)}
                                placeholder="Dejar en 0 si no lleva LED"
                                className="bg-card border-[rgba(106,207,199,0.18)]"
                              />
                            </div>
                            )}

                            {/* 8. Pintado Puertas Alto Brillo */}
                            {!(item.kitchenConfig as any)?.modulePlan?.enabled && (
                            <div className="bg-card rounded-lg p-3 sm:p-4 border border-[rgba(106,207,199,0.12)] space-y-2 sm:space-y-3">
                              <div className="flex items-center space-x-2">
                                <input
                                  type="checkbox"
                                  id={`paintedDoors-${index}`}
                                  checked={item.kitchenConfig?.paintedDoors?.enabled || false}
                                  onChange={(e) => {
                                    const enabling = e.target.checked;
                                    const ni = [...items];
                                    const cfgPD = structuredClone(ni[index].kitchenConfig!);
                                    ni[index] = { ...ni[index], kitchenConfig: cfgPD };
                                    cfgPD.paintedDoors = { ...(cfgPD.paintedDoors || { enabled:false,upperQty:0,lowerQty:0,pantryQty:0,drawerQty:0,spiceQty:0,golaQty:0 }), enabled: enabling };
                                    if (enabling && (cfgPD as any).modulePlan?.enabled) {
                                      Object.assign(cfgPD.paintedDoors, planPaintedQtys(cfgPD));
                                    } else if (enabling) {
                                      const km2 = cfgPD.kitchenModules || {};
                                      const sm2 = cfgPD.specialModules || {};
                                      const q2 = (v: any) => typeof v === 'boolean' ? (v ? 1 : 0) : (v || 0);
                                      const P: Record<string, number[]> = {
                                        // [superior, inferior, alacena, cajón, especiero, gola]
                                        esquineroSuperior:         [1,0,0,0,0,0],
                                        moduloAlmacSup:            [2,0,0,0,0,1],
                                        moduloRepisa:              [6,0,0,0,0,0], // lat+espaldar+piso+techo+2 entrepaños
                                        moduloPlatero:             [2,0,0,0,0,0], // 2 puertas superiores
                                        moduloExtractorMicroondas: [4,0,0,0,0,0], // 2lat+base+techo
                                        especiero:                 [0,0,0,0,1,1],
                                        botellero:                 [0,1,0,0,0,1],
                                        esquinero1x1:              [0,2,0,0,0,0],
                                        cajoneroTriple:            [0,0,0,3,0,1],
                                        cajoneroDoble:             [0,0,0,2,0,1],
                                        basurero:                  [0,1,0,0,0,1],
                                        moduloLavaplatos:           [0,2,0,0,0,1], // 2 puertas + gola
                                        moduloEstufaPuerta:         [0,1,0,0,0,1],
                                        moduloEstufaHorno:         [0,1,0,0,0,1],
                                        moduloAlmacInf:            [0,2,0,0,0,1],
                                        lateralMuebleSuperior:     [1,0,0,0,0,0],
                                        lateralMuebleInferior:     [0,1,0,0,0,0],
                                      };
                                      let up=0,lo=0,al=0,ca=0,es=0,go=0;
                                      for (const [k, arr] of Object.entries(P)) {
                                        const qty = q2((km2 as any)[k]);
                                        up+=qty*arr[0]; lo+=qty*arr[1]; al+=qty*arr[2];
                                        ca+=qty*arr[3]; es+=qty*arr[4]; go+=qty*arr[5];
                                      }
                                      if (sm2.nichoNevecon)      up+=1;
                                      if (sm2.nichoNevera)       up+=1;
                                      if (sm2.alacenaEntrepanos) al+=1;
                                      if (sm2.alacenaHerraje)    al+=1;
                                      if (sm2.torreHornos)       { up+=1; ca+=1; go+=2; }
                                      cfgPD.paintedDoors.upperQty  = up;
                                      cfgPD.paintedDoors.lowerQty  = lo;
                                      cfgPD.paintedDoors.pantryQty = al;
                                      cfgPD.paintedDoors.drawerQty = ca;
                                      cfgPD.paintedDoors.spiceQty  = es;
                                      cfgPD.paintedDoors.golaQty   = go;
                                    }
                                    calculateKitchenTotal(index, ni);
                                  }}
                                  className="h-4 w-4 accent-purple-500"
                                />
                                <Label htmlFor={`paintedDoors-${index}`} className="text-xs sm:text-sm font-semibold text-white/85 cursor-pointer flex items-center gap-2">
                                  <Palette className="h-3 w-3 sm:h-4 sm:w-4 text-purple-500" />
                                  Pintado Puertas Alto Brillo
                                </Label>
                              </div>
                              {item.kitchenConfig?.paintedDoors?.enabled && (item.kitchenConfig as any)?.modulePlan?.enabled && (() => {
                                const q: any = planPaintedQtys(item.kitchenConfig);
                                const rows: Array<[string, number, string]> = [
                                  ["Puertas superiores", q.upperQty, 'PINTADO_SUP'], ["Puertas inferiores", q.lowerQty, 'PINTADO_INF'],
                                  ["Puertas de alacena", q.pantryQty, 'PINTADO_ALACENA'], ["Tapas de cajón", q.drawerQty, 'PINTADO_CAJON'],
                                  ["Tapas de especiero", q.spiceQty, 'PINTADO_ESPECIERO'], ["Tapas pequeña / gola", q.golaQty, 'PINTADO_GOLA'],
                                  ["Laterales grandes", q.lateralQty, 'PINTADO_LATERAL'],
                                ...EXTRA_PAINT.map(e => [e.label, (q.extra && q.extra[e.key]) || 0, e.code] as [string, number, string]),
                                ];
                                const extra = ((item.kitchenConfig as any)?.modulePlan?.extras?.especiales) || 0;
                                return (
                                  <div className="space-y-1.5 text-xs sm:text-sm">
                                    <p className="text-[11px] text-primary/80">Las cantidades salen del plano de módulos (solo lo que va pintado). Para cambiarlas, modifica el plano.</p>
                                    {rows.filter(([, n]) => (n || 0) > 0).map(([label, n, code]) => (
                                      <div key={code} className="flex justify-between rounded bg-black/20 px-2 py-1">
                                        <span className="text-purple-200">{label} <span className="text-white/40">(${getPrice(code).toLocaleString("es-CO")} c/u)</span></span>
                                        <span className="font-mono text-white">{n}</span>
                                      </div>
                                    ))}
                                    {rows.every(([, n]) => !(n > 0)) && <p className="text-white/40">Ninguna pieza marcada para pintar en el plano.</p>}
                                    {extra > 0 && <p className="text-[11px] text-amber-300/80">{extra} pieza(s) especial(es) de diseño: se cotizan aparte, no están en este cobro.</p>}
                                  </div>
                                );
                              })()}
                              {item.kitchenConfig?.paintedDoors?.enabled && !(item.kitchenConfig as any)?.modulePlan?.enabled && (
                                <div className="grid grid-cols-2 gap-2 sm:gap-3 text-xs sm:text-sm">
                                  <div>
                                    <Label className="text-xs text-purple-300">Puertas Superiores ($120,000)</Label>
                                    <Input
                                      type="number"
                                      min="0"
                                      value={item.kitchenConfig?.paintedDoors?.upperQty || ""}
                                      onChange={(e) => {
                                        updateKitchenConfig(index, "paintedDoors.upperQty", parseInt(e.target.value) || 0);
                                      }}
                                      placeholder="0"
                                      className="h-8"
                                    />
                                  </div>
                                  <div>
                                    <Label className="text-xs text-purple-300">Puertas Inferiores ($150,000)</Label>
                                    <Input
                                      type="number"
                                      min="0"
                                      value={item.kitchenConfig?.paintedDoors?.lowerQty || ""}
                                      onChange={(e) => {
                                        updateKitchenConfig(index, "paintedDoors.lowerQty", parseInt(e.target.value) || 0);
                                      }}
                                      placeholder="0"
                                      className="h-8"
                                    />
                                  </div>
                                  <div>
                                    <Label className="text-xs text-purple-300">Puertas Alacena ($250,000)</Label>
                                    <Input
                                      type="number"
                                      min="0"
                                      value={item.kitchenConfig?.paintedDoors?.pantryQty || ""}
                                      onChange={(e) => {
                                        updateKitchenConfig(index, "paintedDoors.pantryQty", parseInt(e.target.value) || 0);
                                      }}
                                      placeholder="0"
                                      className="h-8"
                                    />
                                  </div>
                                  <div>
                                    <Label className="text-xs text-purple-300">Tapas Cajón ($80,000)</Label>
                                    <Input
                                      type="number"
                                      min="0"
                                      value={item.kitchenConfig?.paintedDoors?.drawerQty || ""}
                                      onChange={(e) => {
                                        updateKitchenConfig(index, "paintedDoors.drawerQty", parseInt(e.target.value) || 0);
                                      }}
                                      placeholder="0"
                                      className="h-8"
                                    />
                                  </div>
                                  <div>
                                    <Label className="text-xs text-purple-300">Tapa Especiero ($100,000)</Label>
                                    <Input
                                      type="number"
                                      min="0"
                                      value={item.kitchenConfig?.paintedDoors?.spiceQty || ""}
                                      onChange={(e) => {
                                        updateKitchenConfig(index, "paintedDoors.spiceQty", parseInt(e.target.value) || 0);
                                      }}
                                      placeholder="0"
                                      className="h-8"
                                    />
                                  </div>
                                  <div>
                                    <Label className="text-xs text-purple-300">Tapas Pequeña/Gola ($45,000)</Label>
                                    <Input
                                      type="number"
                                      min="0"
                                      value={item.kitchenConfig?.paintedDoors?.golaQty || ""}
                                      onChange={(e) => {
                                        updateKitchenConfig(index, "paintedDoors.golaQty", parseInt(e.target.value) || 0);
                                      }}
                                      placeholder="0"
                                      className="h-8"
                                    />
                                  </div>
                                </div>
                              )}
                            </div>
                            )}

                            {/* 9. Acabados Especiales - Puertas Aluminio + Vidrio y LED Alacenas */}
                            <div className="bg-card rounded-lg p-3 sm:p-4 border border-[rgba(106,207,199,0.12)] space-y-3">
                              <div className="flex items-center space-x-2">
                                <input
                                  type="checkbox"
                                  id={`specialFinishes-${index}`}
                                  checked={item.kitchenConfig?.specialFinishes?.enabled || false}
                                  onChange={(e) => {
                                    updateKitchenConfig(index, "specialFinishes.enabled", e.target.checked);
                                  }}
                                  className="h-4 w-4 accent-purple-500"
                                />
                                <Label htmlFor={`specialFinishes-${index}`} className="text-xs sm:text-sm font-semibold text-white/85 cursor-pointer flex items-center gap-2">
                                  <Sparkles className="h-3 w-3 sm:h-4 sm:w-4 text-purple-500" />
                                  Acabados Especiales (Aluminio + Vidrio / LED Alacenas)
                                </Label>
                              </div>
                              
                              {item.kitchenConfig?.specialFinishes?.enabled && (
                                <div className="space-y-4 mt-3">
                                  {/* Puertas de Aluminio con Vidrio Ahumado */}
                                  <div className="bg-purple-500/10 p-3 rounded-lg space-y-2">
                                    <Label className="text-xs font-semibold text-purple-300">
                                      Puertas de Aluminio con Vidrio Ahumado - {formatPrice(getPrice('ACABADO_ALUMINIO_VIDRIO_M2'))}/m²
                                    </Label>
                                    <p className="text-xs text-purple-400">
                                      Bisagras adicionales: +1 par (alto mayor a 80cm) o +2 pares (alto mayor a 140cm) a {formatPrice(getPrice('ACABADO_BISAGRA_PAR'))}/par
                                    </p>
                                    
                                    {/* Lista de puertas */}
                                    {(item.kitchenConfig?.specialFinishes?.aluminumGlassDoors || []).map((door, doorIdx) => (
                                      <div key={door.id} className="flex items-center gap-2 bg-card p-2 rounded border">
                                        <span className="text-xs font-medium text-purple-400">#{doorIdx + 1}</span>
                                        <div className="flex-1 grid grid-cols-3 gap-2">
                                          <div>
                                            <Label className="text-xs">Alto (m)</Label>
                                            <NumberField
                                              type="number"
                                              step="0.01"
                                              min="0"
                                              value={door.height || ""}
                                              onChange={(e) => {
                                                const newDoors = [...(item.kitchenConfig?.specialFinishes?.aluminumGlassDoors || [])];
                                                const height = parseFloat(e.target.value) || 0;
                                                const width = newDoors[doorIdx].width;
                                                newDoors[doorIdx] = {
                                                  ...newDoors[doorIdx],
                                                  height,
                                                  squareMeters: height * width,
                                                  extraHinges: height > 1.4 ? 2 : (height > 0.8 ? 1 : 0)
                                                };
                                                updateKitchenConfig(index, "specialFinishes.aluminumGlassDoors", newDoors);
                                              }}
                                              className="h-8"
                                              placeholder="0.70"
                                            />
                                          </div>
                                          <div>
                                            <Label className="text-xs">Ancho (m)</Label>
                                            <NumberField
                                              type="number"
                                              step="0.01"
                                              min="0"
                                              value={door.width || ""}
                                              onChange={(e) => {
                                                const newDoors = [...(item.kitchenConfig?.specialFinishes?.aluminumGlassDoors || [])];
                                                const width = parseFloat(e.target.value) || 0;
                                                const height = newDoors[doorIdx].height;
                                                newDoors[doorIdx] = {
                                                  ...newDoors[doorIdx],
                                                  width,
                                                  squareMeters: height * width,
                                                };
                                                updateKitchenConfig(index, "specialFinishes.aluminumGlassDoors", newDoors);
                                              }}
                                              className="h-8"
                                              placeholder="0.40"
                                            />
                                          </div>
                                          <div>
                                            <Label className="text-xs">Cantidad</Label>
                                            <NumberField
                                              type="number"
                                              step="1"
                                              min="1"
                                              value={(door as any).qty || 1}
                                              onChange={(e) => {
                                                const newDoors = [...(item.kitchenConfig?.specialFinishes?.aluminumGlassDoors || [])];
                                                const qty = Math.max(1, Math.floor(parseFloat(e.target.value) || 1));
                                                newDoors[doorIdx] = { ...newDoors[doorIdx], qty } as any;
                                                updateKitchenConfig(index, "specialFinishes.aluminumGlassDoors", newDoors);
                                              }}
                                              className="h-8"
                                              placeholder="1"
                                            />
                                          </div>
                                        </div>
                                        <div className="text-xs text-right min-w-[80px]">
                                          <div className="text-purple-400 font-medium">{r2((door.squareMeters || 0) * ((door as any).qty || 1))} m²</div>
                                          {((door as any).qty || 1) > 1 && <div className="text-white/45">{(door as any).qty} und</div>}
                                          {door.extraHinges > 0 && (
                                            <div className="text-orange-500">+{door.extraHinges * ((door as any).qty || 1)} par{door.extraHinges * ((door as any).qty || 1) > 1 ? 'es' : ''}</div>
                                          )}
                                        </div>
                                        <Button
                                          type="button"
                                          variant="ghost"
                                          size="sm"
                                          onClick={() => {
                                            const newDoors = (item.kitchenConfig?.specialFinishes?.aluminumGlassDoors || []).filter((_, i) => i !== doorIdx);
                                            updateKitchenConfig(index, "specialFinishes.aluminumGlassDoors", newDoors);
                                          }}
                                          className="text-red-500 hover:text-red-300 h-8 w-8 p-0"
                                        >
                                          <Trash2 className="h-4 w-4" />
                                        </Button>
                                      </div>
                                    ))}
                                    
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="sm"
                                      onClick={() => {
                                        const newDoor = {
                                          id: `door-${Date.now()}`,
                                          qty: 1,
                                          height: 0,
                                          width: 0,
                                          squareMeters: 0,
                                          extraHinges: 0
                                        };
                                        const newDoors = [...(item.kitchenConfig?.specialFinishes?.aluminumGlassDoors || []), newDoor];
                                        updateKitchenConfig(index, "specialFinishes.aluminumGlassDoors", newDoors);
                                      }}
                                      className="w-full border-purple-500/30 text-purple-400 hover:bg-purple-500/10"
                                    >
                                      <Plus className="h-4 w-4 mr-1" /> Agregar Puerta
                                    </Button>
                                  </div>
                                  
                                  {/* LED para Alacenas */}
                                  <div className="bg-amber-500/10 p-3 rounded-lg space-y-2">
                                    <div className="flex items-center space-x-2">
                                      <input
                                        type="checkbox"
                                        id={`specialLed-${index}`}
                                        checked={item.kitchenConfig?.specialFinishes?.ledLighting?.enabled || false}
                                        onChange={(e) => {
                                          updateKitchenConfig(index, "specialFinishes.ledLighting.enabled", e.target.checked);
                                        }}
                                        className="h-4 w-4 accent-amber-500"
                                      />
                                      <Label htmlFor={`specialLed-${index}`} className="text-xs font-semibold text-amber-300 cursor-pointer">
                                        <Lightbulb className="inline h-3 w-3 mr-1" />
                                        Luz LED para Alacenas - {formatPrice(getPrice('LED_ML'))}/ml
                                      </Label>
                                    </div>
                                    {item.kitchenConfig?.specialFinishes?.ledLighting?.enabled && (
                                      <div className="flex items-center gap-2 ml-6">
                                        <Label className="text-xs">Metros lineales:</Label>
                                        <NumberField
                                          type="number"
                                          step="0.01"
                                          min="0"
                                          value={item.kitchenConfig?.specialFinishes?.ledLighting?.meters || ""}
                                          onChange={(e) => {
                                            updateKitchenConfig(index, "specialFinishes.ledLighting.meters", parseFloat(e.target.value) || 0);
                                          }}
                                          className="w-24 h-8"
                                          placeholder="0"
                                        />
                                        <span className="text-xs text-amber-400">
                                          = {formatPrice((item.kitchenConfig?.specialFinishes?.ledLighting?.meters || 0) * getPrice('LED_ML'))}
                                        </span>
                                      </div>
                                    )}
                                  </div>
                                </div>
                              )}
                            </div>

                            {/* 10. Transporte e imprevistos - Opcional y editable */}
                            <div className={`flex flex-col gap-2 p-3 rounded ${item.includesFixedCosts ? 'bg-green-500/15 border border-green-300' : 'bg-amber-500/10'}`}>
                              <div className="flex items-center space-x-2">
                                <input
                                  type="checkbox"
                                  id={`fixedCosts-${index}`}
                                  checked={item.includesFixedCosts || false}
                                  onChange={(e) => {
                                    const newItems = [...items];
                                    const fixedAmount = newItems[index].fixedCostsAmount ?? 600000;
                                    
                                    if (e.target.checked) {
                                      // Sumar el transporte al total
                                      newItems[index].totalPrice = newItems[index].totalPrice + fixedAmount;
                                      if (newItems[index].fixedCostsAmount === undefined) {
                                        newItems[index].fixedCostsAmount = 600000;
                                      }
                                    } else {
                                      // Restar el transporte del total
                                      newItems[index].totalPrice = Math.max(0, newItems[index].totalPrice - fixedAmount);
                                    }
                                    
                                    newItems[index].includesFixedCosts = e.target.checked;
                                    setItems(newItems);
                                  }}
                                  className="h-4 w-4 rounded border-white/[0.15] text-primary focus:ring-primary"
                                />
                                <Label htmlFor={`fixedCosts-${index}`} className="text-sm font-normal cursor-pointer">
                                  <Truck className="inline h-4 w-4 mr-1" />
                                  Incluye transporte e imprevistos
                                </Label>
                              </div>
                              {item.includesFixedCosts && (
                                <div className="flex items-center gap-2 ml-6">
                                  <Label className="text-sm text-muted-foreground">Monto:</Label>
                                  <Input
                                    type="number"
                                    value={item.fixedCostsAmount ?? 600000}
                                    onChange={(e) => {
                                      const newItems = [...items];
                                      const oldAmount = newItems[index].fixedCostsAmount ?? 600000;
                                      const newAmount = e.target.value === '' ? 0 : parseFloat(e.target.value);
                                      // Actualizar el total: restar el monto anterior y sumar el nuevo
                                      newItems[index].totalPrice = newItems[index].totalPrice - oldAmount + newAmount;
                                      newItems[index].fixedCostsAmount = newAmount;
                                      setItems(newItems);
                                    }}
                                    className="w-32 h-8"
                                    min="0"
                                    step="10000"
                                  />
                                  <span className="text-sm text-gray-500">({formatPrice(item.fixedCostsAmount ?? 600000)})</span>
                                </div>
                              )}
                            </div>

                            {/* Total calculado */}
                            <div className="p-3 sm:p-4 bg-green-500/10 rounded">
                              <p className="text-sm sm:text-lg font-bold text-green-300">
                                Total Cocina: {formatPrice(item.totalPrice)}
                              </p>
                              {(() => {
                                const bd = kitchenBreakdown[index];
                                if (!bd || bd.length === 0) {
                                  return (
                                    <button type="button" onClick={() => calculateKitchenTotal(index)}
                                      className="mt-2 text-xs underline text-primary hover:text-primary/80">
                                      Calcular el desglose de valores (verifica que el total no cambie)
                                    </button>
                                  );
                                }
                                const sum = bd.reduce((a, b) => a + b.amount, 0);
                                if (Math.abs(sum - item.totalPrice) > 1) {
                                  return <p className="text-xs text-amber-300 mt-1">Desglose desactualizado: cambia cualquier campo para recalcular.</p>;
                                }
                                return (
                                  <div className="mt-2 space-y-0.5 text-xs text-white/70">
                                    {bd.map((b, i) => (
                                      <div key={i} className="flex justify-between gap-4"><span>{b.label}</span><span>{formatPrice(b.amount)}</span></div>
                                    ))}
                                    <label className="flex items-center gap-2 pt-2 text-xs text-white/80 cursor-pointer">
                                      <input type="checkbox" className="h-4 w-4 accent-primary" checked={(item.kitchenConfig as any)?.mostrarDesglose !== false}
                                        onChange={(e) => updateKitchenConfig(index, "mostrarDesglose", e.target.checked)} />
                                      Mostrar este desglose de valores al cliente en el PDF
                                    </label>
                                  </div>
                                );
                              })()}
                            </div>

                            {/* Notas adicionales — aparecen en la descripción del PDF */}
                            <div className="space-y-2">
                              <Label className="text-sm font-medium text-white/60">
                                Notas adicionales <span className="text-xs text-gray-400 font-normal">(aparecen en el PDF)</span>
                              </Label>
                              <Textarea
                                value={item.kitchenConfig?.notes || ""}
                                onChange={(e) => updateKitchenConfig(index, "notes", e.target.value)}
                                placeholder="Ej: color de puertas, acabado especial, materiales adicionales..."
                                rows={2}
                                className="text-sm bg-card border-[rgba(106,207,199,0.18)] text-white/85"
                              />
                            </div>

                            {/* Descripción auto-generada (editable) */}
                            <div>
                              <Label className="text-sm font-medium text-muted-foreground block mb-1">
                                Descripción del ítem <span className="text-xs text-gray-400 font-normal">(auto-generada — editable)</span>
                              </Label>
                              <Textarea
                                value={item.description}
                                onChange={(e) => updateItem(index, "description", e.target.value)}
                                placeholder="La descripción se genera automáticamente al configurar la cocina…"
                                rows={3}
                                className="text-sm bg-card border-[rgba(106,207,199,0.18)] text-white/85"
                              />
                            </div>
                          </div>
                        )}

                        {/* Campos dinámicos para HERRAJES */}
                        {item.itemType === "herrajes" && (() => {
                          return (
                          <>
                          <HardwareSelectorForQuotation
                            itemIndex={index}
                            selectedHardware={item.hardwareSelections || []}
                            onHardwareChange={(selections: HardwareSelection[]) => {
                              // Calcular el total directamente con las nuevas selecciones
                              let total = selections.reduce((sum, s) => sum + s.subtotal, 0);
                              // Incluir transporte si está marcado (usar monto editable)
                              if (items[index].includesFixedCosts) {
                                total += (items[index].fixedCostsAmount || 600000);
                              }
                              // Actualizar ambos campos juntos
                              const newItems = [...items];
                              newItems[index] = { 
                                ...newItems[index], 
                                hardwareSelections: selections,
                                totalPrice: total 
                              };
                              setItems(newItems);
                            }}
                          />
                          
                          {/* Checkbox de transporte para herrajes */}
                          <div className="flex items-center space-x-2 mt-4 flex-wrap gap-2">
                            <input
                              type="checkbox"
                              id={`fixedCosts-herrajes-${index}`}
                              checked={item.includesFixedCosts || false}
                              onChange={(e) => {
                                const newItems = [...items];
                                const hardwareTotal = (newItems[index].hardwareSelections || []).reduce((sum, s) => sum + s.subtotal, 0);
                                const fixedAmount = newItems[index].fixedCostsAmount ?? 600000;
                                
                                if (e.target.checked) {
                                  newItems[index].totalPrice = hardwareTotal + fixedAmount;
                                  // Inicializar fixedCostsAmount si no existe
                                  if (newItems[index].fixedCostsAmount === undefined) {
                                    newItems[index].fixedCostsAmount = 600000;
                                  }
                                } else {
                                  newItems[index].totalPrice = hardwareTotal;
                                }
                                
                                newItems[index].includesFixedCosts = e.target.checked;
                                setItems(newItems);
                              }}
                              className="h-4 w-4 rounded border-white/[0.15] text-primary focus:ring-primary"
                            />
                            <Label htmlFor={`fixedCosts-herrajes-${index}`} className="text-sm font-normal cursor-pointer">
                              Incluye transporte e imprevistos
                            </Label>
                            {item.includesFixedCosts && (
                              <Input
                                type="number"
                                value={item.fixedCostsAmount ?? 600000}
                                onChange={(e) => {
                                  const newItems = [...items];
                                  const hardwareTotal = (newItems[index].hardwareSelections || []).reduce((sum, s) => sum + s.subtotal, 0);
                                  const newAmount = e.target.value === '' ? 0 : parseFloat(e.target.value);
                                  newItems[index].totalPrice = hardwareTotal + newAmount;
                                  newItems[index].fixedCostsAmount = newAmount;
                                  setItems(newItems);
                                }}
                                className="w-32 h-8"
                                placeholder="Monto"
                                min="0"
                              />
                            )}
                          </div>
                          </>
                          );
                        })()}

                        {/* Campos dinámicos para ACABADOS ESPECIALES */}
                        {item.itemType === "acabados_especiales" && (
                          <div className="space-y-4 p-4 bg-[rgba(106,207,199,0.05)] rounded-xl border border-[rgba(106,207,199,0.12)]">
                            <h3 className="font-semibold text-base text-white/85 flex items-center gap-2">
                              <Sparkles className="h-5 w-5 text-primary" />
                              Configuración de Acabados Especiales
                            </h3>
                            
                            {/* Puertas de Aluminio con Vidrio Ahumado */}
                            <div className="bg-card rounded-lg p-4 border border-[rgba(106,207,199,0.12)] space-y-3">
                              <Label className="text-sm font-semibold text-white/85 flex items-center gap-2">
                                <DoorOpen className="h-4 w-4 text-primary" />
                                Puertas de Aluminio con Vidrio Ahumado - {formatPrice(getPrice('ACABADO_ALUMINIO_VIDRIO_M2'))}/m²
                              </Label>
                              <p className="text-xs text-white/45">
                                Bisagras adicionales: +1 par (alto mayor a 80cm) o +2 pares (alto mayor a 140cm) a {formatPrice(getPrice('ACABADO_BISAGRA_PAR'))}/par
                              </p>
                              
                              {/* Lista de puertas */}
                              {(item.acabadosConfig?.aluminumGlassDoors || []).map((door: any, doorIdx: number) => {
                                const sqm = (door.height || 0) * (door.width || 0);
                                const extraHinges = door.height > 1.4 ? 2 : (door.height > 0.8 ? 1 : 0);
                                return (
                                  <div key={doorIdx} className="flex flex-wrap items-center gap-2 p-3 bg-primary/10 rounded-lg">
                                    <span className="text-sm font-medium text-teal-300">Puerta #{doorIdx + 1}</span>
                                    <div className="flex items-center gap-1">
                                      <NumberField
                                        type="number"
                                        step="0.01"
                                        placeholder="Alto (m)"
                                        value={door.height || ''}
                                        onChange={(e) => {
                                          const newItems = [...items];
                                          const doors = [...(newItems[index].acabadosConfig?.aluminumGlassDoors || [])];
                                          doors[doorIdx] = { ...doors[doorIdx], height: parseFloat(e.target.value) || 0 };
                                          newItems[index].acabadosConfig = { ...newItems[index].acabadosConfig, aluminumGlassDoors: doors };
                                          // Recalcular total
                                          newItems[index].totalPrice = calculateAcabadosTotal(newItems[index]);
                                          setItems(newItems);
                                        }}
                                        className="w-20 h-8 text-sm"
                                      />
                                      <span className="text-white/40">×</span>
                                      <NumberField
                                        type="number"
                                        step="0.01"
                                        placeholder="Ancho (m)"
                                        value={door.width || ''}
                                        onChange={(e) => {
                                          const newItems = [...items];
                                          const doors = [...(newItems[index].acabadosConfig?.aluminumGlassDoors || [])];
                                          doors[doorIdx] = { ...doors[doorIdx], width: parseFloat(e.target.value) || 0 };
                                          newItems[index].acabadosConfig = { ...newItems[index].acabadosConfig, aluminumGlassDoors: doors };
                                          // Recalcular total
                                          newItems[index].totalPrice = calculateAcabadosTotal(newItems[index]);
                                          setItems(newItems);
                                        }}
                                        className="w-20 h-8 text-sm"
                                      />
                                      <span className="text-white/40">×</span>
                                      <NumberField
                                        type="number"
                                        step="1"
                                        min="1"
                                        placeholder="Cant."
                                        value={door.qty || 1}
                                        onChange={(e) => {
                                          const newItems = [...items];
                                          const doors = [...(newItems[index].acabadosConfig?.aluminumGlassDoors || [])];
                                          doors[doorIdx] = { ...doors[doorIdx], qty: Math.max(1, Math.floor(parseFloat(e.target.value) || 1)) };
                                          newItems[index].acabadosConfig = { ...newItems[index].acabadosConfig, aluminumGlassDoors: doors };
                                          newItems[index].totalPrice = calculateAcabadosTotal(newItems[index]);
                                          setItems(newItems);
                                        }}
                                        className="w-16 h-8 text-sm"
                                        title="Cantidad de puertas de esta medida"
                                      />
                                    </div>
                                    <span className="text-sm text-white/60">
                                      = {r2(sqm * (door.qty || 1))} m²{(door.qty || 1) > 1 ? ` (${door.qty} und)` : ''}
                                      {extraHinges > 0 && <span className="text-primary"> + {extraHinges * (door.qty || 1)} par{extraHinges * (door.qty || 1) > 1 ? 'es' : ''} bisagras</span>}
                                    </span>
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="sm"
                                      className="text-red-500 hover:text-red-300 h-8 w-8 p-0"
                                      onClick={() => {
                                        const newItems = [...items];
                                        const doors = [...(newItems[index].acabadosConfig?.aluminumGlassDoors || [])];
                                        doors.splice(doorIdx, 1);
                                        newItems[index].acabadosConfig = { ...newItems[index].acabadosConfig, aluminumGlassDoors: doors };
                                        newItems[index].totalPrice = calculateAcabadosTotal(newItems[index]);
                                        setItems(newItems);
                                      }}
                                    >
                                      <Trash2 className="h-4 w-4" />
                                    </Button>
                                  </div>
                                );
                              })}
                              
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="text-primary border-teal-300 hover:bg-primary/10"
                                onClick={() => {
                                  const newItems = [...items];
                                  const doors = [...(newItems[index].acabadosConfig?.aluminumGlassDoors || []), { height: 0, width: 0, qty: 1 }];
                                  newItems[index].acabadosConfig = { ...newItems[index].acabadosConfig, aluminumGlassDoors: doors };
                                  newItems[index].totalPrice = calculateAcabadosTotal(newItems[index]);
                                  setItems(newItems);
                                }}
                              >
                                <Plus className="h-4 w-4 mr-1" /> Agregar Puerta
                              </Button>
                            </div>
                            
                            {/* Luz LED para Alacenas */}
                            <div className="bg-card rounded-lg p-4 border border-[rgba(106,207,199,0.12)] space-y-3">
                              <div className="flex items-center space-x-2">
                                <input
                                  type="checkbox"
                                  id={`acabados-led-${index}`}
                                  checked={item.acabadosConfig?.ledLighting?.enabled || false}
                                  onChange={(e) => {
                                    const newItems = [...items];
                                    newItems[index].acabadosConfig = {
                                      ...newItems[index].acabadosConfig,
                                      ledLighting: {
                                        ...newItems[index].acabadosConfig?.ledLighting,
                                        enabled: e.target.checked,
                                        meters: e.target.checked ? (newItems[index].acabadosConfig?.ledLighting?.meters || 0) : 0
                                      }
                                    };
                                    newItems[index].totalPrice = calculateAcabadosTotal(newItems[index]);
                                    setItems(newItems);
                                  }}
                                  className="h-4 w-4 accent-amber-500"
                                />
                                <Label htmlFor={`acabados-led-${index}`} className="text-sm font-semibold text-white/85 cursor-pointer flex items-center gap-2">
                                  <Lightbulb className="h-4 w-4 text-amber-500" />
                                  Luz LED para Alacenas - {formatPrice(getPrice('LED_ML'))}/ml
                                </Label>
                              </div>
                              
                              {item.acabadosConfig?.ledLighting?.enabled && (
                                <div className="flex items-center gap-2 pl-6">
                                  <Label className="text-sm">Metros lineales:</Label>
                                  <NumberField
                                    type="number"
                                    step="0.01"
                                    value={item.acabadosConfig?.ledLighting?.meters || ''}
                                    onChange={(e) => {
                                      const newItems = [...items];
                                      newItems[index].acabadosConfig = {
                                        ...newItems[index].acabadosConfig,
                                        ledLighting: {
                                          ...newItems[index].acabadosConfig?.ledLighting,
                                          enabled: true,
                                          meters: parseFloat(e.target.value) || 0
                                        }
                                      };
                                      newItems[index].totalPrice = calculateAcabadosTotal(newItems[index]);
                                      setItems(newItems);
                                    }}
                                    className="w-24 h-8"
                                    placeholder="0.00"
                                  />
                                </div>
                              )}
                            </div>
                            
                            {/* Notas para el cliente (salen en el PDF y en el enlace) */}
                            <div className="bg-card rounded-lg p-4 border border-[rgba(106,207,199,0.12)] space-y-2">
                              <Label className="text-sm font-semibold text-white/85">Notas adicionales (opcional)</Label>
                              <p className="text-xs text-white/45">Lo que escribas aquí aparece al cliente en el PDF y en el enlace, debajo del detalle de puertas y LED.</p>
                              <Textarea
                                value={item.acabadosConfig?.notes || ""}
                                onChange={(e) => {
                                  const newItems = [...items];
                                  newItems[index].acabadosConfig = { ...newItems[index].acabadosConfig, notes: e.target.value } as any;
                                  setItems(newItems);
                                }}
                                placeholder="Ej: las puertas se instalan sobre los marcos existentes…"
                                rows={2}
                              />
                            </div>

                            {/* Transporte e imprevistos */}
                            <div className="flex items-center space-x-2 flex-wrap gap-2">
                              <input
                                type="checkbox"
                                id={`fixedCosts-acabados-${index}`}
                                checked={item.includesFixedCosts || false}
                                onChange={(e) => {
                                  const newItems = [...items];
                                  newItems[index].includesFixedCosts = e.target.checked;
                                  if (e.target.checked && newItems[index].fixedCostsAmount === undefined) {
                                    newItems[index].fixedCostsAmount = 600000;
                                  }
                                  newItems[index].totalPrice = calculateAcabadosTotal(newItems[index]);
                                  setItems(newItems);
                                }}
                                className="h-4 w-4 rounded border-white/[0.15] text-primary focus:ring-primary"
                              />
                              <Label htmlFor={`fixedCosts-acabados-${index}`} className="text-sm font-normal cursor-pointer flex items-center gap-2">
                                <Truck className="h-4 w-4" />
                                Incluye transporte e imprevistos
                              </Label>
                              {item.includesFixedCosts && (
                                <Input
                                  type="number"
                                  value={item.fixedCostsAmount ?? 600000}
                                  onChange={(e) => {
                                    const newItems = [...items];
                                    newItems[index].fixedCostsAmount = e.target.value === '' ? 0 : parseFloat(e.target.value);
                                    newItems[index].totalPrice = calculateAcabadosTotal(newItems[index]);
                                    setItems(newItems);
                                  }}
                                  className="w-32 h-8"
                                  placeholder="Monto"
                                  min="0"
                                />
                              )}
                            </div>
                            
                            {/* Total */}
                            <div className="p-3 bg-teal-100 rounded-lg">
                              <p className="text-lg font-bold text-teal-300">
                                Total Acabados: {formatPrice(item.totalPrice || 0)}
                              </p>
                            </div>
                          </div>
                        )}

                        {/* Campos dinámicos para CLOSET */}
                        {item.itemType === "closet" && (
                          <>
                            <ClosetConfigurator
                              capturaRef={capturaDe(String(item._id))}
                              config={item.closetConfig || null}
                              onChange={(config: ClosetConfig) => {
                                const newItems = [...items];
                                const qty = parseInt(newItems[index].quantity || "1") || 1;
                                let total = config.subtotal * qty;
                                // Incluir transporte si está marcado
                                if (newItems[index].includesFixedCosts) {
                                  total += (newItems[index].fixedCostsAmount || 600000);
                                }
                                newItems[index] = {
                                  ...newItems[index],
                                  closetConfig: config,
                                  totalPrice: total,
                                  description: newItems[index].description?.trim()
                                    ? newItems[index].description
                                    : buildClosetDescription(config),
                                };
                                setItems(newItems);
                              }}
                            />

                            {/* Campo cantidad de closets */}
                            <div className="mt-4 flex items-center gap-3 p-3 bg-purple-500/10 border border-purple-500/25 rounded-lg">
                              <Label className="text-sm font-medium text-purple-300 flex items-center gap-2 whitespace-nowrap">
                                <Sofa className="h-4 w-4" />
                                Cantidad de closets:
                              </Label>
                              <Input
                                type="number"
                                min="1"
                                max="20"
                                step="1"
                                value={item.quantity || "1"}
                                onChange={(e) => {
                                  const qty = Math.max(1, parseInt(e.target.value) || 1);
                                  const newItems = [...items];
                                  const subtotal = newItems[index].closetConfig?.subtotal || 0;
                                  const transport = newItems[index].includesFixedCosts
                                    ? (newItems[index].fixedCostsAmount ?? 600000) : 0;
                                  newItems[index] = {
                                    ...newItems[index],
                                    quantity: String(qty),
                                    totalPrice: subtotal * qty + transport,
                                  };
                                  setItems(newItems);
                                }}
                                className="w-24 h-9 text-center font-semibold"
                              />
                              {parseInt(item.quantity || "1") > 1 && (item.closetConfig?.subtotal ?? 0) > 0 && (
                                <span className="text-xs text-purple-300">
                                  {parseInt(item.quantity)} × {formatPrice(item.closetConfig!.subtotal!)} = {formatPrice(item.closetConfig!.subtotal! * parseInt(item.quantity))}
                                </span>
                              )}
                            </div>

                            {renderTransporte(index)}

                            {/* Descripción auto-generada (editable) */}
                            <div className="mt-4">
                              <Label className="text-sm font-medium text-muted-foreground block mb-1">
                                Descripción del ítem <span className="text-xs text-gray-400 font-normal">(auto-generada — editable)</span>
                              </Label>
                              <Textarea
                                value={item.description}
                                onChange={(e) => updateItem(index, "description", e.target.value)}
                                placeholder="La descripción se genera automáticamente al configurar el closet…"
                                rows={3}
                                className="text-sm bg-card border-[rgba(106,207,199,0.18)] text-white/85"
                              />
                            </div>
                          </>
                        )}

                        {/* Campos dinámicos para PUERTA */}
                        {item.itemType === "puerta" && (
                          <>
                            <DoorConfigurator
                              config={item.doorConfig || null}
                              onChange={(config: DoorConfig) => {
                                const newItems = [...items];
                                let total = config.subtotal;
                                // Incluir transporte si está marcado
                                if (newItems[index].includesFixedCosts) {
                                  total += (newItems[index].fixedCostsAmount || 600000);
                                }
                                const autoDesc = buildDoorDescription(config);
                                newItems[index] = {
                                  ...newItems[index],
                                  doorConfig: config,
                                  totalPrice: total,
                                  description: newItems[index].description?.trim()
                                    ? newItems[index].description
                                    : autoDesc,
                                };
                                setItems(newItems);
                              }}
                            />

                            {renderTransporte(index)}

                            {/* Descripción auto-generada (editable) */}
                            <div className="mt-4">
                              <Label className="text-sm font-medium text-muted-foreground block mb-1">
                                Descripción del ítem <span className="text-xs text-gray-400 font-normal">(auto-generada — editable)</span>
                              </Label>
                              <Textarea
                                value={item.description}
                                onChange={(e) => updateItem(index, "description", e.target.value)}
                                placeholder="La descripción se genera automáticamente al configurar las puertas…"
                                rows={3}
                                className="text-sm bg-card border-[rgba(106,207,199,0.18)] text-white/85"
                              />
                            </div>
                          </>
                        )}

                        {/* Campos dinámicos para MUEBLE DE BAÑO */}
                        {item.itemType === "baño" && (
                          <>
                            <BathroomConfigurator
                              config={item.bathroomConfig || null}
                              onChange={(config: BathroomConfig) => {
                                const newItems = [...items];
                                const cur = newItems[index];
                                // La descripción se regenera sola con cada cambio, salvo que el vendedor la haya EDITADO A MANO (queda marcado en la
                                // configuración). Las cotizaciones guardadas sin esa marca se tratan como automáticas si empiezan con el texto del mueble.
                                const keepManual = conservarDescripcionBano(cur.description, (cur.bathroomConfig as any)?.descripcionManual);
                                const next = {
                                  ...cur,
                                  bathroomConfig: { ...config, descripcionManual: keepManual },
                                  quantity: String(config.quantity || 1),
                                  description: keepManual ? cur.description : buildBathroomDescription(config),
                                };
                                next.totalPrice = config.subtotal + (next.includesFixedCosts ? (next.fixedCostsAmount || 0) : 0);
                                newItems[index] = next;
                                setItems(newItems);
                              }}
                            />
                            {renderTransporte(index)}
                            <div className="mt-4">
                              <div className="flex items-center justify-between gap-2 mb-1">
                                <Label className="text-sm font-medium text-muted-foreground block">
                                  Descripción del ítem <span className="text-xs text-gray-400 font-normal">({(item.bathroomConfig as any)?.descripcionManual ? "editada a mano" : "auto-generada — editable"})</span>
                                </Label>
                                {item.bathroomConfig && (
                                  <Button type="button" variant="outline" size="sm" className="h-7 text-xs"
                                    onClick={() => {
                                      const newItems = [...items];
                                      const cur = newItems[index];
                                      newItems[index] = { ...cur, description: buildBathroomDescription(cur.bathroomConfig!), bathroomConfig: { ...cur.bathroomConfig!, descripcionManual: false } as any };
                                      setItems(newItems);
                                    }}>
                                    ↻ Regenerar descripción
                                  </Button>
                                )}
                              </div>
                              <Textarea
                                value={item.description}
                                onChange={(e) => {
                                  const newItems = [...items];
                                  const cur = newItems[index];
                                  newItems[index] = { ...cur, description: e.target.value, ...(cur.bathroomConfig ? { bathroomConfig: { ...cur.bathroomConfig, descripcionManual: true } as any } : {}) };
                                  setItems(newItems);
                                }}
                                rows={3}
                                className="text-sm bg-card border-[rgba(106,207,199,0.18)] text-white/85"
                              />
                            </div>
                          </>
                        )}

                        {/* Campos dinámicos para CENTRO DE TV */}
                        {item.itemType === "centro_tv" && (
                          <>
                            <TVCenterConfigurator
                              config={item.tvCenterConfig || null}
                              onChange={(config: TVCenterConfig) => {
                                const newItems = [...items];
                                newItems[index] = {
                                  ...newItems[index],
                                  tvCenterConfig: config,
                                  totalPrice: config.subtotal,
                                  description: newItems[index].description?.trim()
                                    ? newItems[index].description
                                    : buildTVDescription(config),
                                };
                                setItems(newItems);
                              }}
                            />
                            {/* Descripción auto-generada (editable) */}
                            <div className="mt-4">
                              <Label className="text-sm font-medium text-muted-foreground block mb-1">
                                Descripción del ítem <span className="text-xs text-gray-400 font-normal">(auto-generada — editable)</span>
                              </Label>
                              <Textarea
                                value={item.description}
                                onChange={(e) => updateItem(index, "description", e.target.value)}
                                placeholder="La descripción se genera automáticamente al configurar el centro de TV…"
                                rows={3}
                                className="text-sm bg-card border-[rgba(106,207,199,0.18)] text-white/85"
                              />
                            </div>
                          </>
                        )}

                        {/* Configurador de Mesones */}
                        {item.itemType === "mesones" && (
                          <>
                            <CountertopConfigurator
                              config={item.countertopConfig || defaultCountertopConfig}
                              onChange={(config: CountertopConfig) => {
                                const newItems = [...items];
                                newItems[index] = {
                                  ...newItems[index],
                                  countertopConfig: config,
                                  totalPrice: config.total
                                };
                                setItems(newItems);
                              }}
                            />
                          </>
                        )}

                        {/* Configurador de Mueble de Cocina (Isla / Barra / Muebles Altos / Muebles Bajos) */}
                        {item.itemType === "mueble_cocina" && (
                          <MuebleCocinaConfigurator
                            config={item.muebleCocinaConfig || calcularMuebleCocina(defaultMuebleCocinaConfig("isla"))}
                            onChange={(config: MuebleCocinaConfig) => {
                              const newItems = [...items];
                              newItems[index] = {
                                ...newItems[index],
                                muebleCocinaConfig: config,
                                totalPrice: config.total,
                              };
                              setItems(newItems);
                            }}
                          />
                        )}

                        {/* Campos estándar para otros tipos */}
                        {!!item.itemType && item.itemType !== "cocina" && item.itemType !== "herrajes" && item.itemType !== "baño" && item.itemType !== "closet" && item.itemType !== "puerta" && item.itemType !== "centro_tv" && item.itemType !== "mesones" && item.itemType !== "mueble_cocina" && item.itemType !== "acabados_especiales" && (
                          <>
                            <div>
                              <Label>Descripción *</Label>
                              <Textarea
                                value={item.description}
                                onChange={(e) =>
                                  updateItem(index, "description", e.target.value)
                                }
                                placeholder="Descripción detallada del ítem..."
                                rows={3}
                              />
                            </div>

                            <div className="grid grid-cols-3 gap-2">
                              <div>
                                <Label>Cantidad *</Label>
                                <Input
                                  value={item.quantity}
                                  onChange={(e) =>
                                    updateItem(index, "quantity", e.target.value)
                                  }
                                  placeholder="Ej: 5ml, 2 unidades"
                                />
                              </div>

                              <div>
                                <Label>Precio Unitario</Label>
                                <Input
                                  value={item.unitPrice || ""}
                                  onChange={(e) =>
                                    updateItem(index, "unitPrice", e.target.value)
                                  }
                                  placeholder="Opcional"
                                />
                              </div>

                              <div>
                                <Label>Total *</Label>
                                <Input
                                  type="number"
                                  value={item.totalPrice - (item.includesFixedCosts ? (item.fixedCostsAmount || 0) : 0)}
                                  onChange={(e) =>
                                    updateItem(
                                      index,
                                      "totalPrice",
                                      (parseFloat(e.target.value) || 0) + (item.includesFixedCosts ? (item.fixedCostsAmount || 0) : 0)
                                    )
                                  }
                                  placeholder="0"
                                />
                              </div>
                            </div>

                            <div className="flex items-center space-x-2 mt-2">
                              <input
                                type="checkbox"
                                id={`fixedCosts-${index}`}
                                checked={item.includesFixedCosts || false}
                                onChange={(e) => {
                                  const newItems = [...items];
                                  const currentTotal = newItems[index].totalPrice;
                                  const wasChecked = newItems[index].includesFixedCosts || false;
                                  const fixedAmount = newItems[index].fixedCostsAmount || 600000;
                                  
                                  if (e.target.checked && !wasChecked) {
                                    newItems[index].totalPrice = currentTotal + fixedAmount;
                                  } else if (!e.target.checked && wasChecked) {
                                    newItems[index].totalPrice = Math.max(0, currentTotal - fixedAmount);
                                  }
                                  
                                  newItems[index].includesFixedCosts = e.target.checked;
                                  setItems(newItems);
                                }}
                                className="h-4 w-4 rounded border-white/[0.15] text-primary focus:ring-primary"
                              />
                              <Label htmlFor={`fixedCosts-${index}`} className="text-sm font-normal cursor-pointer">
                                Incluye transporte e imprevistos
                              </Label>
                              {item.includesFixedCosts && (
                                <Input
                                  type="number"
                                  value={item.fixedCostsAmount ?? 600000}
                                  onChange={(e) => {
                                    const newItems = [...items];
                                    const oldAmount = newItems[index].fixedCostsAmount ?? 600000;
                                    const newAmount = e.target.value === '' ? 0 : parseFloat(e.target.value);
                                    // Actualizar el total: restar el monto anterior y sumar el nuevo
                                    newItems[index].totalPrice = newItems[index].totalPrice - oldAmount + newAmount;
                                    newItems[index].fixedCostsAmount = newAmount;
                                    setItems(newItems);
                                  }}
                                  className="w-32 h-8"
                                  placeholder="Monto"
                                  min="0"
                                />
                              )}
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Sección: Resumen con Descuento */}
            <div className="bg-gradient-to-r from-[oklch(0.72_0.14_180)] to-[oklch(0.60_0.14_180)] rounded-lg sm:rounded-xl p-3 sm:p-4 md:p-5 shadow-lg">
              <div className="space-y-3">
                {/* Subtotal */}
                <div className="flex justify-between items-center text-white/90">
                  <span className="text-sm sm:text-base">Subtotal:</span>
                  <span className="text-base sm:text-lg font-semibold">{formatPrice(calculateTotal())}</span>
                </div>
                
                {/* Descuento */}
                <div className="space-y-2">
                  <div className="flex justify-between items-center gap-3">
                    <div className="flex items-center gap-2">
                      <span className="text-white/90 text-sm sm:text-base">Descuento:</span>
                      <div className="flex items-center gap-1">
                        <Input
                          type="number"
                          min="0"
                          max="100"
                          step="0.5"
                          value={discountPercent}
                          onChange={(e) => setDiscountPercent(Math.min(100, Math.max(0, parseFloat(e.target.value) || 0)))}
                          className="w-16 sm:w-20 h-8 text-center bg-card/20 border-white/30 text-white placeholder:text-white/50 text-sm"
                        />
                        <span className="text-white/90 text-sm">%</span>
                      </div>
                    </div>
                    <span className="text-base sm:text-lg font-semibold text-white/90">
                      -{formatPrice(calculateTotal() * (discountPercent / 100))}
                    </span>
                  </div>
                  {/* Botones rápidos de descuento */}
                  <div className="flex items-center gap-1 flex-wrap">
                    <span className="text-white/60 text-xs mr-1">Rápido:</span>
                    {[5, 10, 15].map((val) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setDiscountPercent(discountPercent === val ? 0 : val)}
                        className={`px-2 py-0.5 rounded text-xs font-semibold transition-all border ${
                          discountPercent === val
                            ? "bg-card text-green-300 border-white"
                            : "bg-card/20 text-white border-white/30 hover:bg-card/30"
                        }`}
                      >
                        {val}%
                      </button>
                    ))}
                    {discountPercent > 0 && ![5, 10, 15].includes(discountPercent) && (
                      <button
                        type="button"
                        onClick={() => setDiscountPercent(0)}
                        className="px-2 py-0.5 rounded text-xs font-semibold bg-card/10 text-white/60 border border-white/20 hover:bg-card/20 transition-all"
                      >
                        Quitar
                      </button>
                    )}
                  </div>
                </div>
                
                {/* IVA */}
                <div className="flex justify-between items-center gap-3">
                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={includeIva}
                      onChange={(e) => setIncludeIva(e.target.checked)}
                      className="w-4 h-4 rounded accent-white cursor-pointer"
                    />
                    <span className="text-white/90 text-sm sm:text-base">IVA 19%</span>
                  </label>
                  {includeIva && (
                    <span className="text-base sm:text-lg font-semibold text-white/90">
                      +{formatPrice(calculateTotal() * (1 - discountPercent / 100) * 0.19)}
                    </span>
                  )}
                </div>

                {/* Separador */}
                <div className="border-t border-white/30"></div>
                
                {/* Total Final */}
                <div className="flex justify-between items-center">
                  <div className="flex items-center gap-2 sm:gap-3">
                    <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-full bg-card/20 flex items-center justify-center">
                      <CircleDollarSign className="h-5 w-5 sm:h-6 sm:w-6 text-white" />
                    </div>
                    <div>
                      <p className="text-white/80 text-xs sm:text-sm font-medium">Total Final{includeIva ? " (con IVA)" : ""}</p>
                      <p className="text-white text-lg sm:text-xl md:text-2xl font-bold">
                        {formatPrice(calculateTotal() * (1 - discountPercent / 100) * (includeIva ? 1.19 : 1))}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Notas y Condiciones */}
            <div className="space-y-4 border border-white/[0.10] rounded-xl p-4 bg-white/[0.03]">
              <h3 className="font-semibold text-muted-foreground text-sm uppercase tracking-wide">Notas y Condiciones</h3>

              <div>
                <Label className="text-sm font-medium text-muted-foreground block mb-1">
                  Notas generales <span className="text-xs text-gray-400 font-normal">(editables)</span>
                </Label>
                <Textarea
                  value={generalNotes}
                  onChange={(e) => setGeneralNotes(e.target.value)}
                  rows={5}
                  className="text-sm bg-card border-[rgba(106,207,199,0.18)] text-white/85 font-mono"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <Label className="text-sm font-medium text-muted-foreground block mb-1">Condiciones de pago</Label>
                  <Input
                    value={paymentTerms}
                    onChange={(e) => setPaymentTerms(e.target.value)}
                    className="text-sm bg-card text-white/85"
                  />
                </div>
                <div>
                  <Label className="text-sm font-medium text-muted-foreground block mb-1">Tiempo de entrega</Label>
                  <Input
                    value={deliveryTime}
                    onChange={(e) => setDeliveryTime(e.target.value)}
                    className="text-sm bg-card text-white/85"
                  />
                </div>
              </div>
            </div>

            {/* Botones de acción */}
            <div className="flex flex-col sm:flex-row justify-between items-center gap-2 sm:gap-3 pt-2">
              <div>
                <Button
                  type="button"
                  size="sm"
                  onClick={addItem}
                  className="bg-green-600 hover:bg-green-700 text-white shadow-sm text-xs sm:text-sm w-full sm:w-auto"
                >
                  <Plus className="h-3 w-3 sm:h-4 sm:w-4 mr-1" />
                  Agregar Producto
                </Button>
              </div>
              <div className="flex gap-2 sm:gap-3 w-full sm:w-auto">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShowCreateDialog(false)}
                  className="px-4 sm:px-6 text-sm sm:text-base border-white/[0.15] hover:bg-white/[0.06] flex-1 sm:flex-none"
                >
                  Cancelar
                </Button>
                <Button 
                  type="button"
                  onClick={handleSubmit}
                  disabled={createQuotation.isPending || updateQuotation.isPending}
                  className="px-4 sm:px-6 text-sm sm:text-base bg-[oklch(0.72_0.14_180)] hover:bg-[oklch(0.60_0.14_180)] text-white shadow-md flex-1 sm:flex-none"
                >
                  {editingQuotation 
                    ? (updateQuotation.isPending ? "Guardando..." : "Guardar Cambios")
                    : (createQuotation.isPending ? "Creando..." : "Crear Cotización")
                  }
                </Button>
              </div>
            </div>
          </form>
        </DialogContent>
      </Dialog>


      <PDFPreviewBeforeSave
        open={previewBeforeSaveOpen}
        onOpenChange={setPreviewBeforeSaveOpen}
        pdfUrl={previewBeforeSaveUrl}
        isGenerating={previewPDF.isPending}
        quotationNumber={previewQuotationNumber}
      />

      <PDFContentEditor
        open={pdfEditorOpen}
        onOpenChange={setPdfEditorOpen}
        items={pdfEditorItems}
        customDescriptions={pdfEditorDescriptions}
        generalNotes={pdfEditorNotes}
        onSave={handleSavePdfDescriptions}
        onGeneratePDF={() => {
          if (pdfEditorQuotationId) {
            generatePDF.mutate({ id: pdfEditorQuotationId });
          }
        }}
        isSaving={updateQuotation.isPending}
        clientName={pdfEditorClientName}
        quotationNumber={pdfEditorQuotationNumber}
        quotationId={pdfEditorQuotationId}
      />

      <Dialog open={lockConfirmDialog.open} onOpenChange={(open) => setLockConfirmDialog({ ...lockConfirmDialog, open })}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {lockConfirmDialog.isLocking ? "Bloquear cotizacion" : "Desbloquear cotizacion"}
            </DialogTitle>
          </DialogHeader>
          <div className="py-4">
            <p className="text-sm text-muted-foreground">
              {lockConfirmDialog.isLocking
                ? "Estás seguro de bloquear esta cotización? No podrás editarla ni eliminarla hasta desbloquearla."
                : "Estás seguro de desbloquear esta cotización? Podrás editarla y eliminarla nuevamente."}
            </p>
          </div>
          <div className="flex gap-2 justify-end">
            <Button
              variant="outline"
              onClick={() => setLockConfirmDialog({ open: false, quotationId: null, isLocking: false })}
            >
              Cancelar
            </Button>
            <Button
              onClick={() => {
                if (lockConfirmDialog.quotationId) {
                  toggleLock.mutate({ id: lockConfirmDialog.quotationId });
                  setLockConfirmDialog({ open: false, quotationId: null, isLocking: false });
                }
              }}
              disabled={toggleLock.isPending}
              className={lockConfirmDialog.isLocking ? "bg-amber-500 hover:bg-amber-600" : "bg-green-600 hover:bg-green-700"}
            >
              {lockConfirmDialog.isLocking ? "Bloquear" : "Desbloquear"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Modal de Pago Inicial */}
      {pendingQuotationForProject && (
        <InitialPaymentModal
          open={initialPaymentModalOpen}
          totalAmount={parseFloat(pendingQuotationForProject.total || "0")}
          quotationNumber={pendingQuotationForProject.quotationNumber || ""}
          onConfirm={handleCreateProjectWithPayment}
          onCancel={() => {
            setInitialPaymentModalOpen(false);
            setPendingQuotationForProject(null);
          }}
          isLoading={createProjectFromQuotation.isPending}
        />
      )}
    </div>
  );
}
