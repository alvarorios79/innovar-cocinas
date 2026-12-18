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

import { productoSchema, armarProducto } from "./mcp-productos";

const tipoTrabajo = z.enum(["cocina", "closet", "puertas", "centro_tv", "mueble_bano", "otro"]);

const crearClienteSchema = z.object({
  nombre: z.string().min(2).describe("Nombre completo del cliente"),
  whatsapp: z.string().min(10).describe("WhatsApp o celular del cliente (10 dígitos, ej. 3136802025). Si ya existe un cliente con ese número se devuelve el mismo."),
  correo: z.string().email().optional().describe("Correo del cliente (opcional)"),
  direccion: z.string().optional().describe("Dirección o barrio de la obra (opcional)"),
  cedula: z.string().optional().describe("Cédula o NIT (opcional)"),
});

const gamaEnum = z.enum(["estandar", "premium", "deluxe"]);
const piedraEnum = z.enum(["granito", "cuarzo", "sinterizado"]);
const opcionesCocinaShape = {
  gama: gamaEnum.describe("Gama de la cocina: estandar, premium o deluxe (cambia el precio por metro lineal)"),
  piedra_meson: piedraEnum.optional().describe("Piedra del mesón. Si no se da, la cocina se cotiza SIN mesón"),
  piedra_isla: piedraEnum.optional().describe("Piedra de la isla (si el levantamiento trae isla). Sin esto solo se cobra la madera"),
  piedra_barra: piedraEnum.optional().describe("Piedra de la barra (si el levantamiento trae barra)"),
  led_metros: z.number().nonnegative().optional().describe("Metros de luz LED"),
  modulos_altos: z.object({
    nevecon: z.boolean().optional(), nevera: z.boolean().optional(), alacena_entrepanos: z.boolean().optional(),
    alacena_herraje: z.boolean().optional(), torre_hornos: z.boolean().optional(),
  }).optional().describe("Módulos altos que lleva la cocina; descuentan metros lineales y suman su precio"),
  incluir_transporte: z.boolean().optional().describe("true para sumar transporte e imprevistos"),
  desmonte: z.boolean().optional().describe("true si hay que desmontar la cocina existente"),
  alto_brillo: z.boolean().optional().describe("true = pintura poliuretano alto brillo en todas las puertas y tapas. La distribución de módulos se estima automáticamente (la final la define el diseñador)"),
  puertas_aluminio: z.array(z.object({ alto_m: z.number().positive(), ancho_m: z.number().positive(), cantidad: z.number().int().min(1).optional() })).optional().describe("Puertas de aluminio con vidrio ahumado"),
  led_alacenas_metros: z.number().nonnegative().optional().describe("Metros de LED dentro de las alacenas (acabados especiales)"),
};

const listarLevantamientosSchema = z.object({
  cliente_id: z.number().int().optional().describe("Solo los levantamientos de este cliente"),
  solo_listos_para_cotizar: z.boolean().optional().describe("true = solo los que el medidor ya envió y aún no tienen cotización (estado «enviada»)"),
  limite: z.number().int().min(1).max(100).optional().describe("Máximo de resultados (30 por defecto)"),
});
const leerLevantamientoSchema = z.object({
  levantamiento_id: z.number().int().describe("ID del levantamiento (sale de listar_levantamientos)"),
});
const listarCitasSchema = z.object({
  desde: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe("Fecha inicial AAAA-MM-DD (hora Colombia). Por defecto: hoy"),
  hasta: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe("Fecha final AAAA-MM-DD, incluida. Por defecto: sin límite"),
  cliente_id: z.number().int().optional().describe("Solo las citas de este cliente"),
  estado: z.enum(["pendiente", "confirmada", "enviada", "completada", "cancelada", "reagendamiento_solicitado"]).optional().describe("Solo las citas en este estado. Por defecto salen todas menos las canceladas"),
  limite: z.number().int().min(1).max(200).optional().describe("Máximo de resultados (50 por defecto)"),
});

const estimarCocinaSchema = z.object({
  levantamiento_id: z.number().int().describe("ID del levantamiento con medidas de cocina"),
  ...opcionesCocinaShape,
});

