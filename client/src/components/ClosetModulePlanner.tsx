import { Fragment, lazy, Suspense, useEffect, useRef, useState, type MutableRefObject, type ReactElement } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ArrowLeft, ArrowRight, Plus, Trash2 } from "lucide-react";
import { InputM, fm } from "@/components/InputMetros";
import {
  CATALOGO_CLOSET, CATALOGO_CLOSET_POR_CLAVE, crearPlanCloset, normalizarPlanCloset, agregarModulo, quitarModulo, moverModulo, setAnchoModulo,
  setParamModulo, setLargoPared, setEsquina, resumenPared, esFormaCloset, type PlanCloset, type ModuloCloset, type ResolucionEsquina, type FormaCloset, type AberturaClosetM,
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

function VistaPared({ plan, i }: { plan: PlanCloset; i: number }) {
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
            <g key={m.id}>
              <rect x={x0} y={2} width={w - 1} height={alto - 2} fill={colores[m.key]} stroke="rgba(120,220,210,0.9)" strokeWidth={1} />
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
  const set = (p: PlanCloset) => onChange(p);
  const esq = esquinasDeForma(plan.forma);
  const sumaParedes = plan.paredes.reduce((s, p) => s + p.largo, 0);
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
                    <Select value={plan.esquinas[k].modulo?.key || "esquineroCuadrado"} onValueChange={(v) => set(setEsquina(plan, k, { moduloKey: v }))}>
                      <SelectTrigger className="h-9 bg-card w-64"><SelectValue /></SelectTrigger>
                      <SelectContent>{CATALOGO_CLOSET.filter((c) => c.esquina).map((c) => <SelectItem key={c.key} value={c.key}>{c.label}</SelectItem>)}</SelectContent>
                    </Select>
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
              <VistaPared plan={plan} i={i} />
              <p className={`text-xs ${COLOR_ESTADO[r.estado]}`}>
                Útil {fm(r.util * 100)} m · módulos {fm(r.suma * 100)} m ·{" "}
                {r.estado === "ok" ? "cuadra exacto ✓" : r.estado === "falta" ? `quedan ${fm(r.libre * 100)} m por definir` : `se pasan ${fm(-r.libre * 100)} m`}
                {(r.ini > 0 || r.fin > 0) && <span className="text-white/50"> (esquinas descuentan {fm((r.ini + r.fin) * 100)} m)</span>}
              </p>

              {pared.modulos.map((mod, j) => {
                const cat = CATALOGO_CLOSET_POR_CLAVE[mod.key];
                return (
                  <div key={mod.id} id={`closet-mod-${mod.id}`} onClick={() => { setSel({ p: i, id: mod.id }); setActiva(i); }} className={`flex flex-wrap items-center gap-2 rounded-lg border bg-card p-2 ${selId === mod.id ? "border-cyan-300 ring-2 ring-cyan-300/60" : "border-white/10"}`}>
                    {selId === mod.id && <span className="text-[10px] font-bold text-cyan-300 w-full -mb-1">SELECCIONADO</span>}
                    <span className="text-sm text-white/90 min-w-[150px] flex-1">{cat.label}</span>
                    <div className="flex items-center gap-1"><span className="text-[11px] text-white/50">Ancho (m)</span>
                      <InputM valorCm={Math.round(mod.ancho * 100)} onCm={(cm) => cm && set(setAnchoModulo(plan, i, mod.id, cm / 100))} className="h-8 w-20" /></div>
                    {cat.params?.map((d) => (
                      <div key={d.key} className="flex items-center gap-1"><span className="text-[11px] text-white/50">{d.label}</span>
                        <Input type="number" min={d.min} max={d.max} value={mod.params?.[d.key] ?? d.def} className="h-8 w-16"
                          onChange={(e) => set(setParamModulo(plan, i, mod.id, d.key, parseInt(e.target.value) || d.def))} /></div>
                    ))}
                    <Button type="button" size="icon" variant="ghost" className="h-8 w-8" disabled={j === 0} onClick={() => set(moverModulo(plan, i, mod.id, -1))} aria-label="Mover a la izquierda"><ArrowLeft className="h-4 w-4" /></Button>
                    <Button type="button" size="icon" variant="ghost" className="h-8 w-8" disabled={j === pared.modulos.length - 1} onClick={() => set(moverModulo(plan, i, mod.id, 1))} aria-label="Mover a la derecha"><ArrowRight className="h-4 w-4" /></Button>
                    <Button type="button" size="icon" variant="ghost" className="h-8 w-8 text-red-400" onClick={() => set(quitarModulo(plan, i, mod.id))} aria-label="Quitar módulo"><Trash2 className="h-4 w-4" /></Button>
                  </div>
                );
              })}
              <div className="flex items-center gap-2">
                <Plus className="h-4 w-4 text-white/60" />
                <Select value="" onValueChange={(v) => set(agregarModulo(plan, i, v))}>
                  <SelectTrigger className="h-9 bg-card w-72"><SelectValue placeholder={`Agregar módulo a ${pared.nombre}…`} /></SelectTrigger>
                  <SelectContent>{CATALOGO_CLOSET.filter((c) => !c.esquina).map((c) => <SelectItem key={c.key} value={c.key}>{c.label}</SelectItem>)}</SelectContent>
                </Select>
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
