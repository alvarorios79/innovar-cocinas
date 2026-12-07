import { Fragment, lazy, Suspense, useEffect, useRef, useState, type MutableRefObject, type ReactElement } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ArrowLeft, ArrowRight, Plus, Trash2 } from "lucide-react";
import { InputM, fm } from "@/components/InputMetros";
import {
  CATALOGO_CLOSET, CATALOGO_CLOSET_POR_CLAVE, crearPlanCloset, normalizarPlanCloset, agregarModulo, quitarModulo, moverModulo, setAnchoModulo,
  setParamModulo, setLargoPared, setEsquina, resumenPared, esFormaCloset, moverModuloA, round2, type PlanCloset, type ModuloCloset, type ResolucionEsquina, type FormaCloset, type AberturaClosetM,
} from "@shared/closetModulePlan";
import type { PlanoCloset3DRef, SelCloset } from "./PlanoCloset3D";

const PlanoCloset3D = lazy(() => import("./PlanoCloset3D"));
import { esquinasDeForma } from "@shared/cocinaParedes";

// Distribución del closet por módulos: forma (línea, L, U, paralelo), paredes, módulos de piso a techo y esquinas.
// Es orientativa: NO cambia el precio (el closet se cobra por m², LED y herrajes aparte). Alimenta la descripción y la hoja del PDF.

const FORMAS: Array<{ key: FormaCloset; label: string }> = [
  { key: "Lineal", label: "En línea" }, { key: "L", label: "En L" }, { key: "U", label: "En U" }, { key: "Paralela", label: "Paralelo" },
];
const RESOLUCION: Array<{ key: ResolucionEsquina; label: (a: string, b: string) => string }> = [
  { key: "esquinero", label: () => "Con esquinero" },
  { key: "cruza_a", label: (a) => `${a} pasa por la esquina` },
  { key: "cruza_b", label: (_a, b) => `${b} pasa por la esquina` },
];
const COLOR_ESTADO = { ok: "text-green-400", falta: "text-amber-300", sobra: "text-red-400" } as const;

