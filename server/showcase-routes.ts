/**
 * Presentación en video para el cliente (enlace único, sin login; solo el token en la dirección).
 *
 * GET /api/muestra/:token        → { ok } si el enlace existe (no entrega datos del cliente ni de la cotización).
 * POST /api/portfolio/presentacion?projectId=N&name=archivo.mp4&ts=<ms>&sig=<hex>   (cuerpo = el video tal cual)
 *   Puerta FIRMADA para que Claude Code (computador de Álvaro) deje la presentación ya subida al proyecto, la marque
 *   «para el cliente» y reciba el enlace. Firma: HMAC-SHA256 de `presentacion.${projectId}.${ts}` con WEB_INTAKE_SECRET;
 *   caduca a los 5 minutos; solo mp4/mov/webm hasta 1 GB. Sin esa variable → 503.
 * GET /api/muestra/:token/video  → el video, desde el mismo dominio del CRM, con soporte de rangos
 *                                  para que se pueda adelantar y reproducir en el celular.
 */
import type { Express, Request, Response } from "express";
import { Readable, Transform } from "stream";
import { createHmac, randomBytes, timingSafeEqual } from "crypto";
import { and, eq, isNull } from "drizzle-orm";
import { getDb } from "./db";
import { projectShowcase, projectVideos, projects, users } from "../drizzle/schema";
import { storagePutStream } from "./storage";
import { MAX_VIDEO_BYTES } from "@shared/portfolio";

const MAX_AGE_MS = 5 * 60 * 1000;
const TIPOS_VIDEO: Record<string, string> = { mp4: "video/mp4", mov: "video/quicktime", webm: "video/webm" };

export function presentacionSignature(projectId: number, ts: number, secret: string): string {
  return createHmac("sha256", secret).update(`presentacion.${projectId}.${ts}`).digest("hex");
}
export function presentacionSignatureOk(projectId: number, ts: number, sig: string, secret: string, now = Date.now()): boolean {
  if (!Number.isFinite(ts) || Math.abs(now - ts) > MAX_AGE_MS) return false;
  if (!/^[0-9a-f]{64}$/i.test(sig || "")) return false;
  return timingSafeEqual(Buffer.from(presentacionSignature(projectId, ts, secret), "hex"), Buffer.from(sig, "hex"));
}

const ALLOWED_MEDIA_HOSTS = ["firebasestorage.googleapis.com", "storage.googleapis.com"];

async function videoDeToken(token: string): Promise<string | null> {
  if (!/^[a-f0-9]{20,64}$/i.test(token)) return null;
  const db = await getDb();
  if (!db) return null;
  const [row] = await db
    .select({ url: projectVideos.url })
    .from(projectShowcase)
    .innerJoin(projectVideos, eq(projectVideos.id, projectShowcase.videoId))
    .where(and(eq(projectShowcase.token, token), isNull(projectVideos.deletedAt)));
  return row?.url ?? null;
}

