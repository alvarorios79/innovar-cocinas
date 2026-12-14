import { router, protectedProcedure } from "../_core/trpc";
import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { getDb } from "../db";
import {
  technicalVisits,
  technicalVisitPhotos,
  technicalVisitPdfs,
  appointments,
  clients,
  projects as projectsTable,
  quotations,
} from "../../drizzle/schema";
import { eq, and, desc, isNull, isNotNull, or, inArray, gte, lte, ilike, sql } from "drizzle-orm";
import { exec } from "child_process";
import { promisify } from "util";
import { writeFile, readFile, unlink } from "fs/promises";
import { tmpdir } from "os";
import { join } from "path";
import { randomUUID } from "crypto";

const execAsync = promisify(exec);

// Roles que pueden ver todos los levantamientos
// Levantamiento de un proyecto: vinculado por projectId o (datos históricos) por la cotización del proyecto y sus versiones.
// Es la misma regla con la que el diseñador ve el listado de Levantamientos, para que dentro del proyecto aparezca el mismo.
async function findVisitForProject(db: any, projectId: number) {
  const [proj] = await db.select({ quotationId: projectsTable.quotationId }).from(projectsTable).where(eq(projectsTable.id, projectId));
  let quotationIds: number[] = [];
  if (proj?.quotationId) {
    const [q] = await db.select({ baseQuotationId: quotations.baseQuotationId }).from(quotations).where(eq(quotations.id, proj.quotationId));
    const base = q?.baseQuotationId || proj.quotationId;
    const family = await db.select({ id: quotations.id }).from(quotations).where(or(eq(quotations.id, base), eq(quotations.baseQuotationId, base)));
    quotationIds = Array.from(new Set<number>([proj.quotationId, ...family.map((x: any) => x.id)]));
  }
  const cond = quotationIds.length > 0
    ? or(eq(technicalVisits.projectId, projectId), inArray(technicalVisits.quotationId, quotationIds))
    : eq(technicalVisits.projectId, projectId);
  const [visit] = await db.select().from(technicalVisits).where(and(cond, isNull(technicalVisits.deletedAt))).orderBy(desc(technicalVisits.createdAt));
  return visit;
}

const MANAGER_ROLES = ["super_admin", "admin", "comercial"];

// Material complementario (fotos, PDFs, notas) permitido aunque ya exista cotización:
// managers y el medidor que creó el levantamiento. El diseñador solo consulta.
function canAddComplement(role: string, userId: number, visit: { createdBy: number }): boolean {
  return MANAGER_ROLES.includes(role) || (role === "medidor" && visit.createdBy === userId);
}
// Roles que pueden ver levantamientos vinculados a proyectos (diseñador)
const PROJECT_ROLES = [...MANAGER_ROLES, "disenador", "jefe_taller"];

// El jefe de taller ve el levantamiento (medidas, checklist, fotos, planos, observaciones) para guiar la fabricación
// y las adecuaciones, pero SOLO LECTURA y sin datos de contacto ni firma del cliente.
function paraTaller<T extends Record<string, any>>(role: string, v: T): T {
  if (role !== "jefe_taller") return v;
  return { ...v, clientPhone: null, clientEmail: null, clientIdentificationNumber: null, clientSignature: null, clientSignedAt: null };
}

function requireRole(role: string, allowed: string[]) {
  if (!allowed.includes(role)) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Sin permisos para esta acción" });
  }
}

// ── Comprimir PDF con ghostscript (fallback: original) ──────────────────────
async function compressPdfBuffer(inputBuffer: Buffer): Promise<{ buffer: Buffer; savedPercent: number }> {
  const id = randomUUID();
  const inputPath = join(tmpdir(), `tv_input_${id}.pdf`);
  const outputPath = join(tmpdir(), `tv_output_${id}.pdf`);

  try {
    await writeFile(inputPath, inputBuffer);

    // ghostscript: /ebook = 150 DPI — buena calidad para planos GoodNotes
    await execAsync(
      `gs -sDEVICE=pdfwrite -dCompatibilityLevel=1.4 -dPDFSETTINGS=/ebook ` +
      `-dNOPAUSE -dQUIET -dBATCH -sOutputFile="${outputPath}" "${inputPath}"`
    );

    const outputBuffer = await readFile(outputPath);
    const originalSize = inputBuffer.length;
    const compressedSize = outputBuffer.length;
    const savedPercent = compressedSize < originalSize
      ? Math.round(((originalSize - compressedSize) / originalSize) * 100)
      : 0;

    return { buffer: outputBuffer, savedPercent };
  } catch {
    // Si ghostscript falla, retornar el original sin error
    return { buffer: inputBuffer, savedPercent: 0 };
  } finally {
    // Limpiar archivos temporales
    await unlink(inputPath).catch(() => {});
    await unlink(outputPath).catch(() => {});
  }
}

