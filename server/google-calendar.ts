/**
 * Citas de medición → Google Calendar (Deploy #428).
 *
 * Cada cita del CRM tiene SU evento en el calendario de Álvaro, con cliente, WhatsApp, dirección, tipos de trabajo,
 * notas, medidor y avisos (1 día antes y 1 hora antes). Si la cita se mueve, el evento se mueve; si se cancela o se borra, el evento se borra.
 *
 * Sin base de datos nueva: el evento tiene un id FIJO que sale del id de la cita (`innovarcita<id>`; Google solo admite a–v y 0–9),
 * así que «crear o actualizar» es idempotente y nunca se duplica.
 *
 * Apagado por defecto: sin las dos variables de Render, todo esto no hace nada (y nunca bloquea ni rompe la cita).
 *   GOOGLE_SERVICE_ACCOUNT_JSON  → el JSON de la cuenta de servicio (o ese JSON en base64)
 *   GOOGLE_CALENDAR_ID           → el calendario donde se escriben las citas (el correo de Álvaro o el id de un calendario propio)
 * El calendario debe estar compartido con el correo de la cuenta de servicio con permiso «Hacer cambios en eventos».
 */
import { createSign } from "crypto";

const ZONA = "America/Bogota";
const DURACION_MIN = 90;                 // cada franja de medición dura 90 minutos (APPOINTMENT_CONFIG)
const AVISOS_MIN = [24 * 60, 60];         // 1 día antes y 1 hora antes
const ETIQUETA_TRABAJO: Record<string, string> = { cocina: "Cocina integral", closet: "Closet", puertas: "Puertas", centro_tv: "Centro de TV", mueble_bano: "Mueble de baño", otro: "Otro" };

type Credenciales = { client_email: string; private_key: string };

function credenciales(): Credenciales | null {
  const raw = (process.env.GOOGLE_SERVICE_ACCOUNT_JSON || "").trim();
  if (!raw) return null;
  try {
    const json = raw.startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8");
    const c = JSON.parse(json);
    if (!c.client_email || !c.private_key) return null;
    return { client_email: c.client_email, private_key: String(c.private_key).replace(/\\n/g, "\n") };
  } catch { return null; }
}

export function calendarioActivo(): boolean {
  return !!(credenciales() && (process.env.GOOGLE_CALENDAR_ID || "").trim());
}

