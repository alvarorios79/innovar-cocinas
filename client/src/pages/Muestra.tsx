/**
 * Página pública que ve el cliente: "Así hacemos tu cocina" con el video de presentación.
 * Ruta /muestra?token=XXX — sin login; el token de la dirección es la autenticación.
 * No muestra nombres de clientes ni datos de cotización.
 */
import { useEffect, useState } from "react";

const WHATSAPP = "https://wa.link/y3mpkk";
const WEB = "https://cocinasintegralespereira.co/";
const INSTAGRAM = "https://www.instagram.com/cocinasintegralesenpereira/";

export default function Muestra() {
  const token = new URLSearchParams(typeof window !== "undefined" ? window.location.search : "").get("token") ?? "";
  const [estado, setEstado] = useState<"cargando" | "ok" | "no">("cargando");

  useEffect(() => {
    document.title = "Así hacemos tu cocina · Innovar Cocinas de Diseño";
    if (!token) { setEstado("no"); return; }
    fetch(`/api/muestra/${encodeURIComponent(token)}`)
      .then((r) => setEstado(r.ok ? "ok" : "no"))
      .catch(() => setEstado("no"));
  }, [token]);

  const enlace = "flex items-center justify-center w-full rounded-[14px] px-4 py-4 font-black text-[17px] no-underline mb-3 text-center";
  const secundario = `${enlace} bg-[#151515] text-[#f2f2f2] border border-[#2a2a2a] !font-bold !text-[15px]`;

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-[#f2f2f2]">
      <div className="mx-auto max-w-[480px] px-[18px] pb-10">
        <header className="flex items-center justify-between py-[18px]">
          <b className="tracking-[.32em] font-light text-[15px]">INNOVAR</b>
          <span className="text-xs text-[#00CFDB] border border-[#01A89E] px-[10px] py-1 rounded-full">Cocinas de Diseño</span>
        </header>

        {estado === "no" ? (
          <div className="py-16 text-center">
            <h1 className="text-2xl font-black mb-3">Este enlace ya no está disponible</h1>
            <p className="text-[#a8a8a8] mb-6">Escríbenos y con gusto te lo enviamos de nuevo.</p>
            <a className={`${enlace} bg-[#01A89E] text-white`} href={WHATSAPP}>Escribir por WhatsApp</a>
          </div>
        ) : (
          <>
            <h1 className="text-[30px] leading-[1.1] font-black mt-1.5 mb-2">
              Así hacemos tu <em className="not-italic text-[#00CFDB]">cocina</em>
            </h1>
            <p className="text-[#a8a8a8] text-[15px] mb-4">Un proyecto terminado, del primer vistazo a la entrega. Míralo en 1 minuto.</p>
            <div className="rounded-[18px] overflow-hidden bg-black aspect-[9/16]">
              {estado === "ok" && (
                <video
                  src={`/api/muestra/${encodeURIComponent(token)}/video#t=0.1`}
                  controls playsInline preload="metadata" className="w-full h-full object-cover block"
                />
              )}
            </div>
            <div className="grid grid-cols-6 gap-1.5 my-4 mb-[22px] text-[11px] text-[#a8a8a8] text-center">
              {["Antes", "Diseño 3D", "Render", "Taller", "Instalación", "Resultado"].map((t) => (
                <div key={t}><i className="block h-1 rounded bg-[#01A89E] mb-1.5" />{t}</div>
              ))}
            </div>
            <a className={`${enlace} bg-[#01A89E] text-white`} href={WHATSAPP}>Quiero mi cocina · WhatsApp</a>
            <a className={secundario} href={WEB}>Ver más proyectos en la web</a>
            <a className={secundario} href={INSTAGRAM}>Síguenos en Instagram · @cocinasintegralesenpereira</a>
            <div className="bg-[#151515] rounded-[14px] p-4 mt-[22px] mb-[18px] text-sm text-[#d8d8d8]">
              <b className="text-[#00CFDB]">Entrega en 3 a 4 semanas</b> desde la aprobación del diseño. Fabricamos en nuestro taller,
              instalamos con nuestro propio equipo y todos los proyectos incluyen garantía. Visita técnica y cotización gratis en
              Pereira, Dosquebradas y Barrio Cuba.
            </div>
          </>
        )}
        <footer className="text-center text-xs text-[#777] mt-[22px]">Innovar Cocinas de Diseño · Km 9 vía Cerritos, Pereira</footer>
      </div>
    </div>
  );
}