export const technicalVisitsRouter = router({

  // ── Listar visitas ─────────────────────────────────────────────────────────
  list: protectedProcedure
    .query(async ({ ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB no disponible" });

      const role = ctx.user.role;
      const userId = ctx.user.id;

      let rows;
      if (MANAGER_ROLES.includes(role)) {
        // Admin / comercial / super_admin ven todos los levantamientos activos
        rows = await db
          .select()
          .from(technicalVisits)
          .where(isNull(technicalVisits.deletedAt))
          .orderBy(desc(technicalVisits.createdAt));
      } else if (role === "medidor") {
        // Medidor solo ve sus propias visitas
        rows = await db
          .select()
          .from(technicalVisits)
          .where(and(
            eq(technicalVisits.createdBy, userId),
            isNull(technicalVisits.deletedAt)
          ))
          .orderBy(desc(technicalVisits.createdAt));
      } else if (role === "disenador" || role === "jefe_taller") {
        // Diseñador (y jefe de taller, solo lectura) ven levantamientos con proyecto creado (adelanto pagado)
        // Dos condiciones OR para cubrir datos históricos sin projectId seteado:
        // 1. projectId IS NOT NULL (futuro — autolinkeado al crear proyecto)
        // 2. quotationId IN (quotationIds de proyectos existentes) — retrocompatibilidad
        const projectsWithQuotation = await db
          .select({ quotationId: projectsTable.quotationId })
          .from(projectsTable)
          .where(isNotNull(projectsTable.quotationId));
        const linkedQuotationIds = projectsWithQuotation
          .map((p: any) => p.quotationId)
          .filter(Boolean) as number[];

        rows = await db
          .select()
          .from(technicalVisits)
          .where(and(
            isNull(technicalVisits.deletedAt),
            linkedQuotationIds.length > 0
              ? or(
                  isNotNull(technicalVisits.projectId),
                  inArray(technicalVisits.quotationId, linkedQuotationIds)
                )
              : isNotNull(technicalVisits.projectId)
          ))
          .orderBy(desc(technicalVisits.createdAt));
      } else {
        throw new TRPCError({ code: "FORBIDDEN", message: "Sin acceso a levantamientos" });
      }

      return rows.map(r => paraTaller(role, {
        ...r,
        id: String(r.id),
      }));
    }),

  // ── Obtener por ID ──────────────────────────────────────────────────────────
  getById: protectedProcedure
    .input(z.object({ visitId: z.coerce.number() }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB no disponible" });

      const role = ctx.user.role;
      const userId = ctx.user.id;

      const [visit] = await db
        .select()
        .from(technicalVisits)
        .where(and(
          eq(technicalVisits.id, input.visitId),
          isNull(technicalVisits.deletedAt)
        ));

      if (!visit) throw new TRPCError({ code: "NOT_FOUND", message: "Levantamiento no encontrado" });

      // Control de acceso
      if (role === "medidor" && visit.createdBy !== userId) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Sin acceso a este levantamiento" });
      }
      if ((role === "disenador" || role === "jefe_taller") && !visit.projectId && !visit.quotationId) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Sin acceso: levantamiento no vinculado a proyecto" });
      }
      if (!PROJECT_ROLES.includes(role) && role !== "medidor") {
        throw new TRPCError({ code: "FORBIDDEN", message: "Sin acceso" });
      }

      const photos = await db
        .select()
        .from(technicalVisitPhotos)
        .where(eq(technicalVisitPhotos.visitId, input.visitId))
        .orderBy(technicalVisitPhotos.createdAt);

      const pdfs = await db
        .select()
        .from(technicalVisitPdfs)
        .where(eq(technicalVisitPdfs.visitId, input.visitId))
        .orderBy(technicalVisitPdfs.createdAt);

      // Fetch linked client data (identificationNumber, email)
      let clientIdentificationNumber: string | null = null;
      let clientEmail: string | null = null;
      if (visit.clientId) {
        const [linkedClient] = await db
          .select({ identificationNumber: clients.identificationNumber, email: clients.email })
          .from(clients)
          .where(eq(clients.id, visit.clientId));
        if (linkedClient) {
          clientIdentificationNumber = linkedClient.identificationNumber ?? null;
          clientEmail = linkedClient.email ?? null;
        }
      }

      console.log('[getById] visit', visit.id, 'lat:', visit.latitude, 'lng:', visit.longitude);
      const geoComputed = (visit.latitude && visit.longitude) ? {
        latitude: parseFloat(String(visit.latitude)),
        longitude: parseFloat(String(visit.longitude)),
        timestamp: visit.createdAt,
      } : undefined;
      return paraTaller(role, {
        ...visit,
        id: String(visit.id),
        clientIdentificationNumber,
        clientEmail,
        geoLocation: geoComputed,
        geoLat: visit.latitude ? parseFloat(String(visit.latitude)) : null,
        geoLng: visit.longitude ? parseFloat(String(visit.longitude)) : null,
        photos: photos.map(p => ({ ...p, id: String(p.id) })),
        pdfs: pdfs.map(p => ({ ...p, id: String(p.id), fileName: p.originalFileName })),
      });
    }),

  // ── Ubicación del trabajo (heredada del levantamiento) — solo dirección y GPS, sin medidas ni contacto ─────
  getLocationByProjectId: protectedProcedure
    .input(z.object({ projectId: z.number() }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB no disponible" });
      if (!["super_admin", "admin", "comercial", "disenador", "jefe_taller", "operario"].includes(ctx.user.role)) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Sin acceso" });
      }
      const visit = await findVisitForProject(db, input.projectId);
      if (!visit) return null;
      return {
        address: visit.clientAddress || null,
        city: visit.visitCity || null,
        latitude: visit.latitude ? parseFloat(String(visit.latitude)) : null,
        longitude: visit.longitude ? parseFloat(String(visit.longitude)) : null,
      };
    }),

  // ── Obtener por projectId (para el diseñador en ProjectDetail) ─────────────
  getByProjectId: protectedProcedure
    .input(z.object({ projectId: z.number() }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB no disponible" });

      const role = ctx.user.role;
      if (!PROJECT_ROLES.includes(role) && role !== "medidor") {
        throw new TRPCError({ code: "FORBIDDEN", message: "Sin acceso" });
      }

      const visit = await findVisitForProject(db, input.projectId);

      if (!visit) return null;

      const photos = await db
        .select()
        .from(technicalVisitPhotos)
        .where(eq(technicalVisitPhotos.visitId, visit.id))
        .orderBy(technicalVisitPhotos.createdAt);

      const pdfs = await db
        .select()
        .from(technicalVisitPdfs)
        .where(eq(technicalVisitPdfs.visitId, visit.id))
        .orderBy(technicalVisitPdfs.createdAt);

      return paraTaller(role, {
        ...visit,
        id: String(visit.id),
        geoLocation: (visit.latitude && visit.longitude) ? {
          latitude: parseFloat(String(visit.latitude)),
          longitude: parseFloat(String(visit.longitude)),
          timestamp: visit.createdAt,
        } : undefined,
        photos: photos.map(p => ({ ...p, id: String(p.id) })),
        pdfs: pdfs.map(p => ({ ...p, id: String(p.id), fileName: p.originalFileName })),
      });
    }),

  // ── Buscar clientes existentes (autocompletar en "Nueva visita") ───────────
  searchClients: protectedProcedure
    .input(z.object({ query: z.string().min(2).max(60) }))
    .query(async ({ ctx, input }) => {
      if (!["medidor", "admin", "super_admin", "comercial"].includes(ctx.user.role)) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Sin permiso" });
      }
      const db = await getDb();
      if (!db) return [];
      const q = `%${input.query.trim().replace(/[%_]/g, "")}%`;
      const digits = input.query.replace(/\D/g, "");
      const phoneLike = digits.length >= 3 ? `%${digits}%` : null;
      const rows = await db
        .select({
          id: clients.id,
          name: clients.name,
          whatsappPhone: clients.whatsappPhone,
          email: clients.email,
          address: clients.address,
          identificationNumber: clients.identificationNumber,
        })
        .from(clients)
        .where(and(
          isNull(clients.deletedAt),
          phoneLike
            ? or(ilike(clients.name, q), ilike(clients.whatsappPhone, phoneLike))
            : ilike(clients.name, q),
        ))
        .orderBy(desc(clients.id))
        .limit(8);
      return rows;
    }),

  // ── Crear visita técnica ────────────────────────────────────────────────────
  create: protectedProcedure
    .input(z.object({
      clientName: z.string().min(1),
      clientPhone: z.string().optional(),
      clientAddress: z.string().optional(),
      visitCity: z.string().optional(),
      workType: z.enum(["cocina", "closet", "puertas", "centro_tv", "mueble_bano", "otro"]),
      appointmentId: z.number().optional(),
      clientId: z.number().optional(),
      identificationNumber: z.string().optional(),
      clientEmail: z.string().optional(),
      workTypes: z.array(z.string()).optional(),
      geoLocation: z.object({
        latitude: z.number(),
        longitude: z.number(),
        timestamp: z.string(),
      }).optional().nullable(),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB no disponible" });

      const role = ctx.user.role;
      if (!["medidor", "admin", "super_admin"].includes(role)) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Solo el medidor puede crear levantamientos" });
      }

      const now = new Date().toISOString().replace('T', ' ').replace('Z', '');

      const [created] = await db
        .insert(technicalVisits)
        .values({
          clientName: input.clientName,
          clientPhone: input.clientPhone,
          clientAddress: input.clientAddress,
          visitCity: input.visitCity,
          workType: input.workType,
          appointmentId: input.appointmentId,
          clientId: input.clientId,
          createdBy: ctx.user.id,
          status: "borrador",
          latitude: input.geoLocation ? String(input.geoLocation.latitude) : undefined,
          longitude: input.geoLocation ? String(input.geoLocation.longitude) : undefined,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      // Guardar workTypes en measurements si se proporcionaron varios tipos
      if (input.workTypes && input.workTypes.length > 0) {
        try {
          await db.update(technicalVisits)
            .set({ measurements: { _workTypes: input.workTypes } })
            .where(eq(technicalVisits.id, created.id));
        } catch (_) {}
      }

      // -- Registrar cliente en CRM si el medidor crea la visita manualmente
      if (!input.clientId && input.clientPhone) {
        try {
          const { createClient, getClientByWhatsApp, updateClient } = await import('../db');
          let existingClient = await getClientByWhatsApp(input.clientPhone);
          if (!existingClient) {
            const newId = await createClient({
              name: input.clientName,
              whatsappPhone: input.clientPhone,
              email: input.clientEmail || undefined,
              address: input.clientAddress || undefined,
              identificationNumber: input.identificationNumber || undefined,
            } as any, 'manual');
            existingClient = await (await import('../db')).getClientById(newId) as any;
          } else {
            // Update missing fields on existing client
            const updates: Record<string, string> = {};
            if (input.identificationNumber && !(existingClient as any).identificationNumber) {
              updates.identificationNumber = input.identificationNumber;
            }
            if (input.clientEmail && !(existingClient as any).email) {
              updates.email = input.clientEmail;
            }
            if (Object.keys(updates).length > 0) {
              await updateClient(existingClient.id, updates as any);
            }
          }
          if (existingClient?.id) {
            await db.update(technicalVisits)
              .set({ clientId: existingClient.id })
              .where(eq(technicalVisits.id, created.id));
          }
        } catch (clientErr) {
          console.error('[TechnicalVisits create] Error registrando cliente en CRM:', clientErr);
        }
      }

      // ── Cita automática: todo levantamiento debe quedar ligado a una cita ─────
      // Si el medidor crea la visita sin cita previa, se crea una en el horario más cercano
      // (para bloquear el calendario y que el cierre automático #108 funcione).
      if (!input.appointmentId) {
        try {
          const [vRow] = await db
            .select({ clientId: technicalVisits.clientId })
            .from(technicalVisits)
            .where(eq(technicalVisits.id, created.id));
          if (vRow?.clientId) {
            const { createAppointment, createAppointmentWorkType, getUsersByRole, createNotification } = await import('../db');
            const slots = ["08:30", "10:00", "14:00", "15:30"];
            const nowCol = new Date(Date.now() - 5 * 60 * 60 * 1000);
            const mins = nowCol.getUTCHours() * 60 + nowCol.getUTCMinutes();
            const toMin = (t: string) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
            let slot = slots.find(t => mins >= toMin(t) && mins < toMin(t) + 90);
            if (!slot) slot = [...slots].sort((x, y) => Math.abs(toMin(x) - mins) - Math.abs(toMin(y) - mins))[0];
            const dateStr = `${nowCol.getUTCFullYear()}-${String(nowCol.getUTCMonth() + 1).padStart(2, "0")}-${String(nowCol.getUTCDate()).padStart(2, "0")}`;
            const scheduledIso = new Date(`${dateStr}T${slot}:00-05:00`).toISOString();

            // ¿Ya hay otra cita activa en ese horario?
            const sameSlot = await db
              .select({ id: appointments.id })
              .from(appointments)
              .where(and(
                gte(appointments.scheduledDate, scheduledIso as any),
                lte(appointments.scheduledDate, scheduledIso as any),
                sql`${appointments.status} != 'cancelada'`,
                isNull(appointments.deletedAt),
              ));

            const { randomBytes } = await import('crypto');
            const aptId = await createAppointment({
              clientId: vRow.clientId,
              scheduledDate: scheduledIso as any,
              status: 'confirmada',
              assignedMedidorId: role === 'medidor' ? ctx.user.id : undefined,
              notes: 'Cita creada automáticamente: visita iniciada por el medidor sin agendar',
              appointmentToken: randomBytes(32).toString('hex'),
            } as any);
            const wts = (input.workTypes && input.workTypes.length > 0 ? input.workTypes : [input.workType]);
            for (const wt of wts) {
              try { await createAppointmentWorkType({ appointmentId: aptId, workType: wt as any }); } catch (_) {}
            }
            await db.update(technicalVisits).set({ appointmentId: aptId }).where(eq(technicalVisits.id, created.id));

            if (sameSlot.length > 0) {
              const [a1, c1, s1] = await Promise.all([getUsersByRole('admin'), getUsersByRole('comercial'), getUsersByRole('super_admin')]);
              for (const u of [...a1, ...c1, ...s1]) {
                try {
                  await createNotification({
                    userId: u.id,
                    type: 'cita' as any,
                    title: '\u26A0\uFE0F Cruce de citas',
                    body: `${input.clientName}: visita sin agendar quedó en el mismo horario (${slot}) de otra cita. Revisa el calendario.`,
                    referenceId: aptId,
                  });
                } catch (_) {}
              }
            }
          }
        } catch (autoAptErr) {
          console.error('[TechnicalVisits create] Error creando cita automática:', autoAptErr);
        }
      }

      return { id: String(created.id) };
    }),

  // ── Actualizar medidas, checklist, notas, evaluación y datos de cliente ─────
  update: protectedProcedure
    .input(z.object({
      visitId: z.coerce.number(),
      // Datos del cliente (editables en borrador)
      clientName: z.string().optional(),
      clientPhone: z.string().optional(),
      clientAddress: z.string().optional(),
      visitCity: z.string().optional(),
      clientIdentificationNumber: z.string().optional(),
      clientEmail: z.string().optional(),
      // Contenido técnico
      measurements: z.record(z.string(), z.any()).optional(),
      checklist: z.record(z.string(), z.any()).optional(),
      technicalEvaluation: z.enum(["viable", "requiere_revision", "requiere_visita"]).optional().nullable(),
      criticalObservations: z.string().optional(),
      notes: z.string().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB no disponible" });

      const [visit] = await db
        .select()
        .from(technicalVisits)
        .where(eq(technicalVisits.id, input.visitId));

      if (!visit) throw new TRPCError({ code: "NOT_FOUND", message: "Levantamiento no encontrado" });
      const isQuotedStatus = visit.status === "cot_hecha" || visit.status === "cot_enviada";
      if (isQuotedStatus) {
        // Con cotización generada solo se permite agregar notas complementarias y datos extra del checklist
        // (electrodomésticos elec_*, accesorios closet_* y notaEspecial) — nada de lo cotizado se modifica
        const touchesQuoted = Object.entries(input).some(([k, v]) => k !== "visitId" && k !== "notes" && k !== "checklist" && v !== undefined);
        if (touchesQuoted || (input.notes === undefined && input.checklist === undefined)) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "No se puede editar un levantamiento con cotización generada" });
        }
        if (!canAddComplement(ctx.user.role, ctx.user.id, visit)) {
          throw new TRPCError({ code: "FORBIDDEN", message: "Sin permisos para agregar información a este levantamiento" });
        }
      }
      if (ctx.user.role === "medidor" && visit.createdBy !== ctx.user.id) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Sin acceso" });
      }

      const now = new Date().toISOString().replace('T', ' ').replace('Z', '');
      const updateData: Record<string, any> = { updatedAt: now };
      if (input.clientName !== undefined) updateData.clientName = input.clientName;
      if (input.clientPhone !== undefined) updateData.clientPhone = input.clientPhone;
      if (input.clientAddress !== undefined) updateData.clientAddress = input.clientAddress;
      if (input.visitCity !== undefined) updateData.visitCity = input.visitCity;
      if (input.measurements !== undefined) updateData.measurements = input.measurements;
      if (input.checklist !== undefined) {
        if (isQuotedStatus || visit.status === "convertida") {
          if (!canAddComplement(ctx.user.role, ctx.user.id, visit)) {
            throw new TRPCError({ code: "FORBIDDEN", message: "Sin permisos para agregar información a este levantamiento" });
          }
          // Solo se mezclan las claves complementarias; el resto del checklist original queda intacto
          const prev = ((visit.checklist as Record<string, unknown> | null) ?? {}) as Record<string, unknown>;
          const extras = Object.fromEntries(
            Object.entries(input.checklist).filter(([k]) => k.startsWith("elec_") || k.startsWith("closet_") || k === "notaEspecial"),
          );
          updateData.checklist = { ...prev, ...extras };
        } else {
          updateData.checklist = input.checklist;
        }
      }
      if (input.technicalEvaluation !== undefined) updateData.technicalEvaluation = input.technicalEvaluation;
      if (input.criticalObservations !== undefined) updateData.criticalObservations = input.criticalObservations;
      if (input.notes !== undefined) updateData.notes = input.notes;

      await db
        .update(technicalVisits)
        .set(updateData)
        .where(eq(technicalVisits.id, input.visitId));

      // Update linked client record if identification or email changed
      if (visit.clientId && (input.clientIdentificationNumber !== undefined || input.clientEmail !== undefined)) {
        try {
          const { updateClient } = await import('../db');
          const clientUpdates: Record<string, string> = {};
          if (input.clientIdentificationNumber !== undefined) clientUpdates.identificationNumber = input.clientIdentificationNumber;
          if (input.clientEmail !== undefined) clientUpdates.email = input.clientEmail;
          if (Object.keys(clientUpdates).length > 0) await updateClient(visit.clientId, clientUpdates as any);
        } catch (e) { console.error('[update] Error actualizando cliente:', e); }
      }

      return { success: true };
    }),

  // ── Ubicación del domicilio ────────────────────────────────────────────────
  // El medidor la captura con el botón "Usar mi ubicación actual" estando DENTRO del domicilio.
  // (Antes se tomaba sola al crear el levantamiento → quedaba donde estuviera el medidor en ese momento.)
  setLocation: protectedProcedure
    .input(z.object({
      visitId: z.coerce.number(),
      latitude: z.number().min(-90).max(90),
      longitude: z.number().min(-180).max(180),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB no disponible" });
      const [visit] = await db.select().from(technicalVisits).where(eq(technicalVisits.id, input.visitId));
      if (!visit) throw new TRPCError({ code: "NOT_FOUND", message: "Levantamiento no encontrado" });
      const office = ["super_admin", "admin", "comercial"].includes(ctx.user.role);
      if (!office && !(ctx.user.role === "medidor" && visit.createdBy === ctx.user.id)) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Sin permisos para cambiar la ubicación" });
      }
      // Solo la ubicación: se permite aunque el levantamiento ya tenga cotización (es un dato del sitio)
      await db.update(technicalVisits).set({
        latitude: String(input.latitude), longitude: String(input.longitude),
        updatedAt: new Date().toISOString().replace("T", " ").replace("Z", ""),
      } as any).where(eq(technicalVisits.id, input.visitId));
      console.log(`[Levantamientos] Ubicación del domicilio guardada en el levantamiento ${input.visitId} por ${ctx.user.role} ${ctx.user.id}`);
      return { success: true };
    }),

  // ── Subir foto ─────────────────────────────────────────────────────────────
  addPhoto: protectedProcedure
    .input(z.object({
      visitId: z.coerce.number(),
      fileName: z.string(),
      fileData: z.string(), // base64
      contentType: z.string(),
      category: z.enum(["general", "ventana", "punto_hidraulico", "punto_gas", "tomacorrientes", "detalle_tecnico"]),
      caption: z.string().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB no disponible" });

      const [visit] = await db
        .select()
        .from(technicalVisits)
        .where(eq(technicalVisits.id, input.visitId));

      if (!visit) throw new TRPCError({ code: "NOT_FOUND", message: "Levantamiento no encontrado" });
      if ((visit.status === "cot_hecha" || visit.status === "cot_enviada") && !canAddComplement(ctx.user.role, ctx.user.id, visit)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "No se pueden agregar fotos a un levantamiento con cotización generada" });
      }
      if (ctx.user.role === "medidor" && visit.createdBy !== ctx.user.id) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Sin acceso" });
      }

      const { storagePut } = await import("../storage");

      const timestamp = Date.now();
      const randomSuffix = Math.random().toString(36).substring(2, 8);
      const extension = input.fileName.split(".").pop() || "jpg";
      const fileKey = `technical_visits/${input.visitId}/photos/${timestamp}-${randomSuffix}.${extension}`;

      const base64Data = input.fileData.replace(/^data:[^;]+;base64,/, "");
      let buffer = Buffer.from(base64Data, "base64");

      // Comprimir imagen
      if (input.contentType.startsWith("image/")) {
        try {
          const { compressImage } = await import("../image-utils");
          const compressed = await compressImage(buffer, { maxWidth: 1920, maxHeight: 1080, quality: 82, format: "jpeg" });
          buffer = Buffer.from(compressed.buffer);
        } catch {
          // fallback: usar original
        }
      }

      const { url } = await storagePut(fileKey, buffer, input.contentType.startsWith("image/") ? "image/jpeg" : input.contentType);

      const now = new Date().toISOString().replace('T', ' ').replace('Z', '');
      const [photo] = await db
        .insert(technicalVisitPhotos)
        .values({
          visitId: input.visitId,
          url,
          s3Key: fileKey,
          category: input.category,
          caption: input.caption,
          uploadedBy: ctx.user.id,
          createdAt: now,
        })
        .returning();

      // Actualizar updatedAt de la visita
      await db.update(technicalVisits).set({ updatedAt: now }).where(eq(technicalVisits.id, input.visitId));

      return { id: String(photo.id), url };
    }),

  // ── Eliminar foto ──────────────────────────────────────────────────────────
  deletePhoto: protectedProcedure
    .input(z.object({ photoId: z.coerce.number() }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB no disponible" });

      const [photo] = await db
        .select()
        .from(technicalVisitPhotos)
        .where(eq(technicalVisitPhotos.id, input.photoId));

      if (!photo) throw new TRPCError({ code: "NOT_FOUND", message: "Foto no encontrada" });

      // Verificar que la visita es del medidor
      const [visit] = await db
        .select()
        .from(technicalVisits)
        .where(eq(technicalVisits.id, photo.visitId));

      if (visit && ctx.user.role === "medidor" && visit.createdBy !== ctx.user.id) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Sin acceso" });
      }
      if (visit && (visit.status === "cot_hecha" || visit.status === "cot_enviada")) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "No se puede eliminar fotos de un levantamiento con cotización generada" });
      }

      await db.delete(technicalVisitPhotos).where(eq(technicalVisitPhotos.id, input.photoId));

      return { success: true };
    }),

  // ── Comprimir y subir PDF (GoodNotes) ─────────────────────────────────────
  compressPdf: protectedProcedure
    .input(z.object({
      visitId: z.coerce.number(),
      fileName: z.string(),
      fileData: z.string(), // base64
      category: z.string().optional(),
      // true = PDF de la pizarra: hay UNO solo por levantamiento; si ya existe se actualiza en vez de crear otro
      reemplazarPizarra: z.boolean().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB no disponible" });

      const [visit] = await db
        .select()
        .from(technicalVisits)
        .where(eq(technicalVisits.id, input.visitId));

      if (!visit) throw new TRPCError({ code: "NOT_FOUND", message: "Levantamiento no encontrado" });
      if ((visit.status === "cot_hecha" || visit.status === "cot_enviada") && !canAddComplement(ctx.user.role, ctx.user.id, visit)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "No se pueden agregar PDFs a un levantamiento con cotización generada" });
      }
      if (ctx.user.role === "medidor" && visit.createdBy !== ctx.user.id) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Sin acceso" });
      }

      const { storagePut } = await import("../storage");

      const base64Data = input.fileData.replace(/^data:[^;]+;base64,/, "");
      const originalBuffer = Buffer.from(base64Data, "base64");
      const originalSize = originalBuffer.length;
      console.log(`[compressPdf] visitId=${input.visitId} fileName=${input.fileName} size=${(originalSize / 1024 / 1024).toFixed(2)}MB`);

      // Comprimir con ghostscript — fallback al original si falla
      let compressedBuffer: Buffer = originalBuffer;
      let savedPercent = 0;
      // El PDF de la pizarra ya viene dimensionado por la propia pizarra (es una imagen de la hoja):
      // recomprimirlo con Ghostscript le quita nitidez a las medidas, así que se guarda tal cual.
      try {
        if (input.reemplazarPizarra) throw new Error("pizarra: sin recompresión");
        const result = await compressPdfBuffer(originalBuffer);
        compressedBuffer = result.buffer as Buffer;
        savedPercent = result.savedPercent;
        console.log(`[compressPdf] Ghostscript OK: ${savedPercent}% reducción → ${(compressedBuffer.length / 1024 / 1024).toFixed(2)}MB`);
      } catch (gsErr) {
        console.warn(`[compressPdf] Ghostscript falló, usando original:`, gsErr);
      }

      const timestamp = Date.now();
      const randomSuffix = Math.random().toString(36).substring(2, 8);
      const fileKey = `technical_visits/${input.visitId}/pdfs/${timestamp}-${randomSuffix}.pdf`;

      console.log(`[compressPdf] Subiendo a almacenamiento: ${fileKey}`);
      let url: string;
      try {
        const result = await storagePut(fileKey, compressedBuffer, "application/pdf");
        url = result.url;
        console.log(`[compressPdf] Almacenamiento OK: ${url}`);
      } catch (s3Err: any) {
        console.error(`[compressPdf] Error almacenamiento:`, s3Err);
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: `Error al subir PDF: ${s3Err?.message ?? s3Err}` });
      }

      const now = new Date().toISOString().replace('T', ' ').replace('Z', '');
      console.log(`[compressPdf] Guardando en base de datos...`);
      let pdf: any;
      try {
        // PDF de la pizarra: se reconoce por su nombre (el de la pizarra o el del plano del levantamiento).
        // Si ya hay uno(s), el más reciente se actualiza y los repetidos se borran: queda 1 solo.
        let previos: any[] = [];
        if (input.reemplazarPizarra) {
          const todos = await db.select().from(technicalVisitPdfs).where(eq(technicalVisitPdfs.visitId, input.visitId));
          previos = todos
            .filter((x: any) => /^(Levantamiento_|plano-levantamiento-)/i.test(String(x.originalFileName ?? "")))
            .sort((a: any, b: any) => Number(b.id) - Number(a.id));
        }
        if (previos.length > 0) {
          const [actual, ...repetidos] = previos;
          const [upd] = await db
            .update(technicalVisitPdfs)
            .set({ url, s3Key: fileKey, originalFileName: input.fileName, originalSizeBytes: originalSize, compressedSizeBytes: compressedBuffer.length, savedPercent, uploadedBy: ctx.user.id, createdAt: now })
            .where(eq(technicalVisitPdfs.id, actual.id))
            .returning();
          for (const r of repetidos) await db.delete(technicalVisitPdfs).where(eq(technicalVisitPdfs.id, r.id));
          pdf = upd;
          console.log(`[compressPdf] Pizarra actualizada id=${pdf.id} (se quitaron ${repetidos.length} repetidos)`);
        } else {
        const [inserted] = await db
          .insert(technicalVisitPdfs)
          .values({
            visitId: input.visitId,
            url,
            s3Key: fileKey,
            originalFileName: input.fileName,
            originalSizeBytes: originalSize,
            compressedSizeBytes: compressedBuffer.length,
            savedPercent,
            uploadedBy: ctx.user.id,
            createdAt: now,
          })
          .returning();
        pdf = inserted;
        }
        console.log(`[compressPdf] DB OK: id=${pdf.id}`);
      } catch (dbErr: any) {
        console.error(`[compressPdf] Error DB:`, dbErr);
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: `PDF subido pero error al guardar en base de datos: ${dbErr?.message ?? dbErr}` });
      }

      await db.update(technicalVisits).set({ updatedAt: now }).where(eq(technicalVisits.id, input.visitId));

      console.log(`[compressPdf] ✓ Completado visitId=${input.visitId} pdfId=${pdf.id}`);
      return { id: String(pdf.id), url, savedPercent };
    }),

  // ── Eliminar PDF de un levantamiento ─────────────────────────────────────────
  deletePdf: protectedProcedure
    .input(z.object({ pdfId: z.coerce.number() }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB no disponible" });

      const [pdf] = await db
        .select()
        .from(technicalVisitPdfs)
        .where(eq(technicalVisitPdfs.id, input.pdfId));

      if (!pdf) throw new TRPCError({ code: "NOT_FOUND", message: "PDF no encontrado" });

      const [visit] = await db
        .select()
        .from(technicalVisits)
        .where(eq(technicalVisits.id, pdf.visitId));

      if (visit && ctx.user.role === "medidor" && visit.createdBy !== ctx.user.id) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Sin acceso" });
      }
      if (visit && (visit.status === "cot_hecha" || visit.status === "cot_enviada")) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "No se puede eliminar PDFs de un levantamiento con cotización generada" });
      }

      await db.delete(technicalVisitPdfs).where(eq(technicalVisitPdfs.id, input.pdfId));

      return { success: true };
    }),

  // ── Guardar firma del cliente ───────────────────────────────────────────────
  saveSignature: protectedProcedure
    .input(z.object({
      visitId: z.coerce.number(),
      signature: z.string(), // base64 PNG
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB no disponible" });

      const [visit] = await db
        .select()
        .from(technicalVisits)
        .where(eq(technicalVisits.id, input.visitId));

      if (!visit) throw new TRPCError({ code: "NOT_FOUND", message: "Levantamiento no encontrado" });
      if (visit.status === "cot_hecha" || visit.status === "cot_enviada") {
        throw new TRPCError({ code: "BAD_REQUEST", message: "No se puede modificar un levantamiento con cotización generada" });
      }
      if (ctx.user.role === "medidor" && visit.createdBy !== ctx.user.id) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Sin acceso" });
      }

      const now = new Date().toISOString().replace('T', ' ').replace('Z', '');
      await db
        .update(technicalVisits)
        .set({
          clientSignature: input.signature,
          clientSignedAt: now,
          updatedAt: now,
        })
        .where(eq(technicalVisits.id, input.visitId));

      return { success: true };
    }),

  // ── Enviar levantamiento (borrador → enviada) ──────────────────────────────
  submit: protectedProcedure
    .input(z.object({ visitId: z.coerce.number() }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB no disponible" });

      const [visit] = await db
        .select()
        .from(technicalVisits)
        .where(eq(technicalVisits.id, input.visitId));

      if (!visit) throw new TRPCError({ code: "NOT_FOUND", message: "Levantamiento no encontrado" });
      if (visit.status !== "borrador") {
        throw new TRPCError({ code: "BAD_REQUEST", message: "El levantamiento ya fue enviado" });
      }
      if (ctx.user.role === "medidor" && visit.createdBy !== ctx.user.id) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Sin acceso" });
      }

      const now = new Date().toISOString().replace('T', ' ').replace('Z', '');
      await db
        .update(technicalVisits)
        .set({ status: "enviada", submittedAt: now, updatedAt: now })
        .where(eq(technicalVisits.id, input.visitId));

      // ── Visita realizada: marcar la cita ligada como completada ──────────────
      if (visit.appointmentId) {
        try {
          const { getAppointmentById, updateAppointment } = await import('../db');
          const apt = await getAppointmentById(visit.appointmentId);
          if (apt && apt.status !== 'cancelada' && apt.status !== 'completada') {
            await updateAppointment(visit.appointmentId, { status: 'completada' });
            console.log(`[technicalVisits.submit] Cita ${visit.appointmentId} marcada como completada`);
          }
        } catch (aptErr) {
          console.error('[technicalVisits.submit] No se pudo marcar la cita como completada:', aptErr);
        }
      }

      // ── Notificar al equipo (admin, comercial, super_admin) ──────────────────
      try {
        const { getUsersByRole, createNotification } = await import('../db');
        const [a, c, s] = await Promise.all([
          getUsersByRole('admin'),
          getUsersByRole('comercial'),
          getUsersByRole('super_admin'),
        ]);
        const teamUsers = [...a, ...c, ...s];

        const workLabels: Record<string, string> = {
          cocina: 'Cocina Integral', closet: 'Closet',
          puertas: 'Puertas', centro_tv: 'Centro de TV',
        };
        const tipoTrabajo = workLabels[visit.workType] || visit.workType;
        const clientName = visit.clientName;
        const direccion = visit.clientAddress || 'Sin direcci\u00f3n';
        const telefono = visit.clientPhone || '';

        for (const user of teamUsers) {
          // Campanilla
          try {
            await createNotification({
              userId: user.id,
              type: 'cita' as any,
              title: '\u{1F4D0} Levantamiento t\u00e9cnico enviado',
              body: clientName + ' \u2014 ' + tipoTrabajo + '. Direcci\u00f3n: ' + direccion,
              referenceId: input.visitId,
            });
          } catch (notifErr2) {
            console.error('[Levantamiento submit] Error campanilla:', notifErr2);
          }

          // WhatsApp Cloud API no activo en producción — campanilla interna es suficiente.
        }
      } catch (notifErr) {
        console.error('[Levantamiento submit] Error notificando equipo:', notifErr);
      }

      return { success: true };
    }),

  // ── Eliminar levantamiento (medidor solo borradores propios; admin/comercial cualquiera) ──
  delete: protectedProcedure
    .input(z.object({ id: z.coerce.number() }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB no disponible" });

      const [visit] = await db
        .select()
        .from(technicalVisits)
        .where(eq(technicalVisits.id, input.id))
        .limit(1);

      const isManager = ["admin", "super_admin", "comercial"].includes(ctx.user.role);
      const isMedidor = ctx.user.role === "medidor";

      if (!visit) throw new TRPCError({ code: "NOT_FOUND", message: "Levantamiento no encontrado" });
      if (isMedidor && visit.createdBy !== ctx.user.id) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Solo puedes eliminar tus propios levantamientos" });
      }
      if (isMedidor && (visit.status === "cot_hecha" || visit.status === "cot_enviada")) {
        throw new TRPCError({ code: "FORBIDDEN", message: "No se puede eliminar un levantamiento con cotización generada" });
      }
      if (!isManager && !isMedidor) {
        throw new TRPCError({ code: "FORBIDDEN", message: "No tienes permisos para eliminar levantamientos" });
      }
      // Con cotización o proyecto: solo super_admin (al borrarlo desaparece del proyecto).
      const isQuoted = visit.status === "cot_hecha" || visit.status === "cot_enviada" || visit.projectId != null;
      if (isQuoted && ctx.user.role !== "super_admin") {
        throw new TRPCError({ code: "FORBIDDEN", message: "Solo el super administrador puede eliminar un levantamiento con cotización o proyecto" });
      }

      const now = new Date().toISOString().replace('T', ' ').replace('Z', '');
      await db
        .update(technicalVisits)
        .set({ deletedAt: now })
        .where(eq(technicalVisits.id, input.id));

      return { success: true };
    }),

  // ── Vincular levantamiento a proyecto (admin/comercial — post aprobación) ──
  linkToProject: protectedProcedure
    .input(z.object({
      visitId: z.coerce.number(),
      projectId: z.number(),
      quotationId: z.number().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB no disponible" });

      requireRole(ctx.user.role, MANAGER_ROLES);

      const now = new Date().toISOString().replace('T', ' ').replace('Z', '');
      await db
        .update(technicalVisits)
        .set({
          projectId: input.projectId,
          quotationId: input.quotationId,
          updatedAt: now,
        })
        .where(eq(technicalVisits.id, input.visitId));

      return { success: true };
    }),
});
