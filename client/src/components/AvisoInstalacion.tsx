import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Truck } from "lucide-react";
import { toast } from "sonner";
import { mensajeAvisoInstalacion, mensajeVisitaRegreso } from "@shared/avisoInstalacion";

// Botón «Avisar instalación»: elige día y hora, revisa el mensaje corto y abre WhatsApp con el texto listo.
// Si `alerta` (ya hay fotos de armado) y aún no se ha avisado, el botón titila en dorado/rojo para que no se pase el aviso.
export function AvisoInstalacion({ nombre, telefono, producto, projectId, alerta, instalando }: { nombre: string; telefono?: string | null; producto: string; projectId?: number; alerta?: boolean; instalando?: boolean }) {
  const clave = `aviso_instalacion_${projectId ?? "x"}`;
  const [avisado, setAvisado] = useState<string | null>(() => { try { return localStorage.getItem(clave); } catch { return null; } });
  const [abierto, setAbierto] = useState(false);
  const [fecha, setFecha] = useState("");
  const [hora, setHora] = useState("08:00");
  const [texto, setTexto] = useState("");
  const [detalle, setDetalle] = useState("");
  const regreso = !!instalando;   // ya hay fotos de instalación: el botón sirve para segundas visitas (detalles pendientes)

  const armar = (f: string, h: string, det: string = detalle) => {
    if (!f) return "";
    const [y, m, d] = f.split("-").map(Number);
    const dia = new Date(y, m - 1, d).toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long" });
    const [hh, mm] = (h || "08:00").split(":").map(Number);
    const horaTxt = `${((hh + 11) % 12) + 1}:${String(mm).padStart(2, "0")} ${hh < 12 ? "a. m." : "p. m."}`;
    const hora_ = h ? horaTxt : undefined;
    return regreso ? mensajeVisitaRegreso({ nombre, producto, dia, hora: hora_, detalle: det }) : mensajeAvisoInstalacion({ nombre, producto, dia, hora: hora_ });
  };
  const cambiar = (f: string, h: string) => { setFecha(f); setHora(h); setTexto(armar(f, h)); };
  const cambiarDetalle = (det: string) => { setDetalle(det); setTexto(armar(fecha, hora, det)); };

  const enviar = () => {
    const raw = String(telefono || "").replace(/\D/g, "");
    if (!raw) { toast.error("El cliente no tiene teléfono registrado"); return; }
    if (!texto.trim()) { toast.error("Elige el día de la instalación"); return; }
    window.open(`https://wa.me/${raw.length > 10 ? raw : "57" + raw}?text=${encodeURIComponent(texto)}`, "_blank", "noopener,noreferrer");
    if (!regreso) {
      const marca = new Date().toLocaleDateString("es-CO", { day: "numeric", month: "short" }) + ` · para el ${fecha}`;
      try { localStorage.setItem(clave, marca); } catch {}
      setAvisado(marca);
    }
    setAbierto(false);
  };
  const titila = !!alerta && !avisado && !regreso;
  const marcarAvisado = () => {
    const marca = new Date().toLocaleDateString("es-CO", { day: "numeric", month: "short" });
    try { localStorage.setItem(clave, marca); } catch {}
    setAvisado(marca);
  };

  return (
    <>
      <Button
        className={regreso ? "w-full gap-2 font-bold text-sm h-11 shadow-lg border-2 whitespace-nowrap bg-black hover:bg-neutral-900 text-yellow-400 border-yellow-400" : `w-full gap-2 font-bold text-sm h-11 shadow-lg border-2 ${titila ? "animate-pulse bg-red-600 hover:bg-red-700 text-white border-yellow-400 ring-2 ring-red-500/60" : avisado ? "bg-white hover:bg-gray-100 text-black border-gray-300" : "bg-[#D4A017] hover:bg-[#b88a10] text-black border-[#D4A017]"}`}
        onClick={() => setAbierto(true)}
      >
        <Truck className="h-6 w-6" /> {regreso ? "Instalación detalles" : titila ? "¡Avisar instalación!" : avisado ? "Reprogramar / avisar de nuevo" : "Avisar instalación"}
      </Button>
      {titila && <p className="text-xs text-red-400 font-semibold">Ya hay fotos de armado: avise al cliente con tiempo por si hay que cambiar la fecha. <button type="button" className="underline" onClick={marcarAvisado}>Ya le avisé</button></p>}
      {avisado && <p className="text-xs text-muted-foreground">Último aviso: {avisado}</p>}
      <Dialog open={abierto} onOpenChange={setAbierto}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{regreso ? "Avisar segunda visita" : "Avisar la instalación"}</DialogTitle>
            <DialogDescription>{regreso ? "Escribe el detalle pendiente y elige el día y la hora; el mensaje se puede editar antes de enviarlo." : "Elige el día y la hora; el mensaje se puede editar antes de enviarlo."}</DialogDescription>
          </DialogHeader>
          {regreso && <Input value={detalle} onChange={e => cambiarDetalle(e.target.value)} placeholder="Detalle pendiente (ej. mover tubos, terminar albañilería)" />}
          <div className="flex gap-2">
            <Input type="date" value={fecha} onChange={e => cambiar(e.target.value, hora)} />
            <Input type="time" value={hora} onChange={e => cambiar(fecha, e.target.value)} className="w-32" />
          </div>
          <textarea className="w-full min-h-[240px] rounded-md border bg-transparent p-2 text-sm" value={texto} onChange={e => setTexto(e.target.value)} placeholder="Elige el día para ver el mensaje" />
          <DialogFooter><Button onClick={enviar} disabled={!texto.trim()}>Enviar por WhatsApp</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
