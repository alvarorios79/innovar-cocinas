/**
 * Servidor MCP del CRM (protocolo Model Context Protocol, transporte HTTP "streamable" sin estado).
 *
 * Herramientas (las 3 que pidió Álvaro):
 *   - crear_cliente           → crea (o encuentra por WhatsApp) un cliente
 *   - crear_cotizacion        → crea una cotización en borrador con sus ítems (valores escritos a mano)
 *   - agendar_cita_medicion   → crea la cita de toma de medidas y la ASIGNA a «Medidor Innovar»
 *                               (así aparece en el portal del medidor)
 *
 * Todo pasa por los mismos procedimientos tRPC que usa el CRM (appRouter.createCaller), así que valen las
 * mismas reglas: disponibilidad de horarios, notificación al medidor, número de cotización, validez, etc.
 *
 * Seguridad: sin MCP_SECRET en Render → 503 (nunca abierto). Se acepta el secreto de dos formas:
 *   - Cabecera  Authorization: Bearer <MCP_SECRET>      (Claude Code, otros clientes)
 *   - En la ruta  POST /api/mcp/<MCP_SECRET>             (conector personalizado de claude.ai, que no manda cabeceras)
 * Las acciones se registran a nombre de un usuario del CRM: MCP_ACTOR_USER_ID, o el primer super_admin.
 */
import express, { type Express, type Request, type Response } from "express";
import { timingSafeEqual } from "crypto";
import { z } from "zod";

const SERVER_INFO = { name: "innovar-crm", version: "1.0.0" };
const PROTOCOL_VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"];

const tipoTrabajo = z.enum(["cocina", "closet", "puertas", "centro_tv", "mueble_bano", "otro"]);

const crearClienteSchema = z.object({
  nombre: z.string().min(2).describe("Nombre completo del cliente"),
  whatsapp: z.string().min(10).describe("WhatsApp o celular del cliente (10 dígitos, ej. 3136802025). Si ya existe un cliente con ese número se devuelve el mismo."),
  correo: z.string().email().optional().describe("Correo del cliente (opcional)"),
  direccion: z.string().optional().describe("Dirección o barrio de la obra (opcional)"),
  cedula: z.string().optional().describe("Cédula o NIT (opcional)"),
});

const crearCotizacionSchema = z.object({
  cliente_id: z.number().int().describe("ID del cliente (sale de crear_cliente)"),
  items: z.array(z.object({
    descripcion: z.string().min(3).describe("Qué incluye este ítem (ej. «Cocina integral en L, 4,2 m, acabado Premium»)"),
    cantidad: z.number().positive().default(1).describe("Cantidad (1 por defecto)"),
    valor_unitario: z.number().nonnegative().describe("Precio de una unidad en pesos colombianos, sin puntos ni comas"),
  })).min(1).describe("Ítems de la cotización"),
  tipo_producto: z.enum(["cocina", "closet", "puerta", "centro_tv", "mesones", "mueble_cocina", "otro"]).optional()
    .describe("Tipo de producto principal (por defecto «otro»)"),
  descuento_porcentaje: z.number().min(0).max(100).optional().describe("Descuento en % (opcional)"),
  incluye_iva: z.boolean().optional().describe("true si se suma el IVA del 19 %"),
  notas: z.string().optional().describe("Notas generales de la cotización (opcional)"),
});

const agendarCitaSchema = z.object({
  cliente_id: z.number().int().describe("ID del cliente (sale de crear_cliente)"),
  fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe("Fecha de la visita, formato AAAA-MM-DD. Días de visita: martes, jueves y viernes."),
  hora: z.string().regex(/^\d{2}:\d{2}$/).describe("Hora, formato 24 h HH:MM. Franjas: 08:30, 10:00, 14:00, 15:30."),
  tipos_trabajo: z.array(tipoTrabajo).min(1).describe("Qué se va a medir: cocina, closet, puertas, centro_tv, mueble_bano, otro"),
  notas: z.string().optional().describe("Indicaciones para el medidor: dirección, referencias, quién recibe (opcional)"),
  saltar_restriccion_de_dia: z.boolean().optional().describe("true solo si Álvaro pide agendar en un día que no es martes/jueves/viernes"),
});

type Herramienta = { name: string; title: string; description: string; schema: z.ZodType<any>; run: (a: any, caller: any, actor: any) => Promise<string> };

const pesos = (n: number) => new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 }).format(n);

