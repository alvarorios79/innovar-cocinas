import { COOKIE_NAME } from "@shared/const";
import { getSessionCookieOptions } from "../_core/cookies";
import { publicProcedure, protectedProcedure, router } from "../_core/trpc";
import { z } from "zod";
import * as db from "../db";
import { withTransaction, getDb } from "../db";
import { appointmentWorkTypes, appointments as appointmentsTable } from "../../drizzle/schema";
import { eq } from "drizzle-orm";
import * as whatsapp from "../whatsapp";
import { TRPCError } from "@trpc/server";
import { getAvailableTimeSlots, isTimeSlotAvailable, APPOINTMENT_CONFIG } from "../availability";
import { hashPassword, validatePasswordStrength, authenticateWithPassword } from "../password-auth";
import { prepareWhatsAppNotification, generateTeamWhatsAppLink } from "../whatsapp-notifications";
import { createRemindersForStatusChange } from "../reminders-service";
import * as whatsappCloud from "../whatsapp-cloud";
import { addBusinessDays, calculateEstimatedDeliveryDate } from "../business-days";
import { sanitizeText, sanitizeHtml, sanitizeForEmail, sanitizePhone, sanitizeEmail } from "../sanitize";


export const appointmentsRouter = router({
    create: publicProcedure
      .input(z.object({
        clientId: z.number(),
        workTypes: z.array(z.enum(["cocina", "closet", "puertas", "centro_tv", "mueble_bano", "otro"])),
        scheduledDateStr: z.string().optional(), // "YYYY-MM-DD"
        scheduledTimeStr: z.string().optional(), // "HH:MM"
        notes: z.string().optional(),
        bypassDayRestriction: z.boolean().optional().default(false),
      }))
      .mutation(async ({ input }) => {
        let scheduledDate: Date | undefined;
        
        // Validar disponibilidad si se proporciona fecha/hora
        if (input.scheduledDateStr && input.scheduledTimeStr) {
          // Usar los strings directamente para validar disponibilidad
          const isAvailable = await isTimeSlotAvailable(input.scheduledDateStr, input.scheduledTimeStr, undefined, input.bypassDayRestriction);
          
          if (!isAvailable) {
            throw new TRPCError({
              code: "CONFLICT",
              message: "Este horario ya está ocupado. Por favor selecciona otro horario.",
            });
          }
          
          // Crear la fecha para guardar en BD en zona horaria de Colombia (UTC-5)
          const [year, month, day] = input.scheduledDateStr.split('-').map(Number);
          const [hours, minutes] = input.scheduledTimeStr.split(':').map(Number);
          // Crear fecha en UTC y luego ajustar a Colombia (UTC-5)
          const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}T${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:00-05:00`;
          scheduledDate = new Date(dateStr).toISOString() as any;
        }

        const { randomBytes } = await import('crypto');
        const appointmentToken = randomBytes(32).toString('hex');

        const appointmentId = await db.createAppointment({
          clientId: input.clientId,
          scheduledDate: scheduledDate as any,
          notes: input.notes ? sanitizeText(input.notes) : undefined,
          appointmentToken,
        } as any);

        // Insertar los tipos de trabajo en la tabla appointmentWorkTypes
        for (const workType of input.workTypes) {
          try {
            await db.createAppointmentWorkType({
              appointmentId,
              workType,
            });
          } catch (wtError) {
            console.error("[Cita] No se pudo guardar el tipo de trabajo", workType, wtError);
          }
        }

        // Evento en Google Calendar (con avisos 1 día y 1 hora antes); no bloquea ni puede fallar la cita
        void import("../google-calendar").then(m => m.sincronizarCitaConCalendario(appointmentId)).catch(() => {});

        // Desde aquí la cita YA está guardada: nada de lo que sigue puede devolver error
        // al usuario (si no, cree que falló, reintenta y quedan citas repetidas o confusas).
        let client: Awaited<ReturnType<typeof db.getClientById>> | undefined;
        try {
          client = await db.getClientById(input.clientId);
        } catch (clientError) {
          console.error("[Cita] No se pudo leer el cliente tras guardar la cita:", clientError);
        }
        if (client) {
          const workTypesText = input.workTypes.map(wt => {
            const labels: Record<string, string> = {
              cocina: "Cocina Integral",
              closet: "Closet",
              puertas: "Puertas",
              centro_tv: "Centro de TV",
            };
            return labels[wt] || wt;
          }).join(", ");

          // Si el cliente tiene email pero no tiene userId, crear usuario automáticamente
          if (client.email && !client.userId) {
            try {
              // Verificar si ya existe un usuario con este email
              const existingUsers = await db.getAllUsers();
              const userExists = existingUsers.some(u => u.email?.toLowerCase() === client.email?.toLowerCase());
              
              if (!userExists) {
                const { generateTemporaryPassword } = await import("../password-generator");
                const { hashPassword } = await import("../password-auth");
                
                // Generar contraseña temporal
                const temporaryPassword = generateTemporaryPassword();
                const hashedPassword = await hashPassword(temporaryPassword);
                
                // Crear usuario
                const userId = await db.createUserExtended({
                  name: client.name,
                  email: client.email,
                  role: "user",
                  password: hashedPassword,
                });
                
                // Asociar cliente con usuario
                await db.updateClient(client.id, { userId });
                
                // Enviar email de bienvenida con credenciales
                try {
                  const { sendEmail } = await import("../email");
                  const { welcomeEmailTemplate } = await import("../email-templates");
                  const emailData = welcomeEmailTemplate({
                    userName: client.name,
                    email: client.email,
                    temporaryPassword,
                    portalUrl: `${process.env.VITE_APP_URL || "https://innovar-cocinas.onrender.com"}/portal`,
                  });
                  await sendEmail({
                    to: client.email,
                    subject: emailData.subject,
                    html: emailData.html,
                  });

                } catch (emailError) {
                  console.error("[Auto-registro] Error al enviar email de bienvenida:", emailError);
                  // No bloquear el proceso si falla el email
                }
              }
            } catch (error) {
              console.error("[Auto-registro] Error al crear usuario automáticamente:", error);
              // No bloquear el proceso si falla el registro automático
            }
          }

          // Enviar email de confirmación de cita si el cliente tiene email
          if (client.email && scheduledDate) {
            try {
              const { sendEmail } = await import("../email");
              const { appointmentConfirmedEmailTemplate } = await import("../email-templates");
              const emailData = appointmentConfirmedEmailTemplate({
                clientName: client.name,
                appointmentDate: scheduledDate,
                workTypes: input.workTypes,
                notes: input.notes ? sanitizeText(input.notes) : undefined,
                portalUrl: `${process.env.VITE_APP_URL || "https://innovar-cocinas.onrender.com"}/portal`,
              });
              await sendEmail({
                to: client.email,
                subject: emailData.subject,
                html: emailData.html,
              });
            } catch (emailError) {
              console.error("[Cita] Error al enviar email de confirmación:", emailError);
            }
          }

          // Link para notificar AL CLIENTE (se abre manualmente desde el toast)
          const citaPublicUrl = `${process.env.APP_URL || 'https://innovar-cocinas.onrender.com'}/cita?token=${appointmentToken}`;
          let whatsappClientLink: string | undefined;
          try {
            whatsappClientLink = whatsapp.generateClientConfirmationLink({
              clientPhone: client.whatsappPhone,
              clientName: client.name,
              scheduledDate: scheduledDate ? new Date(scheduledDate as any) : undefined,
              workTypes: input.workTypes,
              notes: input.notes ? sanitizeText(input.notes) : undefined,
              citaLink: citaPublicUrl,
            });
          } catch (linkError) {
            console.error("[Cita] No se pudo armar el enlace de WhatsApp:", linkError);
          }

          // Notificación en campanilla para el cliente (si tiene userId)
          const updatedClient = await db.getClientById(client.id).catch(() => undefined);
          if (updatedClient?.userId && scheduledDate) {
            try {
              const _scheduledDateObj = new Date(scheduledDate as any);
              const dateFormatted = _scheduledDateObj.toLocaleDateString('es-CO', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', timeZone: 'America/Bogota' });
              const timeFormatted = _scheduledDateObj.toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit', hour12: true, timeZone: 'America/Bogota' });
              await db.createNotification({
                userId: updatedClient.userId,
                type: 'cita',
                title: '📅 ¡Cita Agendada!',
                body: `Tu cita ha sido agendada para el ${dateFormatted} a las ${timeFormatted}. Tipo: ${workTypesText}.`,
                referenceId: appointmentId,
              });
            } catch (notifError) {
              console.error('[Cita] Error al crear notificación en campanilla:', notifError);
            }
          }

          // Enviar WhatsApp automático al cliente si está configurado
          let whatsappAutoSent = false;
          if (whatsappCloud.isWhatsAppCloudConfigured() && client.whatsappPhone && scheduledDate) {
            try {
              const result = await whatsappCloud.sendAppointmentConfirmation(
                client.whatsappPhone,
                client.name,
                new Date(scheduledDate as any),
                input.workTypes[0] || "cocina",
                citaPublicUrl
              );
              whatsappAutoSent = result.success;
              if (!result.success) {
                console.error("[WhatsApp Cloud] Error enviando confirmación:", result.error);
              }
            } catch (error) {
              console.error("[WhatsApp Cloud] Error:", error);
            }
          }
          
          return { id: appointmentId, success: true, whatsappClientLink, whatsappAutoSent, appointmentToken };
        }
        
        return { id: appointmentId, success: true };
      }),

    getMyAppointments: protectedProcedure
      .query(async ({ ctx }) => {
        const client = await db.getClientByUserId(ctx.user.id);
        if (!client) return [];
        
        return await db.getAppointmentsByClientId(client.id);
      }),

    updateStatus: protectedProcedure
      .input(z.object({
        id: z.number(),
        status: z.enum(["pendiente", "confirmada", "completada", "cancelada", "enviada"]),
      }))
      .mutation(async ({ ctx, input }) => {
        if (ctx.user.role !== "admin" && ctx.user.role !== "super_admin" && ctx.user.role !== "comercial") {
          throw new TRPCError({ code: "FORBIDDEN" });
        }
        
        await db.updateAppointment(input.id, { status: input.status });
        return { success: true };
      }),

    reschedule: protectedProcedure
      .input(z.object({
        id: z.number(),
        scheduledDate: z.string(),
      }))
      .mutation(async ({ ctx, input }) => {
        const client = await db.getClientByUserId(ctx.user.id);
        if (!client) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Cliente no encontrado" });
        }

        const appointment = await db.getAppointmentById(input.id);
        if (!appointment || appointment.clientId !== client.id) {
          throw new TRPCError({ code: "FORBIDDEN" });
        }

        const newDate = new Date(input.scheduledDate);
        await db.updateAppointment(input.id, {
          scheduledDate: newDate.toISOString(),
        });

        // Notificación en campanilla para el cliente
        const dateFormatted = newDate.toLocaleDateString('es-CO', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', timeZone: 'America/Bogota' });
        const timeFormatted = newDate.toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit', hour12: true, timeZone: 'America/Bogota' });
        if (client.userId) {
          try {
            await db.createNotification({
              userId: client.userId,
              type: 'cita',
              title: '🔄 Cita Reagendada',
              body: `Tu cita ha sido reagendada para el ${dateFormatted} a las ${timeFormatted}.`,
              referenceId: input.id,
            });
          } catch (notifError) {
            console.error('[Reagendar] Error al crear notificación cliente:', notifError);
          }
        }

        // Notificación en campanilla + email + WhatsApp para el equipo (admin, comercial, super_admin)
        try {
          const [admins, comerciales, superAdmins] = await Promise.all([
            db.getUsersByRole('admin'),
            db.getUsersByRole('comercial'),
            db.getUsersByRole('super_admin'),
          ]);
          const teamUsers = [...admins, ...comerciales, ...superAdmins];
          // Obtener tipos de trabajo de la cita
          let tipoTrabajo = 'No especificado';
          try {
            const { appointmentWorkTypes } = await import('../../drizzle/schema');
            const { eq } = await import('drizzle-orm');
            const { getDb } = await import('../db');
            const dbConn = await getDb();
            if (dbConn) {
              const workTypes = await dbConn.select().from(appointmentWorkTypes).where(eq(appointmentWorkTypes.appointmentId, input.id));
              if (workTypes.length > 0) {
                const labels: Record<string, string> = { cocina: 'Cocina Integral', closet: 'Closet', puertas: 'Puertas', centro_tv: 'Centro de TV' };
                tipoTrabajo = workTypes.map(wt => labels[wt.workType] || wt.workType).join(', ');
              }
            }
          } catch (e) { /* ignorar */ }

          for (const user of teamUsers) {
            // Campanilla
            await db.createNotification({
              userId: user.id,
              type: 'cita',
              title: '🔄 Cliente Reagendó Cita',
              body: `${client.name} reagendó su cita para el ${dateFormatted} a las ${timeFormatted}.`,
              referenceId: input.id,
            });

            // Email al equipo
            if (user.email) {
              try {
                const { sendEmail, generateEmailHTML } = await import('../email');
                const emailHtml = generateEmailHTML(`
                  <h2 style="color: #2a9d8f;">🔄 Cita Reagendada por Cliente</h2>
                  <p>El cliente <strong>${client.name}</strong> ha reagendado su cita.</p>
                  <table style="width: 100%; border-collapse: collapse; margin: 16px 0;">
                    <tr><td style="padding: 8px; border-bottom: 1px solid #eee; font-weight: bold;">Cliente</td><td style="padding: 8px; border-bottom: 1px solid #eee;">${client.name}</td></tr>
                    <tr><td style="padding: 8px; border-bottom: 1px solid #eee; font-weight: bold;">WhatsApp</td><td style="padding: 8px; border-bottom: 1px solid #eee;">${client.whatsappPhone}</td></tr>
                    <tr><td style="padding: 8px; border-bottom: 1px solid #eee; font-weight: bold;">Tipo de Trabajo</td><td style="padding: 8px; border-bottom: 1px solid #eee;">${tipoTrabajo}</td></tr>
                    <tr><td style="padding: 8px; border-bottom: 1px solid #eee; font-weight: bold;">Nueva Fecha</td><td style="padding: 8px; border-bottom: 1px solid #eee;">${dateFormatted}</td></tr>
                    <tr><td style="padding: 8px; font-weight: bold;">Nueva Hora</td><td style="padding: 8px;">${timeFormatted}</td></tr>
                  </table>
                  <p style="color: #666;">Revisa el calendario de citas para más detalles.</p>
                `, 'Cita Reagendada por Cliente');
                await sendEmail({
                  to: user.email,
                  subject: `🔄 ${client.name} reagendó su cita - ${dateFormatted}`,
                  html: emailHtml,
                });
              } catch (emailErr) {
                console.error(`[Reagendar] Error email a ${user.email}:`, emailErr);
              }
            }

            // WhatsApp al equipo
            if (user.phone) {
              try {
                const whatsappCloud = await import('../whatsapp-cloud');
                const mensaje = `🔄 *Cita Reagendada por Cliente*\n\n` +
                  `El cliente *${client.name}* reagendó su cita.\n\n` +
                  `📅 *Nueva fecha:* ${dateFormatted}\n` +
                  `⏰ *Nueva hora:* ${timeFormatted}\n` +
                  `🛠️ *Tipo:* ${tipoTrabajo}\n` +
                  `📱 *WhatsApp cliente:* ${client.whatsappPhone}`;
                await whatsappCloud.sendTextMessage(user.phone, mensaje);
              } catch (waErr) {
                console.error(`[Reagendar] Error WhatsApp a ${user.phone}:`, waErr);
              }
            }
          }
        } catch (notifError) {
          console.error('[Reagendar] Error al notificar equipo:', notifError);
        }

        return { success: true };
      }),

    cancelByClient: protectedProcedure
      .input(z.object({
        id: z.number(),
        reason: z.string().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        const client = await db.getClientByUserId(ctx.user.id);
        if (!client) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Cliente no encontrado" });
        }

        const appointment = await db.getAppointmentById(input.id);
        if (!appointment || appointment.clientId !== client.id) {
          throw new TRPCError({ code: "FORBIDDEN" });
        }

        if (appointment.status === 'cancelada') {
          throw new TRPCError({ code: "BAD_REQUEST", message: "La cita ya está cancelada" });
        }

        if (appointment.status === 'completada') {
          throw new TRPCError({ code: "BAD_REQUEST", message: "No se puede cancelar una cita completada" });
        }

        // Cambiar estado a cancelada (libera el horario automáticamente)
        await db.updateAppointment(input.id, {
          status: 'cancelada',
          notes: input.reason ? `Cancelada por cliente: ${sanitizeText(input.reason)}` : 'Cancelada por el cliente desde el portal',
        });

        const scheduledDate = appointment.scheduledDate ? new Date(appointment.scheduledDate) : new Date();
        const dateFormatted = scheduledDate.toLocaleDateString('es-CO', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', timeZone: 'America/Bogota' });
        const timeFormatted = scheduledDate.toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit', hour12: true, timeZone: 'America/Bogota' });

        // Obtener tipo de trabajo
        let tipoTrabajo = 'No especificado';
        try {
          const { appointmentWorkTypes } = await import('../../drizzle/schema');
          const { eq } = await import('drizzle-orm');
          const { getDb } = await import('../db');
          const dbConn = await getDb();
          if (dbConn) {
            const workTypes = await dbConn.select().from(appointmentWorkTypes).where(eq(appointmentWorkTypes.appointmentId, input.id));
            if (workTypes.length > 0) {
              const labels: Record<string, string> = { cocina: 'Cocina Integral', closet: 'Closet', puertas: 'Puertas', centro_tv: 'Centro de TV' };
              tipoTrabajo = workTypes.map(wt => labels[wt.workType] || wt.workType).join(', ');
            }
          }
        } catch (e) { /* ignorar */ }

        const motivoCancelacion = input.reason || 'No especificado';

        // Notificación en campanilla para el cliente
        if (client.userId) {
          try {
            await db.createNotification({
              userId: client.userId,
              type: 'cita',
              title: '❌ Cita Cancelada',
              body: `Tu cita del ${dateFormatted} a las ${timeFormatted} ha sido cancelada. El horario queda disponible para reagendar.`,
              referenceId: input.id,
            });
          } catch (notifError) {
            console.error('[CancelarCita] Error notificación cliente:', notifError);
          }
        }

        // Notificaciones al equipo (campanilla + email + WhatsApp)
        try {
          const [admins, comerciales, superAdmins] = await Promise.all([
            db.getUsersByRole('admin'),
            db.getUsersByRole('comercial'),
            db.getUsersByRole('super_admin'),
          ]);
          const teamUsers = [...admins, ...comerciales, ...superAdmins];

          for (const user of teamUsers) {
            // Campanilla
            await db.createNotification({
              userId: user.id,
              type: 'cita',
              title: '❌ Cliente Canceló Cita',
              body: `${client.name} canceló su cita del ${dateFormatted} a las ${timeFormatted}. Motivo: ${motivoCancelacion}. El horario quedó libre.`,
              referenceId: input.id,
            });

            // Email al equipo
            if (user.email) {
              try {
                const { sendEmail, generateEmailHTML } = await import('../email');
                const emailHtml = generateEmailHTML(`
                  <h2 style="color: #e74c3c;">❌ Cita Cancelada por Cliente</h2>
                  <p>El cliente <strong>${client.name}</strong> ha cancelado su cita.</p>
                  <table style="width: 100%; border-collapse: collapse; margin: 16px 0;">
                    <tr><td style="padding: 8px; border-bottom: 1px solid #eee; font-weight: bold;">Cliente</td><td style="padding: 8px; border-bottom: 1px solid #eee;">${client.name}</td></tr>
                    <tr><td style="padding: 8px; border-bottom: 1px solid #eee; font-weight: bold;">WhatsApp</td><td style="padding: 8px; border-bottom: 1px solid #eee;">${client.whatsappPhone}</td></tr>
                    <tr><td style="padding: 8px; border-bottom: 1px solid #eee; font-weight: bold;">Tipo de Trabajo</td><td style="padding: 8px; border-bottom: 1px solid #eee;">${tipoTrabajo}</td></tr>
                    <tr><td style="padding: 8px; border-bottom: 1px solid #eee; font-weight: bold;">Fecha Cancelada</td><td style="padding: 8px; border-bottom: 1px solid #eee;">${dateFormatted}</td></tr>
                    <tr><td style="padding: 8px; border-bottom: 1px solid #eee; font-weight: bold;">Hora</td><td style="padding: 8px; border-bottom: 1px solid #eee;">${timeFormatted}</td></tr>
                    <tr><td style="padding: 8px; font-weight: bold;">Motivo</td><td style="padding: 8px;">${motivoCancelacion}</td></tr>
                  </table>
                  <p style="color: #27ae60; font-weight: bold;">✅ El horario ha quedado libre para otro cliente.</p>
                `, 'Cita Cancelada por Cliente');
                await sendEmail({
                  to: user.email,
                  subject: `❌ ${client.name} canceló su cita - ${dateFormatted}`,
                  html: emailHtml,
                });
              } catch (emailErr) {
                console.error(`[CancelarCita] Error email a ${user.email}:`, emailErr);
              }
            }

            // WhatsApp al equipo
            if (user.phone) {
              try {
                const whatsappCloud = await import('../whatsapp-cloud');
                const mensaje = `❌ *Cita Cancelada por Cliente*\n\n` +
                  `El cliente *${client.name}* canceló su cita.\n\n` +
                  `📅 *Fecha:* ${dateFormatted}\n` +
                  `⏰ *Hora:* ${timeFormatted}\n` +
                  `🛠️ *Tipo:* ${tipoTrabajo}\n` +
                  `📝 *Motivo:* ${motivoCancelacion}\n` +
                  `📱 *WhatsApp cliente:* ${client.whatsappPhone}\n\n` +
                  `✅ El horario ha quedado libre para otro cliente.`;
                await whatsappCloud.sendTextMessage(user.phone, mensaje);
              } catch (waErr) {
                console.error(`[CancelarCita] Error WhatsApp a ${user.phone}:`, waErr);
              }
            }
          }
        } catch (notifError) {
          console.error('[CancelarCita] Error al notificar equipo:', notifError);
        }

        return { success: true };
      }),

    list: protectedProcedure
      .query(async ({ ctx }) => {
        if (!["admin", "super_admin", "comercial", "medidor"].includes(ctx.user.role)) {
          throw new TRPCError({ code: "FORBIDDEN" });
        }

        // Optimización: ejecutar consultas en paralelo
        const [allApts, clients] = await Promise.all([
          db.getAllAppointments(),
          db.getAllClients(),
        ]);

        // Medidor solo ve las citas que le han sido asignadas
        const filteredApts = ctx.user.role === "medidor"
          ? allApts.filter((a: any) => a.assignedMedidorId === ctx.user.id)
          : allApts;

        // Para medidor: incluir workTypes (necesita saber qué medir)
        if (ctx.user.role === "medidor") {
          const enriched = await Promise.all(filteredApts.map(async (apt: any) => {
            const client = clients.find(c => c.id === apt.clientId);
            const workTypes = await db.getAppointmentWorkTypes(apt.id);
            return { ...apt, client, workTypes: workTypes.map((wt: any) => wt.workType) };
          }));
          return enriched;
        }

        // Combinar datos de citas con clientes
        return filteredApts.map((apt: any) => {
          const client = clients.find(c => c.id === apt.clientId);
          return { ...apt, client };
        });
      }),

    assignMedidor: protectedProcedure
      .input(z.object({
        appointmentId: z.coerce.number(),
        medidorId: z.coerce.number().nullable(),
      }))
      .mutation(async ({ ctx, input }) => {
        if (!["admin", "super_admin", "comercial"].includes(ctx.user.role)) {
          throw new TRPCError({ code: "FORBIDDEN" });
        }
        const drizzleDb = await getDb();
        if (!drizzleDb) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
        await drizzleDb.update(appointmentsTable)
          .set({ assignedMedidorId: input.medidorId })
          .where(eq(appointmentsTable.id, input.appointmentId));
        void import("../google-calendar").then(m => m.sincronizarCitaConCalendario(input.appointmentId)).catch(() => {});   // el evento muestra el medidor

        // -- Notificar al medidor cuando le asignan una cita
        if (input.medidorId) {
          try {
            const { createNotification, getAppointmentById, getClientById, getAppointmentWorkTypes } = await import('../db');
            const apt = await getAppointmentById(input.appointmentId);
            const client = apt?.clientId ? await getClientById(apt.clientId) : null;
            const workTypes = await getAppointmentWorkTypes(input.appointmentId);
            const wtLabels: Record<string, string> = { cocina: 'Cocina Integral', closet: 'Closet', puertas: 'Puertas', centro_tv: 'Centro de TV' };
            const tipoStr = workTypes.map((wt: any) => wtLabels[wt.workType] || wt.workType).join(', ');
            let fechaStr = 'Sin fecha';
            if (apt?.scheduledDate) {
              const d = new Date(apt.scheduledDate as string);
              fechaStr = d.toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'America/Bogota' })
                + ' a las '
                + d.toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit', hour12: true, timeZone: 'America/Bogota' });
            }
            await createNotification({
              userId: input.medidorId,
              title: `Visita asignada — ${client?.name || 'Cliente'}`,
              body: `${tipoStr ? tipoStr + ' — ' : ''}${fechaStr}`,
              type: 'cita',
              referenceId: input.appointmentId,
              referenceType: 'appointment',
            });
          } catch (notifErr) {
            console.error('[assignMedidor] Error notificando medidor:', notifErr);
          }
        }

        return { success: true };
      }),

    listPaginated: protectedProcedure
      .input(z.object({
        page: z.number().min(1).optional().default(1),
        limit: z.number().min(1).max(100).optional().default(50),
        status: z.string().optional(),
      }).optional())
      .query(async ({ ctx, input }) => {
        if (ctx.user.role !== "admin" && ctx.user.role !== "super_admin" && ctx.user.role !== "comercial") {
          throw new TRPCError({ code: "FORBIDDEN" });
        }
        const result = await db.getAllAppointmentsPaginated({
          page: input?.page,
          limit: input?.limit,
          status: input?.status,
        });
        const allClients = await db.getAllClients();
        const clientMap = new Map(allClients.map(c => [c.id, c]));
        return {
          ...result,
          data: result.data.map(apt => ({ ...apt, client: clientMap.get(apt.clientId) })),
        };
      }),

    delete: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ ctx, input }) => {
        const isManager = ["admin", "super_admin", "comercial"].includes(ctx.user.role);
        const isMedidor = ctx.user.role === "medidor";
        if (!isManager && !isMedidor) {
          throw new TRPCError({ code: "FORBIDDEN", message: "No tienes permisos para eliminar citas" });
        }
        // Medidor solo puede eliminar citas que le fueron asignadas y están pendientes
        if (isMedidor) {
          const dbConn = await getDb();
          if (!dbConn) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB no disponible" });
          const [apt] = await dbConn
            .select()
            .from(appointmentsTable)
            .where(eq(appointmentsTable.id, input.id))
            .limit(1);
          if (!apt) throw new TRPCError({ code: "NOT_FOUND", message: "Cita no encontrada" });
          if (apt.assignedMedidorId !== ctx.user.id) {
            throw new TRPCError({ code: "FORBIDDEN", message: "Solo puedes eliminar citas asignadas a ti" });
          }
          if (apt.status !== "pendiente" && apt.status !== "confirmada") {
            throw new TRPCError({ code: "FORBIDDEN", message: "Solo se pueden eliminar citas pendientes o confirmadas" });
          }
        }
        await db.deleteAppointment(input.id);
        return { success: true };
      }),

    // Endpoint para que admin/super_admin editen fecha y hora de citas
    updateDate: protectedProcedure
      .input(z.object({
        id: z.number(),
        scheduledDateStr: z.string(), // "YYYY-MM-DD"
        scheduledTimeStr: z.string(), // "HH:MM"
      }))
      .mutation(async ({ ctx, input }) => {
        if (ctx.user.role !== "admin" && ctx.user.role !== "super_admin") {
          throw new TRPCError({ code: "FORBIDDEN", message: "No tienes permisos para editar fechas de citas" });
        }
        
        // Validar disponibilidad del nuevo horario
        // Solo admin y super_admin llegan aquí: pueden mover la cita a cualquier día (bypass, como al crear)
        const isAvailable = await isTimeSlotAvailable(input.scheduledDateStr, input.scheduledTimeStr, input.id, true);
        if (!isAvailable) {
          throw new TRPCError({
            code: "CONFLICT",
            message: "Este horario ya está ocupado. Por favor selecciona otro horario.",
          });
        }
        
        // Crear la fecha en zona horaria de Colombia (UTC-5)
        const [year, month, day] = input.scheduledDateStr.split('-').map(Number);
        const [hours, minutes] = input.scheduledTimeStr.split(':').map(Number);
        const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}T${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:00-05:00`;
        const scheduledDate = new Date(dateStr);
        
        await db.updateAppointment(input.id, { scheduledDate: scheduledDate.toISOString() });

        // Notificación en campanilla para el cliente
        try {
          const appointment = await db.getAppointmentById(input.id);
          if (appointment) {
            const client = await db.getClientById(appointment.clientId);
            if (client?.userId) {
              const dateFormatted = scheduledDate.toLocaleDateString('es-CO', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', timeZone: 'America/Bogota' });
              const timeFormatted = scheduledDate.toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit', hour12: true, timeZone: 'America/Bogota' });
              await db.createNotification({
                userId: client.userId,
                type: 'cita',
                title: '🔄 Cita Reagendada',
                body: `Tu cita ha sido reagendada para el ${dateFormatted} a las ${timeFormatted}.`,
                referenceId: input.id,
              });
            }
          }
        } catch (notifError) {
          console.error('[UpdateDate] Error al crear notificación en campanilla:', notifError);
        }

        // Generar link de WhatsApp para notificar al cliente del reagendamiento
        let whatsappLink: string | null = null;
        try {
          const updatedApt = await db.getAppointmentById(input.id);
          if (updatedApt) {
            const client = await db.getClientById(updatedApt.clientId);
            if (client?.whatsappPhone) {
              const workTypes = await db.getWorkTypesByAppointmentId(updatedApt.id);
              const token = (updatedApt as any).appointmentToken as string | null;
              const citaUrl = token
                ? `${process.env.APP_URL || 'https://innovar-cocinas.onrender.com'}/cita?token=${token}`
                : undefined;
              whatsappLink = whatsapp.generateClientConfirmationLink({
                clientPhone: client.whatsappPhone,
                clientName: client.name,
                scheduledDate,
                workTypes,
                citaLink: citaUrl,
              });
            }
          }
        } catch (waErr) {
          console.error('[UpdateDate] Error al generar link WhatsApp:', waErr);
        }

        return { success: true, whatsappLink };
      }),

    listMedidores: protectedProcedure
      .query(async ({ ctx }) => {
        if (!["admin", "super_admin", "comercial"].includes(ctx.user.role)) {
          throw new TRPCError({ code: "FORBIDDEN" });
        }
        const allUsers = await db.getAllUsers();
        return allUsers
          .filter((u: any) => u.role === "medidor")
          .map((u: any) => ({ id: u.id, name: u.name || u.email }));
      }),

        getOccupiedSlots: publicProcedure
      .input(z.object({
        date: z.string(), // Fecha en formato ISO (YYYY-MM-DD)
      }))
      .query(async ({ input }) => {
        const date = new Date(input.date);
        const appointments = await db.getAppointmentsByDate(date);
        
        // Retornar solo las horas ocupadas (formato HH:mm)
        return appointments.map(apt => {
          if (!apt.scheduledDate) return null;
    // @ts-ignore
          const hours = apt.scheduledDate.getHours().toString().padStart(2, '0');
    // @ts-ignore
          const minutes = apt.scheduledDate.getMinutes().toString().padStart(2, '0');
          return `${hours}:${minutes}`;
        }).filter(Boolean) as string[];
      }),
});

export const availabilityRouter = router({
    getConfig: publicProcedure.query(() => {
      return APPOINTMENT_CONFIG;
    }),
    // ── Endpoints públicos por token (sin login) ──────────────────────────────
    getByToken: publicProcedure
      .input(z.object({ token: z.string().min(10) }))
      .query(async ({ input }) => {
        const apt = await db.getAppointmentByToken(input.token);
        if (!apt) throw new TRPCError({ code: "NOT_FOUND", message: "Cita no encontrada o enlace inválido." });
        const client = await db.getClientById(apt.clientId);
        const workTypes = await db.getWorkTypesByAppointmentId(apt.id);
        const workTypeLabels: Record<string, string> = {
          cocina: "Cocina Integral", closet: "Closet", puertas: "Puertas",
          centro_tv: "Centro de Entretenimiento", mueble_bano: "Mueble de Baño",
          escalera: "Escalera", empresas: "Mobiliario Empresarial", otro: "Toma de medidas",
        };
        return {
          id: apt.id,
          status: apt.status,
          scheduledDate: apt.scheduledDate,
          notes: apt.notes,
          clientName: client?.name ?? "Cliente",
          workTypes,
          workTypeLabels,
        };
      }),

    cancelByToken: publicProcedure
      .input(z.object({ token: z.string().min(10) }))
      .mutation(async ({ input }) => {
        const apt = await db.getAppointmentByToken(input.token);
        if (!apt) throw new TRPCError({ code: "NOT_FOUND", message: "Cita no encontrada." });
        if (apt.status === 'cancelada') throw new TRPCError({ code: "BAD_REQUEST", message: "La cita ya estaba cancelada." });
        if (apt.status === 'completada') throw new TRPCError({ code: "BAD_REQUEST", message: "No puedes cancelar una cita ya completada." });
        await db.updateAppointment(apt.id, { status: 'cancelada' });
        // Notificar al equipo via push notification (WhatsApp Cloud no está configurado)
        try {
          const client = await db.getClientById(apt.clientId);
          const aptDate = apt.scheduledDate ? new Date(apt.scheduledDate as string).toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Bogota' }) : 'fecha no definida';
          const aptTime = apt.scheduledDate ? new Date(apt.scheduledDate as string).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit', hour12: true, timeZone: 'America/Bogota' }) : '';
          const clientName = client?.name ?? 'Cliente';
          const { sendPushToRole } = await import("../push-notifications");
          const pushPayload = {
            title: `⚠️ Cita cancelada — ${clientName}`,
            body: `El cliente canceló su cita del ${aptDate}${aptTime ? ` a las ${aptTime}` : ''}. Contáctalo para reagendar.`,
            url: '/calendar',
          };
          await sendPushToRole("super_admin", pushPayload);
          await sendPushToRole("admin", pushPayload);
          await sendPushToRole("comercial", pushPayload);
        } catch (notifErr) {
          console.error('[cancelByToken] Error notificando al equipo:', notifErr);
        }
        return { success: true };
      }),

    requestRescheduleByToken: publicProcedure
      .input(z.object({
        token: z.string().min(10),
        requestedDate: z.string(), // "YYYY-MM-DD"
        requestedTime: z.string(), // "HH:MM"
        message: z.string().optional(),
      }))
      .mutation(async ({ input }) => {
        const apt = await db.getAppointmentByToken(input.token);
        if (!apt) throw new TRPCError({ code: "NOT_FOUND", message: "Cita no encontrada." });
        if (apt.status === 'cancelada') throw new TRPCError({ code: "BAD_REQUEST", message: "No puedes reagendar una cita cancelada." });
        if (apt.status === 'completada') throw new TRPCError({ code: "BAD_REQUEST", message: "No puedes reagendar una cita ya completada." });
        const noteAppend = `\n[REAGENDAMIENTO SOLICITADO: ${input.requestedDate} a las ${input.requestedTime}${input.message ? ` — "${input.message}"` : ''}]`;
        const newNotes = (apt.notes ?? '') + noteAppend;
        await db.updateAppointment(apt.id, {
          status: 'reagendamiento_solicitado',
          notes: newNotes,
          rescheduleRequestedDate: input.requestedDate,
          rescheduleRequestedTime: input.requestedTime,
        } as any);
        // Notificar al equipo via push notification (WhatsApp Cloud no está configurado)
        try {
          const client = await db.getClientById(apt.clientId);
          const clientName = client?.name ?? 'Cliente';
          const msgExtra = input.message ? ` ("${input.message}")` : '';
          const { sendPushToRole } = await import("../push-notifications");
          const pushPayload = {
            title: `🔄 Reagendamiento solicitado — ${clientName}`,
            body: `Quiere mover la cita al ${input.requestedDate} a las ${input.requestedTime}${msgExtra}. Confirmar en el CRM.`,
            url: '/calendar',
          };
          await sendPushToRole("super_admin", pushPayload);
          await sendPushToRole("admin", pushPayload);
          await sendPushToRole("comercial", pushPayload);
        } catch (notifErr) {
          console.error('[requestRescheduleByToken] Error notificando al equipo:', notifErr);
        }
        return { success: true };
      }),

        confirmReschedule: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ ctx, input }) => {
        if (!["admin", "super_admin", "comercial"].includes(ctx.user.role)) {
          throw new TRPCError({ code: "FORBIDDEN", message: "Sin permisos" });
        }
        const apt = await db.getAppointmentById(input.id);
        if (!apt) throw new TRPCError({ code: "NOT_FOUND", message: "Cita no encontrada" });
        const reqDate = (apt as any).rescheduleRequestedDate as string | null;
        const reqTime = (apt as any).rescheduleRequestedTime as string | null;
        if (!reqDate || !reqTime) throw new TRPCError({ code: "BAD_REQUEST", message: "No hay solicitud de reagendamiento registrada" });

        // Validar disponibilidad del nuevo horario (excluir la cita actual)
        const isAvailable = await isTimeSlotAvailable(reqDate, reqTime, input.id);
        if (!isAvailable) throw new TRPCError({ code: "CONFLICT", message: "El horario solicitado ya está ocupado" });

        // Construir nueva fecha en Colombia (UTC-5)
        const [year, month, day] = reqDate.split('-').map(Number);
        const [hours, minutes] = reqTime.split(':').map(Number);
        const dateStr = `${year}-${String(month).padStart(2,'0')}-${String(day).padStart(2,'0')}T${String(hours).padStart(2,'0')}:${String(minutes).padStart(2,'0')}:00-05:00`;
        const newScheduledDate = new Date(dateStr);

        await db.updateAppointment(input.id, {
          scheduledDate: newScheduledDate.toISOString() as any,
          status: 'confirmada',
          notes: apt.notes ?? undefined,
          rescheduleRequestedDate: null as any,
          rescheduleRequestedTime: null as any,
        } as any);

        // Generar link de WhatsApp para notificar al cliente
        const client = await db.getClientById(apt.clientId);
        let whatsappLink: string | null = null;
        if (client?.whatsappPhone) {
          const workTypes = await db.getWorkTypesByAppointmentId(apt.id);
          const token = (apt as any).appointmentToken as string | null;
          const citaUrl = token ? `${process.env.APP_URL || 'https://innovar-cocinas.onrender.com'}/cita?token=${token}` : undefined;
          whatsappLink = whatsapp.generateClientConfirmationLink({
            clientPhone: client.whatsappPhone,
            clientName: client.name,
            scheduledDate: newScheduledDate,
            workTypes,
            citaLink: citaUrl,
          });
        }
        return { success: true, whatsappLink };
      }),

        getAvailableSlots: publicProcedure
      .input(z.object({ date: z.string(), bypassDayRestriction: z.boolean().optional().default(false), excludeId: z.number().optional() }))
      .query(async ({ input }) => {
        return await getAvailableTimeSlots(input.date, input.bypassDayRestriction, input.excludeId);
      }),
    checkSlot: publicProcedure
      .input(z.object({ date: z.string(), timeSlot: z.string() }))
      .query(async ({ input }) => {
        // Pasar la fecha como string directamente
        return await isTimeSlotAvailable(input.date, input.timeSlot);
      }),

    getWhatsAppLink: protectedProcedure
      .input(z.object({ id: z.number() }))
      .query(async ({ ctx, input }) => {
        if (!["admin", "super_admin", "comercial"].includes(ctx.user.role)) {
          throw new TRPCError({ code: "FORBIDDEN" });
        }
        const apt = await db.getAppointmentById(input.id);
        if (!apt) throw new TRPCError({ code: "NOT_FOUND", message: "Cita no encontrada" });
        const client = await db.getClientById(apt.clientId);
        if (!client?.whatsappPhone) return { whatsappLink: null };
        const workTypes = await db.getWorkTypesByAppointmentId(apt.id);
        const token = (apt as any).appointmentToken as string | null;
        const citaUrl = token
          ? `${process.env.APP_URL || 'https://innovar-cocinas.onrender.com'}/cita?token=${token}`
          : undefined;
        const scheduledDate = apt.scheduledDate
          ? new Date(apt.scheduledDate as string)
          : new Date();
        const whatsappLink = whatsapp.generateClientConfirmationLink({
          clientPhone: client.whatsappPhone,
          clientName: client.name,
          scheduledDate,
          workTypes,
          citaLink: citaUrl,
        });
        return { whatsappLink };
      }),
});