/** Dibujo de frente de un módulo (escala: 1 m = `k` px). Es un esquema, no un plano de fabricación. */
function DibujoModulo({ m, x, w, h }: { m: ModuloCloset; x: number; w: number; h: number }) {
  const g = "rgba(160,215,210,0.9)", f = "rgba(160,215,210,0.35)";
  const items: ReactElement[] = [];
  const linea = (y: number, k: string) => items.push(<line key={k} x1={x + 3} x2={x + w - 3} y1={y} y2={y} stroke={g} strokeWidth={1.2} />);
  const caja = (y: number, hh: number, k: string) => items.push(<rect key={k} x={x + 3} y={y} width={w - 6} height={hh - 2} fill={f} stroke={g} strokeWidth={0.8} rx={1} />);
  const n = (k: "cajones" | "repisas" | "niveles" | "columnas", d: number) => Number(m.params?.[k] ?? d);
  switch (m.key) {
    case "colgaderoDoble": linea(h * 0.22, "t1"); linea(h * 0.6, "t2"); break;
    case "colgaderoSencillo": case "colgaderoElevador": linea(h * 0.2, "t1"); break;
    case "colgaderoZapatos": linea(h * 0.2, "t1"); linea(h * 0.78, "z"); linea(h * 0.88, "z2"); break;
    case "cajonera": { const c = n("cajones", 4), hh = Math.min(h * 0.6, c * 34); for (let i = 0; i < c; i++) caja(h - hh + (i * hh) / c, hh / c, `c${i}`); break; }
    case "cajoneraRepisas": { const c = n("cajones", 4), r = n("repisas", 3), hh = h * 0.45; for (let i = 0; i < c; i++) caja(h - hh + (i * hh) / c, hh / c, `c${i}`); for (let i = 1; i <= r; i++) linea((h * 0.5 * i) / (r + 1) , `r${i}`); break; }
    case "cajoneraColgadero": { const c = n("cajones", 3), hh = Math.min(h * 0.45, c * 30); for (let i = 0; i < c; i++) caja(h - hh + (i * hh) / c, hh / c, `c${i}`); linea(h * 0.2, "t1"); break; }
    case "cajoneraRepisasAbajo": { const c = n("cajones", 3), r = n("repisas", 3), hh = h * 0.3; for (let i = 0; i < c; i++) caja(h * 0.62 - hh + (i * hh) / c, hh / c, `c${i}`); for (let i = 1; i <= r; i++) linea((h * 0.3 * i) / (r + 1), `r${i}`); linea(h * 0.78, "b"); break; }
    case "cajoneraBandeja": { const c = n("cajones", 2), hh = Math.min(h * 0.3, c * 30); for (let i = 0; i < c; i++) caja(h - hh + (i * hh) / c, hh / c, `c${i}`); linea(h - hh - 4, "bd"); linea(h * 0.2, "t1"); break; }
    case "torreMixta": { const c = n("cajones", 2), r = n("repisas", 4), hh = h * 0.28; for (let i = 0; i < c; i++) caja(h * 0.6 - hh + (i * hh) / c, hh / c, `c${i}`); for (let i = 1; i <= r; i++) linea((h * 0.3 * i) / (r + 1), `r${i}`); linea(h * 0.8, "b"); break; }
    case "cubiculosCajones": { const col = n("columnas", 2), r = n("niveles", 3), c = n("cajones", 4), hh = h * 0.34; for (let i = 1; i < r; i++) linea(((h - hh) * i) / r, `r${i}`); for (let i = 1; i < col; i++) items.push(<line key={`v${i}`} x1={x + (w * i) / col} x2={x + (w * i) / col} y1={3} y2={h - hh} stroke={g} strokeWidth={1.2} />); for (let i = 0; i < c; i++) caja(h - hh + (Math.floor(i / col) * hh) / Math.ceil(c / col), hh / Math.ceil(c / col), `c${i}`); break; }
    case "zapateroInclinado": case "zapateroExtraible": { const r = n("niveles", 7); for (let i = 1; i < r; i++) linea(h * 0.2 + ((h * 0.75) * i) / r, `r${i}`); break; }
    case "panelColgadores": for (let i = 1; i < 6; i++) linea((h * i) / 6, `g${i}`); break;
    case "bancaBaja": linea(h * 0.8, "bn"); break;
    case "torreRepisas": case "entrepanos": { const r = n("repisas", 6); for (let i = 1; i <= r; i++) linea((h * i) / (r + 1), `r${i}`); break; }
    case "estanteriaAbierta": { const r = n("niveles", 4); for (let i = 1; i < r; i++) linea((h * i) / r, `r${i}`); break; }
    case "zapatero": case "zapateroRiel": { const r = n("niveles", 6); for (let i = 1; i < r; i++) linea(h * 0.35 + ((h * 0.62) * i) / r, `r${i}`); break; }
    case "cubiculos": { const c = n("columnas", 2), r = n("niveles", 6); for (let i = 1; i < r; i++) linea((h * i) / r, `r${i}`); for (let i = 1; i < c; i++) items.push(<line key={`v${i}`} x1={x + (w * i) / c} x2={x + (w * i) / c} y1={3} y2={h - 3} stroke={g} strokeWidth={1.2} />); break; }
    case "maletero": caja(2, h * 0.16, "m"); break;
    case "esquineroCuadrado": { const r = n("niveles", 5); for (let i = 1; i < r; i++) linea((h * i) / r, `r${i}`); break; }
    case "esquineroColgadero": linea(h * 0.2, "t1"); items.push(<line key="d" x1={x + 3} y1={h * 0.2} x2={x + w - 3} y2={h * 0.35} stroke={g} strokeWidth={1.2} />); break;
    default: break;
  }
  return <g>{items}</g>;
}