const HERRAMIENTAS: Herramienta[] = [
  {
    name: "crear_cliente",
    title: "Crear cliente",
    description: "Crea un cliente en el CRM de Innovar Cocinas de Diseño. Si ya existe uno con el mismo WhatsApp, devuelve ese mismo cliente (no lo duplica).",
    schema: crearClienteSchema,
    async run(a: z.infer<typeof crearClienteSchema>, caller) {
      const c: any = await caller.clients.getOrCreateByWhatsApp({
        name: a.nombre, whatsappPhone: a.whatsapp, email: a.correo, address: a.direccion, identificationNumber: a.cedula,
      });
      return `Cliente listo. ID: ${c.id} · Nombre: ${c.name} · WhatsApp: ${c.whatsappPhone}${c.email ? ` · Correo: ${c.email}` : ""}${c.address ? ` · Dirección: ${c.address}` : ""}`;
    },
  },
  {
    name: "crear_cotizacion",
    title: "Crear cotización",
    description: "Crea una cotización en BORRADOR para un cliente existente, con ítems de descripción, cantidad y valor escritos a mano (no usa el motor de precios del configurador). Queda visible en la pantalla Cotizaciones del CRM para revisarla, ajustarla y enviarla. No la envía al cliente.",
    schema: crearCotizacionSchema,
    async run(a: z.infer<typeof crearCotizacionSchema>, caller, actor) {
      const items = a.items.map((it, i) => ({
        itemNumber: i + 1,
        itemType: a.tipo_producto || "otro",
        description: it.descripcion,
        quantity: String(it.cantidad ?? 1),
        unitPrice: String(it.valor_unitario),
        totalPrice: Math.round((it.cantidad ?? 1) * it.valor_unitario),
      }));
      const r: any = await caller.quotations.create({
        clientId: a.cliente_id,
        vendorName: actor.name || "Innovar",
        productType: a.tipo_producto || "otro",
        discountPercent: a.descuento_porcentaje ?? 0,
        includeIva: a.incluye_iva ?? false,
        generalNotes: a.notas,
        items,
      });
      const q: any = await (await import("./db")).getQuotationById(r.quotationId);
      return `Cotización creada en borrador. Número: ${q?.quotationNumber ?? r.quotationId} (ID ${r.quotationId}) · Total: ${pesos(Number(q?.total ?? 0))}${q?.validUntil ? ` · Válida hasta: ${String(q.validUntil).slice(0, 10)}` : ""}. Revísala y envíala desde la pantalla Cotizaciones del CRM.`;
    },
  },
  {
    name: "agendar_cita_medicion",
    title: "Agendar cita de medición",
    description: "Agenda la visita de toma de medidas para un cliente existente y la asigna al medidor «Medidor Innovar», de modo que le aparezca en su portal y reciba la notificación. Valida que el horario esté libre; si está ocupado o el día no es de visita, responde con el motivo.",
    schema: agendarCitaSchema,
    async run(a: z.infer<typeof agendarCitaSchema>, caller) {
      const db = await import("./db");
      const medidores = (await db.getAllUsers()).filter((u: any) => u.role === "medidor");
      const medidor: any = medidores.find((u: any) => /innovar/i.test(String(u.name || ""))) ?? (medidores.length === 1 ? medidores[0] : null);
      if (!medidor) throw new Error("No encontré el usuario «Medidor Innovar» (rol medidor) en el CRM. No se creó la cita.");

      // Guardia propia contra doble reserva: se compara la hora exacta (Colombia = UTC-5) con las citas no canceladas.
      const objetivo = new Date(`${a.fecha}T${a.hora}:00-05:00`).getTime();
      const { getDb } = await import("./db");
      const { appointments } = await import("../drizzle/schema");
      const { isNull } = await import("drizzle-orm");
      const d = await getDb();
      const ocupada = d ? (await d.select({ id: appointments.id, f: appointments.scheduledDate, st: appointments.status }).from(appointments).where(isNull(appointments.deletedAt)))
        .some((x: any) => x.f && x.st !== "cancelada" && new Date(String(x.f).includes("T") ? String(x.f) : String(x.f).replace(" ", "T") + "Z").getTime() === objetivo) : false;
      if (ocupada) throw new Error(`El ${a.fecha} a las ${a.hora} ya hay otra cita. Elige otra franja (08:30, 10:00, 14:00 o 15:30).`);

      const r: any = await caller.appointments.create({
        clientId: a.cliente_id,
        workTypes: a.tipos_trabajo,
        scheduledDateStr: a.fecha,
        scheduledTimeStr: a.hora,
        notes: a.notas,
        bypassDayRestriction: a.saltar_restriccion_de_dia ?? false,
      });
      await caller.appointments.assignMedidor({ appointmentId: r.id, medidorId: medidor.id });
      const c: any = await db.getClientById(a.cliente_id);
      const cita = `${process.env.APP_URL || "https://innovar-cocinas.onrender.com"}/cita?token=${r.appointmentToken}`;
      return `Cita agendada. ID: ${r.id} · Cliente: ${c?.name ?? a.cliente_id} · ${a.fecha} a las ${a.hora} · Trabajo: ${a.tipos_trabajo.join(", ")} · Asignada a: ${medidor.name} (ya la ve en su portal). Enlace de la cita para el cliente (confirmar/cancelar/reagendar): ${cita}`;
    },
  },
];

