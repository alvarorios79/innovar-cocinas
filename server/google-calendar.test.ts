/** Citas → Google Calendar: arma el evento y habla con Google (simulado, sin red). */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { generateKeyPairSync } from "crypto";
import { armarEvento, idEventoDeCita, fechaDeCita, calendarioActivo, guardarEvento, borrarEvento } from "./google-calendar";

const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });
const datos = { id: 38, fecha: new Date("2026-12-16T15:00:00Z"), cliente: "Ana Pérez", whatsapp: "3001112233", direccion: "Cra 7 #10-20, Pereira", tipos: ["cocina", "closet"], notas: "Portería: pedir a Luis", medidor: "Medidor Innovar", estado: "pendiente", enlaceCita: "https://x/cita?token=abc" };

describe("evento de la cita", () => {
  it("id fijo válido para Google (a–v y 0–9)", () => {
    expect(idEventoDeCita(38)).toBe("innovarcita38");
    expect(/^[a-v0-9]{5,1024}$/.test(idEventoDeCita(38))).toBe(true);
  });
  it("lleva cliente, dirección, tipos, notas y avisos 1 día y 1 hora antes", () => {
    const e = armarEvento(datos);
    expect(e.summary).toContain("Ana Pérez");
    expect(e.summary).toContain("Cocina integral, Closet");
    expect(e.location).toBe("Cra 7 #10-20, Pereira");
    expect(e.description).toContain("3001112233");
    expect(e.description).toContain("Portería: pedir a Luis");
    expect(e.description).toContain("Medidor Innovar");
    expect(e.reminders.overrides.map((r) => r.minutes)).toEqual([1440, 60]);
    expect(new Date(e.end.dateTime).getTime() - new Date(e.start.dateTime).getTime()).toBe(90 * 60_000);
    expect(e.start.timeZone).toBe("America/Bogota");
  });
  it("lee la fecha de la BD en UTC", () => {
    expect(fechaDeCita("2026-12-16 15:00:00")!.toISOString()).toBe("2026-12-16T15:00:00.000Z");
    expect(fechaDeCita("2026-12-16T15:00:00.000Z")!.toISOString()).toBe("2026-12-16T15:00:00.000Z");
    expect(fechaDeCita(null)).toBeNull();
  });
});

describe("conversación con Google (simulada)", () => {
  const llamadas: Array<{ url: string; metodo: string; cuerpo?: any }> = [];
  let respuestas: number[] = [];
  beforeEach(() => {
    llamadas.length = 0;
    process.env.GOOGLE_SERVICE_ACCOUNT_JSON = Buffer.from(JSON.stringify({ client_email: "crm@innovar.iam.gserviceaccount.com", private_key: privateKey })).toString("base64");
    process.env.GOOGLE_CALENDAR_ID = "alvaro@example.com";
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: any) => {
      if (String(url).includes("oauth2.googleapis.com")) return new Response(JSON.stringify({ access_token: "tok", expires_in: 3600 }), { status: 200 });
      llamadas.push({ url: String(url), metodo: init.method, cuerpo: init.body ? JSON.parse(init.body) : undefined });
      const st = respuestas.shift() ?? 200;
      return new Response(st === 204 ? null : JSON.stringify({ error: { message: "x" } }), { status: st });
    }));
  });
  afterEach(() => { vi.unstubAllGlobals(); delete process.env.GOOGLE_SERVICE_ACCOUNT_JSON; delete process.env.GOOGLE_CALENDAR_ID; });

  it("apagado sin variables", () => {
    delete process.env.GOOGLE_CALENDAR_ID;
    expect(calendarioActivo()).toBe(false);
  });
  it("evento que ya existe → se actualiza (PUT)", async () => {
    respuestas = [200];
    expect(await guardarEvento(datos)).toBe("actualizado");
    expect(llamadas).toHaveLength(1);
    expect(llamadas[0].metodo).toBe("PUT");
    expect(llamadas[0].url).toContain("/calendars/alvaro%40example.com/events/innovarcita38");
  });
  it("evento que no existe → se crea (PUT 404, luego POST con su id)", async () => {
    respuestas = [404, 200];
    expect(await guardarEvento(datos)).toBe("creado");
    expect(llamadas.map((l) => l.metodo)).toEqual(["PUT", "POST"]);
    expect(llamadas[1].cuerpo.id).toBe("innovarcita38");
  });
  it("cita cancelada → se borra el evento; si no existía no pasa nada", async () => {
    respuestas = [204];
    expect(await borrarEvento(38)).toBe("borrado");
    respuestas = [404];
    expect(await borrarEvento(38)).toBe("no_existia");
  });
  it("un error de Google se avisa (no se traga)", async () => {
    respuestas = [403];
    await expect(guardarEvento(datos)).rejects.toThrow(/403/);
  });
});
