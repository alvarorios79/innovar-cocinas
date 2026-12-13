import "dotenv/config";
import { initGlobalErrorHandlers } from "../global-error-handler";

// Inicializar handlers globales de errores ANTES de cualquier otra cosa
initGlobalErrorHandlers();

import express, { Request, Response } from "express";
import { createServer } from "http";
import net from "net";
import { unlinkSync, existsSync } from "fs";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { appRouter } from "../routers";
import { createContext } from "./context";
import { serveStatic, setupVite } from "./vite";
import { startAutoReminderSystem } from "../task-auto-reminders";
import { scheduleBirthdayNotifications } from "../birthday-service";
import { startOverdueChangesService } from "../overdue-changes-service";
import { startAppointmentReminderService } from "../appointment-reminder-service";
import { startTeamWhatsAppService } from "../whatsapp-team-notifications";
import { startPeriodicCleanup } from "../tmp-cleanup";
import { startWhatsAppTokenMonitor } from "../whatsapp-token-monitor";
import { startLeadsDailySummary } from "../leads-daily-summary";
import { startPostventaReminders } from "../postventa-reminders";
import { startQuotationFollowUps } from "../quotation-followup-service";
import { apiRateLimiter, authRateLimiter, uploadRateLimiter } from "../rate-limiter";
import cors from "cors";
import quotationPdfRouter from "../routes/quotation-pdf";
import { runMigrations } from "../migrations";
import { registerPortfolioRoutes } from "../portfolio-routes";
import { registerFileDownloadRoutes } from "../file-download-routes";
import { registerWebIntakeRoutes } from "../web-intake-routes";
import { registerMcpRoutes } from "../mcp-routes";
import { registerPortfolioExportRoutes } from "../portfolio-export-routes";
import { registerShowcaseRoutes } from "../showcase-routes";
import { registerEjemplosRoutes } from "../ejemplos-routes";
import { registerRedesSubidaRoutes } from "../redes-subida-routes";
import { registerWebPricesRoutes } from "../web-prices-routes";

function isPortAvailable(port: number): Promise<boolean> {
  return new Promise(resolve => {
    const server = net.createServer();
    server.listen(port, () => {
      server.close(() => resolve(true));
    });
    server.on("error", () => resolve(false));
  });
}

async function findAvailablePort(startPort: number = 3000): Promise<number> {
  for (let port = startPort; port < startPort + 20; port++) {
    if (await isPortAvailable(port)) {
      return port;
    }
  }
  throw new Error(`No available port found starting from ${startPort}`);
}