function toolList() {
  return HERRAMIENTAS.map(h => ({
    name: h.name,
    title: h.title,
    description: h.description,
    inputSchema: z.toJSONSchema(h.schema, { io: "input" }),
  }));
}

function secretoOk(dado: string | undefined, secreto: string): boolean {
  if (!dado) return false;
  const a = Buffer.from(dado), b = Buffer.from(secreto);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function actorDelCrm() {
  const db = await import("./db");
  const users: any[] = await db.getAllUsers();
  const id = Number(process.env.MCP_ACTOR_USER_ID);
  return (Number.isFinite(id) && id > 0 ? users.find(u => u.id === id) : null) ?? users.find(u => u.role === "super_admin") ?? null;
}

const rpcError = (id: any, code: number, message: string) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });

async function manejar(msg: any, req: Request, res: Response) {
  const { id, method, params } = msg ?? {};
  switch (method) {
    case "initialize": {
      const pedida = params?.protocolVersion;
      return { jsonrpc: "2.0", id, result: {
        protocolVersion: PROTOCOL_VERSIONS.includes(pedida) ? pedida : PROTOCOL_VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: SERVER_INFO,
        instructions: "CRM de Innovar Cocinas de Diseño. Flujo: 1) crear_cliente, 2) crear_cotizacion y/o agendar_cita_medicion con el ID del cliente. Habla siempre en español.",
      } };
    }
    case "ping": return { jsonrpc: "2.0", id, result: {} };
    case "tools/list": return { jsonrpc: "2.0", id, result: { tools: toolList() } };
    case "tools/call": {
      const h = HERRAMIENTAS.find(x => x.name === params?.name);
      if (!h) return rpcError(id, -32602, `Herramienta desconocida: ${params?.name}`);
      const parsed = h.schema.safeParse(params?.arguments ?? {});
      if (!parsed.success) {
        const detalle = parsed.error.issues.map(i => `${i.path.join(".") || "datos"}: ${i.message}`).join("; ");
        return { jsonrpc: "2.0", id, result: { isError: true, content: [{ type: "text", text: `Datos inválidos — ${detalle}` }] } };
      }
      try {
        const actor = await actorDelCrm();
        if (!actor) throw new Error("No hay un usuario super_admin en el CRM para registrar la acción (o configura MCP_ACTOR_USER_ID).");
        const { appRouter } = await import("./routers");
        const caller = appRouter.createCaller({ req, res, user: actor } as any);
        const texto = await h.run(parsed.data, caller, actor);
        console.log(`[MCP] ${h.name} OK`);
        return { jsonrpc: "2.0", id, result: { content: [{ type: "text", text: texto }] } };
      } catch (err: any) {
        console.error(`[MCP] ${h.name} falló:`, err?.message);
        return { jsonrpc: "2.0", id, result: { isError: true, content: [{ type: "text", text: `No se pudo completar: ${err?.message || "error desconocido"}` }] } };
      }
    }
    default:
      return id === undefined ? null : rpcError(id, -32601, `Método no soportado: ${method}`);
  }
}

export function registerMcpRoutes(app: Express) {
  const manejador = async (req: Request, res: Response) => {
    const secreto = process.env.MCP_SECRET?.trim();
    if (!secreto) return res.status(503).json({ error: "MCP apagado: falta MCP_SECRET en Render" });
    const bearer = (req.header("authorization") || "").replace(/^Bearer\s+/i, "");
    if (!secretoOk(bearer, secreto) && !secretoOk(req.params.secreto, secreto)) {
      console.warn("[MCP] Petición rechazada: secreto inválido");
      return res.status(401).json({ error: "No autorizado" });
    }
    const cuerpo = req.body;
    if (cuerpo === undefined || cuerpo === null || typeof cuerpo !== "object") {
      return res.status(400).json(rpcError(null, -32700, "Cuerpo JSON inválido"));
    }
    try {
      if (Array.isArray(cuerpo)) {
        const out = (await Promise.all(cuerpo.map(m => manejar(m, req, res)))).filter(Boolean);
        return out.length ? res.json(out) : res.status(202).end();
      }
      const out = await manejar(cuerpo, req, res);
      return out ? res.json(out) : res.status(202).end(); // notificaciones (sin id): 202 sin cuerpo
    } catch (err: any) {
      console.error("[MCP] Error interno:", err?.message);
      return res.status(500).json(rpcError(cuerpo?.id, -32603, "Error interno"));
    }
  };
  const json = express.json({ limit: "256kb" });
  for (const ruta of ["/api/mcp", "/api/mcp/:secreto"]) {
    app.post(ruta, json, manejador);
    // Este servidor no abre flujos de eventos (SSE): lo indica el 405, que el protocolo permite.
    app.get(ruta, (_req, res) => res.status(405).set("Allow", "POST").json({ error: "Usa POST" }));
  }
}