function VistaPared({ plan, i, selId, onPick }: { plan: PlanCloset; i: number; selId?: string | null; onPick?: (id: string) => void }) {
  const pared = plan.paredes[i];
  const r = resumenPared(plan, i);
  const k = 120, alto = plan.alto * 100 * 0.55;   // px por metro (ancho) y alto en px
  const W = Math.max(1, pared.largo) * k + 4, H = alto + 18;
  let x = r.ini * k + 2;
  const colores: Record<string, string> = {};
  CATALOGO_CLOSET.forEach((c) => { colores[c.key] = "rgba(40,60,60,0.7)"; });
  return (
    <div className="overflow-x-auto rounded-lg border border-white/10 bg-black/30 p-2">
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Vista de frente de ${pared.nombre}`}>
        <rect x={1} y={1} width={W - 2} height={alto} fill="rgba(255,255,255,0.03)" stroke="rgba(255,255,255,0.35)" strokeWidth={1} />
        {r.ini > 0 && <rect x={2} y={2} width={r.ini * k} height={alto - 2} fill="rgba(255,180,60,0.10)" stroke="rgba(255,180,60,0.5)" strokeDasharray="3 3" />}
        {pared.modulos.map((m) => {
          const w = m.ancho * k, x0 = x; x += w;
          return (
            <g key={m.id} onClick={(e) => { e.stopPropagation(); onPick?.(m.id); }} style={{ cursor: "pointer" }}>
              <rect x={x0} y={2} width={w - 1} height={alto - 2} fill={colores[m.key]} stroke={selId === m.id ? "rgb(103,232,249)" : "rgba(120,220,210,0.9)"} strokeWidth={selId === m.id ? 3 : 1} />
              <DibujoModulo m={m} x={x0} w={w} h={alto} />
              <text x={x0 + w / 2} y={alto + 12} textAnchor="middle" fontSize={10} fill="rgba(255,255,255,0.8)">{fm(m.ancho * 100)}</text>
              {w > 46 && <text x={x0 + w / 2} y={alto - 6} textAnchor="middle" fontSize={9} fill="rgba(255,255,255,0.65)">{CATALOGO_CLOSET_POR_CLAVE[m.key].short}</text>}
            </g>
          );
        })}
        {r.fin > 0 && <rect x={W - 2 - r.fin * k} y={2} width={r.fin * k} height={alto - 2} fill="rgba(255,180,60,0.10)" stroke="rgba(255,180,60,0.5)" strokeDasharray="3 3" />}
        {r.libre > 0.005 && <rect x={x} y={2} width={r.libre * k} height={alto - 2} fill="rgba(255,255,255,0.02)" stroke="rgba(255,255,255,0.25)" strokeDasharray="4 4" />}
      </svg>
    </div>
  );
}


const GRUPOS: Array<{ t: string; keys: string[] }> = [
  { t: "Colgaderos", keys: ["colgaderoDoble", "colgaderoSencillo", "colgaderoZapatos", "colgaderoElevador", "panelColgadores"] },
  { t: "Cajones", keys: ["cajonera", "cajoneraRepisas", "cajoneraColgadero", "cajoneraRepisasAbajo", "cajoneraBandeja", "torreMixta", "cubiculosCajones"] },
  { t: "Repisas y estantes", keys: ["torreRepisas", "cubiculos", "entrepanos", "estanteriaAbierta", "maletero", "bancaBaja"] },
  { t: "Zapateros", keys: ["zapatero", "zapateroRiel", "zapateroInclinado", "zapateroExtraible"] },
  { t: "Otros", keys: ["espacioLibre", "panelCierre"] },
];
const m2 = (n: number) => (Number(n) || 0).toFixed(2).replace(".", ",");

/** Icono de tarjeta: el mismo dibujo de frente del módulo, en pequeño */
function IconoModulo({ k }: { k: string }) {
  const m: ModuloCloset = { id: "i", key: k, ancho: 0.6 };
  return (
    <svg viewBox="0 0 60 78" width={44} height={56} className="shrink-0" aria-hidden>
      <rect x={1} y={1} width={58} height={76} rx={2} fill="rgba(40,60,60,0.7)" stroke="rgba(120,220,210,0.9)" strokeWidth={1.2} />
      <DibujoModulo m={m} x={0} w={60} h={78} />
    </svg>
  );
}

/** Medida con botones − y + siempre visibles; se puede escribir libre (0,46 o 46) */
function Stepper({ valor, onCambio, min, max, paso = 0.05, entero }: { valor: number; onCambio: (v: number) => void; min: number; max: number; paso?: number; entero?: boolean }) {
  const [texto, setTexto] = useState<string | null>(null);
  const poner = (v: number) => onCambio(entero ? Math.round(Math.min(max, Math.max(min, v))) : round2(Math.min(max, Math.max(min, v))));
  const aplicar = () => {
    if (texto === null) return;
    const n = parseFloat(texto.trim().replace(",", "."));
    setTexto(null);
    if (!isFinite(n) || n <= 0) return;
    poner(!entero && n > 5 ? n / 100 : n);
  };
  const b = "w-10 h-10 shrink-0 rounded-lg bg-white/10 hover:bg-white/25 active:bg-white/30 text-lg font-bold text-white";
  const mostrado = entero ? String(valor) : String(valor).replace(".", ",");
  return (
    <div className="flex items-center gap-1">
      <button type="button" className={b} onClick={() => poner(valor - (entero ? 1 : paso))} aria-label="Restar">−</button>
      <input type="text" inputMode="decimal" value={texto ?? mostrado} aria-label="Medida"
        onFocus={(e) => { setTexto(mostrado); e.currentTarget.select(); }} onChange={(e) => setTexto(e.target.value)} onBlur={aplicar}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); (e.currentTarget as HTMLInputElement).blur(); } else if (e.key === "Escape") { setTexto(null); (e.currentTarget as HTMLInputElement).blur(); } }}
        className="w-[4rem] h-10 min-w-0 rounded-lg bg-black/40 border border-white/30 text-center font-mono text-sm text-white focus:outline-none focus:border-primary" />
      <button type="button" className={b} onClick={() => poner(valor + (entero ? 1 : paso))} aria-label="Sumar">+</button>
    </div>
  );
}

export function ClosetModulePlanner({ plan, alto, anchoTotal, onChange, doorType, espejo, aberturas, capturaRef, porParedes }: {
  plan: PlanCloset | null | undefined; alto: number; anchoTotal: number; onChange: (p: PlanCloset | null) => void;
  doorType?: "corredizas" | "batientes" | "abierto"; espejo?: boolean; aberturas?: AberturaClosetM[];
  /** Se llena con la función que toma las fotos del 3D (para el PDF); la cotización la llama al guardar */
  capturaRef?: MutableRefObject<null | (() => string[])>;
  /** Closet nuevo de cotización directa: las paredes y el alto definen el closet (el ancho es su suma) y la distribución no se puede quitar */
  porParedes?: boolean;
}) {
  const visor = useRef<PlanoCloset3DRef>(null);
  const [sel, setSel] = useState<SelCloset>(null);
  const [activa, setActiva] = useState(0);
  const [falla3d, setFalla3d] = useState(false);   // si el navegador no puede dibujar en 3D, solo queda la lista
  const [defW, setDefW] = useState<Record<string, number>>({});   // medida de los módulos NUEVOS de cada tipo
  const historial = useRef<PlanCloset[]>([]);
  const [nHist, setNHist] = useState(0);
  useEffect(() => {
    if (!capturaRef) return;
    capturaRef.current = () => (["iso", "frente", "arriba"] as const).map((v, k) => visor.current?.capturar(v, k === 0) || "").filter(Boolean);
    return () => { capturaRef.current = null; };
  });
  // Al tocar un módulo en el 3D su tarjeta se resalta y la lista se desplaza hasta ella
  const selId = sel && "id" in sel ? sel.id : null;
  useEffect(() => { if (selId) document.getElementById(`closet-mod-${selId}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, [selId]);
  if (!plan || plan.enabled === false) {
    return (
      <div className="bg-white/[0.03] p-4 rounded-lg border border-[rgba(106,207,199,0.12)]">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div>
            <h5 className="font-semibold text-white/85">Distribución por módulos <span className="text-xs font-normal text-white/50">(opcional)</span></h5>
            <p className="text-xs text-white/60">Arme el closet o vestier módulo por módulo (en línea, L, U o paralelo) y la descripción y el PDF salen solos. No cambia el precio.</p>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={() => onChange(crearPlanCloset("Lineal", { alto: alto || undefined, largos: [anchoTotal || 3] }))}>Armar distribución</Button>
        </div>
      </div>
    );
  }
  const set = (p: PlanCloset) => {
    if (p === plan) return;
    historial.current.push(JSON.parse(JSON.stringify(plan)));
    if (historial.current.length > 50) historial.current.shift();
    setNHist(historial.current.length);
    onChange(p);
  };
  const deshacer = () => {
    const ult = historial.current.pop();
    setNHist(historial.current.length);
    if (ult) { setSel(null); onChange(ult); }
  };
  const iSel = selId ? plan.paredes.findIndex((pp) => pp.modulos.some((mm) => mm.id === selId)) : -1;
  const modSel = iSel >= 0 ? plan.paredes[iSel].modulos.find((mm) => mm.id === selId) : undefined;
  const cuenta = (key: string) => plan.paredes.reduce((a, pp) => a + pp.modulos.filter((mm) => mm.key === key).length, 0)
    + plan.esquinas.filter((e) => e.resolucion === "esquinero" && e.modulo?.key === key).length;
  const agregar = (key: string) => {
    let p2 = agregarModulo(plan, activa, key);
    const w = defW[key];
    if (w) { const ult = p2.paredes[activa].modulos[p2.paredes[activa].modulos.length - 1]; if (ult) p2 = setAnchoModulo(p2, activa, ult.id, w); }
    set(p2);
  };
  const quitarUno = (key: string) => {
    const orden = [activa, ...plan.paredes.map((_, i) => i).filter((i) => i !== activa)];
    for (const i of orden) { const u = [...plan.paredes[i].modulos].reverse().find((mm) => mm.key === key); if (u) { set(quitarModulo(plan, i, u.id)); return; } }
  };
  // Centímetros sueltos: si a una pared le faltan o le sobran unos centímetros, un toque se los suma o resta a un módulo que pueda absorberlos
  const candidato = (i: number, delta: number): ModuloCloset | null => {
    const lista = plan.paredes[i].modulos.filter((mm) => { const c = CATALOGO_CLOSET_POR_CLAVE[mm.key]; const w = round2(mm.ancho + delta); return w >= c.min - 1e-9 && w <= c.max + 1e-9 && mm.key !== "panelCierre"; });
    lista.sort((a, b) => (a.id === selId ? -1 : b.id === selId ? 1 : 0) || b.ancho - a.ancho);
    return lista[0] ?? null;
  };
  const esq = esquinasDeForma(plan.forma);
  const sumaParedes = plan.paredes.reduce((s, p) => s + p.largo, 0);
  const nombreP = (i: number) => plan.paredes[i].nombre;
  const contenido = (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div>
          <Label className="text-xs text-white/70 block mb-1">Forma</Label>
          <Select value={plan.forma} onValueChange={(v) => esFormaCloset(v) && set(normalizarPlanCloset({ ...plan, forma: v }, {}))}>
            <SelectTrigger className="h-9 bg-card"><SelectValue /></SelectTrigger>
            <SelectContent>{FORMAS.map((f) => <SelectItem key={f.key} value={f.key}>{f.label}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        {!porParedes && <div>
          <Label className="text-xs text-white/70 block mb-1">Alto (m)</Label>
          <InputM valorCm={Math.round(plan.alto * 100)} onCm={(cm) => cm && set({ ...plan, alto: cm / 100 })} className="h-9 bg-card" />
        </div>}
        <div>
          <Label className="text-xs text-white/70 block mb-1">Fondo (m)</Label>
          <InputM valorCm={Math.round(plan.fondo * 100)} onCm={(cm) => cm && set({ ...plan, fondo: cm / 100 })} className="h-9 bg-card" />
        </div>
        {plan.paredes.length > 1 && !porParedes && (
          <div className="flex items-end">
            <p className="text-xs text-white/60">Suma de paredes: <b className="text-white/85">{fm(sumaParedes * 100)} m</b>{Math.abs(sumaParedes - anchoTotal) > 0.005 && <span className="text-amber-300"> (el ancho del closet dice {fm(anchoTotal * 100)} m)</span>}</p>
          </div>
        )}
      </div>

      {/* Deshacer + módulo seleccionado */}
      <button type="button" onClick={deshacer} disabled={nHist === 0} className="w-full h-11 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-35 text-white text-sm font-bold">↶ Deshacer el último cambio ({nHist})</button>
      {modSel && iSel >= 0 ? (() => {
        const cat = CATALOGO_CLOSET_POR_CLAVE[modSel.key];
        const j = plan.paredes[iSel].modulos.findIndex((mm) => mm.id === modSel.id);
        const libre = resumenPared(plan, iSel).libre;
        return (
          <div className="rounded-lg border border-cyan-300/60 bg-cyan-900/25 p-3 space-y-2 text-xs text-white">
            <div className="flex flex-wrap items-center gap-3">
              <IconoModulo k={modSel.key} />
              <div className="space-y-1"><p className="text-sm font-bold">{cat.label}</p><p className="text-white/60">{nombreP(iSel)} · seleccionado</p></div>
              <div className="space-y-1"><p className="text-white/60">Ancho (m)</p>
                <Stepper valor={modSel.ancho} min={cat.min} max={cat.max} onCambio={(v) => set(setAnchoModulo(plan, iSel, modSel.id, v))} /></div>
              {cat.params?.map((d) => (
                <div key={d.key} className="space-y-1"><p className="text-white/60">{d.label}</p>
                  <Stepper entero valor={Number(modSel.params?.[d.key] ?? d.def)} min={d.min} max={d.max} onCambio={(v) => set(setParamModulo(plan, iSel, modSel.id, d.key, v))} /></div>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className="h-9 px-3 rounded bg-white/10 hover:bg-white/25 disabled:opacity-30" disabled={j <= 0} onClick={() => set(moverModulo(plan, iSel, modSel.id, -1))}>◀ Mover</button>
              <button type="button" className="h-9 px-3 rounded bg-white/10 hover:bg-white/25 disabled:opacity-30" disabled={j >= plan.paredes[iSel].modulos.length - 1} onClick={() => set(moverModulo(plan, iSel, modSel.id, 1))}>Mover ▶</button>
              <button type="button" className="h-9 px-3 rounded bg-primary/40 hover:bg-primary/60 disabled:opacity-30 font-semibold" disabled={libre < 0.01 || modSel.ancho >= cat.max - 1e-9}
                title="Agranda el módulo con lo que falta en la pared" onClick={() => set(setAnchoModulo(plan, iSel, modSel.id, Math.min(cat.max, modSel.ancho + libre)))}>Ampliar {libre > 0.005 ? `+${m2(Math.min(libre, cat.max - modSel.ancho))} m` : ""}</button>
              {plan.paredes.length > 1 && (<><span className="text-white/60">Pasar a:</span>
                {plan.paredes.map((pp, q) => q !== iSel && (
                  <button key={q} type="button" className="h-9 px-3 rounded bg-white/10 hover:bg-white/25" onClick={() => { set(moverModuloA(plan, iSel, modSel.id, q, plan.paredes[q].modulos.length)); setActiva(q); }}>{pp.nombre}</button>
                ))}</>)}
              <button type="button" className="h-9 px-3 rounded bg-red-900/40 hover:bg-red-900/70" onClick={() => { set(quitarModulo(plan, iSel, modSel.id)); setSel(null); }}>✕ Quitar</button>
            </div>
          </div>
        );
      })() : <p className="text-[11px] text-white/45">Toque un módulo en el dibujo o en la pared para cambiar su medida, moverlo, pasarlo de pared o quitarlo.</p>}

      {/* A qué pared se agregan los módulos nuevos y cuánto falta en cada una */}
      <div className="rounded-xl border-2 border-white/15 bg-black/20 p-3 space-y-2.5">
        <p className="text-sm font-bold text-white">Agregar módulos a la pared:</p>
        <div className="grid grid-cols-1 gap-2">
          {plan.paredes.map((pp, q) => {
            const rr = resumenPared(plan, q);
            const pct = rr.util > 0 ? Math.min(100, (rr.suma / rr.util) * 100) : 0;
            const col = rr.estado === "sobra" ? "bg-red-500" : rr.estado === "ok" ? "bg-emerald-500" : "bg-amber-500";
            const tc = rr.estado === "sobra" ? "text-red-300" : rr.estado === "ok" ? "text-emerald-300" : "text-amber-300";
            const txt = rr.estado === "sobra" ? `Te pasas ${m2(-rr.libre)} m` : rr.estado === "ok" ? "Completo ✓" : `FALTAN ${m2(rr.libre)} m`;
            return (
              <button key={q} type="button" onClick={() => setActiva(q)} className={`w-full text-left rounded-xl border-2 px-3 py-2.5 ${q === activa ? "bg-primary/25 border-primary" : "border-white/15 hover:border-white/30"}`}>
                <span className="flex items-center justify-between gap-2"><span className="text-sm font-bold text-white">{q === activa ? "● " : "○ "}{pp.nombre}</span><span className="text-xs text-white/60">útil {m2(rr.util)} m · lleva {m2(rr.suma)}</span></span>
                <span className="flex justify-between text-xs mt-1"><span className="text-white/60">de piso a techo</span><span className={`font-bold ${tc}`}>{txt}</span></span>
                <span className="block h-2 rounded bg-white/10 overflow-hidden mt-1"><span className={`block h-full ${col}`} style={{ width: `${pct}%` }} /></span>
              </button>
            );
          })}
        </div>
        {plan.paredes.map((pp, q) => {
          const rr = resumenPared(plan, q);
          if (Math.abs(rr.libre) < 0.005 || Math.abs(rr.libre) > 0.15) return null;
          const c = candidato(q, rr.libre);
          return (
            <div key={`aj${q}`} className="rounded-lg border border-amber-400/40 bg-amber-900/15 p-2 text-xs text-white/80 flex flex-wrap items-center gap-2">
              <span className="flex-1 min-w-[150px]">Centímetros sueltos en {pp.nombre}: {rr.libre > 0 ? `faltan ${m2(rr.libre)} m` : `te pasas ${m2(-rr.libre)} m`}</span>
              {c ? <button type="button" className="h-8 px-3 rounded bg-amber-600 hover:bg-amber-500 text-white font-bold"
                onClick={() => set(setAnchoModulo(plan, q, c.id, c.ancho + rr.libre))}>{rr.libre > 0 ? "Sumar" : "Restar"} {m2(Math.abs(rr.libre))} m a {CATALOGO_CLOSET_POR_CLAVE[c.key].short} ({m2(c.ancho)} → {m2(c.ancho + rr.libre)})</button>
                : <span className="text-amber-300">Ningún módulo se puede ajustar: cambie el largo de la pared o la medida de uno.</span>}
            </div>
          );
        })}
        <p className="text-xs text-white/55">Los módulos nuevos se agregan a la pared elegida ({nombreP(Math.min(activa, plan.paredes.length - 1))}). Siempre quedan pegados, uno tras otro.</p>
      </div>

      {/* Tarjetas de módulos */}
      {GRUPOS.map((g) => (
        <div key={g.t} className="space-y-2">
          <div className="rounded-lg px-3 py-2 bg-teal-900/60 border border-primary/50 text-sm font-bold uppercase tracking-wider text-teal-100">{g.t}</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {g.keys.map((key) => {
              const cat = CATALOGO_CLOSET_POR_CLAVE[key]; if (!cat) return null;
              const cnt = cuenta(key);
              const elegido = modSel?.key === key;
              const curW = elegido ? modSel!.ancho : (defW[key] ?? cat.ancho);
              return (
                <div key={key} data-tarjeta={key} className={`relative rounded-xl border-2 p-3 flex flex-col gap-2.5 min-w-0 ${elegido ? "!border-cyan-300 !bg-cyan-900/55 ring-4 ring-cyan-300/70" : cnt > 0 ? "bg-teal-900/40 border-primary/70" : "bg-white/[0.04] border-white/15"}`}>
                  {elegido && <span className="absolute -top-2.5 right-3 rounded-full bg-cyan-300 px-2 py-0.5 text-[10px] font-extrabold text-slate-900">● SELECCIONADO</span>}
                  <div className="flex items-start gap-2 min-w-0"><IconoModulo k={key} /><span className="text-sm font-semibold text-white leading-snug break-words">{cat.label}</span></div>
                  <div className="space-y-1">
                    <span className={`text-xs ${elegido ? "text-cyan-200 font-semibold" : "text-white/70"}`}>{elegido ? "Medida del módulo seleccionado" : "Medida de los módulos nuevos"}</span>
                    <div className="flex items-center gap-1">
                      <Stepper valor={curW} min={cat.min} max={cat.max} onCambio={(v) => { if (elegido && iSel >= 0) set(setAnchoModulo(plan, iSel, modSel!.id, v)); else setDefW((d) => ({ ...d, [key]: v })); }} />
                      <span className="text-xs text-white/60">m</span>
                    </div>
                  </div>
                  <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                    <button type="button" disabled={cnt === 0} onClick={() => quitarUno(key)} aria-label="Quitar uno" className="h-10 rounded-lg bg-white/10 hover:bg-white/25 text-lg font-bold text-white disabled:opacity-30">−</button>
                    <span className={`min-w-[2rem] text-center font-mono text-lg ${cnt > 0 ? "text-white font-bold" : "text-white/40"}`}>{cnt}</span>
                    <button type="button" onClick={() => agregar(key)} aria-label={`Agregar a ${nombreP(Math.min(activa, plan.paredes.length - 1))}`} className="h-10 rounded-lg bg-primary/40 hover:bg-primary/60 text-lg font-bold text-white">+</button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ))}
      {esq.length > 0 && <p className="text-xs text-white/60">Los esquineros se eligen en cada esquina, más abajo (bloque ámbar).</p>}

      {plan.paredes.map((pared, i) => {
        const r = resumenPared(plan, i);
        return (
          <Fragment key={pared.nombre}>
            {/* Esquina que llega a esta pared (solo antes de la pared B/C) */}
            {esq.map(([a, b], k) => b === i && (
              <div key={`e${k}`} className={`rounded-lg border p-3 space-y-2 ${sel && "e" in sel && sel.e === k ? "border-cyan-300 ring-2 ring-cyan-300/60 bg-amber-400/5" : "border-amber-400/30 bg-amber-400/5"}`} onClick={() => setSel({ e: k })}>
                <p className="text-sm font-semibold text-amber-200">Esquina entre {plan.paredes[a].nombre} y {pared.nombre}</p>
                <div className="flex flex-wrap items-center gap-2">
                  {RESOLUCION.map((o) => (
                    <Button key={o.key} type="button" size="sm" variant={plan.esquinas[k]?.resolucion === o.key ? "default" : "outline"} className="h-8"
                      onClick={() => set(setEsquina(plan, k, { resolucion: o.key }))}>{o.label(plan.paredes[a].nombre, pared.nombre)}</Button>
                  ))}
                </div>
                {plan.esquinas[k]?.resolucion === "esquinero" && (
                  <div className="flex flex-wrap items-center gap-2">
                    {CATALOGO_CLOSET.filter((c) => c.esquina).map((c) => (
                      <Button key={c.key} type="button" size="sm" variant={(plan.esquinas[k].modulo?.key || "esquineroCuadrado") === c.key ? "default" : "outline"} className="h-9"
                        onClick={() => set(setEsquina(plan, k, { moduloKey: c.key }))}>{c.label}</Button>
                    ))}
                    <Label className="text-xs text-white/70">Lado (m):</Label>
                    <InputM valorCm={Math.round(plan.esquinas[k].lado * 100)} onCm={(cm) => cm && set(setEsquina(plan, k, { lado: cm / 100 }))} className="h-9 w-24 bg-card" />
                  </div>
                )}
                {plan.esquinas[k]?.resolucion !== "esquinero" && <p className="text-xs text-white/60">La otra pared se acorta {fm(plan.fondo * 100)} m (el fondo del closet).</p>}
              </div>
            ))}

            <div className={`space-y-2 rounded-lg ${activa === i ? "ring-1 ring-primary/50 p-2 -m-2" : ""}`} onClick={() => setActiva(i)}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h6 className="font-semibold text-white/90">{pared.nombre}{activa === i && <span className="ml-2 text-[10px] font-normal text-primary">pared elegida</span>}</h6>
                <div className="flex items-center gap-2">
                  <Label className="text-xs text-white/70">Largo de la pared (m):</Label>
                  <InputM valorCm={Math.round(pared.largo * 100)} onCm={(cm) => cm && set(setLargoPared(plan, i, cm / 100))} className="h-8 w-24 bg-card" />
                </div>
              </div>
              <VistaPared plan={plan} i={i} selId={selId} onPick={(id) => { setSel({ p: i, id }); setActiva(i); }} />
              <p className={`text-xs ${COLOR_ESTADO[r.estado]}`}>
                Útil {fm(r.util * 100)} m · módulos {fm(r.suma * 100)} m ·{" "}
                {r.estado === "ok" ? "cuadra exacto ✓" : r.estado === "falta" ? `quedan ${fm(r.libre * 100)} m por definir` : `se pasan ${fm(-r.libre * 100)} m`}
                {(r.ini > 0 || r.fin > 0) && <span className="text-white/50"> (esquinas descuentan {fm((r.ini + r.fin) * 100)} m)</span>}
              </p>

              <div className="flex flex-wrap gap-1.5">
                {pared.modulos.map((mod) => {
                  const cat = CATALOGO_CLOSET_POR_CLAVE[mod.key];
                  return (
                    <button key={mod.id} type="button" id={`closet-mod-${mod.id}`} onClick={(e) => { e.stopPropagation(); setSel({ p: i, id: mod.id }); setActiva(i); }}
                      className={`rounded-lg border px-2 py-1 text-xs ${selId === mod.id ? "border-cyan-300 bg-cyan-900/55 ring-2 ring-cyan-300/60 text-white font-bold" : "border-white/15 bg-white/[0.05] text-white/80 hover:bg-white/10"}`}>
                      {cat.short} · {m2(mod.ancho)} m
                    </button>
                  );
                })}
                {pared.modulos.length === 0 && <span className="text-xs text-white/50">Sin módulos: elija uno de las tarjetas de arriba.</span>}
              </div>
            </div>
          </Fragment>
        );
      })}
    </div>
  );
  const hayModulos = plan.paredes.some((p) => p.modulos.length > 0) || plan.esquinas.some((e) => e.resolucion === "esquinero");
  return (
    <div className="bg-blue-500/10 p-4 rounded-lg border border-blue-500/25 space-y-4">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h5 className="font-semibold text-blue-300">Distribución por módulos</h5>
          <p className="text-xs text-blue-300/80">Orientativa: no cambia el precio. Sale en la descripción y en la hoja «Distribución del closet» del PDF, con el dibujo 3D.</p>
        </div>
        {!porParedes && <Button type="button" variant="ghost" size="sm" className="text-white/60" onClick={() => onChange(null)}>Quitar distribución</Button>}
      </div>
      {!falla3d && (
        <Suspense fallback={<div className="h-[320px] rounded-lg bg-black/20 border border-white/10 flex items-center justify-center text-xs text-gray-400">Cargando vista 3D…</div>}>
          <PlanoCloset3D ref={visor} plan={plan} aberturas={aberturas} doorType={doorType} espejo={espejo} sel={sel} onSelect={(x) => { setSel(x); if (x && "p" in x) setActiva(x.p); }}
            onEdit={(fn) => set(fn(plan))} activa={activa} onPickPared={setActiva} panel={contenido} onFalla={() => setFalla3d(true)} altura={420} />
        </Suspense>
      )}
      {!hayModulos && <p className="text-xs text-amber-200/90">Agregue módulos a cada pared con la lista de abajo; el 3D los dibuja al instante.</p>}
      {contenido}
    </div>
  );
}