/** Revisa cada eslabón (variables, clave, token, calendario) y dice en palabras dónde falla. NUNCA muestra la clave. Solo lectura. */
export async function diagnosticarCalendario(): Promise<string> {
  const out: string[] = [];
  const raw = (process.env.GOOGLE_SERVICE_ACCOUNT_JSON || "").trim();
  const cal = (process.env.GOOGLE_CALENDAR_ID || "").trim();
  out.push(raw ? `✔ GOOGLE_SERVICE_ACCOUNT_JSON existe (${raw.length} caracteres, empieza por «${raw.slice(0, 1)}»)` : "✘ GOOGLE_SERVICE_ACCOUNT_JSON NO existe o está vacía en Render");
  out.push(cal ? `✔ GOOGLE_CALENDAR_ID = ${cal}` : "✘ GOOGLE_CALENDAR_ID NO existe o está vacía en Render");
  if (!raw || !cal) return out.join("\n");
  let c: Credenciales | null = null;
  try {
    const j = JSON.parse(raw.startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8"));
    out.push(`✔ El JSON se lee bien. Cuenta de servicio: ${j.client_email || "(sin client_email)"} · tipo: ${j.type || "?"}`);
    if (!j.client_email) out.push("✘ Al JSON le falta client_email: no es la clave de una cuenta de servicio");
    else if (!j.private_key) out.push("✘ Al JSON le falta private_key: se pegó incompleto");
    else c = { client_email: j.client_email, private_key: String(j.private_key).replace(/\\n/g, "\n") };
  } catch (e: any) {
    out.push(`✘ El JSON NO se puede leer (${e?.message}). Se pegó incompleto o modificado: hay que pegar TODO el archivo, desde { hasta }`);
  }
  if (!c) return out.join("\n");
  try { await tokenGoogle(c); out.push("✔ Google aceptó la clave (token obtenido)"); }
  catch (e: any) { out.push(`✘ Google no aceptó la clave: ${e?.message}`); return out.join("\n"); }
  try {
    const r = await llamar("GET", null);
    out.push(r.status === 200 ? "✔ El calendario responde y está compartido con la cuenta de servicio" : `✘ Calendario ${cal}: Google respondió ${r.status} (${r.data?.error?.message || "sin detalle"}). 404 = correo del calendario mal escrito o no compartido; 403 = falta permiso «Hacer cambios en eventos» o la API de Calendar no está activa`);
  } catch (e: any) { out.push(`✘ No se pudo consultar el calendario: ${e?.message}`); }
  return out.join("\n");
}

/** Id del evento de una cita (solo a–v y 0–9, mínimo 5 caracteres). */
export function idEventoDeCita(citaId: number): string {
  return `innovarcita${citaId}`;
}

let tokenCache: { token: string; vence: number } | null = null;
const b64u = (b: Buffer | string) => Buffer.from(b).toString("base64url");

async function tokenGoogle(c: Credenciales): Promise<string> {
  if (tokenCache && tokenCache.vence > Date.now() + 60_000) return tokenCache.token;
  const ahora = Math.floor(Date.now() / 1000);
  const cuerpo = `${b64u(JSON.stringify({ alg: "RS256", typ: "JWT" }))}.${b64u(JSON.stringify({ iss: c.client_email, scope: "https://www.googleapis.com/auth/calendar.events", aud: "https://oauth2.googleapis.com/token", iat: ahora, exp: ahora + 3600 }))}`;
  const firma = createSign("RSA-SHA256").update(cuerpo).sign(c.private_key, "base64url");
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${cuerpo}.${firma}` }),
  });
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error(`Google no dio acceso (${r.status}): ${j.error_description || j.error || "sin detalle"}`);
  tokenCache = { token: j.access_token, vence: Date.now() + (Number(j.expires_in) || 3600) * 1000 };
  return tokenCache.token;
}

async function llamar(metodo: string, id: string | null, cuerpo?: any): Promise<{ status: number; data: any }> {
  const c = credenciales()!;
  const cal = encodeURIComponent(process.env.GOOGLE_CALENDAR_ID!.trim());
  const url = `https://www.googleapis.com/calendar/v3/calendars/${cal}/events${id ? `/${id}` : ""}?sendUpdates=none`;
  const r = await fetch(url, { method: metodo, headers: { authorization: `Bearer ${await tokenGoogle(c)}`, "content-type": "application/json" }, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
  const data = r.status === 204 ? null : await r.json().catch(() => null);
  return { status: r.status, data };
}

/** La fecha de la BD viene como texto en UTC («2026-12-16 13:30:00» o ISO). */
export function fechaDeCita(v: unknown): Date | null {
  if (!v) return null;
  const s = String(v);
  const d = new Date(s.includes("T") ? s : s.replace(" ", "T") + "Z");
  return Number.isNaN(d.getTime()) ? null : d;
}

export type DatosEvento = {
  id: number; fecha: Date; cliente: string; whatsapp?: string | null; direccion?: string | null;
  tipos: string[]; notas?: string | null; medidor?: string | null; estado: string; enlaceCita?: string | null;
};

export function armarEvento(d: DatosEvento) {
  const fin = new Date(d.fecha.getTime() + DURACION_MIN * 60_000);
  const tipos = d.tipos.map((t) => ETIQUETA_TRABAJO[t] || t).join(", ");
  const lineas = [
    `Cliente: ${d.cliente}`,
    d.whatsapp ? `WhatsApp: ${d.whatsapp}` : "",
    d.direccion ? `Dirección: ${d.direccion}` : "",
    tipos ? `Trabajo: ${tipos}` : "",
    d.medidor ? `Medidor: ${d.medidor}` : "",
    d.estado && d.estado !== "pendiente" ? `Estado en el CRM: ${d.estado}` : "",
    d.notas ? `\nNotas: ${d.notas}` : "",
    d.enlaceCita ? `\nEnlace de la cita (cliente): ${d.enlaceCita}` : "",
    `\nCita #${d.id} del CRM de Innovar. Si necesitas moverla o cancelarla, hazlo en el CRM: este evento se actualiza solo.`,
  ].filter(Boolean);
  return {
    id: idEventoDeCita(d.id),
    summary: `INNOVAR · Medición — ${d.cliente}${d.direccion ? ` — ${d.direccion}` : ""}${tipos ? ` (${tipos})` : ""}`,
    location: d.direccion || undefined,
    description: lineas.join("\n"),
    start: { dateTime: d.fecha.toISOString(), timeZone: ZONA },
    end: { dateTime: fin.toISOString(), timeZone: ZONA },
    reminders: { useDefault: false, overrides: AVISOS_MIN.map((minutes) => ({ method: "popup", minutes })) },
    status: "confirmed",
    colorId: "7",
  };
}

/** Crea o actualiza el evento (idempotente). */
export async function guardarEvento(d: DatosEvento): Promise<"creado" | "actualizado"> {
  const ev = armarEvento(d);
  const put = await llamar("PUT", ev.id, ev);          // existe (o está «cancelado» por un borrado anterior) → se actualiza/resucita
  if (put.status === 200) return "actualizado";
  if (put.status !== 404) throw new Error(`Google Calendar (${put.status}): ${put.data?.error?.message || "error"}`);
  const post = await llamar("POST", null, ev);
  if (post.status === 200) return "creado";
  throw new Error(`Google Calendar (${post.status}): ${post.data?.error?.message || "error"}`);
}

export async function borrarEvento(citaId: number): Promise<"borrado" | "no_existia"> {
  const r = await llamar("DELETE", idEventoDeCita(citaId));
  if (r.status === 204 || r.status === 200) return "borrado";
  if (r.status === 404 || r.status === 410) return "no_existia";
  throw new Error(`Google Calendar (${r.status}): ${r.data?.error?.message || "error"}`);
}

// Un cambio a la vez por cita (si se mueve dos veces seguidas, gana la última lectura de la BD)
const cola = new Map<number, Promise<unknown>>();

async function sincronizar(citaId: number) {
  const { getDb } = await import("./db");
  const { appointments, appointmentWorkTypes, clients, users } = await import("../drizzle/schema");
  const { eq } = await import("drizzle-orm");
  const db = await getDb();
  if (!db) return;
  const [a] = await db.select().from(appointments).where(eq(appointments.id, citaId)).limit(1);
  if (!a) { await borrarEvento(citaId); return; }
  const fecha = fechaDeCita(a.scheduledDate);
  // Sin fecha, cancelada, borrada o de pruebas: no debe haber evento
  if (!fecha || a.deletedAt || a.status === "cancelada" || a.dataOrigin !== "manual") { await borrarEvento(citaId); return; }
  const [c] = await db.select().from(clients).where(eq(clients.id, a.clientId)).limit(1);
  const tipos = (await db.select().from(appointmentWorkTypes).where(eq(appointmentWorkTypes.appointmentId, citaId))).map((x: any) => x.workType);
  let medidor: string | null = null;
  if (a.assignedMedidorId) { const [u] = await db.select().from(users).where(eq(users.id, a.assignedMedidorId)).limit(1); medidor = u?.name ?? null; }
  const base = process.env.APP_URL || "https://innovar-cocinas.onrender.com";
  const r = await guardarEvento({
    id: citaId, fecha, cliente: c?.name || `Cliente ${a.clientId}`, whatsapp: (c as any)?.whatsappPhone, direccion: (c as any)?.address,
    tipos, notas: a.notes, medidor, estado: a.status, enlaceCita: a.appointmentToken ? `${base}/cita?token=${a.appointmentToken}` : null,
  });
  console.log(`[Calendar] Cita ${citaId}: evento ${r}`);
}

/**
 * Pone el evento de la cita al día con lo que hay en el CRM. NUNCA lanza error ni hace esperar al usuario:
 * si Google falla, solo queda el aviso en el registro del servidor y la cita se guarda igual.
 */
export function sincronizarCitaConCalendario(citaId: number): void {
  if (!Number.isFinite(citaId)) return;
  if (!calendarioActivo()) { if (process.env.GOOGLE_SERVICE_ACCOUNT_JSON || process.env.GOOGLE_CALENDAR_ID) console.warn(`[Calendar] Apagado: falta una variable o la clave no se puede leer (cita ${citaId} sin evento). Use la herramienta diagnostico_calendario del MCP.`); return; }
  const anterior = cola.get(citaId) ?? Promise.resolve();
  const p = anterior.catch(() => {}).then(() => sincronizar(citaId)).catch((e) => console.error(`[Calendar] No se pudo sincronizar la cita ${citaId}:`, e?.message || e)).finally(() => { if (cola.get(citaId) === p) cola.delete(citaId); });
  cola.set(citaId, p);
}