async function startServer() {
  // Ejecutar migraciones de DB al arrancar el servidor
  await runMigrations();

  const app = express();
  const server = createServer(app);
  // Configure body parser with larger size limit for file uploads
  // Contactos de la página web: va antes de express.json (verifica la firma sobre el cuerpo exacto)
  registerWebIntakeRoutes(app);
  registerMcpRoutes(app); // servidor MCP (crear cliente, cotización, agendar cita); apagado sin MCP_SECRET
  registerWebPricesRoutes(app);
  registerPortfolioExportRoutes(app);
  registerShowcaseRoutes(app);
  registerEjemplosRoutes(app);
  registerRedesSubidaRoutes(app);
  app.use(express.json({ limit: "50mb" }));
  app.use(express.urlencoded({ limit: "50mb", extended: true }));
  // Trust proxy para obtener IP real detrás de reverse proxy
  app.set('trust proxy', 1);
  
  // CORS configuration
  app.use(cors({
    origin: true,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  }));
  
  // Límite de intentos para inicio de sesión y recuperación de contraseña (contra fuerza bruta).
  // Antes solo estaba en la ruta vieja de OAuth de Manus y el login real no lo tenía.
  const AUTH_PROCEDURES = ["auth.loginWithPassword", "auth.requestPasswordReset", "auth.resetPassword"];
  app.use("/api/trpc", (req, res, next) => {
    const procs = decodeURIComponent(req.path.replace(/^\//, "")).split(",");
    if (req.method === "POST" && procs.some(p => AUTH_PROCEDURES.includes(p))) {
      return authRateLimiter(req, res, next);
    }
    next();
  });

  // tRPC API con rate limiting integrado
  app.use(
    "/api/trpc",
    apiRateLimiter,
    createExpressMiddleware({
      router: appRouter,
      createContext,
    })
  );
  

  // Portafolio: subida de videos y archivos para armar publicaciones de redes
  registerPortfolioRoutes(app);
  // Descarga de archivos del proyecto (PDF de despieces…) desde el mismo dominio, para todo el equipo
  registerFileDownloadRoutes(app);

  // PDF preview endpoint - Envuelve PDF en HTML para evitar que WebKit iOS lo promueva a visor nativo
  app.get("/api/pdf-preview/:quotationId", async (req, res) => {
    try {
      const quotationId = parseInt(req.params.quotationId);
      if (isNaN(quotationId)) {
        return res.status(400).json({ error: 'Invalid quotation ID' });
      }
      
      // Obtener la URL del PDF desde la base de datos o generar
      // Por ahora, asumimos que se pasa como query param
      const pdfUrl = req.query.url as string;
      if (!pdfUrl) {
        return res.status(400).json({ error: 'PDF URL required' });
      }
      
      // Envolver en HTML para evitar que WebKit iOS lo promueva a visor nativo
      const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
  <style>
    html, body { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; background: #fff; }
    embed { display: block; width: 100%; height: 100%; border: none; }
  </style>
</head>
<body>
  <embed src="${pdfUrl}" type="application/pdf" />
</body>
</html>`;
      
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.send(html);
    } catch (error) {
      console.error('[PDFPreview] Error serving PDF preview:', error);
      res.status(500).json({ error: 'Error serving PDF preview' });
    }
  });

  // Quotation PDF endpoint (ver y descargar)
  app.use("/api", quotationPdfRouter);

  // PDF download endpoint
  app.get("/api/pdf/:filename", async (req: Request, res: Response) => {
    try {
      const { readFileSync, existsSync } = await import('fs');
      const { join } = await import('path');
      
      const filename = req.params.filename;
      const filepath = join('/tmp', filename);
      
      if (!existsSync(filepath)) {
        return res.status(404).json({ error: 'PDF not found' });
      }
      
      const pdfBuffer = readFileSync(filepath);
      
      // Si tiene parámetro preview=true, mostrar inline, sino descargar
      const isPreview = req.query.preview === 'true';
      const disposition = isPreview ? 'inline' : 'attachment';
      
      // Usar el nombre real del archivo si se pasa como query param, sino usar el nombre del archivo temporal
      const downloadFilename = req.query.name ? String(req.query.name) : filename;
      
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `${disposition}; filename="${downloadFilename}"`);
      res.send(pdfBuffer);
      
      // Limpiar archivo temporal después de enviarlo
      // Para previews (inline) se espera más tiempo porque el usuario puede querer descargar después
      const cleanupDelay = isPreview ? 600000 : 30000; // 10 min para preview, 30s para descarga
      setTimeout(() => {
        try {
          if (existsSync(filepath)) {
            unlinkSync(filepath);
          }
        } catch (e) {
          console.error('Error cleaning up PDF:', e);
        }
      }, cleanupDelay);
    } catch (error) {
      console.error('Error serving PDF:', error);
      res.status(500).json({ error: 'Error serving PDF' });
    }
  });
  // development mode uses Vite, production mode uses static files
  if (process.env.NODE_ENV === "development") {
    // Archivos subidos en local (storage.ts → storagePutLocalDev). Nunca en producción.
    app.use("/local-uploads", express.static(".local-uploads"));
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  const preferredPort = parseInt(process.env.PORT || "3000");
  const port = await findAvailablePort(preferredPort);

  if (port !== preferredPort) {
    console.log(`Port ${preferredPort} is busy, using port ${port} instead`);
  }

  server.listen(port, () => {
    console.log(`Server running on http://localhost:${port}/`);
    
    // Iniciar sistema de recordatorios automáticos de tareas
    startAutoReminderSystem();
    
    // Iniciar servicio de notificaciones de cumpleaños
    scheduleBirthdayNotifications();
    
    // Iniciar servicio de verificación de cambios pendientes vencidos (>48h)
    startOverdueChangesService();
    
    // Iniciar servicio de recordatorios de citas por WhatsApp (7pm, día anterior)
    startAppointmentReminderService();
    
    // Iniciar servicio de notificaciones WhatsApp al equipo (8am y 12pm)
    startTeamWhatsAppService();
    
    // Iniciar limpieza periódica de archivos temporales en /tmp
    startPeriodicCleanup();
    
    // Iniciar monitoreo diario del token de WhatsApp
    startWhatsAppTokenMonitor();

    // Resumen diario de interesados (8 a. m. Colombia)
    startLeadsDailySummary();
    startPostventaReminders();
    startQuotationFollowUps();

    // Recordatorio de publicar en redes: APAGADO desde Deploy #315 (16 nov 2026). Las publicaciones ahora salen solas por
    // Metricool y el CRM no se entera, así que el aviso «Hoy toca publicar… descarga y publica» ya era engañoso.
    // El código sigue en server/social-reminders.ts por si se reconecta al registro de Metricool.
    // startSocialReminders();
    // Copias de seguridad: las hace Render (Point-in-Time Recovery 3 días + Export manual).
    // El scheduler propio (MySQL, de la época Manus) se quitó en Deploy #249: nunca funcionó con PostgreSQL.
  });
}

startServer().catch(console.error);
