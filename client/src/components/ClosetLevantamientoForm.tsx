import { lazy, Suspense, useMemo, useState } from "react";
import { InputM, fm } from "@/components/InputMetros";
import { FORMAS_COCINA, nombresParedes, esquinasDeForma } from "@shared/cocinaParedes";
import { FRENTES_CLOSET, TIPOS_ABERTURA, ACCESORIOS_LEVANTAMIENTO, closetDeUnidad, planClosetDeLevantamiento, type UnidadClosetRaw, type AberturaCloset } from "@shared/closetLevantamiento";
import { aberturasEnMetros } from "@shared/closetModulePlan";

const PlanoCloset3D = lazy(() => import("./PlanoCloset3D"));

// Levantamiento de UN closet / vestier en la visita (medidas en metros en pantalla, guardadas en cm). Es el equivalente de la pantalla de las cocinas:
// forma, largo y alto de cada pared, esquinas, ventanas/puertas/obstáculos, qué va a guardar el cliente y los accesorios.
// La parte comercial lo completa después, al hacer la cotización.

const boton = (activo: boolean) => `px-3 py-2 rounded-lg border text-sm font-semibold transition-colors ${activo ? "bg-primary text-white border-primary" : "bg-background border-primary/30 text-white/80 hover:bg-primary/10"}`;
const campo = "w-full px-2 py-1.5 rounded bg-background border border-primary/30 text-sm text-white focus:outline-none focus:border-primary";
const GUARDARA: Array<{ key: string; label: string }> = [
  { key: "largas", label: "Prendas largas colgadas" }, { key: "cortas", label: "Prendas cortas colgadas" }, { key: "zapatos", label: "Pares de zapatos" },
  { key: "dobladas", label: "Prendas dobladas" }, { key: "cajones", label: "Cajones que pide" }, { key: "maletas", label: "Maletas o bolsos grandes" },
];
const OPCIONES_ESQUINA = [{ key: "esquinero", label: "Con esquinero" }, { key: "cruza_a", label: "La primera pared pasa por la esquina" }, { key: "cruza_b", label: "La segunda pared pasa por la esquina" }];