const crearCotizacionSchema = z.object({
  cliente_id: z.number().int().describe("ID del cliente (sale de crear_cliente)"),
  cocina_desde_levantamiento: z.object({
    levantamiento_id: z.number().int().describe("ID del levantamiento del que se toman las medidas de la cocina"),
    ...opcionesCocinaShape,
  }).optional().describe("Si se da, se agrega como PRIMER ítem la cocina integral calculada con el Motor de precios a partir de las medidas del levantamiento (mismo cobro que el CRM, sin pintado alto brillo ni acabados especiales)"),
  productos: z.array(productoSchema).optional().describe("Otros productos calculados con el Motor de precios: closet (desde levantamiento), puertas, centro_tv, mueble_bano, mesones, pieza_cocina, herrajes. Cada uno es un ítem"),
  items: z.array(z.object({
    descripcion: z.string().min(3).describe("Qué incluye este ítem (ej. «Cocina integral en L, 4,2 m, acabado Premium»)"),
    cantidad: z.number().positive().default(1).describe("Cantidad (1 por defecto)"),
    valor_unitario: z.number().nonnegative().describe("Precio de una unidad en pesos colombianos, sin puntos ni comas"),
  })).default([]).describe("Ítems escritos a mano (descripción, cantidad y valor). Puede ir vacío si se usa cocina_desde_levantamiento"),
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

/** Arma TODOS los ítems de una cotización (cocina desde levantamiento + productos del Motor + ítems a mano). No escribe nada. */
async function armarItems(a: any, caller: any): Promise<any[]> {
  const items: any[] = [];
  const leer = (id: number) => caller.technicalVisits.getById({ visitId: id });
  if (a.cocina_desde_levantamiento) {
    const { levantamiento_id, ...op } = a.cocina_desde_levantamiento;
    const v: any = await leer(levantamiento_id);
    const est = await (await import("./mcp-cocina")).estimarCocina(v.measurements || {}, op);
    items.push({ itemType: "cocina", description: est.descripcion, quantity: "1", totalPrice: est.total, includesFixedCosts: est.includesFixedCosts, fixedCostsAmount: est.fixedCostsAmount, kitchenConfig: est.kitchenConfig });
  }
  for (const prod of a.productos || []) items.push(...(await armarProducto(prod, leer)));
  (a.items || []).forEach((it: any) => items.push({
    itemType: a.tipo_producto || "otro", description: it.descripcion, quantity: String(it.cantidad ?? 1),
    unitPrice: String(it.valor_unitario), totalPrice: Math.round((it.cantidad ?? 1) * it.valor_unitario),
  }));
  if (!items.length) throw new Error("Falta al menos un ítem, producto o cocina_desde_levantamiento.");
  return items.map((it, i) => ({ ...it, itemNumber: i + 1 }));
}

const buscarClienteSchema = z.object({
  texto: z.string().min(2).describe("Parte del nombre, del WhatsApp (solo dígitos) o de la cédula del cliente"),
});

const registrarPagoSchema = z.object({
  proyecto_id: z.number().int().positive().describe("ID del proyecto (sale de buscar_cliente_proyectos)"),
  monto: z.number().positive().describe("Monto recibido en pesos colombianos, ej. 989400"),
  tipo: z.enum(["advance", "final", "partial", "other"]).describe("advance = anticipo, final = pago final, partial = abono parcial, other = otro"),
  fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe("Fecha del pago AAAA-MM-DD (Colombia)"),
  hora: z.string().regex(/^\d{2}:\d{2}$/).optional().describe("Hora HH:MM (Colombia), opcional"),
  metodo: z.string().optional().describe("Método, ej. «Transferencia Bancolombia»"),
  notas: z.string().optional().describe("Notas o referencia de la transferencia"),
});

const registrarGastoSchema = z.object({
  tipo: z.enum(["proyecto", "operativo"]).describe("proyecto = compra para una obra (madera, herrajes, mano de obra…); operativo = gasto de la empresa (arriendo, gasolina, nómina…)"),
  proyecto_id: z.number().int().positive().optional().describe("ID del proyecto (obligatorio si tipo = proyecto; sale de buscar_cliente_proyectos)"),
  categoria: z.string().describe("Grupo de categoría. Proyecto: madera_tableros, herrajes, mano_de_obra, pintura_acabados, transporte, otros_proyecto. Operativo: bodega_admin, vehiculos, nominas, herramientas, dotacion_seguridad, viaticos_alimentacion, proveedor_insumos. Ver categorias_gastos"),
  subcategoria: z.string().describe("Subcategoría o proveedor dentro del grupo, ej. mademax, el_ebanista, arriendo, gasolina_moto. Ver categorias_gastos"),
  descripcion: z.string().min(2).describe("Qué se compró o pagó"),
  monto: z.number().positive().describe("Valor en pesos colombianos"),
  fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe("Fecha del gasto AAAA-MM-DD (Colombia)"),
  proveedor: z.string().optional().describe("Nombre del proveedor si no está en la lista (se agrega a la descripción)"),
  comprobante_url: z.string().url().optional().describe("Enlace del comprobante (opcional)"),
});

const buscarGastosSchema = z.object({
  tipo: z.enum(["proyecto", "operativo"]).optional(),
  proyecto_id: z.number().int().positive().optional(),
  desde: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe("Fecha desde AAAA-MM-DD"),
  hasta: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe("Fecha hasta AAAA-MM-DD"),
  texto: z.string().optional().describe("Parte de la descripción, categoría o proveedor"),
  limite: z.number().int().min(1).max(100).optional().describe("Máximo de resultados (30 por defecto)"),
});

const VALIDOS = ["cocina", "closet", "puerta", "centro_tv", "herrajes", "mesones", "mueble_cocina", "acabados_especiales", "otro"];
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
    name: "listar_levantamientos",
    title: "Listar levantamientos",
    description: "SOLO LECTURA. Lista los levantamientos (visitas técnicas del medidor): por cliente y/o los «listos para cotizar» (estado «enviada»: el medidor ya los envió y todavía no tienen cotización). Devuelve ID, cliente, tipo de trabajo, estado y fecha. Para ver las medidas usa leer_levantamiento.",
    schema: listarLevantamientosSchema,
    async run(a: z.infer<typeof listarLevantamientosSchema>) {
      const { getDb } = await import("./db");
      const { technicalVisits } = await import("../drizzle/schema");
      const { and, isNull, eq, desc } = await import("drizzle-orm");
      const d = await getDb();
      if (!d) throw new Error("Base de datos no disponible");
      const cond: any[] = [isNull(technicalVisits.deletedAt)];
      if (a.cliente_id) cond.push(eq(technicalVisits.clientId, a.cliente_id));
      if (a.solo_listos_para_cotizar) cond.push(eq(technicalVisits.status, "enviada"));
      const rows = await d.select().from(technicalVisits).where(and(...cond)).orderBy(desc(technicalVisits.createdAt)).limit(a.limite ?? 30);
      if (!rows.length) return "No hay levantamientos con ese filtro.";
      const { cocinaDeLevantamiento } = await import("../shared/cocinaParedes");
      const { closetsDeLevantamiento } = await import("../shared/closetLevantamiento");
      const lineas = rows.map((r: any) => {
        const m = r.measurements || {};
        const partes: string[] = [];
        const c = cocinaDeLevantamiento(m); if (c) partes.push(`cocina ${c.layout || ""} inf ${c.lowerMeters} m / sup ${c.upperMeters} m`.replace("  ", " "));
        const n = closetsDeLevantamiento(m).length; if (n) partes.push(`${n} closet${n > 1 ? "s" : ""}`);
        return `#${r.id} · ${r.clientName}${r.clientId ? ` (cliente_id ${r.clientId})` : " (sin cliente en el CRM)"} · ${r.workType} · estado: ${r.status}${r.quotationId ? ` · ya tiene cotización ${r.quotationId}` : ""} · ${String(r.createdAt).slice(0, 10)}${partes.length ? ` · ${partes.join("; ")}` : ""}`;
      });
      return `${rows.length} levantamiento(s):\n${lineas.join("\n")}`;
    },
  },
  {
    name: "leer_levantamiento",
    title: "Leer levantamiento completo",
    description: "SOLO LECTURA. Trae un levantamiento completo: datos del cliente y de la obra, TODAS las medidas tal como las tomó el medidor (JSON), la lectura ya interpretada de la cocina (paredes, metros inferiores/superiores, descuento de esquinas, isla, barra, ventanas) y de los closets, checklist, evaluación técnica, observaciones, notas y las fotos con su categoría y enlace. No modifica nada.",
    schema: leerLevantamientoSchema,
    async run(a: z.infer<typeof leerLevantamientoSchema>, caller) {
      const v: any = await caller.technicalVisits.getById({ visitId: a.levantamiento_id });
      const { cocinaDeLevantamiento } = await import("../shared/cocinaParedes");
      const { closetsDeLevantamiento } = await import("../shared/closetLevantamiento");
      const m = v.measurements || {};
      const salida = {
        id: Number(v.id), estado: v.status, tipo_trabajo: v.workType, cita_id: v.appointmentId, cliente_id: v.clientId, cotizacion_id: v.quotationId, proyecto_id: v.projectId,
        cliente: { nombre: v.clientName, telefono: v.clientPhone, correo: v.clientEmail, cedula: v.clientIdentificationNumber, direccion: v.clientAddress, ciudad: v.visitCity },
        ubicacion_gps: v.geoLat != null ? { lat: v.geoLat, lng: v.geoLng } : null,
        creado: v.createdAt, enviado: v.submittedAt,
        medidas_crudas: m,
        cocina_interpretada: cocinaDeLevantamiento(m),
        closets_interpretados: closetsDeLevantamiento(m),
        checklist: v.checklist, evaluacion_tecnica: v.technicalEvaluation, observaciones_criticas: v.criticalObservations, notas: v.notes,
        fotos: (v.photos || []).map((p: any) => ({ categoria: p.category, descripcion: p.caption, url: p.url })),
        pdfs: (v.pdfs || []).map((p: any) => ({ nombre: p.fileName, url: p.url })),
      };
      return JSON.stringify(salida, null, 2);
    },
  },
  {
    name: "estimar_cocina_levantamiento",
    title: "Estimar precio de la cocina de un levantamiento",
    description: "SOLO LECTURA (no crea nada). Calcula el precio de la cocina integral de un levantamiento con el Motor de precios del CRM: inferiores y superiores por metro lineal según la gama, módulos altos, mesón, isla, barra, LED y transporte. Devuelve el total, el desglose y los metros usados, para revisarlo antes de crear la cotización con crear_cotizacion (cocina_desde_levantamiento). No incluye pintado alto brillo ni acabados especiales.",
    schema: estimarCocinaSchema,
    async run(a: z.infer<typeof estimarCocinaSchema>, caller) {
      const { levantamiento_id, ...op } = a;
      const v: any = await caller.technicalVisits.getById({ visitId: levantamiento_id });
      const est = await (await import("./mcp-cocina")).estimarCocina(v.measurements || {}, op);
      return JSON.stringify({ total: est.total, total_formateado: pesos(est.total), desglose: est.desglose, medidas_usadas: est.resumen, descripcion_que_llevaria: est.descripcion }, null, 2);
    },
  },
  {
    name: "estimar_cotizacion",
    title: "Estimar cotización (sin crear)",
    description: "SOLO LECTURA (no crea nada). Recibe lo mismo que crear_cotizacion y devuelve cada ítem con su precio y el total, calculados con el Motor de precios del CRM, para revisarlos antes de crearla.",
    schema: crearCotizacionSchema.omit({ cliente_id: true }).extend({ cliente_id: z.number().int().optional() }),
    async run(a: any, caller) {
      const items = await armarItems(a, caller);
      const sub = items.reduce((t, it) => t + it.totalPrice, 0);
      const desc = sub * ((a.descuento_porcentaje || 0) / 100);
      const iva = a.incluye_iva ? (sub - desc) * 0.19 : 0;
      return JSON.stringify({ items: items.map((it) => ({ n: it.itemNumber, tipo: it.itemType, descripcion: it.description, total: it.totalPrice, total_formateado: pesos(it.totalPrice), desglose: it.kitchenConfig?.desglose })), subtotal: Math.round(sub), descuento: Math.round(desc), iva: Math.round(iva), total: Math.round(sub - desc + iva), total_formateado: pesos(sub - desc + iva) }, null, 2);
    },
  },
  {
    name: "crear_cotizacion",
    title: "Crear cotización",
    description: "Crea una cotización en BORRADOR para un cliente existente. Se puede armar con: (1) cocina_desde_levantamiento: cocina integral con el Motor de precios a partir de las medidas de un levantamiento (con mesón, isla, barra, LED, alto brillo, puertas de aluminio, LED de alacenas, desmonte); (2) productos: closet (desde levantamiento), puertas, centro_tv, mueble_bano, mesones, pieza_cocina y herrajes, todos con el mismo cálculo de la pantalla Cotizaciones; (3) items escritos a mano. El levantamiento NO se modifica. Queda visible en la pantalla Cotizaciones del CRM para revisarla, ajustarla y enviarla. No la envía al cliente.",
    schema: crearCotizacionSchema,
    async run(a: z.infer<typeof crearCotizacionSchema>, caller, actor) {
      const items = await armarItems(a, caller);
      const r: any = await caller.quotations.create({
        clientId: a.cliente_id,
        vendorName: actor.name || "Innovar",
        productType: ((VALIDOS.includes(items[0].itemType) ? items[0].itemType : "otro") as any),   // como hace la pantalla: el del primer ítem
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
    name: "diagnostico_calendario",
    title: "Diagnóstico de Google Calendar",
    description: "SOLO LECTURA. Revisa paso a paso si el CRM puede escribir en Google Calendar (variables de Render, clave de la cuenta de servicio, permiso sobre el calendario) y dice dónde falla. Nunca muestra la clave.",
    schema: z.object({}),
    async run() { return (await import("./google-calendar")).diagnosticarCalendario(); },
  },
  {
    name: "listar_citas",
    title: "Listar citas de medición",
    description: "SOLO LECTURA. Lista las citas de toma de medidas agendadas, de la más próxima a la más lejana: ID, cliente, WhatsApp, dirección, fecha y hora (Colombia), estado, tipos de trabajo, medidor, notas y enlace de la cita. Por defecto desde hoy y sin las canceladas.",
    schema: listarCitasSchema,
    async run(a: z.infer<typeof listarCitasSchema>) {
      const { getDb } = await import("./db");
      const { appointments, appointmentWorkTypes, clients, users } = await import("../drizzle/schema");
      const { and, eq, isNull, inArray } = await import("drizzle-orm");
      const { fechaDeCita } = await import("./google-calendar");
      const d = await getDb();
      if (!d) throw new Error("Base de datos no disponible");
      const hoy = new Date(Date.now() - 5 * 3600_000).toISOString().slice(0, 10);   // fecha de hoy en Colombia
      const desde = new Date(`${a.desde || hoy}T00:00:00-05:00`).getTime();
      const hasta = a.hasta ? new Date(`${a.hasta}T23:59:59-05:00`).getTime() : Infinity;
      const filas = await d.select().from(appointments).where(and(isNull(appointments.deletedAt), eq(appointments.dataOrigin, "manual"), a.cliente_id ? eq(appointments.clientId, a.cliente_id) : undefined, a.estado ? eq(appointments.status, a.estado) : undefined));
      const citas = filas.map((x: any) => ({ x, f: fechaDeCita(x.scheduledDate) }))
        .filter((c) => c.f && c.f.getTime() >= desde && c.f.getTime() <= hasta && (a.estado || c.x.status !== "cancelada"))
        .sort((p, q) => p.f!.getTime() - q.f!.getTime()).slice(0, a.limite ?? 50);
      if (!citas.length) return "No hay citas en ese rango.";
      const ids = citas.map((c) => c.x.id), cids = Array.from(new Set(citas.map((c) => c.x.clientId)));
      const tipos = await d.select().from(appointmentWorkTypes).where(inArray(appointmentWorkTypes.appointmentId, ids));
      const cls = await d.select().from(clients).where(inArray(clients.id, cids));
      const meds = await d.select({ id: users.id, name: users.name }).from(users);
      const base = process.env.APP_URL || "https://innovar-cocinas.onrender.com";
      const fmt = (f: Date) => f.toLocaleString("es-CO", { timeZone: "America/Bogota", weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", hour12: true });
      return JSON.stringify(citas.map(({ x, f }) => {
        const c: any = cls.find((k: any) => k.id === x.clientId);
        return {
          id: x.id, cliente_id: x.clientId, cliente: c?.name, whatsapp: c?.whatsappPhone, direccion: c?.address || null,
          fecha: new Date(f!.getTime() - 5 * 3600_000).toISOString().slice(0, 10), hora: new Date(f!.getTime() - 5 * 3600_000).toISOString().slice(11, 16), cuando: fmt(f!),
          estado: x.status, tipos_trabajo: tipos.filter((t: any) => t.appointmentId === x.id).map((t: any) => t.workType),
          medidor: meds.find((u: any) => u.id === x.assignedMedidorId)?.name || null, notas: x.notes || null,
          enlace_cita: x.appointmentToken ? `${base}/cita?token=${x.appointmentToken}` : null,
        };
      }), null, 2);
    },
  },
  {
    name: "agendar_cita_medicion",
    title: "Agendar cita de medición",
    description: "Agenda la visita de toma de medidas para un cliente existente y la asigna al medidor «Medidor Innovar», de modo que le aparezca en su portal y reciba la notificación. Valida que el horario esté libre; si el CRM tiene conectado Google Calendar, crea solo el evento con avisos 1 día y 1 hora antes; si está ocupado o el día no es de visita, responde con el motivo.",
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
  {
    name: "buscar_cliente_proyectos",
    title: "Buscar cliente y sus proyectos",
    description: "SOLO LECTURA. Busca clientes por nombre, WhatsApp o cédula y devuelve, de cada uno, sus proyectos (ID, nombre, estado, valor total) con lo pagado hasta hoy y el saldo. Úsala para hallar el proyecto_id antes de registrar_pago.",
    schema: buscarClienteSchema,
    async run(a: z.infer<typeof buscarClienteSchema>) {
      const db = await import("./db");
      const norm = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
      const q = norm(a.texto.trim()), dig = a.texto.replace(/\D/g, "");
      const todos: any[] = await db.getAllClients();
      const hallados = todos.filter((c) => q.split(/\s+/).every((w) => norm(String(c.name || "")).includes(w))
        || (dig.length >= 6 && (String(c.whatsappPhone || "").replace(/\D/g, "").includes(dig) || String(c.identificationNumber || "").replace(/\D/g, "").includes(dig)))).slice(0, 10);
      if (!hallados.length) return "No encontré clientes con ese texto.";
      const out: any[] = [];
      for (const c of hallados) {
        const proys: any[] = (await db.getProjectsByClientId(c.id)).filter((p: any) => !p.deletedAt);
        const lista: any[] = [];
        for (const p of proys) {
          const pagos: any[] = await db.getPaymentsByProject(p.id);
          const pagado = pagos.reduce((t, x) => t + (x.movementType === "payment" ? Number(x.amount) : 0), 0);
          const total = p.totalAmount != null ? Number(p.totalAmount) : null;
          lista.push({ proyecto_id: p.id, nombre: p.name, estado: p.status, valor_total: total, pagado, saldo: total != null ? total - pagado : null,
            pagos: pagos.slice(0, 8).map((x) => ({ id: x.id, monto: Number(x.amount), tipo: x.type, movimiento: x.movementType, fecha: x.receivedAt, metodo: x.method })) });
        }
        out.push({ cliente_id: c.id, nombre: c.name, whatsapp: c.whatsappPhone, proyectos: lista });
      }
      return JSON.stringify(out, null, 2);
    },
  },
  {
    name: "registrar_pago",
    title: "Registrar pago de un proyecto",
    description: "ESCRIBE en el CRM: registra un pago recibido en un proyecto (igual que Contabilidad → payments.create): monto, tipo (anticipo/final/parcial/otro), fecha, método y notas. Confirma con el dueño el proyecto y el monto ANTES de llamarla. No hay deshacer desde aquí (solo un administrador puede borrarlo en el CRM). Para evitar duplicados, si ya existe un pago del mismo monto y fecha en ese proyecto NO lo registra y lo avisa.",
    schema: registrarPagoSchema,
    async run(a: z.infer<typeof registrarPagoSchema>, caller) {
      const db = await import("./db");
      const p: any = await db.getProjectById(a.proyecto_id);
      if (!p) throw new Error("Proyecto no encontrado. No se registró nada.");
      const recibido = new Date(`${a.fecha}T${a.hora || "12:00"}:00-05:00`);
      if (isNaN(recibido.getTime())) throw new Error("Fecha u hora inválida.");
      const previos: any[] = await db.getPaymentsByProject(a.proyecto_id);
      const dup = previos.find((x) => Math.round(Number(x.amount)) === Math.round(a.monto) && x.movementType === "payment"
        && new Date(new Date(String(x.receivedAt).includes("T") ? String(x.receivedAt) : String(x.receivedAt).replace(" ", "T") + "Z").getTime() - 5 * 3600_000).toISOString().slice(0, 10) === a.fecha);
      if (dup) return `NO registrado: el proyecto ${p.id} (${p.name}) ya tiene un pago de ${a.monto} del ${a.fecha} (pago #${dup.id}). Si es otro pago distinto, cambia la fecha o la hora.`;
      const r: any = await caller.payments.create({
        projectId: a.proyecto_id, amount: a.monto, type: a.tipo, receivedAt: recibido,
        method: a.metodo, notes: a.notas, movementType: "payment",
      });
      const todos: any[] = await db.getPaymentsByProject(a.proyecto_id);
      const pagado = todos.reduce((t, x) => t + (x.movementType === "payment" ? Number(x.amount) : 0), 0);
      const total = p.totalAmount != null ? Number(p.totalAmount) : null;
      return `Pago registrado. ID: ${r.id} · Proyecto ${p.id} «${p.name}» · ${a.tipo} · ${a.monto} el ${a.fecha}${a.metodo ? ` · ${a.metodo}` : ""}. Pagado en total: ${pagado}${total != null ? ` de ${total} (saldo ${total - pagado})` : ""}.`;
    },
  },
  {
    name: "categorias_gastos",
    title: "Categorías de gastos",
    description: "SOLO LECTURA. Devuelve las listas fijas de categorías y proveedores de gastos del CRM (de proyecto y operativos) con sus códigos, para usar en registrar_gasto.",
    schema: z.object({}),
    async run() {
      const { OPERATIVE_HIERARCHY, PROJECT_HIERARCHY } = await import("../shared/expenseCategories");
      const f = (h: Record<string, any>) => Object.entries(h).map(([k, v]: [string, any]) => ({ categoria: k, nombre: v.label, subcategorias: v.subcategories.map((x: any) => `${x.value} (${x.label})`) }));
      return JSON.stringify({ proyecto: f(PROJECT_HIERARCHY), operativo: f(OPERATIVE_HIERARCHY) }, null, 2);
    },
  },
  {
    name: "buscar_gastos",
    title: "Buscar gastos",
    description: "SOLO LECTURA. Busca gastos registrados (no borrados) por tipo, proyecto, rango de fechas o texto. Devuelve ID, tipo, proyecto, categoría, subcategoría, descripción, monto y fecha, y el total. Úsala antes de registrar_gasto para no duplicar.",
    schema: buscarGastosSchema,
    async run(a: z.infer<typeof buscarGastosSchema>) {
      const db = await import("./db");
      const { getCategoryLabel } = await import("../shared/expenseCategories");
      const norm = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
      const dia = (v: any) => new Date(new Date(String(v).includes("T") ? String(v) : String(v).replace(" ", "T") + "Z").getTime() - 5 * 3600_000).toISOString().slice(0, 10);
      let filas: any[] = await db.getAllExpenses();
      if (a.tipo) filas = filas.filter((e) => e.expenseType === (a.tipo === "proyecto" ? "materiales_proyecto" : "gasto_operativo"));
      if (a.proyecto_id) filas = filas.filter((e) => e.projectId === a.proyecto_id);
      if (a.desde) filas = filas.filter((e) => dia(e.expenseDate) >= a.desde!);
      if (a.hasta) filas = filas.filter((e) => dia(e.expenseDate) <= a.hasta!);
      const etiqueta = (e: any) => { try { return getCategoryLabel(e.operativeCategory || "", e.subcategory); } catch { return e.operativeCategory || ""; } };
      if (a.texto) { const q = norm(a.texto); filas = filas.filter((e) => norm(`${e.description} ${etiqueta(e)} ${e.subcategory || ""}`).includes(q)); }
      filas.sort((p, q) => dia(q.expenseDate).localeCompare(dia(p.expenseDate)) || q.id - p.id);
      const total = filas.reduce((t, e) => t + Number(e.amount), 0);
      if (!filas.length) return "No hay gastos con esos filtros.";
      return JSON.stringify({ cantidad: filas.length, total, gastos: filas.slice(0, a.limite ?? 30).map((e) => ({
        id: e.id, tipo: e.expenseType === "materiales_proyecto" ? "proyecto" : "operativo", proyecto_id: e.projectId, proyecto: e.projectId ? e.projectClientName : null,
        categoria: etiqueta(e), subcategoria: e.subcategory, descripcion: e.description, monto: Number(e.amount), fecha: dia(e.expenseDate), comprobante: e.receiptUrl || e.supportUrl || null })) }, null, 2);
    },
  },
  {
    name: "registrar_gasto",
    title: "Registrar gasto",
    description: "ESCRIBE en el CRM: registra un gasto igual que la pantalla Contabilidad (expenses.create). tipo «proyecto» exige proyecto_id; tipo «operativo» es de la empresa. La categoría y la subcategoría se validan contra las listas fijas (ver categorias_gastos). Confirma con el dueño monto, fecha y destino ANTES de llamarla. No registra si ya existe un gasto del mismo monto, fecha y proyecto (u operativo) con la misma subcategoría. El borrado lo hace un administrador en el CRM.",
    schema: registrarGastoSchema,
    async run(a: z.infer<typeof registrarGastoSchema>, caller) {
      const db = await import("./db");
      const { OPERATIVE_HIERARCHY, PROJECT_HIERARCHY, PROJECT_GROUP_TO_CATEGORY } = await import("../shared/expenseCategories");
      const jer = a.tipo === "proyecto" ? PROJECT_HIERARCHY : OPERATIVE_HIERARCHY;
      const grupo = jer[a.categoria];
      if (!grupo) throw new Error(`Categoría «${a.categoria}» no válida para gastos de ${a.tipo}. Usa categorias_gastos. No se registró nada.`);
      if (!grupo.subcategories.some((x) => x.value === a.subcategoria)) throw new Error(`Subcategoría «${a.subcategoria}» no válida en «${a.categoria}». Opciones: ${grupo.subcategories.map((x) => x.value).join(", ")}. No se registró nada.`);
      let proyecto: any = null;
      if (a.tipo === "proyecto") {
        if (!a.proyecto_id) throw new Error("Un gasto de proyecto necesita proyecto_id (búscalo con buscar_cliente_proyectos). No se registró nada.");
        proyecto = await db.getProjectById(a.proyecto_id);
        if (!proyecto) throw new Error("Proyecto no encontrado. No se registró nada.");
      }
      const dia = (v: any) => new Date(new Date(String(v).includes("T") ? String(v) : String(v).replace(" ", "T") + "Z").getTime() - 5 * 3600_000).toISOString().slice(0, 10);
      const previos: any[] = await db.getAllExpenses();
      const dup = previos.find((e) => Math.round(Number(e.amount)) === Math.round(a.monto) && dia(e.expenseDate) === a.fecha && e.subcategory === a.subcategoria
        && (a.tipo === "proyecto" ? e.projectId === a.proyecto_id : e.expenseType === "gasto_operativo"));
      if (dup) return `NO registrado: ya existe el gasto #${dup.id} (${dup.description}, ${a.monto}, ${a.fecha}, ${a.subcategoria}). Si es otro gasto distinto, cambia la fecha o la descripción.`;
      const descripcion = a.proveedor ? `${a.descripcion} (Proveedor: ${a.proveedor})` : a.descripcion;
      const r: any = await caller.expenses.create({
        expenseType: a.tipo === "proyecto" ? "materiales_proyecto" : "gasto_operativo",
        projectId: a.proyecto_id,
        generalCategory: a.tipo === "proyecto" ? (PROJECT_GROUP_TO_CATEGORY[a.categoria] || "materiales") : "servicios",
        operativeCategory: a.categoria,
        subcategory: a.subcategoria,
        description: descripcion,
        amount: a.monto,
        expenseDate: new Date(`${a.fecha}T12:00:00-05:00`).toISOString(),
        receiptUrl: a.comprobante_url,
      });
      return `Gasto registrado. ID: ${r.expenseId} · ${a.tipo}${proyecto ? ` · Proyecto ${proyecto.id} «${proyecto.name}»` : ""} · ${grupo.label} / ${a.subcategoria} · ${a.monto} el ${a.fecha} · ${descripcion}.`;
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
        instructions: "CRM de Innovar Cocinas de Diseño. Flujo: crear_cliente; agendar_cita_medicion; listar_levantamientos y leer_levantamiento (solo lectura) para ver lo que midió el medidor; estimar_cocina_levantamiento para el precio; crear_cotizacion (puede armar la cocina sola con cocina_desde_levantamiento). Habla siempre en español.",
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
