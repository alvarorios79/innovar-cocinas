import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatPrice } from "@/lib/formatters";
import { Textarea } from "@/components/ui/textarea";
import { Hammer, Calculator, Refrigerator, LayoutGrid, UtensilsCrossed, Paintbrush } from "lucide-react";

import { LavaplatosSelector } from "@/components/LavaplatosSelector";
export * from "@shared/muebleCocina";
import { hierrosBarra } from "@shared/mesonPrecios";
import { PRECIOS, PRECIOS_DEFAULT, getMultiplicadorFondo, precioMesonML, calcularMuebleCocina, defaultMuebleCocinaConfig, esPiezaFija, CATEGORIAS_PIEZA, DERIVADAS, precioMuebleSuelto, recargoSueltaPct, precioPiezaFija, precioFrentePollo, applyPiezaPrices, type TipoPieza, type MaterialMeson, type TipoBarra, type PintadoPuertas, type ModulosDescriptivos, type MuebleCocinaConfig, type CategoriaPieza } from "@shared/muebleCocina";

// ── Metadata de piezas ────────────────────────────────────────────────────────
const LABELS_PIEZA: Record<TipoPieza, string> = {
  isla:               "Isla",
  barra:              "Barra",
  mueble_alto:        "Muebles Altos",
  mueble_bajo:        "Muebles Bajos",
  frente_cocina:      "Frente de Cocina",
  frente_pollo:       "Frente Pollo",
  nicho_nevecon:      "Nicho Nevecón",
  nicho_nevera:       "Nicho Nevera",
  alacena_entrepanos: "Alacena Entrepaños",
  alacena_herraje:    "Alacena Herraje",
  torre_hornos:       "Torre de Hornos",
};

const PIEZAS_GRUPOS = [
  {
    label: "Muebles",
    items: ["isla", "barra", "mueble_alto", "mueble_bajo"] as TipoPieza[],
  },
  {
    label: "Frentes",
    items: ["frente_cocina", "frente_pollo"] as TipoPieza[],
  },
  {
    label: "Piezas especiales",
    items: ["nicho_nevecon", "nicho_nevera", "alacena_entrepanos", "alacena_herraje", "torre_hornos"] as TipoPieza[],
  },
];

const INFO_PIEZA_FIJA: Record<string, { icon: React.ReactNode; desc: string; color: string }> = {
  nicho_nevecon:      { icon: <Refrigerator className="h-5 w-5" />, desc: "Módulo de 100cm para nevecón empotrado", color: "#3b82f6" },
  nicho_nevera:       { icon: <Refrigerator className="h-5 w-5" />, desc: "Módulo de 75cm para nevera estándar",    color: "#60a5fa" },
  alacena_entrepanos: { icon: <LayoutGrid className="h-5 w-5" />,   desc: "Alacena con entrepaños internos (50cm)", color: "#f59e0b" },
  alacena_herraje:    { icon: <LayoutGrid className="h-5 w-5" />,   desc: "Alacena con herraje de arrastre (50cm)", color: "#f97316" },
  torre_hornos:       { icon: <UtensilsCrossed className="h-5 w-5" />, desc: "Torre de hornos empotrada (70cm)",    color: "#ef4444" },
};

const MODULOS_ALTOS = [
  { key: "esquineroSuperior",  label: "Esquinero superior" },
  { key: "moduloExtractor",    label: "Módulo extractor" },
  { key: "moduloMicroondas",   label: "Módulo microondas" },
  { key: "moduloPlatero",      label: "Platero" },
  { key: "moduloRepisa",       label: "Módulo repisa" },
  { key: "moduloAlmacSup",     label: "Módulo almacenamiento sup." },
] as const;

const MODULOS_BAJOS = [
  { key: "esquinero1x1",       label: "Esquinero 1×1 inferior" },
  { key: "cajoneroTriple",     label: "Cajonero triple" },
  { key: "cajoneroDoble",      label: "Cajonero doble" },
  { key: "especiero",          label: "Especiero" },
  { key: "botellero",          label: "Botellero" },
  { key: "basurero",           label: "Basurero integrado" },
  { key: "moduloEstufaHorno",  label: "Módulo estufa/horno" },
  { key: "moduloAlmacInf",     label: "Módulo almacenamiento inf." },
] as const;

// ── Componente ───────────────────────────────────────────────────────────────
interface Props {
  config: MuebleCocinaConfig;
  onChange: (config: MuebleCocinaConfig) => void;
}

