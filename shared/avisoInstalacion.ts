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
    `• Escoba, recogedor y bolsas de basura para los sobrantes, aserrín y empaques.\n\n` +
    `¡Gracias por tu ayuda! Nos vemos pronto 🙌\n${d.vendedor ? `${d.vendedor} · ` : ""}Innovar Cocinas de Diseño`;
}

export interface DatosVisitaRegreso extends DatosAvisoInstalacion { detalle: string }

/** Segunda visita: la cocina ya está instalada pero queda un detalle pendiente (albañilería, tubos, ajustes…). */
export function mensajeVisitaRegreso(d: DatosVisitaRegreso): string {
  return `Hola ${primero(d.nombre)} 👋 ¡Tu ${d.producto} ya quedó instalada!\n\n` +
    `Nos queda un detalle pendiente: *${d.detalle.trim() || "[escribe aquí el detalle]"}*.\n\n` +
    `📅 Volvemos el *${d.dia}*${d.hora ? ` a las *${d.hora}*` : ""} para dejarlo listo.\n\n` +
    `Por favor ten en cuenta:\n` +
    `• Que ese detalle esté resuelto por tu lado, si depende de albañil, plomero u otro oficio.\n` +
    `• Alguien en casa durante la visita.\n\n` +
    `¡Gracias por tu paciencia! Nos vemos pronto 🙌\n${d.vendedor ? `${d.vendedor} · ` : ""}Innovar Cocinas de Diseño`;
}