export function ClosetLevantamientoForm({ unit, onPatch }: { unit: UnidadClosetRaw; onPatch: (cambios: Partial<UnidadClosetRaw>) => void }) {
  const forma = unit.forma || "Lineal";
  const nombres = nombresParedes(forma);
  const paredes = nombres.map((_, i) => unit.paredes?.[i] || {});
  const esq = esquinasDeForma(forma);
  const sumaCm = paredes.reduce((s, p) => s + (Number(p.largo) || 0), 0);
  // Se mantienen al día las medidas del formato anterior (ancho × alto × fondo) para lo que todavía las lee
  const conLegacy = (c: Partial<UnidadClosetRaw>): Partial<UnidadClosetRaw> => {
    const ps = (c.paredes || unit.paredes || paredes) as Array<{ largo?: number; alto?: number }>;
    return { ...c, ancho: ps.reduce((s, p) => s + (Number(p?.largo) || 0), 0) || undefined, alto: Math.max(0, ...ps.map((p) => Number(p?.alto) || 0)) || unit.alto, profundo: c.profundo ?? unit.profundo };
  };
  const setPared = (i: number, cambios: { largo?: number; alto?: number }) => {
    const ps = nombres.map((_, k) => ({ ...(unit.paredes?.[k] || {}), ...(k === i ? cambios : {}) }));
    onPatch(conLegacy({ paredes: ps }));
  };
  const aberturas: AberturaCloset[] = unit.aberturas || [];
  // El mismo dibujo 3D que se verá en la cotización (solo para mirar): las paredes con sus medidas, las esquinas y las ventanas/obstáculos
  const [sin3D, setSin3D] = useState(false);
  const plan3D = useMemo(() => { const c = closetDeUnidad(unit); return c ? { plan: planClosetDeLevantamiento(c), frente: c.frente } : null; }, [unit]);
  const setAbertura = (i: number, c: Partial<AberturaCloset>) => onPatch({ aberturas: aberturas.map((a, k) => (k === i ? { ...a, ...c } : a)) });

  return (
    <div className="space-y-4">
      {/* Forma */}
      <div>
        <p className="text-xs font-semibold text-primary mb-2">Forma del closet</p>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {FORMAS_COCINA.map((f) => (
            <button key={f.key} type="button" className={boton(forma === f.key)} onClick={() => onPatch(conLegacy({ forma: f.key, paredes: nombresParedes(f.key).map((_, k) => unit.paredes?.[k] || {}) }))}>{f.label}</button>
          ))}
        </div>
        <p className="text-xs text-white/50 mt-1">{FORMAS_COCINA.find((f) => f.key === forma)?.ayuda}</p>
      </div>

      {/* Paredes */}
      <div className="space-y-2">
        <p className="text-xs font-semibold text-primary">Medidas de cada pared</p>
        {nombres.map((n, i) => (
          <div key={n} className="grid grid-cols-[auto_1fr_1fr] items-end gap-2">
            <span className="text-sm font-semibold text-white pb-2">Pared {n}</span>
            <div><label className="block text-[11px] text-white/60 mb-1">Largo (m)</label><InputM valorCm={paredes[i].largo} onCm={(c) => setPared(i, { largo: c })} className={campo} /></div>
            <div><label className="block text-[11px] text-white/60 mb-1">Alto (m)</label><InputM valorCm={paredes[i].alto} onCm={(c) => setPared(i, { alto: c })} className={campo} /></div>
          </div>
        ))}
        <div className="grid grid-cols-2 gap-2">
          <div><label className="block text-[11px] text-white/60 mb-1">Fondo disponible (m)</label><InputM valorCm={unit.profundo} onCm={(c) => onPatch({ profundo: c })} placeholder="0,60" className={campo} /></div>
          <div><label className="block text-[11px] text-white/60 mb-1">Altura del zócalo (m)</label><InputM valorCm={unit.zocalo} onCm={(c) => onPatch({ zocalo: c })} placeholder="0,10" className={campo} /></div>
          {forma === "Paralela" && (
            <div><label className="block text-[11px] text-white/60 mb-1">Separación entre las dos paredes (m)</label><InputM valorCm={unit.separacion} onCm={(c) => onPatch({ separacion: c })} className={campo} /></div>
          )}
        </div>
        {sumaCm > 0 && <p className="text-xs text-white/60">Largo total de las paredes: <b className="text-white">{fm(sumaCm)} m</b></p>}
      </div>

      {/* Vista 3D del espacio medido */}
      {plan3D && !sin3D && (
        <div className="space-y-1">
          <p className="text-xs font-semibold text-primary">Así se ve el espacio que mediste</p>
          <Suspense fallback={<div className="h-[260px] rounded-lg bg-black/20 border border-white/10 flex items-center justify-center text-xs text-gray-400">Cargando vista 3D…</div>}>
            <PlanoCloset3D plan={plan3D.plan} aberturas={aberturasEnMetros(aberturas)} doorType={plan3D.frente === "abierto" ? "abierto" : plan3D.frente === "batientes" ? "batientes" : "corredizas"} espejo={plan3D.frente === "espejo"} onFalla={() => setSin3D(true)} altura={280} />
          </Suspense>
        </div>
      )}

      {/* Esquinas */}
      {esq.map(([a, b], k) => (
        <div key={k} className="space-y-1">
          <p className="text-xs font-semibold text-primary">Esquina entre Pared {nombres[a]} y Pared {nombres[b]}</p>
          <div className="flex flex-wrap gap-2">
            {OPCIONES_ESQUINA.map((o) => (
              <button key={o.key} type="button" className={boton((unit.esquinas?.[k] || "esquinero") === o.key)}
                onClick={() => onPatch({ esquinas: esq.map((_, j) => (j === k ? o.key : unit.esquinas?.[j] || "esquinero")) })}>{o.label}</button>
            ))}
          </div>
        </div>
      ))}

      {/* Frente */}
      <div>
        <p className="text-xs font-semibold text-primary mb-2">¿Qué frente lleva?</p>
        <div className="flex flex-wrap gap-2">
          {FRENTES_CLOSET.map((f) => <button key={f.key} type="button" className={boton((unit.frente || "corredizas") === f.key)} onClick={() => onPatch({ frente: f.key })}>{f.label}</button>)}
        </div>
      </div>

      {/* Ventanas, puertas y obstáculos */}
      <div className="space-y-2">
        <p className="text-xs font-semibold text-primary">Ventanas, puertas y obstáculos</p>
        {aberturas.map((a, i) => (
          <div key={i} className="rounded-lg border border-primary/20 p-2 space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <select className={campo} value={a.tipo} onChange={(e) => setAbertura(i, { tipo: e.target.value as any })}>{TIPOS_ABERTURA.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}</select>
              <select className={campo} value={a.pared || 0} onChange={(e) => setAbertura(i, { pared: Number(e.target.value) })}>{nombres.map((n, k) => <option key={n} value={k}>Pared {n}</option>)}</select>
            </div>
            <div className="grid grid-cols-4 gap-2">
              <div><label className="block text-[11px] text-white/60 mb-1">Desde el inicio (m)</label><InputM valorCm={a.desde} onCm={(c) => setAbertura(i, { desde: c })} className={campo} /></div>
              <div><label className="block text-[11px] text-white/60 mb-1">Ancho (m)</label><InputM valorCm={a.ancho} onCm={(c) => setAbertura(i, { ancho: c })} className={campo} /></div>
              <div><label className="block text-[11px] text-white/60 mb-1">Alto (m)</label><InputM valorCm={a.alto} onCm={(c) => setAbertura(i, { alto: c })} className={campo} /></div>
              <div><label className="block text-[11px] text-white/60 mb-1">{a.tipo === "ventana" ? "Antepecho (m)" : "Desde el piso (m)"}</label><InputM valorCm={a.antepecho} onCm={(c) => setAbertura(i, { antepecho: c })} className={campo} /></div>
            </div>
            <div className="flex gap-2">
              <input className={campo} placeholder="Nota (opcional)" value={a.nota || ""} onChange={(e) => setAbertura(i, { nota: e.target.value })} />
              <button type="button" className="px-3 rounded border border-red-500/40 text-red-400 text-xs" onClick={() => onPatch({ aberturas: aberturas.filter((_, k) => k !== i) })}>Quitar</button>
            </div>
          </div>
        ))}
        <button type="button" className="w-full py-2 border border-dashed border-primary/40 rounded-lg text-xs text-primary hover:bg-primary/10" onClick={() => onPatch({ aberturas: [...aberturas, { pared: 0, tipo: "ventana" }] })}>+ Agregar ventana, puerta u obstáculo</button>
      </div>

      {/* Qué va a guardar */}
      <div className="space-y-2">
        <p className="text-xs font-semibold text-primary">¿Qué va a guardar el cliente? (aproximado)</p>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {GUARDARA.map((g) => (
            <div key={g.key}>
              <label className="block text-[11px] text-white/60 mb-1">{g.label}</label>
              <input type="number" min={0} inputMode="numeric" className={campo} value={(unit.guardara as any)?.[g.key] ?? ""}
                onChange={(e) => onPatch({ guardara: { ...(unit.guardara || {}), [g.key]: e.target.value === "" ? undefined : Math.max(0, parseInt(e.target.value) || 0) } })} />
            </div>
          ))}
        </div>
      </div>

      {/* Accesorios */}
      <div className="space-y-2">
        <p className="text-xs font-semibold text-primary">Accesorios (los herrajes se cobran aparte)</p>
        <div className="grid grid-cols-2 gap-2">
          {ACCESORIOS_LEVANTAMIENTO.map((a) => (
            <label key={a.key} className="flex items-center gap-3 p-2 rounded hover:bg-background cursor-pointer">
              <input type="checkbox" className="h-4 w-4 rounded border-primary/40 text-primary" checked={!!unit.accesorios?.[a.key]}
                onChange={(e) => onPatch({ accesorios: { ...(unit.accesorios || {}), [a.key]: e.target.checked } })} />
              <span className="text-sm text-white">{a.label}</span>
            </label>
          ))}
        </div>
        {unit.accesorios?.led && (
          <div className="w-48"><label className="block text-[11px] text-white/60 mb-1">Metros de LED</label><InputM valorCm={unit.ledMl} onCm={(c) => onPatch({ ledMl: c })} className={campo} /></div>
        )}
      </div>

      <div>
        <label className="block text-[11px] text-white/60 mb-1">Notas del closet</label>
        <textarea rows={2} className={campo} value={unit.nota || ""} onChange={(e) => onPatch({ nota: e.target.value })} placeholder="Ej: pared con humedad, cliente quiere espejo largo…" />
      </div>
    </div>
  );
}
