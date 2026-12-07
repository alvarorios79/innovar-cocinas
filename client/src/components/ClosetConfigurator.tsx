import { useState, useEffect, type MutableRefObject } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { LayoutGrid, DoorOpen, Truck } from "lucide-react";
import { usePricing } from "@/hooks/usePricing";
import { COMPONENTES_CLOSET } from "@shared/closetComponentes";
import { InputM } from "@/components/InputMetros";
import { ClosetModulePlanner } from "@/components/ClosetModulePlanner";
import { aberturasEnMetros, crearPlanCloset, round2, type PlanCloset } from "@shared/closetModulePlan";
import { sugerirDistribucion, planClosetDeLevantamiento, ACCESORIOS_LEVANTAMIENTO, TIPOS_ABERTURA, type ClosetLevantamiento } from "@shared/closetLevantamiento";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { fm } from "@/components/InputMetros";
import { EXTRAS_CLOSET, extrasDesdePlan, lineasExtras, totalExtras, INCLUIDO_POR_PARED } from "@shared/closetExtras";

export interface ClosetConfig {
  type: "estandar" | "premium" | "deluxe" | "especial";
  width: number;
  height: number;
  doorType: "corredizas" | "batientes" | "abierto"; // abierto = concepto abierto: sin puertas y con regrueso en los cantos
  squareMeters: number;
  pricePerSquareMeter: number;
  subtotal: number;
  notes?: string;
  includeTransport?: boolean;
  transportCost?: number;
  includeDismantle?: boolean;
  dismantlePrice?: number;
  incluyeLed?: boolean;   // luz LED interior del closet
  ledML?: number;         // metros de LED (precio único del Motor: LED_ML)
  ledPrice?: number;
  accessories?: Record<string, boolean | undefined>; // claves en shared/closetComponentes.ts (las antiguas se conservan)
  cantidades?: Record<string, number>;
  extrasCant?: Record<string, number>;                   // adicionales que se cobran aparte (lo que pasa de lo incluido en cada pared)
  extras?: Array<{ key: string; label: string; cantidad: number; precio: number }>;
  extrasTotal?: number;
  reglaIncluido?: boolean;                               // closet hecho con la regla «incluido en el metraje + adicionales»
  fromLevantamiento?: ClosetLevantamiento | null;       // lo que midió el medidor en la visita (se conserva para consultarlo y sugerir la distribución)
  metrajePorParedes?: boolean;                          // cotización directa nueva: forma + largo de cada pared + alto definen el closet; el ancho es la suma de las paredes
  modulePlan?: PlanCloset | null;                       // distribución por módulos (opcional; no cambia el precio)
  plano3d?: { urls: string[]; hash: string; at: string }; // fotos del plano en 3D para el PDF (las pone la cotización al guardar)
  medidasCm?: Record<string, number>;                   // ancho de cada componente (cm guardado; se escribe en metros)                  // cuántos de cada componente (cajoneros, colgaderos…)
}

interface ClosetConfiguratorProps {
  config: ClosetConfig | null;
  onChange: (config: ClosetConfig) => void;
  /** Se llena con la función que toma las fotos del plano 3D (para el PDF) */
  capturaRef?: MutableRefObject<null | (() => string[])>;
}

// Los precios por m² salen del Motor de Cotización (códigos CLOSET_*_M2); el valor de aquí es solo la etiqueta y el respaldo.
const CLOSET_CODES: Record<string, string> = { estandar: "CLOSET_ESTANDAR_M2", premium: "CLOSET_PREMIUM_M2", deluxe: "CLOSET_DELUXE_M2", especial: "CLOSET_ESPECIAL_M2" };
const CLOSET_TYPES = {
  estandar: {
    label: "Closet Estándar",
    price: 750000,
    depth: "60 cm",
    description: "Fondo estándar 60 cm"
  },
  premium: {
    label: "Closet Premium",
    price: 900000,
    depth: "60 cm",
    description: "Con espaldar y laterales — gama alta"
  },
  deluxe: {
    label: "Closet Deluxe",
    price: 1100000,
    depth: "60 cm",
    description: "Máxima calidad, acabados exclusivos"
  },
  especial: {
    label: "Closet Especial",
    price: 700000,
    depth: "< 40 cm",
    description: "Fondo reducido menor a 40 cm"
  },
};