export function registerShowcaseRoutes(app: Express) {
  app.post("/api/portfolio/presentacion", async (req: Request, res: Response) => {
    const secret = process.env.WEB_INTAKE_SECRET?.trim();
    if (!secret) return res.status(503).json({ ok: false, codigo: "sin_clave" });
    const projectId = Number(req.query.projectId);
    const ts = Number(req.query.ts);
    const sig = String(req.query.sig || "");
    if (!Number.isInteger(projectId) || !presentacionSignatureOk(projectId, ts, sig, secret)) {
      return res.status(401).json({ ok: false, codigo: "firma_invalida" });
    }
    const nombre = String(req.query.name || "presentacion.mp4").split(/[\\/]/).pop()!.slice(0, 120);
    const ext = (nombre.split(".").pop() || "").toLowerCase();
    const tipo = TIPOS_VIDEO[ext];
    if (!tipo) return res.status(400).json({ ok: false, codigo: "tipo_no_permitido" });
    try {
      const db = await getDb();
      if (!db) return res.status(500).json({ ok: false, codigo: "sin_base" });
      const [proj] = await db.select({ id: projects.id }).from(projects).where(eq(projects.id, projectId));
      if (!proj) return res.status(404).json({ ok: false, codigo: "no_encontrado" });
      const [dueno] = await db.select({ id: users.id }).from(users).where(eq(users.role, "super_admin")).limit(1);
      if (!dueno) return res.status(500).json({ ok: false, codigo: "sin_usuario" });
      let total = 0;
      const limite = new Transform({
        transform(chunk, _e, cb) { total += chunk.length; total > MAX_VIDEO_BYTES ? cb(new Error("VIDEO_TOO_LARGE")) : cb(null, chunk); },
      });
      const key = `projects/${projectId}/videos/${Date.now()}-${randomBytes(3).toString("hex")}.${ext}`;
      const { url } = await storagePutStream(key, req.pipe(limite), tipo);
      if (!total) return res.status(400).json({ ok: false, codigo: "archivo_vacio" });
      const [video] = await db.insert(projectVideos).values({
        projectId, url, storageKey: key, fileName: nombre, sizeBytes: total, contentType: tipo, uploadedBy: dueno.id,
      }).returning({ id: projectVideos.id });
      const [previo] = await db.select().from(projectShowcase).where(eq(projectShowcase.projectId, projectId));
      const token = previo?.token ?? randomBytes(18).toString("hex");
      if (previo) await db.update(projectShowcase).set({ videoId: video.id }).where(eq(projectShowcase.projectId, projectId));
      else await db.insert(projectShowcase).values({ projectId, videoId: video.id, token, createdBy: dueno.id });
      console.log(`[Muestra] Presentación subida al proyecto ${projectId} (${Math.round(total / 1048576)} MB)`);
      res.set("Cache-Control", "no-store");
      return res.json({ ok: true, videoId: video.id, token, ruta: `/muestra?token=${token}` });
    } catch (err: any) {
      if (err?.message === "VIDEO_TOO_LARGE") return res.status(413).json({ ok: false, codigo: "muy_grande" });
      console.error("[Muestra] Error subiendo la presentación:", err);
      return res.status(500).json({ ok: false, codigo: "error" });
    }
  });

  app.get("/api/muestra/:token", async (req: Request, res: Response) => {
    try {
      const url = await videoDeToken(String(req.params.token));
      res.set("Cache-Control", "no-store");
      if (!url) return res.status(404).json({ ok: false });
      return res.json({ ok: true });
    } catch (err) {
      console.error("[Muestra] Error:", err);
      return res.status(500).json({ ok: false });
    }
  });

  app.get("/api/muestra/:token/video", async (req: Request, res: Response) => {
    try {
      const url = await videoDeToken(String(req.params.token));
      if (!url) return res.status(404).send("Enlace no válido");
      const target = new URL(url);
      if (target.protocol !== "https:" || !ALLOWED_MEDIA_HOSTS.includes(target.hostname)) return res.status(400).send("Dirección no permitida");
      const headers: Record<string, string> = {};
      if (req.headers.range) headers.range = String(req.headers.range);
      const upstream = await fetch(target.toString(), { headers });
      if (!upstream.ok && upstream.status !== 206) return res.status(upstream.status).send("No se pudo obtener el video");
      res.status(upstream.status);
      for (const h of ["content-type", "content-length", "content-range", "accept-ranges"]) {
        const v = upstream.headers.get(h);
        if (v) res.setHeader(h, v);
      }
      res.setHeader("Cache-Control", "private, max-age=3600");
      if (!upstream.body) return res.end();
      Readable.fromWeb(upstream.body as any).pipe(res);
    } catch (err) {
      console.error("[Muestra] Error entregando video:", err);
      if (!res.headersSent) res.status(502).send("No se pudo obtener el video");
    }
  });
}
