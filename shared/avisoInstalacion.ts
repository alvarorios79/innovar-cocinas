// Aviso de instalación al cliente (mensaje corto y cercano por WhatsApp). Lo envía una persona: un toque abre WhatsApp con el texto listo.
export interface DatosAvisoInstalacion {
  nombre: string;      // nombre del cliente (se usa el primero)
  producto: string;    // «cocina», «closet»…
  dia: string;         // «martes 23 de diciembre»
  hora?: string;       // «8:00 a. m.»
  vendedor?: string;
}

const primero = (n: string) => { const p = String(n || "").trim().split(/\s+/)[0] || "cliente"; return p.charAt(0).toUpperCase() + p.slice(1).toLowerCase(); };

export function mensajeAvisoInstalacion(d: DatosAvisoInstalacion): string {
  return `Hola ${primero(d.nombre)} 👋 ¡Tu ${d.producto} ya está lista para instalar!\n\n` +
    `📅 Llegamos el *${d.dia}*${d.hora ? ` a las *${d.hora}*` : ""}.\n\n` +
    `Para que todo salga bien, por favor ten en cuenta:\n` +
    `• Alguien en casa durante la jornada: 8:00 a. m.–12:00 m. y 1:00–5:00 p. m.\n` +
    `• Un baño disponible para el equipo.\n` +
    `• Escoba, recogedor y bolsas de basura para recoger sobrantes, aserrín y empaques.\n\n` +
    `¡Gracias! Cualquier duda, aquí estamos 🙌\n${d.vendedor ? `${d.vendedor} · ` : ""}Innovar Cocinas de Diseño`;
}