export function ClosetConfigurator({ config, onChange, capturaRef }: ClosetConfiguratorProps) {
  const [type, setType] = useState<ClosetConfig["type"]>(config?.type || "estandar");
  const [width, setWidth] = useState<string>(config?.width?.toString() || "");
  const [height, setHeight] = useState<string>(config?.height?.toString() || "");
  const [doorType, setDoorType] = useState<ClosetConfig["doorType"]>(config?.doorType || "corredizas");
  const [notes, setNotes] = useState<string>(config?.notes || "");
  // El transporte ya NO va aquí: se marca una sola vez en la casilla «Incluye transporte e imprevistos» del ítem (no se multiplica por la cantidad).
  const includeTransport = false;
  const transportCost = 0;
  const { getPrice } = usePricing();
  const dismantlePriceNow = getPrice("DESMONTE_CLOSET");
  const [includeDismantle, setIncludeDismantle] = useState<boolean>(config?.includeDismantle ?? false);
  const [incluyeLed, setIncluyeLed] = useState<boolean>(config?.incluyeLed ?? false);
  const [ledText, setLedText] = useState<string>(config?.ledML ? String(config.ledML) : "");
  const ledMetros = parseFloat(ledText) || 0;
  const ledPriceNow = getPrice("LED_ML");

  // Accesorios del closet
  const [acc, setAcc] = useState<Record<string, boolean | undefined>>({ ...(config?.accessories || {}) });
  const [cantidades, setCantidades] = useState<Record<string, number>>({ ...(config?.cantidades || {}) });
  const [extrasCant, setExtrasCant] = useState<Record<string, number>>({ ...(config?.extrasCant || {}) });
  const [fromLev] = useState<ClosetLevantamiento | null>((config?.fromLevantamiento as ClosetLevantamiento) || null);
  const [sugerencia, setSugerencia] = useState<{ resumen: string[]; sinCupo: string[] } | null>(null);
  const [modulePlan, setModulePlan] = useState<PlanCloset | null>((config?.modulePlan as PlanCloset) || null);
  // Igual que la cocina: se elige la forma, el largo de cada pared (A, B, C) y el alto; el ancho es la suma de las paredes (bloqueado).
  // Solo en closets nuevos de cotización directa; los guardados antes y los que vienen de un levantamiento no se tocan.
  const [porParedes] = useState<boolean>(config ? (config.metrajePorParedes === true || (!config.width && !config.fromLevantamiento && !config.modulePlan)) : true);
  const [medidasCm, setMedidasCm] = useState<Record<string, number>>({ ...(config?.medidasCm || {}) });

  useEffect(() => {
    if (!porParedes) return;
    if (!modulePlan || modulePlan.enabled === false) {
      const h = parseFloat(height) || 2.4;
      setModulePlan(crearPlanCloset("Lineal", { alto: h, largos: [2.5] }));
      if (!parseFloat(height)) setHeight(String(h));
      return;
    }
    const suma = round2(modulePlan.paredes.reduce((s, x) => s + (x.largo || 0), 0));
    if ((parseFloat(width) || 0) !== suma) setWidth(String(suma));
    if (!parseFloat(height)) setHeight(String(modulePlan.alto));
  }, [porParedes, modulePlan, width, height]);

  useEffect(() => {
    const widthNum = parseFloat(width) || 0;
    const heightNum = parseFloat(height) || 0;
    const squareMeters = widthNum * heightNum;
    const pricePerSquareMeter = getPrice(CLOSET_CODES[type]) || CLOSET_TYPES[type].price;
    let subtotal = squareMeters * pricePerSquareMeter;

    if (includeTransport) {
      subtotal += transportCost;
    }
    if (includeDismantle) {
      subtotal += dismantlePriceNow;
    }
    if (incluyeLed) {
      subtotal += ledMetros * ledPriceNow;
    }
    // Adicionales (lo que pasa del conjunto incluido en cada pared): no aplican al concepto abierto (vestier), que se arma módulo por módulo
    const lineasAdic = doorType === "abierto" ? [] : lineasExtras(extrasCant, getPrice);
    const extrasTot = totalExtras(lineasAdic);
    subtotal += extrasTot;

    const newConfig: ClosetConfig = {
      type,
      width: widthNum,
      height: heightNum,
      doorType,
      squareMeters,
      pricePerSquareMeter,
      subtotal,
      notes,
      includeTransport,
      transportCost,
      includeDismantle,
      dismantlePrice: includeDismantle ? dismantlePriceNow : 0,
      incluyeLed,
      ledML: incluyeLed ? ledMetros : 0,
      ledPrice: incluyeLed ? ledPriceNow : 0,
      accessories: acc,
      cantidades,
      medidasCm,
      modulePlan,
      metrajePorParedes: porParedes || undefined,
      plano3d: config?.plano3d,
      extrasCant: doorType === "abierto" ? {} : extrasCant,
      extras: lineasAdic,
      extrasTotal: extrasTot,
      reglaIncluido: doorType !== "abierto",
      fromLevantamiento: fromLev,
    };

    onChange(newConfig);
  }, [type, width, height, doorType, notes, includeTransport, transportCost, includeDismantle, dismantlePriceNow, incluyeLed, ledMetros, ledPriceNow, getPrice(CLOSET_CODES[type]),
      acc, cantidades, medidasCm, modulePlan, extrasCant]);

  const squareMeters = (parseFloat(width) || 0) * (parseFloat(height) || 0);
  const closetBase = CLOSET_TYPES[type] || CLOSET_TYPES.estandar;
  const closetType = { ...closetBase, price: getPrice(CLOSET_CODES[type]) || closetBase.price };
  const baseSubtotal = squareMeters * closetType.price;
  const transport = includeTransport ? transportCost : 0;
  const dismantle = includeDismantle ? dismantlePriceNow : 0;
  const ledTotal = incluyeLed ? ledMetros * ledPriceNow : 0;
  const lineasAdicUI = doorType === "abierto" ? [] : lineasExtras(extrasCant, getPrice);
  const extrasTotUI = totalExtras(lineasAdicUI);
  const subtotal = baseSubtotal + transport + dismantle + ledTotal + extrasTotUI;

  return (
    <Card className="mt-4 border-blue-300">
      <CardContent className="p-4">
        {/* Header */}
        <div className="flex items-center gap-2 mb-4 pb-2 border-b border-blue-500/25">
          <LayoutGrid className="h-5 w-5 text-blue-400" />
          <h4 className="font-bold text-blue-300 text-lg">Configuración del Closet</h4>
        </div>

        <div className="space-y-6">
          {/* Tipo de Closet: primero cómo cierra (puertas o abierto/vestier) y luego la gama */}
          <div className="bg-blue-500/10 p-4 rounded-lg border border-blue-500/25">
            <h5 className="font-semibold text-blue-300 mb-3">1. Tipo de closet</h5>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {([["corredizas", "Puertas corredizas", "Closet cerrado; las puertas se deslizan"], ["batientes", "Puertas batientes", "Closet cerrado; las puertas abren hacia afuera"], ["abierto", "Abierto / Vestier", "Sin puertas, con regrueso en los cantos"]] as const).map(([k, t, d]) => (
                <button key={k} type="button" onClick={() => { setDoorType(k); if (k === "abierto") setType("deluxe"); }}
                  className={`text-left rounded-xl border-2 p-3 min-h-[76px] transition-colors ${doorType === k ? "border-cyan-300 bg-cyan-900/40 ring-2 ring-cyan-300/50" : "border-white/15 bg-white/[0.04] hover:border-white/35"}`}>
                  <span className="block text-sm font-bold text-white">{doorType === k ? "● " : "○ "}{t}</span>
                  <span className="block text-xs text-white/65 mt-1">{d}</span>
                </button>
              ))}
            </div>
            <h6 className="text-sm font-semibold text-blue-300 mt-4 mb-2">Gama (calidad)</h6>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
              {Object.entries(CLOSET_TYPES).map(([key, info]) => (
                <button key={key} type="button" onClick={() => setType(key as ClosetConfig["type"])}
                  className={`text-left rounded-xl border-2 p-3 transition-colors ${type === key ? "border-cyan-300 bg-cyan-900/40 ring-2 ring-cyan-300/50" : "border-white/15 bg-white/[0.04] hover:border-white/35"}`}>
                  <span className="block text-sm font-bold text-white">{info.label.replace("Closet ", "")}</span>
                  <span className="block text-xs text-white/70">${((getPrice(CLOSET_CODES[key]) || info.price) / 1000).toFixed(0)}k/M²</span>
                  <span className="block text-[11px] text-white/50 mt-0.5">{info.description}</span>
                </button>
              ))}
            </div>
            {doorType === "abierto" && (
              <p className="mt-2 text-xs text-amber-300">Concepto abierto (vestier): sin puertas y con regrueso. Por defecto se cobra en la gama más alta (Deluxe); si el cliente pide menos calidad, puedes elegir Premium o Estándar aquí. La luz LED se cobra aparte.</p>
            )}
            <div className="mt-3 p-3 bg-blue-500/15 rounded">
              <p className="text-sm text-blue-300">
                <strong>Profundidad:</strong> {closetType.depth}
              </p>
              <p className="text-sm text-blue-300 mt-1">
                <strong>Incluye:</strong> {doorType === "abierto" ? "Interior del closet con regrueso en los cantos (sin puertas)" : "Maletero, divisor, doble colgadero, entrepaños, doble cajonero, zapatero y puertas"}
              </p>
            </div>
          </div>

          {/* Medidas */}
          <div className="bg-white/[0.03] p-4 rounded-lg border border-[rgba(106,207,199,0.12)]">
            <h5 className="font-semibold text-white/85 mb-3">Medidas del Closet</h5>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <Label className="text-sm font-medium text-white/85 block mb-2">Ancho (metros)</Label>
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  value={width}
                  readOnly={porParedes}
                  onChange={(e) => setWidth(e.target.value)}
                  placeholder="Ej: 2.50"
                  className={`h-10 bg-card ${porParedes ? "opacity-70 cursor-not-allowed" : ""}`}
                />
                {porParedes && <p className="text-[11px] text-primary/80 mt-1">Suma de las paredes (la esquina cuenta completa en las dos). Para cambiarlo, corrija el largo de la pared en «Distribución por módulos».</p>}
              </div>
              <div>
                <Label className="text-sm font-medium text-white/85 block mb-2">Alto (metros)</Label>
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  value={height}
                  onChange={(e) => {
                    setHeight(e.target.value);
                    const h = parseFloat(e.target.value);
                    if (porParedes && h > 0) setModulePlan((pl) => (pl ? { ...pl, alto: round2(h) } : pl));
                  }}
                  placeholder="Ej: 2.40"
                  className="h-10 bg-card"
                />
              </div>
            </div>
            {squareMeters > 0 && (
              <div className="mt-3 p-3 bg-white/[0.06] rounded flex justify-between items-center">
                <span className="text-sm text-white/85">Área total:</span>
                <span className="font-bold text-foreground">{squareMeters.toFixed(2)} M²</span>
              </div>
            )}
          </div>

          {/* Lo que midió el medidor en la visita */}
          {fromLev && (
            <div className="bg-amber-400/5 p-4 rounded-lg border border-amber-400/30 space-y-2">
              <h5 className="font-semibold text-amber-200">Levantamiento del medidor</h5>
              <p className="text-sm text-white/80">
                Closet {fromLev.forma === "Lineal" ? "en línea" : fromLev.forma === "L" ? "en L" : fromLev.forma === "U" ? "en U" : "paralelo"} · {fromLev.paredes.map((p) => `${p.nombre}: ${fm(p.largoM * 100)} m`).join(" · ")} · alto {fm(fromLev.altoM * 100)} m · fondo {fm(fromLev.fondoM * 100)} m
              </p>
              {fromLev.aberturas.length > 0 && (
                <p className="text-xs text-amber-200/90">Hay que cuidar: {fromLev.aberturas.map((a) => `${TIPOS_ABERTURA.find((t) => t.key === a.tipo)?.label.toLowerCase()} en ${a.paredNombre}${a.desde ? ` a ${fm(a.desde)} m del inicio` : ""}`).join("; ")}.</p>
              )}
              {Object.values(fromLev.guardara).some(Boolean) && (
                <p className="text-xs text-white/70">Va a guardar: {[["largas", "prendas largas"], ["cortas", "prendas cortas"], ["zapatos", "pares de zapatos"], ["dobladas", "prendas dobladas"], ["cajones", "cajones"], ["maletas", "maletas"]].filter(([k]) => (fromLev.guardara as any)[k]).map(([k, l]) => `${(fromLev.guardara as any)[k]} ${l}`).join(", ")}.</p>
              )}
              {fromLev.accesorios.filter((a) => a !== "led").length > 0 && (
                <p className="text-xs text-white/70">Accesorios que pidió (herrajes, se cobran aparte en «Herrajes»): {fromLev.accesorios.filter((a) => a !== "led").map((a) => ACCESORIOS_LEVANTAMIENTO.find((x) => x.key === a)?.label).join(", ")}.</p>
              )}
              {fromLev.nota && <p className="text-xs text-white/70">Nota: {fromLev.nota}</p>}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <Button type="button" size="sm" variant="outline" onClick={() => {
                  const r = sugerirDistribucion(modulePlan && modulePlan.enabled !== false ? modulePlan : planClosetDeLevantamiento(fromLev), fromLev.guardara);
                  setModulePlan(r.plan);
                  setSugerencia({ resumen: r.resumen, sinCupo: r.sinCupo });
                  toast.success(r.resumen.length ? "Distribución sugerida: revísela y ajústela" : "Plano armado con las medidas del medidor (no anotó qué va a guardar)");
                }}>Sugerir distribución</Button>
                <span className="text-xs text-white/50">Es una propuesta con cifras aproximadas; cada closet se ajusta a mano.</span>
              </div>
              {sugerencia && (
                <div className="text-xs space-y-1">
                  {sugerencia.resumen.map((t) => <p key={t} className="text-white/70">• {t}</p>)}
                  {sugerencia.sinCupo.length > 0 && <p className="text-amber-300">No cupo en las paredes: {sugerencia.sinCupo.join(", ")}. Agrande el espacio o quite algo.</p>}
                </div>
              )}
            </div>
          )}

          {/* Distribución por módulos (opcional) */}
          <ClosetModulePlanner plan={modulePlan} alto={parseFloat(height) || 0} anchoTotal={parseFloat(width) || 0} onChange={setModulePlan}
            doorType={doorType} espejo={!!acc.espejo} aberturas={aberturasEnMetros(fromLev?.aberturas)} capturaRef={capturaRef} porParedes={porParedes} />

          {/* Adicionales: lo que pasa de lo incluido en el metraje se cobra aparte */}
          {doorType !== "abierto" && (
            <div className="bg-amber-400/5 p-4 rounded-lg border border-amber-400/30 space-y-3">
              <div>
                <h5 className="font-semibold text-amber-200">Adicionales (se cobran aparte)</h5>
                <p className="text-xs text-white/70">
                  Cada pared incluye en el metraje: maletero, divisor, doble colgadero, {INCLUIDO_POR_PARED.entrepanos} entrepaños, cajonero doble ({INCLUIDO_POR_PARED.cajones} cajones) y zapatero sencillo, más las puertas.
                  Todo lo que pase de eso se cobra por unidad. En una L o U, si una pared es más corta, queda compensado: los metros se cobran igual.
                </p>
              </div>
              {modulePlan && modulePlan.enabled !== false && (
                <Button type="button" size="sm" variant="outline" onClick={() => { setExtrasCant(extrasDesdePlan(modulePlan)); toast.success("Adicionales calculados desde la distribución"); }}>
                  Calcular desde la distribución
                </Button>
              )}
              <div className="grid gap-2">
                {EXTRAS_CLOSET.map((e) => {
                  const precio = getPrice(e.code) || 0;
                  const cant = Number(extrasCant[e.key]) || 0;
                  return (
                    <div key={e.key} className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="min-w-[220px] flex-1 text-white/85">{e.label}</span>
                      <Input type="number" min={0} step={1} value={cant || ""} placeholder="0" aria-label={e.label}
                        onChange={(ev) => setExtrasCant((prev) => { const n = { ...prev }; const v = Math.max(0, parseInt(ev.target.value) || 0); if (v) n[e.key] = v; else Reflect.deleteProperty(n, e.key); return n; })}
                        className="h-8 w-20 text-center" />
                      <span className={`text-xs w-48 ${precio > 0 ? "text-white/60" : "text-amber-300"}`}>{precio > 0 ? `$${precio.toLocaleString()} c/u${cant ? ` = $${(precio * cant).toLocaleString()}` : ""}` : "sin precio en el Motor"}</span>
                    </div>
                  );
                })}
              </div>
              {extrasTotUI > 0 && <p className="text-sm font-semibold text-amber-200">Total adicionales: ${extrasTotUI.toLocaleString()}</p>}
              {lineasAdicUI.some((l) => l.precio <= 0) && <p className="text-xs text-amber-300">Hay adicionales sin precio: póngalo en Motor de Cotización → Closets para que se cobren.</p>}
            </div>
          )}

          {/* Accesorios del closet */}
          <div className="bg-blue-500/10 p-4 rounded-lg border border-blue-500/25">
            <h5 className="font-semibold text-blue-300 mb-3">Componentes (para descripción)</h5>
            <p className="text-xs text-blue-400 mb-3">Selecciona los componentes que lleva este closet — se generará la descripción automáticamente.</p>
            <p className="text-xs text-amber-300 mb-3">Elevador de colgadero, pantaloneros, corbateros, joyeros y demás accesorios son herrajes: se cobran aparte en el ítem «Herrajes».</p>
            {Array.from(new Set(COMPONENTES_CLOSET.map((c) => c.grupo))).map((grupo) => (
              <div key={grupo} className="mb-3 last:mb-0">
                <p className="text-xs font-semibold uppercase tracking-wide text-blue-300/80 mb-1.5">{grupo}</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {COMPONENTES_CLOSET.filter((c) => c.grupo === grupo).map((c) => (
                    <div key={c.key} className="p-2 bg-card rounded border border-blue-100 hover:border-blue-300 transition-colors">
                      <div className="flex items-center gap-2">
                        <Checkbox id={`acc-${c.key}`} checked={!!acc[c.key]} onCheckedChange={(v) => setAcc((a) => ({ ...a, [c.key]: v === true }))} />
                        <Label htmlFor={`acc-${c.key}`} className="cursor-pointer text-sm text-white/85 flex-1">{c.uno}</Label>
                        {c.conCantidad && acc[c.key] && (
                          <Input type="number" min={1} step={1} value={cantidades[c.key] ?? 1} aria-label={`Cantidad: ${c.uno}`}
                            onChange={(e) => setCantidades((q) => ({ ...q, [c.key]: Math.max(1, Math.floor(Number(e.target.value) || 1)) }))}
                            className="h-8 w-16 text-center" />
                        )}
                      </div>
                      {acc[c.key] && (
                        <div className="flex items-center gap-2 mt-1.5 pl-6">
                          <span className="text-[11px] text-white/55">Ancho (m):</span>
                          <InputM valorCm={medidasCm[c.key]} onCm={(cm) => setMedidasCm((m) => { const n = { ...m }; if (cm) n[c.key] = cm; else delete n[c.key]; return n; })}
                            placeholder="opcional" className="h-8 w-24" />
                        </div>
                      )}
                      {c.ayuda && acc[c.key] && <p className="text-[11px] text-blue-300/80 mt-1 pl-6">{c.ayuda}</p>}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>

          {/* Luz LED interior (opcional) */}
          <div className="bg-white/[0.03] p-4 rounded-lg border border-[rgba(106,207,199,0.12)] space-y-2">
            <div className="flex items-center gap-3">
              <Checkbox id="closet-led" className="size-6 border-2" checked={incluyeLed} onCheckedChange={(v) => setIncluyeLed(v === true)} />
              <Label htmlFor="closet-led" className="cursor-pointer font-medium">
                Luz LED interior (${ledPriceNow.toLocaleString()}/ml)
              </Label>
            </div>
            {incluyeLed && (
              <div className="flex items-center gap-2 pl-9">
                <Label className="text-sm text-white/70">Metros de LED:</Label>
                <Input type="number" step="0.1" min="0" value={ledText} onChange={(e) => setLedText(e.target.value)} placeholder="0.0" className="h-9 w-24" />
                <span className="text-sm text-white/60">= ${ledTotal.toLocaleString()}</span>
              </div>
            )}
          </div>

          {/* Desmonte de closet existente */}
          <div className="bg-white/[0.03] p-4 rounded-lg border border-[rgba(106,207,199,0.12)]">
            <div className="flex items-center gap-3">
              <Checkbox
                id="closet-dismantle"
                className="size-6 border-2"
                checked={includeDismantle}
                onCheckedChange={(v) => setIncludeDismantle(v === true)}
              />
              <Label htmlFor="closet-dismantle" className="cursor-pointer font-medium">
                Desmonte de closet existente (${dismantlePriceNow.toLocaleString()})
              </Label>
            </div>
          </div>

          {/* Notas */}
          <div>
            <Label className="text-sm font-medium text-white/85 block mb-2">Notas Adicionales</Label>
            <Textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Sin zapatero, con espejo en puertas, acabado especial, etc."
              className="bg-card"
              rows={2}
            />
          </div>

          {/* Resumen de Precio */}
          {squareMeters > 0 && (
            <div className="bg-blue-500/20 p-4 rounded-lg border border-blue-400">
              <h5 className="font-semibold text-blue-300 mb-3">Resumen del Precio</h5>
              <div className="space-y-1 text-sm">
                <div className="flex justify-between">
                  <span>{closetType.label} ({squareMeters.toFixed(2)} M² × ${closetType.price.toLocaleString()}/M²):</span>
                  <span className="font-medium">${baseSubtotal.toLocaleString()}</span>
                </div>
                {incluyeLed && (
                  <div className="flex justify-between text-blue-300">
                    <span>+ Luz LED ({ledMetros} ml):</span>
                    <span className="font-medium">${ledTotal.toLocaleString()}</span>
                  </div>
                )}
                {extrasTotUI > 0 && (
                  <div className="flex justify-between text-blue-300">
                    <span>+ Adicionales (se cobran aparte):</span>
                    <span className="font-medium">${extrasTotUI.toLocaleString()}</span>
                  </div>
                )}
                {includeDismantle && (
                  <div className="flex justify-between text-blue-300">
                    <span>+ Desmonte de closet existente:</span>
                    <span className="font-medium">${dismantle.toLocaleString()}</span>
                  </div>
                )}
                <div className="border-t border-blue-400 pt-2 mt-2 flex justify-between">
                  <span className="font-bold text-blue-300">TOTAL:</span>
                  <span className="text-2xl font-bold text-blue-300">${subtotal.toLocaleString()}</span>
                </div>
              </div>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
