/**
 * Ayudas del Portafolio en el navegador: direcciones de fotos/videos y subida de videos.
 */

const PROXIED_HOSTS = ["firebasestorage.googleapis.com", "storage.googleapis.com"];

function isProxied(url: string): boolean {
  try {
    return PROXIED_HOSTS.includes(new URL(url).hostname);
  } catch {
    return false;
  }
}

/**
 * Dirección "del mismo sitio" para usar una foto en el lienzo (armar imágenes de redes).
 * Las fotos de Firebase pasan por /api/portfolio/media; las locales se usan tal cual.
 */
export function sameOriginMedia(url: string): string {
  return isProxied(url) ? `/api/portfolio/media?u=${encodeURIComponent(url)}` : url;
}

/** Enlace para descargar un archivo con su nombre. */
export function downloadMediaUrl(url: string, name: string): string {
  if (isProxied(url)) return `/api/portfolio/media?u=${encodeURIComponent(url)}&download=1&name=${encodeURIComponent(name)}`;
  return url;
}

/** Nombre corto para archivos: "Cocina Pérez" → "cocina-perez". */
export function slug(s: string): string {
  return (s || "proyecto")
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "proyecto";
}

/** Sube un video del proyecto mostrando el avance (0–100). */
export function uploadProjectVideo(projectId: number, file: File, onProgress: (pct: number) => void): Promise<{ id: number; url: string }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `/api/portfolio/videos?projectId=${projectId}&name=${encodeURIComponent(file.name)}`);
    xhr.withCredentials = true;
    xhr.setRequestHeader("Content-Type", file.type || "video/mp4");
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () => {
      let data: any = {};
      try { data = JSON.parse(xhr.responseText || "{}"); } catch { /* sin cuerpo */ }
      if (xhr.status >= 200 && xhr.status < 300) resolve(data);
      else reject(new Error(data.error || "No se pudo subir el video"));
    };
    xhr.onerror = () => reject(new Error("Se perdió la conexión mientras subía el video"));
    xhr.send(file);
  });
}

/** Guarda o comparte un archivo (en el celular abre "Compartir" para guardarlo en la galería). */
export const esTactil = (): boolean => typeof window !== "undefined" && !!window.matchMedia?.("(pointer: coarse)").matches;

/** Tipo real del archivo: el servidor a veces lo entrega como «octet-stream» y WhatsApp lo recibe como un archivo que no se puede ver. */
async function tipoReal(blob: Blob, fileName: string): Promise<{ blob: Blob; fileName: string }> {
  const t = (blob.type || "").toLowerCase();
  if (/^(image|video)\//.test(t) || t === "application/pdf") return { blob, fileName };
  const h = new Uint8Array(await blob.slice(0, 12).arrayBuffer());
  const asc = (a: number, b: number) => String.fromCharCode.apply(null, Array.from(h.slice(a, b)));
  let tipo = "", ext = "";
  if (h[0] === 0xff && h[1] === 0xd8) { tipo = "image/jpeg"; ext = "jpg"; }
  else if (h[0] === 0x89 && asc(1, 4) === "PNG") { tipo = "image/png"; ext = "png"; }
  else if (asc(0, 4) === "%PDF") { tipo = "application/pdf"; ext = "pdf"; }
  else if (asc(0, 4) === "RIFF" && asc(8, 12) === "WEBP") { tipo = "image/webp"; ext = "webp"; }
  else if (asc(4, 8) === "ftyp") { tipo = asc(8, 12).startsWith("hei") ? "image/heic" : "video/mp4"; ext = tipo === "image/heic" ? "heic" : "mp4"; }
  else {
    const e = (fileName.split(".").pop() || "").toLowerCase();
    const mapa: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", pdf: "application/pdf", mp4: "video/mp4", mov: "video/quicktime" };
    if (mapa[e]) { tipo = mapa[e]; ext = e; }
  }
  if (!tipo) return { blob, fileName };
  const base = fileName.replace(/\.[A-Za-z0-9]{2,5}$/, "");
  return { blob: new Blob([blob], { type: tipo }), fileName: `${base}.${ext}` };
}

export async function saveOrShare(blob: Blob, fileName: string, preferShare = false): Promise<"shared" | "downloaded" | "blocked"> {
  ({ blob, fileName } = await tipoReal(blob, fileName));
  // Fotos en el celular: se rehacen como un JPG nuevo y limpio (igual que hace WhatsApp con las fotos de la galería) para que
  // WhatsApp las reciba como foto y se vean; el archivo tal cual del almacenamiento a veces llegaba como «Foto 62 KB» sin imagen.
  if (preferShare && /^image\/(jpeg|png|webp)$/.test(blob.type)) {
    try {
      const nuevo = await shrinkImage(new File([blob], fileName, { type: blob.type }), 6000, 0.97);   // sin reducir tamaño y con calidad casi máxima
      if (nuevo && nuevo.type === "image/jpeg" && nuevo.size > 0) {
        blob = nuevo;
        fileName = fileName.replace(/\.[A-Za-z0-9]{2,5}$/, "") + ".jpg";
      }
    } catch { /* se comparte el original */ }
  }
  const file = new File([blob], fileName, { type: blob.type });
  const nav: any = navigator;
  if (preferShare && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file] });
      return "shared";
    } catch (e: any) {
      if (e?.name === "AbortError") return "shared";
    }
  }
  // En el celular (sobre todo la app instalada en iPhone) descargar con un enlace abre una vista previa del sistema
  // sin botón para cerrar y la persona queda atrapada: ahí NUNCA se navega; se avisa para que use «Compartir» o mantenga presionada la imagen.
  if (esTactil()) return "blocked";
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  return "downloaded";
}

/**
 * Reduce la foto antes de subirla (máx. 2400 px, JPEG): una foto del celular de 4–8 MB queda en ~0,5–1 MB
 * y se ve igual de bien en redes. Si el navegador no la puede abrir (p. ej. HEIC en Chrome), se sube tal cual.
 */
export async function shrinkImage(file: File, maxSide = 2400, calidad = 0.88): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close?.();
    const blob: Blob | null = await new Promise((r) => canvas.toBlob(r, "image/jpeg", calidad));
    return blob || file;
  } catch {
    return file;
  }
}

/** Sube una foto a un bloque del portafolio (Antes, Diseño, Instalación o Después). */
export async function uploadPortfolioPhoto(projectId: number, section: string, file: File): Promise<{ id: number; url: string }> {
  const body = await shrinkImage(file);
  const res = await fetch(`/api/portfolio/photos?projectId=${projectId}&section=${section}`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": body.type || file.type || "image/jpeg" },
    body,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "No se pudo subir la foto");
  return data;
}

/**
 * Para el onClick de un enlace con `download`: en el celular NO se navega (en el iPhone quedaba una vista previa sin botón de cerrar);
 * se baja el archivo en segundo plano y se abre «Compartir». En computador el enlace funciona normal.
 */
export async function descargarSinSalir(e: { preventDefault: () => void }, url: string, name: string, avisar: (m: string) => void): Promise<void> {
  if (!esTactil()) return;
  e.preventDefault();
  try {
    const r = await fetch(url, { credentials: "include" });
    if (!r.ok) throw new Error("descarga");
    const how = await saveOrShare(await r.blob(), name, true);
    if (how === "blocked") avisar("Este teléfono no permite compartir desde aquí: mantén presionada la imagen para guardarla.");
  } catch {
    avisar("No se pudo bajar el archivo. Inténtalo de nuevo.");
  }
}