export function MuebleCocinaConfigurator({ config, onChange }: Props) {
  const update = (field: keyof MuebleCocinaConfig, value: any) => {
    let next = { ...config, [field]: value };
    if (field === "tipoPieza") {
      next = { ...defaultMuebleCocinaConfig(value as TipoPieza), notas: config.notas };
    }
    onChange(calcularMuebleCocina(next));
  };

  const updatePintado = (field: keyof PintadoPuertas, value: number) => {
    const next = {
      ...config,
      pintadoPuertas: { ...config.pintadoPuertas, [field]: value },
    };
    onChange(calcularMuebleCocina(next));
  };

  const updateModulo = (field: keyof ModulosDescriptivos, value: boolean) => {
    const next = {
      ...config,
      modulosDescriptivos: { ...config.modulosDescriptivos, [field]: value },
    };
    onChange(calcularMuebleCocina(next));
  };

  // Compatibilidad: si mesonFondo > 5 asumimos que esta en cm (legacy) y convertimos a metros
  const fondoNorm = config.mesonFondo > 5 ? config.mesonFondo / 100 : config.mesonFondo;
  const mult    = getMultiplicadorFondo(fondoNorm);
  const recTexto = mult === 1 ? "Normal" : mult === 1.3 ? "+30%" : "×2";
  const esBarra        = config.tipoPieza === "barra";
  const esIsla         = config.tipoPieza === "isla";
  const esMuebleAlto   = config.tipoPieza === "mueble_alto";
  const esMuebleBajo   = config.tipoPieza === "mueble_bajo";
  const esFrenteCocina = config.tipoPieza === "frente_cocina";
  const esFrentePollo  = config.tipoPieza === "frente_pollo";
  const esPieza        = esPiezaFija(config.tipoPieza);
  const piezaInfo      = INFO_PIEZA_FIJA[config.tipoPieza];
  const tieneMueble    = esMuebleAlto || esMuebleBajo;
  const tienePintado   = tieneMueble || esFrenteCocina || esFrentePollo;

  return (
    <div className="space-y-4 rounded-xl p-4"
      style={{ background: "rgba(29,181,168,0.07)", border: "1px solid rgba(29,181,168,0.25)" }}>

      {/* Header */}
      <div className="flex items-center gap-2 pb-3" style={{ borderBottom: "1px solid rgba(29,181,168,0.2)" }}>
        <Hammer className="h-5 w-5" style={{ color: "var(--primary)" }} />
        <h3 className="font-semibold text-white">Piezas de Cocina</h3>
      </div>

      {/* Selector de tipo — agrupado */}
      <div className="space-y-2">
        <Label className="text-xs font-medium text-white/70">Tipo de pieza</Label>
        {PIEZAS_GRUPOS.map((grupo) => (
          <div key={grupo.label}>
            <p className="text-[10px] uppercase tracking-wider text-white/35 mb-1">{grupo.label}</p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {grupo.items.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => update("tipoPieza", t)}
                  className="py-2 px-3 rounded-lg text-sm font-medium transition-all text-left"
                  style={config.tipoPieza === t
                    ? { background: "var(--primary)", color: "var(--background)" }
                    : { background: "rgba(255,255,255,0.06)", color: "rgba(255,255,255,0.65)" }}
                >
                  {LABELS_PIEZA[t]}
                  {esPiezaFija(t) && (
                    <span className="block text-[10px] mt-0.5 opacity-70">
                      {formatPrice(precioPiezaFija(t) ?? 0)}
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>

      {/* ── PIEZA FIJA — info card ── */}
      {esPieza && piezaInfo && (
        <div className="rounded-xl p-4 space-y-3"
          style={{ background: `${piezaInfo.color}18`, border: `1px solid ${piezaInfo.color}40` }}>
          <div className="flex gap-3 items-start">
            <span style={{ color: piezaInfo.color }}>{piezaInfo.icon}</span>
            <div className="flex-1">
              <p className="font-semibold text-white">{LABELS_PIEZA[config.tipoPieza]}</p>
              <p className="text-sm text-white/60 mt-0.5">{piezaInfo.desc}</p>
              <p className="text-lg font-bold mt-2" style={{ color: "var(--primary)" }}>
                {formatPrice(precioPiezaFija(config.tipoPieza) ?? 0)}
              </p>
            </div>
          </div>
          {/* Campo de herraje para alacena_herraje */}
          {config.tipoPieza === "alacena_herraje" && (
            <div className="pt-2 space-y-1" style={{ borderTop: `1px solid ${piezaInfo.color}30` }}>
              <Label className="text-xs text-white/70">Precio del herraje de arrastre</Label>
              <Input
                type="number" step="10000" min="0"
                placeholder="Ej: 350000"
                value={config.alacenaHerrajePrecio || ""}
                onChange={(e) => update("alacenaHerrajePrecio", parseInt(e.target.value) || 0)}
                className="h-9 bg-transparent border-white/15 text-white"
              />
              <p className="text-xs text-white/40">El herraje varía según el modelo — ingresa el valor según proveedor</p>
            </div>
          )}
        </div>
      )}

      {/* ── MADERA (isla / muebles) ── */}
      {!esBarra && !esPieza && !esFrenteCocina && !esFrentePollo && (
        <div className="p-3 rounded-lg space-y-3" style={{ background: "rgba(255,255,255,0.04)" }}>
          <p className="text-xs font-semibold text-white/60 uppercase tracking-wide">
            {esIsla ? "Estructura de madera" : "Mueble"}
          </p>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs text-white/70">Metros Lineales</Label>
              <Input
                type="number" step="0.1" min="0.1"
                value={config.madreraML}
                onChange={(e) => update("madreraML", parseFloat(e.target.value) || 0)}
                className="h-9 bg-transparent border-white/15 text-white"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs text-white/70">Precio ML</Label>
              <div className="h-9 flex items-center px-3 rounded-md text-sm font-semibold"
                style={{ background: "rgba(29,181,168,0.15)", color: "#6ACFC7" }}>
                {esIsla
                  ? formatPrice(PRECIOS.ISLA_MADERA_ML)
                  : formatPrice(precioMuebleSuelto(config.categoria))}
              </div>
            </div>
          </div>
          {tieneMueble && (
            <div className="space-y-1">
              <Label className="text-xs text-white/70">Categoría de la cocina (+{recargoSueltaPct()} % por ser pieza suelta)</Label>
              <Select value={config.categoria || "estandar"} onValueChange={(v) => update("categoria", v)}>
                <SelectTrigger className="h-9 bg-transparent border-white/15 text-white"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {(Object.keys(CATEGORIAS_PIEZA) as CategoriaPieza[]).map((k) => (
                    <SelectItem key={k} value={k}>{CATEGORIAS_PIEZA[k]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {/* LED para muebles altos */}
          {esMuebleAlto && (
            <div className="space-y-2">
              <div className="flex items-center gap-2 p-2 rounded-lg" style={{ background: "rgba(255,193,7,0.1)" }}>
                <Checkbox
                  id="led-check"
                  checked={config.incluyeLed}
                  onCheckedChange={(v) => update("incluyeLed", v === true)}
                />
                <Label htmlFor="led-check" className="text-sm cursor-pointer flex-1 text-white/80">
                  Preparación LED
                  <span className="ml-1 text-xs text-white/45">(+$100.000/ml en mueble)</span>
                </Label>
              </div>
              {config.incluyeLed && (
                <div className="grid grid-cols-2 gap-3 pl-2">
                  <div className="space-y-1">
                    <Label className="text-xs text-white/70">Metros de LED</Label>
                    <Input
                      type="number" step="0.1" min="0.1"
                      value={config.ledML}
                      onChange={(e) => update("ledML", parseFloat(e.target.value) || 0)}
                      className="h-9 bg-transparent border-white/15 text-white"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs text-white/70">Precio LED/ml</Label>
                    <div className="h-9 flex items-center px-3 rounded-md text-sm font-semibold"
                      style={{ background: "rgba(255,193,7,0.15)", color: "#fbbf24" }}>
                      {formatPrice(220000)}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="flex justify-between items-center pt-1 text-sm">
            <span className="text-white/50">Subtotal madera:</span>
            <span className="font-semibold text-white">{formatPrice(config.subtotalMadera)}</span>
          </div>
          {esMuebleAlto && config.incluyeLed && (
            <div className="flex justify-between items-center text-sm">
              <span className="text-white/50">Subtotal LED:</span>
              <span className="font-semibold" style={{ color: "#fbbf24" }}>{formatPrice(config.subtotalLed)}</span>
            </div>
          )}
        </div>
      )}

      {/* ── FRENTE DE COCINA (Tapas) ── */}
      {esFrenteCocina && (
        <div className="p-3 rounded-lg space-y-3" style={{ background: "rgba(255,255,255,0.04)" }}>
          <p className="text-xs font-semibold text-white/60 uppercase tracking-wide">Puertas y Tapas</p>
          <p className="text-[11px] text-white/40">Cambio de frente en cocina existente — rieles y bisagras van por separado</p>

          <div className="space-y-2">
            <p className="text-xs font-medium text-white/70">Puertas Superiores</p>
            <div className="grid grid-cols-3 gap-2">
              {([
                { field: "superiores70",  label: "≤70cm",  precio: PRECIOS.PUERTA_SUP_70 },
                { field: "superiores90",  label: "≤90cm",  precio: PRECIOS.PUERTA_SUP_90 },
                { field: "superiores100", label: "+100cm", precio: PRECIOS.PUERTA_SUP_100 },
              ] as const).map(({ field, label, precio }) => (
                <div key={field} className="space-y-0.5">
                  <Label className="text-[10px] text-white/50">{label} — {formatPrice(precio)}</Label>
                  <Input type="number" min="0" placeholder="0"
                    value={config.puertas?.[field] || ""}
                    onChange={(e) => {
                      const next = { ...config, puertas: { ...config.puertas, [field]: parseInt(e.target.value) || 0 } };
                      onChange(calcularMuebleCocina(next));
                    }}
                    className="h-8 bg-transparent border-white/15 text-white text-sm"
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-medium text-white/70">Puertas Inferiores y Alacena</p>
            <div className="grid grid-cols-2 gap-2">
              {([
                { field: "inferiores", label: "Inferiores", precio: PRECIOS.PUERTA_INF },
                { field: "alacena",    label: "Alacena",    precio: PRECIOS.PUERTA_ALACENA },
              ] as const).map(({ field, label, precio }) => (
                <div key={field} className="space-y-0.5">
                  <Label className="text-[10px] text-white/50">{label} — {formatPrice(precio)}</Label>
                  <Input type="number" min="0" placeholder="0"
                    value={config.puertas?.[field] || ""}
                    onChange={(e) => {
                      const next = { ...config, puertas: { ...config.puertas, [field]: parseInt(e.target.value) || 0 } };
                      onChange(calcularMuebleCocina(next));
                    }}
                    className="h-8 bg-transparent border-white/15 text-white text-sm"
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-medium text-white/70">Tapas</p>
            <div className="grid grid-cols-2 gap-2">
              {([
                { field: "tapasCarjon",   label: "Tapas cajón",    precio: PRECIOS.TAPA_CAJON_FC },
                { field: "tapasPequenas", label: "Tapas pequeñas", precio: PRECIOS.TAPA_PEQUENA_FC },
              ] as const).map(({ field, label, precio }) => (
                <div key={field} className="space-y-0.5">
                  <Label className="text-[10px] text-white/50">{label} — {formatPrice(precio)}</Label>
                  <Input type="number" min="0" placeholder="0"
                    value={config.puertas?.[field] || ""}
                    onChange={(e) => {
                      const next = { ...config, puertas: { ...config.puertas, [field]: parseInt(e.target.value) || 0 } };
                      onChange(calcularMuebleCocina(next));
                    }}
                    className="h-8 bg-transparent border-white/15 text-white text-sm"
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="flex justify-between items-center pt-1 text-sm">
            <span className="text-white/50">Subtotal puertas/tapas:</span>
            <span className="font-semibold text-white">{formatPrice(config.subtotalMadera)}</span>
          </div>
        </div>
      )}

      {/* ── FRENTE POLLO ── */}
      {esFrentePollo && (
        <div className="p-3 rounded-lg space-y-3" style={{ background: "rgba(255,255,255,0.04)" }}>
          <p className="text-xs font-semibold text-white/60 uppercase tracking-wide">Frente Pollo</p>
          <p className="text-[11px] text-white/40">Cocina vaciada en concreto — solo el frente</p>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs text-white/70">Metros Lineales</Label>
              <Input type="number" step="0.1" min="0.1"
                value={config.frentePolloML}
                onChange={(e) => onChange(calcularMuebleCocina({ ...config, frentePolloML: parseFloat(e.target.value) || 0 }))}
                className="h-9 bg-transparent border-white/15 text-white"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs text-white/70">Precio ML</Label>
              <div className="h-9 flex items-center px-3 rounded-md text-sm font-semibold"
                style={{ background: "rgba(29,181,168,0.15)", color: "#6ACFC7" }}>
                {formatPrice(precioFrentePollo())}
              </div>
            </div>
          </div>

          <div className="flex justify-between items-center pt-1 text-sm">
            <span className="text-white/50">Subtotal frente:</span>
            <span className="font-semibold text-white">{formatPrice(config.subtotalMadera)}</span>
          </div>

          <div className="space-y-2 pt-1" style={{ borderTop: "1px solid rgba(255,255,255,0.08)" }}>
            <div className="flex items-center gap-2">
              <Checkbox
                id="cajonero-check"
                checked={config.frentePolloIncluyeCajonero}
                onCheckedChange={(v) => onChange(calcularMuebleCocina({ ...config, frentePolloIncluyeCajonero: v === true }))}
              />
              <Label htmlFor="cajonero-check" className="text-sm cursor-pointer text-white/80">
                Incluye cajonero
              </Label>
            </div>
            {config.frentePolloIncluyeCajonero && (
              <div className="grid grid-cols-2 gap-3 pl-2">
                <div className="space-y-1">
                  <Label className="text-xs text-white/70">Descripción</Label>
                  <Input
                    placeholder="Ej: Cajonero triple"
                    value={config.frentePolloCajoneroNombre}
                    onChange={(e) => onChange(calcularMuebleCocina({ ...config, frentePolloCajoneroNombre: e.target.value }))}
                    className="h-9 bg-transparent border-white/15 text-white text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs text-white/70">Precio</Label>
                  <Input type="number" step="10000" min="0" placeholder="0"
                    value={config.frentePolloCajoneroPrecio || ""}
                    onChange={(e) => onChange(calcularMuebleCocina({ ...config, frentePolloCajoneroPrecio: parseInt(e.target.value) || 0 }))}
                    className="h-9 bg-transparent border-white/15 text-white"
                  />
                </div>
              </div>
            )}
            {config.frentePolloIncluyeCajonero && config.subtotalHerraje > 0 && (
              <div className="flex justify-between items-center text-sm">
                <span className="text-white/50">Cajonero:</span>
                <span className="font-semibold text-white">{formatPrice(config.subtotalHerraje)}</span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── MÓDULOS DESCRIPTIVOS (no tienen precio) ── */}
      {tieneMueble && (
        <div className="p-3 rounded-lg space-y-2" style={{ background: "rgba(255,255,255,0.04)" }}>
          <p className="text-xs font-semibold text-white/60 uppercase tracking-wide">
            Módulos incluidos <span className="normal-case font-normal text-white/35">(para la descripción)</span>
          </p>
          <div className="grid grid-cols-2 gap-1">
            {(esMuebleAlto ? MODULOS_ALTOS : MODULOS_BAJOS).map(({ key, label }) => (
              <div key={key} className="flex items-center gap-2 p-1.5 rounded"
                style={{ background: "rgba(255,255,255,0.03)" }}>
                <Checkbox
                  id={`mod-${key}`}
                  checked={!!config.modulosDescriptivos[key]}
                  onCheckedChange={(v) => updateModulo(key as keyof ModulosDescriptivos, v === true)}
                />
                <Label htmlFor={`mod-${key}`} className="text-xs cursor-pointer text-white/70">{label}</Label>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── BARRA — estructura ── */}
      {esBarra && (
        <div className="p-3 rounded-lg space-y-3" style={{ background: "rgba(255,255,255,0.04)" }}>
          <p className="text-xs font-semibold text-white/60 uppercase tracking-wide">Estructura de barra</p>
          {config.reglaBarraV2 ? (
            <div className="space-y-2">
              <p className="text-[11px] text-white/45">La barra es angosta (35–45 cm; si es menos de 35 se cobra igual). Con herraje la piedra lleva el largo + lateral + regrueso interior; con pedestal solo el mesón superior.</p>
              <div className="p-2 rounded-lg space-y-2" style={{ background: "rgba(255,255,255,0.05)" }}>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Checkbox id="herraje" checked={config.incluyeHerraje}
                      onCheckedChange={(v) => update("incluyeHerraje", v === true)} />
                    <Label htmlFor="herraje" className="text-sm cursor-pointer text-white/80">Herraje de hierro (armazón a pared y suelo)</Label>
                  </div>
                  <span className="text-sm font-semibold" style={{ color: "#6ACFC7" }}>{formatPrice(hierrosBarra({ reglaV2: true, incluyeHerraje: true, meters: config.mesonML }))}</span>
                </div>
                {config.incluyeHerraje && (
                  <div className="pl-6 space-y-1">
                    <Label className="text-xs text-white/70">Altura de la barra (cm)</Label>
                    <Input type="number" step="1" min="0" value={config.barraAlturaLateral || ""}
                      onChange={(e) => update("barraAlturaLateral", parseInt(e.target.value) || 0)}
                      className="h-9 w-28 bg-transparent border-white/15 text-white" />
                    <p className="text-[10px] text-white/40">El precio del herraje es por 1,20 m y se cobra proporcional a los {config.mesonML} ml de la barra.</p>
                  </div>
                )}
              </div>
              <div className="p-2 rounded-lg space-y-2" style={{ background: "rgba(255,255,255,0.05)" }}>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Checkbox id="pedestal" checked={config.incluyePedestal}
                      onCheckedChange={(v) => update("incluyePedestal", v === true)} />
                    <Label htmlFor="pedestal" className="text-sm cursor-pointer text-white/80">Pedestal (pata metálica)</Label>
                  </div>
                  <span className="text-sm font-semibold" style={{ color: "#6ACFC7" }}>{formatPrice(hierrosBarra({ reglaV2: true, incluyePedestal: true, cantPedestales: config.cantPedestales || 1, meters: config.mesonML }))}</span>
                </div>
                {config.incluyePedestal && (
                  <div className="pl-6 flex items-center gap-2">
                    <Label className="text-xs text-white/70">Cantidad</Label>
                    <Input type="number" step="1" min="1" value={config.cantPedestales || 1}
                      onChange={(e) => update("cantPedestales", Math.max(1, parseInt(e.target.value) || 1))}
                      className="h-9 w-24 bg-transparent border-white/15 text-white" />
                  </div>
                )}
              </div>
            </div>
          ) : (
            <>
          <div className="space-y-1">
            <Label className="text-xs text-white/70">Tipo de barra</Label>
            <Select value={config.barraTipo} onValueChange={(v) => update("barraTipo", v as TipoBarra)}>
              <SelectTrigger className="h-9 bg-transparent border-white/15 text-white">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="con_lateral">Con lateral regruesado (G/Q/S)</SelectItem>
                <SelectItem value="solo_arriba">Solo parte de arriba (G/Q/S o madera)</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {config.barraTipo === "con_lateral" && (
            <div className="space-y-1">
              <Label className="text-xs text-white/70">Altura del lateral</Label>
              <Select
                value={config.barraAlturaLateral.toString()}
                onValueChange={(v) => update("barraAlturaLateral", parseInt(v))}
              >
                <SelectTrigger className="h-9 bg-transparent border-white/15 text-white">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="0">Sin lateral</SelectItem>
                  <SelectItem value="90">90 cm</SelectItem>
                  <SelectItem value="100">100 cm</SelectItem>
                  <SelectItem value="110">110 cm</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}

          <div className="space-y-2">
            <div className="flex items-center justify-between p-2 rounded-lg" style={{ background: "rgba(255,255,255,0.05)" }}>
              <div className="flex items-center gap-2">
                <Checkbox id="pedestal" checked={config.incluyePedestal}
                  onCheckedChange={(v) => update("incluyePedestal", v === true)} />
                <Label htmlFor="pedestal" className="text-sm cursor-pointer text-white/80">Pedestal metálico</Label>
              </div>
              <span className="text-sm font-semibold" style={{ color: "#6ACFC7" }}>{formatPrice(250000)}</span>
            </div>
            <div className="flex items-center justify-between p-2 rounded-lg" style={{ background: "rgba(255,255,255,0.05)" }}>
              <div className="flex items-center gap-2">
                <Checkbox id="herraje" checked={config.incluyeHerraje}
                  onCheckedChange={(v) => update("incluyeHerraje", v === true)} />
                <Label htmlFor="herraje" className="text-sm cursor-pointer text-white/80">Herraje de barra</Label>
              </div>
              <span className="text-sm font-semibold" style={{ color: "#6ACFC7" }}>{formatPrice(380000)}</span>
            </div>
          </div>
            </>
          )}
        </div>
      )}

      {/* ── MESÓN ── */}
      {!esPieza && (
        <div className="p-3 rounded-lg space-y-3" style={{ background: "rgba(255,255,255,0.04)" }}>
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-white/60 uppercase tracking-wide">Mesón</p>
            {!esBarra && (
              <div className="flex items-center gap-2">
                <Checkbox id="meson-check" checked={config.incluyeMeson}
                  onCheckedChange={(v) => update("incluyeMeson", v === true)} />
                <Label htmlFor="meson-check" className="text-xs cursor-pointer text-white/70">Incluir mesón</Label>
              </div>
            )}
          </div>

          {(config.incluyeMeson || esBarra) && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs text-white/70">Material</Label>
                  <Select
                    value={config.mesonMaterial}
                    onValueChange={(v) => {
                      update("mesonMaterial", v as MaterialMeson);
                      if (v === "granito" && config.mesonEsImportado) update("mesonPrecioImportadoML", 950000);
                    }}
                  >
                    <SelectTrigger className="h-9 bg-transparent border-white/15 text-white">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="granito">Granito — {formatPrice(750000)}/ml</SelectItem>
                      <SelectItem value="cuarzo">Cuarzo — {formatPrice(850000)}/ml</SelectItem>
                      <SelectItem value="sinterizado">Sinterizado — {formatPrice(1200000)}/ml</SelectItem>
                    </SelectContent>
                  </Select>
                  {/* Standard / Importado — cuarzo, sinterizado y granito */}
                  {['cuarzo', 'sinterizado', 'granito'].includes(config.mesonMaterial) && (
                    <div className="flex flex-wrap items-center gap-1 pt-1">
                      <button type="button"
                        onClick={() => update("mesonEsImportado", false)}
                        className={`px-2 py-0.5 rounded text-xs font-medium transition-colors ${
                          !config.mesonEsImportado ? 'bg-green-600 text-white' : 'bg-white/10 text-white/50 hover:text-white/80'
                        }`}>Standard</button>
                      <button type="button"
                        onClick={() => {
                          update("mesonEsImportado", true);
                          if (config.mesonMaterial === "granito" && !config.mesonPrecioImportadoML) {
                            update("mesonPrecioImportadoML", 950000);
                          }
                        }}
                        className={`px-2 py-0.5 rounded text-xs font-medium transition-colors ${
                          config.mesonEsImportado ? 'bg-amber-600 text-white' : 'bg-white/10 text-white/50 hover:text-white/80'
                        }`}>Importado</button>
                      {config.mesonEsImportado && (
                        <Input
                          type="number" step="50000" min="0" placeholder="$/ml"
                          value={config.mesonPrecioImportadoML || ""}
                          onChange={(e) => update("mesonPrecioImportadoML", parseInt(e.target.value) || 0)}
                          className="h-7 w-24 bg-transparent border-white/15 text-white text-xs ml-1"
                        />
                      )}
                    </div>
                  )}
                </div>
                <div className="space-y-1">
                  <Label className="text-xs text-white/70">Metros Lineales</Label>
                  <Input
                    type="number" step="0.1" min="0.1"
                    value={config.mesonML}
                    onChange={(e) => update("mesonML", parseFloat(e.target.value) || 0)}
                    className="h-9 bg-transparent border-white/15 text-white"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs text-white/70">Fondo (m)</Label>
                  <Input
                    type="number" min="0.35" max="2.00" step="0.01"
                    value={config.mesonFondo > 5 ? (config.mesonFondo / 100).toFixed(2) : config.mesonFondo}
                    onChange={(e) => update("mesonFondo", parseFloat(e.target.value) || 0.60)}
                    className="h-9 bg-transparent border-white/15 text-white"
                  />
                  <p className="text-[10px] text-white/40">Recargo: {recTexto}</p>
                </div>
              </div>

              {/* Extras isla */}
              {esIsla && (
                <div className="grid grid-cols-2 gap-2">
                  <div className="flex items-center gap-2 p-2 rounded" style={{ background: "rgba(255,255,255,0.04)" }}>
                    <Label className="text-xs text-white/75">Laterales (0,9 ml c/u)</Label>
                    <Select value={String(typeof config.mesonCantLaterales === "number" ? config.mesonCantLaterales : (config.mesonIncluyeLaterales ? 2 : 0))}
                      onValueChange={(v) => update("mesonCantLaterales", parseInt(v) || 0)}>
                      <SelectTrigger className="h-8 w-28 bg-transparent border-white/15 text-white text-xs"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="0">Ninguno</SelectItem>
                        <SelectItem value="1">1 lateral</SelectItem>
                        <SelectItem value="2">2 laterales</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="flex items-center gap-2 p-2 rounded" style={{ background: "rgba(255,255,255,0.04)" }}>
                    <Checkbox id="regrueso" checked={config.mesonIncluyeRegrueso}
                      onCheckedChange={(v) => update("mesonIncluyeRegrueso", v === true)} />
                    <Label htmlFor="regrueso" className="text-xs cursor-pointer text-white/75">Regrueso (0.9 ml)</Label>
                  </div>
                </div>
              )}

              {/* Lavaplatos: sencillo / doble / otro */}
              <LavaplatosSelector
                value={config.lavaplatosTipo === undefined && config.incluyeLavaplatos ? { incluyeLavaplatos: true, lavaprecio: config.lavaprecio } : config as any}
                onChange={(tipo, precio) => onChange(calcularMuebleCocina({ ...config, lavaplatosTipo: tipo, lavaprecio: precio ?? 0 }))}
              />

              <div className="flex justify-between items-center text-sm pt-1">
                <span className="text-white/50">Subtotal mesón:</span>
                <span className="font-semibold text-white">{formatPrice(config.subtotalMeson)}</span>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── PINTADO PUERTAS ALTO BRILLO ── */}
      {tienePintado && (
        <div className="p-3 rounded-lg space-y-3" style={{ background: "rgba(255,255,255,0.04)" }}>
          <div className="flex items-center gap-2">
            <Checkbox id="pintado-check" checked={config.incluyePintado}
              onCheckedChange={(v) => update("incluyePintado", v === true)} />
            <div className="flex items-center gap-2">
              <Paintbrush className="h-4 w-4" style={{ color: "#ec4899" }} />
              <Label htmlFor="pintado-check" className="text-sm cursor-pointer font-semibold text-white/85">
                Pintado Puertas Alto Brillo
              </Label>
            </div>
          </div>

          {config.incluyePintado && (
            <div className="space-y-2 pt-1">
              {([
                { field: "superiores",  label: "Puertas superiores",  precio: PRECIOS.PINTADO_SUPERIOR,  show: esMuebleAlto || esFrenteCocina || esFrentePollo },
                { field: "inferiores",  label: "Puertas inferiores",  precio: PRECIOS.PINTADO_INFERIOR,  show: esMuebleBajo || esFrenteCocina || esFrentePollo },
                { field: "alacena",     label: "Puertas de alacena",  precio: PRECIOS.PINTADO_ALACENA,   show: esMuebleAlto || esFrenteCocina || esFrentePollo },
                { field: "cajon",       label: "Tapas de cajón",      precio: PRECIOS.PINTADO_CAJON,     show: true },
                { field: "especiero",   label: "Tapa de especiero",   precio: PRECIOS.PINTADO_ESPECIERO, show: esMuebleAlto },
                { field: "gola",        label: "Tapas gola/pequeñas", precio: PRECIOS.PINTADO_GOLA,      show: true },
              ] as const).filter(r => r.show).map(({ field, label, precio }) => (
                <div key={field} className="flex items-center justify-between p-2 rounded"
                  style={{ background: "rgba(236,72,153,0.08)" }}>
                  <div>
                    <p className="text-sm text-white/80">{label}</p>
                    <p className="text-xs text-white/40">{formatPrice(precio)} c/u</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Input
                      type="number" min="0"
                      value={config.pintadoPuertas[field] || ""}
                      onChange={(e) => updatePintado(field as keyof PintadoPuertas, parseInt(e.target.value) || 0)}
                      placeholder="0"
                      className="h-8 w-16 text-right bg-transparent border-white/15 text-white"
                    />
                    <span className="text-xs text-white/45 w-24 text-right">
                      {formatPrice(config.pintadoPuertas[field] * precio)}
                    </span>
                  </div>
                </div>
              ))}

              <div className="flex justify-between text-sm pt-1">
                <span className="text-white/50">Subtotal pintado:</span>
                <span className="font-semibold" style={{ color: "#ec4899" }}>{formatPrice(config.subtotalPintado)}</span>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Notas */}
      <div className="space-y-1">
        <Label className="text-xs text-white/70">Notas</Label>
        <Textarea
          value={config.notas}
          onChange={(e) => update("notas", e.target.value)}
          placeholder="Color, modelo, especificaciones adicionales..."
          className="min-h-[60px] bg-transparent border-white/15 text-white placeholder:text-white/30"
        />
      </div>

      {/* ── RESUMEN TOTAL ── */}
      <div className="rounded-xl p-4 space-y-2" style={{ background: "var(--primary)" }}>
        <div className="flex items-center gap-2 mb-1">
          <Calculator className="h-4 w-4 text-background" />
          <span className="font-semibold text-background text-sm">Resumen</span>
        </div>
        {config.subtotalMadera > 0 && (
          <div className="flex justify-between text-sm text-background/80">
            <span>{esIsla ? "Madera isla" : esFrenteCocina ? "Puertas y tapas" : LABELS_PIEZA[config.tipoPieza]}{!esFrenteCocina && ` (${config.madreraML} ml)`}:</span>
            <span>{formatPrice(config.subtotalMadera)}</span>
          </div>
        )}
        {config.subtotalLed > 0 && (
          <div className="flex justify-between text-sm text-background/80">
            <span>LED ({config.ledML} ml):</span>
            <span>{formatPrice(config.subtotalLed)}</span>
          </div>
        )}
        {config.subtotalMeson > 0 && (
          <div className="flex justify-between text-sm text-background/80">
            <span>Mesón {config.mesonMaterial} ({config.mesonML} ml):</span>
            <span>{formatPrice(config.subtotalMeson)}</span>
          </div>
        )}
        {config.subtotalLavaplatos > 0 && (
          <div className="flex justify-between text-sm text-background/80">
            <span>Lavaplatos + pegado:</span>
            <span>{formatPrice(config.subtotalLavaplatos)}</span>
          </div>
        )}
        {config.subtotalPedestal > 0 && (
          <div className="flex justify-between text-sm text-background/80">
            <span>Pedestal:</span>
            <span>{formatPrice(config.subtotalPedestal)}</span>
          </div>
        )}
        {config.subtotalHerraje > 0 && (
          <div className="flex justify-between text-sm text-background/80">
            <span>Herraje barra:</span>
            <span>{formatPrice(config.subtotalHerraje)}</span>
          </div>
        )}
        {config.subtotalPintado > 0 && (
          <div className="flex justify-between text-sm text-background/80">
            <span>Pintado alto brillo:</span>
            <span>{formatPrice(config.subtotalPintado)}</span>
          </div>
        )}
        <div className="flex justify-between pt-2 font-bold text-background text-base"
          style={{ borderTop: "1px solid rgba(12,26,26,0.25)" }}>
          <span>TOTAL:</span>
          <span>{formatPrice(config.total)}</span>
        </div>
      </div>
    </div>
  );
}
