import PDFDocument from "pdfkit";
import { createWriteStream, existsSync, readFileSync, renameSync, unlinkSync } from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { drawSchemePages, drawClosetPages } from "./plan-scheme-pdf";

/** Firma de Álvaro Ríos (representante de Innovar), impresa en todas las cotizaciones. Si el archivo no está, el PDF sale igual sin ella. */
function leerFirmaInnovar(): Buffer | null {
  for (const base of ["server/assets", "dist/server/assets", "assets"]) {
    try { const f = path.resolve(process.cwd(), base, "firma-alvaro.png"); if (existsSync(f)) return readFileSync(f); } catch { /* prueba la siguiente ruta */ }
  }
  return null;
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface QuotationItem {
  itemNumber: number;
  description: string;
  quantity: string;
  unitPrice?: string;
  totalPrice: string;
  includesFixedCosts?: boolean;
}

interface QuotationData {
  quotationNumber: string;
  date: string;
  clientName: string;
  clientPhone?: string;
  clientAddress?: string;
  clientEmail?: string;
  vendorName: string;
  productType: string;
  validUntil: string;
  items: QuotationItem[];
  subtotal: string;
  transportCost: string;
  discountPercent?: string;
  discountAmount?: string;
  includeIva?: boolean;
  ivaAmount?: string;
  total: string;
  generalNotes?: string;
  anticipoPercent?: number; // % de anticipo escrito en las condiciones de pago (se muestra su valor en pesos)
  versionNumber?: number;
  baseQuotationNumber?: string;
  schemes?: any[];   // esquemas del plano de módulos de la cocina (última página)
  closetSchemes?: any[]; // distribución de los closets por módulos (hoja «Distribución del closet»)
}

const TEAL   = "#00BCD4";
const TDARK  = "#0097A7";
const DARK   = "#1E2A3A";
const DGRAY  = "#3A3A3A";
const MGRAY  = "#6B7280";
const LGRAY  = "#F4F6F8";
const BORDER = "#D1D9E0";
const RED    = "#DC2626";
const WHITE  = "#FFFFFF";

function findLogo(): string | null {
  const tries = [
    path.join(__dirname, "assets", "logo-innovar-oscuro.png"),
    path.join(__dirname, "server", "assets", "logo-innovar-oscuro.png"),
    path.join(__dirname, "..", "server", "assets", "logo-innovar-oscuro.png"),
    path.join(process.cwd(), "server", "assets", "logo-innovar-oscuro.png"),
    path.join(__dirname, "public", "logo-original.png"),
    path.join(__dirname, "public", "logo-dark.jpg"),
    path.join(__dirname, "..", "client", "public", "logo-original.png"),
    path.join(__dirname, "..", "client", "public", "logo-dark.jpg"),
    path.join(__dirname, "..", "..", "client", "public", "logo-original.png"),
    path.join(process.cwd(), "client", "public", "logo-original.png"),
    path.join(process.cwd(), "innovar_logo.png"),
    path.join(__dirname, "..", "innovar_logo.png"),
    path.join(__dirname, "..", "..", "innovar_logo.png"),
  ];
  return tries.find(p => existsSync(p)) ?? null;
}

function fmt(v: string | number): string {
  const n = typeof v === "string" ? parseFloat(v.replace(/[^0-9.-]/g, "")) || 0 : (v || 0);
  return isNaN(n) ? "$0" : `$${n.toLocaleString("es-CO", { minimumFractionDigits: 0 })}`;
}

/** Dibuja el PDF con el texto del cuerpo `D` puntos más grande. Devuelve el número de hojas. */
async function renderQuotationPDF(data: QuotationData, outputPath: string, D = 0): Promise<number> {
  return new Promise((resolve, reject) => {
    try {
      const FSB = (n: number) => n + D;   // tamaño de letra del cuerpo (títulos, logo y pie no cambian)
      const doc = new PDFDocument({ size: "LETTER", margins: { top: 0, bottom: 0, left: 0, right: 0 }, bufferPages: true });
      const stream = createWriteStream(outputPath);
      doc.pipe(stream);

      const PW = 612, PH = 792;
      const ML = 40, MR = 40, CW = PW - ML - MR; // 532px de contenido

      // ══════════════════════════════════════════════════════════════════════
      // HEADER compacto — 82px
      // ══════════════════════════════════════════════════════════════════════
      const HDR = 82;
      doc.rect(0, 0, PW, HDR).fill(DARK);
      doc.rect(0, HDR, PW, 2).fill(TEAL);

      // Logo oficial (versión para fondo oscuro: N turquesa, laterales gris claro, texto blanco).
      // Si el archivo no está, cae a los logos de client/public y, al final, al texto «INNOVAR».
      const logoPath = findLogo();
      const LOGO_W = 132;   // ancho en puntos; el alto sale de la proporción (244 × 86)
      let logoOk = false;
      if (logoPath) {
        try { doc.image(logoPath, ML, 8, { width: LOGO_W }); logoOk = true; }
        catch { /* sin logo */ }
      }
      const LX = ML;
      if (!logoOk) {
        doc.fontSize(16).fillColor(TEAL).font("Helvetica-Bold").text("INNOVAR", LX, 14);
        doc.fontSize(7).fillColor(WHITE).font("Helvetica").text("COCINAS DE DISEÑO", LX, 33);
      }
      doc.fontSize(6.5).fillColor("#78909C").font("Helvetica")
         .text("Km 9 vía Cerritos · Pereira, Risaralda · NIT: 10021456-1", LX, logoOk ? 60 : 45, { width: 300, lineBreak: false })
         .text("313 680 2025 · cocinasintegralespereira.co", LX, logoOk ? 70 : 55, { width: 300, lineBreak: false });

      // Bloque cotización — derecha del header
      const BW = 190, BX = PW - MR - BW;
      doc.rect(BX, 10, BW, HDR - 18).fill("#162030");
      doc.rect(BX, 10, BW, 18).fill(TEAL);
      doc.fontSize(8).fillColor(WHITE).font("Helvetica-Bold").text("COTIZACIÓN", BX + 8, 15);
      doc.fontSize(7).fillColor(TEAL).font("Helvetica-Bold")
         .text(data.quotationNumber, BX + 8, 33, { width: BW - 16 });
      if (data.versionNumber && data.versionNumber > 1) {
        doc.fontSize(6.5).fillColor("#90CAF9").font("Helvetica")
           .text(`Versión v${data.versionNumber}`, BX + 8, 44, { width: BW - 16 });
      }
      doc.fontSize(6.5).fillColor("#B0BEC5").font("Helvetica")
         .text(`Fecha:         ${data.date}`, BX + 8, 54, { width: BW - 16 })
         .text(`Válida hasta: ${data.validUntil}`, BX + 8, 64, { width: BW - 16 });

      // ══════════════════════════════════════════════════════════════════════
      // CUERPO — empieza en Y = 96
      // ══════════════════════════════════════════════════════════════════════
      let Y = HDR + 12;

      // ── CLIENTE + PROYECTO ─────────────────────────────────────────────────
      const HF = (CW - 8) / 2; // ~262px cada columna
      const RX = ML + HF + 8;

      // Cabeceras de sección
      doc.rect(ML, Y, HF, 18).fill(TEAL);
      doc.fontSize(8.5).fillColor(WHITE).font("Helvetica-Bold").text("CLIENTE", ML + 8, Y + 5);
      doc.rect(RX, Y, HF, 18).fill(DGRAY);
      doc.fontSize(8.5).fillColor(WHITE).font("Helvetica-Bold").text("PROYECTO", RX + 8, Y + 5);
      Y += 18;

      // Calcular alturas de caja
      const clientLines: string[] = [];
      if (data.clientPhone)   clientLines.push(`Tel: ${data.clientPhone}`);
      if (data.clientAddress) clientLines.push(`Dir: ${data.clientAddress}`);
      if (data.clientEmail)   clientLines.push(data.clientEmail);
      const clientBoxH = 14 + clientLines.length * 13 + 8;
      const projBoxH   = 78;
      const boxH       = Math.max(clientBoxH, projBoxH);

      // Caja cliente
      doc.rect(ML, Y, HF, boxH).fill(WHITE).stroke(BORDER);
      doc.rect(ML, Y, 3, boxH).fill(TEAL);
      doc.fontSize(10).fillColor(DGRAY).font("Helvetica-Bold")
         .text(data.clientName, ML + 10, Y + 7, { width: HF - 18 });
      let cy = Y + 22;
      for (const l of clientLines) {
        doc.fontSize(8).fillColor(MGRAY).font("Helvetica")
           .text(l, ML + 10, cy, { width: HF - 18 });
        cy += 13;
      }

      // Caja proyecto
      doc.rect(RX, Y, HF, boxH).fill(WHITE).stroke(BORDER);
      doc.rect(RX, Y, 3, boxH).fill(DGRAY);
      doc.fontSize(7.5).fillColor(MGRAY).font("Helvetica")
         .text("ASESOR",          RX + 10, Y + 6)
         .text("TIPO DE TRABAJO", RX + 10, Y + 32)
         .text("FORMA DE PAGO",   RX + 10, Y + 58);
      doc.fontSize(9).fillColor(DGRAY).font("Helvetica-Bold")
         .text(`${data.vendorName} · 313 680 2025`,  RX + 10, Y + 16, { width: HF - 18 })
         .text(({ cocina: "Cocina integral", closet: "Closet", puerta: "Puertas", "baño": "Mueble de baño", centro_tv: "Centro de TV", mueble_cocina: "Piezas de cocina", mesones: "Mesón", herrajes: "Herrajes", acabados_especiales: "Acabados especiales", otro: "Otro" } as Record<string, string>)[String(data.productType)] || String(data.productType || "").replace(/^./, (c: string) => c.toUpperCase()), RX + 10, Y + 42, { width: HF - 18 });
      doc.fontSize(8.5).fillColor(TDARK).font("Helvetica-Bold")
         .text("60% inicial · 40% al finalizar obra", RX + 10, Y + 68, { width: HF - 18 });

      Y += boxH + 10;

      // ── TABLA DE ÍTEMS ─────────────────────────────────────────────────────
      // Función para dibujar cabecera de tabla
      const drawTableHeader = (ty: number) => {
        doc.rect(ML, ty, CW, 20).fill(TEAL);
        doc.fontSize(8.5).fillColor(WHITE).font("Helvetica-Bold")
           .text("#",           ML + 6,   ty + 6, { width: 20 })
           .text("DESCRIPCIÓN", ML + 30,  ty + 6, { width: 336 })
           .text("CANT.",       ML + 374, ty + 6, { width: 44, align: "center" })
           .text("VALOR TOTAL", ML + 424, ty + 6, { width: 96, align: "right" });
      };

      drawTableHeader(Y);
      Y += 20;

      let alt = false;
      const BOTTOM = PH - 58;
      const isHeadingLine = (l: string) => {
        const t = l.trim();
        return t.length > 3 && t.length < 60 && t === t.toUpperCase() && /[A-ZÁÉÍÓÚÑ]/.test(t) && !/^[•\-]/.test(t);
      };
      for (const item of data.items) {
        // Cada línea de la descripción se mide y se dibuja por separado; la fila
        // se parte entre páginas si es muy larga (sin páginas en blanco).
        const lines = String(item.description || "").split("\n");
        const meas = lines.map((l) => {
          const head = isHeadingLine(l);
          doc.fontSize(FSB(8.5)).font(head ? "Helvetica-Bold" : "Helvetica");
          const h = l.trim() === "" ? 4 : doc.heightOfString(l, { width: 336, lineGap: 1.5 }) + (head ? 3 : 0);
          return { l, head, h: h + (head ? 0 : 0.5) };
        });
        const total = meas.reduce((a, m) => a + m.h, 0) + 12;
        // Si queda poco espacio en la página actual, la fila pasa entera; si no, se parte
        if (total <= BOTTOM - 38 && Y + Math.max(total, 26) > BOTTOM && BOTTOM - Y < 170) {
          doc.addPage(); doc.rect(0, 0, PW, 5).fill(TEAL); Y = 18; drawTableHeader(Y); Y += 20; alt = false;
        }
        let i = 0, first = true;
        while (i < meas.length) {
          if (Y + meas[i].h + 8 > BOTTOM) {
            doc.addPage(); doc.rect(0, 0, PW, 5).fill(TEAL); Y = 18; drawTableHeader(Y); Y += 20; alt = false;
          }
          // Agrupar líneas que caben en esta página
          let j = i, segH = 6;
          while (j < meas.length && Y + segH + meas[j].h + 6 <= BOTTOM) { segH += meas[j].h; j++; }
          if (j === i) { segH += meas[j].h; j++; }
          segH += 6;
          if (first) segH = Math.max(segH, 26);
          doc.rect(ML, Y, CW, segH).fill(alt ? LGRAY : WHITE).stroke(BORDER);
          let ly = Y + 6;
          for (let k = i; k < j; k++) {
            const m = meas[k];
            if (m.l.trim() === "") { ly += m.h; continue; }
            doc.fontSize(FSB(8.5)).fillColor(m.head ? TEAL : DGRAY).font(m.head ? "Helvetica-Bold" : "Helvetica")
               .text(m.l, ML + 30, m.head ? ly + 2 : ly, { width: 336, lineGap: 1.5 });
            ly += m.h;
          }
          if (first) {
            doc.fontSize(9).fillColor(TEAL).font("Helvetica-Bold")
               .text(String(item.itemNumber), ML + 6, Y + 7, { width: 20, align: "center" });
            doc.fontSize(8.5).fillColor(MGRAY).font("Helvetica")
               .text(item.quantity, ML + 374, Y + 7, { width: 44, align: "center" });
            doc.fontSize(9).fillColor(DGRAY).font("Helvetica-Bold")
               .text(fmt(item.totalPrice), ML + 424, Y + 7, { width: 96, align: "right" });
            first = false;
          }
          Y += segH;
          i = j;
        }
        alt = !alt;
      }

      Y += 8;

      // ── DETALLE DE VALORES (opcional, por ítem): cuánto cuesta cada parte, para que el total se entienda ─────────
      for (const it of data.items) {
        const filas: Array<{ label: string; amount: number }> = (it as any).desglose || [];
        if (!filas.length) continue;
        const rowH = 15 + D;
        const H = filas.length * rowH + 8;
        if (Y + 18 + H + 28 > PH - 48) { doc.addPage(); doc.rect(0, 0, PW, 4).fill(TEAL); Y = 28; }
        doc.rect(ML, Y, CW, 18).fill(DGRAY);
        doc.fontSize(8.5).fillColor(WHITE).font("Helvetica-Bold").text(`DETALLE DE VALORES${data.items.length > 1 ? ` · ÍTEM ${it.itemNumber}` : ""}`, ML + 8, Y + 5);
        Y += 18;
        doc.rect(ML, Y, CW, H).fill(WHITE).stroke(BORDER);
        let ry = Y + 6;
        for (const f of filas) {
          doc.fontSize(FSB(8.5)).fillColor(MGRAY).font("Helvetica").text(f.label, ML + 10, ry, { width: CW - 150, lineBreak: false });
          doc.fontSize(FSB(8.5)).fillColor(DGRAY).font("Helvetica-Bold").text(fmt(String(Math.round(f.amount))), ML + CW - 130, ry, { width: 120, align: "right", lineBreak: false });
          ry += rowH;
        }
        Y += H + 10;
      }

      // ── TOTALES ────────────────────────────────────────────────────────────
      if (Y + 140 > PH - 48) { doc.addPage(); Y = 28; }

      const TW = 220, TX = PW - MR - TW;

      doc.rect(TX, Y, TW, 22).fill(WHITE).stroke(BORDER);
      doc.fontSize(9).fillColor(MGRAY).font("Helvetica").text("Subtotal:", TX + 10, Y + 7);
      doc.fontSize(9).fillColor(DGRAY).font("Helvetica-Bold")
         .text(fmt(data.subtotal), TX + 10, Y + 7, { width: TW - 20, align: "right" });
      Y += 22;

      const dp = parseFloat(data.discountPercent || "0");
      const da = parseFloat(data.discountAmount  || "0");
      if (dp > 0 && da > 0) {
        doc.rect(TX, Y, TW, 22).fill(WHITE).stroke(BORDER);
        doc.fontSize(9).fillColor(RED).font("Helvetica").text(`Descuento (${dp}%):`, TX + 10, Y + 7);
        doc.fontSize(9).fillColor(RED).font("Helvetica-Bold")
           .text(`-${fmt(da)}`, TX + 10, Y + 7, { width: TW - 20, align: "right" });
        Y += 22;
      }

      // IVA row (si se aplica)
      const iva = data.includeIva ? parseFloat(data.ivaAmount || "0") : 0;
      if (data.includeIva && iva > 0) {
        doc.rect(TX, Y, TW, 22).fill(WHITE).stroke(BORDER);
        doc.fontSize(9).fillColor(MGRAY).font("Helvetica").text("IVA (19%):", TX + 10, Y + 7);
        doc.fontSize(9).fillColor(DGRAY).font("Helvetica-Bold")
           .text(`+${fmt(iva)}`, TX + 10, Y + 7, { width: TW - 20, align: "right" });
        Y += 22;
      }

      doc.rect(TX, Y, TW, 34).fill(TEAL);
      doc.fontSize(10).fillColor(WHITE).font("Helvetica-Bold").text("TOTAL:", TX + 10, Y + 10);
      doc.fontSize(14).fillColor(WHITE).font("Helvetica-Bold")
         .text(fmt(data.total), TX + 10, Y + 10, { width: TW - 20, align: "right" });
      Y += 34;

      // Anticipo y saldo en pesos (el anticipo real se registra al aprobar la cotización; aquí solo se le muestra al cliente el valor)
      const ap = Number(data.anticipoPercent) || 0;
      const totalNum = parseFloat(data.total || "0");
      if (ap > 0 && ap < 100 && totalNum > 0) {
        const anticipo = Math.round(totalNum * ap / 100);
        const saldo = Math.round(totalNum) - anticipo;
        doc.rect(TX, Y, TW, 20).fill(WHITE).stroke(BORDER);
        doc.fontSize(8.5).fillColor(MGRAY).font("Helvetica").text(`Anticipo ${ap}% (al aprobar):`, TX + 10, Y + 6);
        doc.fontSize(8.5).fillColor(DGRAY).font("Helvetica-Bold").text(fmt(String(anticipo)), TX + 10, Y + 6, { width: TW - 20, align: "right" });
        Y += 20;
        doc.rect(TX, Y, TW, 20).fill(WHITE).stroke(BORDER);
        doc.fontSize(8.5).fillColor(MGRAY).font("Helvetica").text(`Saldo ${100 - ap}% (a la entrega):`, TX + 10, Y + 6);
        doc.fontSize(8.5).fillColor(DGRAY).font("Helvetica-Bold").text(fmt(String(saldo)), TX + 10, Y + 6, { width: TW - 20, align: "right" });
        Y += 20;
      }
      // Aclaración del IVA (siempre se dice si el valor lo incluye o no)
      // Con IVA activado ya sale la fila «IVA (19%)» en los totales; sin IVA se aclara que el valor no lo incluye
      if (!data.includeIva) {
        doc.fontSize(7.5).fillColor(MGRAY).font("Helvetica")
           .text("Valor sin IVA incluido.", TX, Y + 4, { width: TW, align: "right" });
        Y += 22;
      } else {
        Y += 6;
      }

      // Bloque de texto con encabezado (se pasa de página solo si no cabe)
      const bloqueTexto = (titulo: string, lineas: string[], opts: { fondo?: string; size?: number; juntoCon?: number } = {}) => {
        const size = opts.size ?? FSB(8.5);
        const hLineas = lineas.map((l) => doc.fontSize(size).font("Helvetica").heightOfString(l, { width: CW - 20, lineGap: 1.5 }) + 4);
        const H = hLineas.reduce((a, b) => a + b, 0) + 12;
        if (Y + 18 + H + (opts.juntoCon || 0) + 10 > PH - 48) { doc.addPage(); doc.rect(0, 0, PW, 4).fill(TEAL); Y = 28; }   // juntoCon: espacio que debe caber debajo (las firmas no quedan solas en otra hoja)
        doc.rect(ML, Y, CW, 18).fill(DGRAY);
        doc.fontSize(8.5).fillColor(WHITE).font("Helvetica-Bold").text(titulo, ML + 8, Y + 5);
        Y += 18;
        doc.rect(ML, Y, CW, H).fill(opts.fondo || WHITE).stroke(BORDER);
        let by = Y + 7;
        lineas.forEach((l, i) => {
          doc.fontSize(size).fillColor(MGRAY).font("Helvetica").text(l, ML + 10, by, { width: CW - 20, lineGap: 1.5 });
          by += hLineas[i];
        });
        Y += H + 12;
      };

      // ── ¿QUÉ SIGUE? (primero se vende, luego se advierte) ──────────────────────────
      bloqueTexto("¿QUÉ SIGUE DESPUÉS DE ESTA COTIZACIÓN?", [
        "1.  Revisas la cotización desde el enlace que te enviamos y la apruebas (o nos cuentas qué quieres ajustar).",
        "2.  Pagas el anticipo del 60 %. La aprobación de la cotización y el anticipo se requieren para dar inicio al proyecto.",
        "3.  Hacemos la medición final en tu espacio.",
        "4.  Desarrollamos contigo el diseño, el modelado 3D y el render, con los colores y detalles que definas, hasta que lo apruebes.",
        "5.  Construimos en nuestra fábrica e instalamos en tu casa o negocio.",
        "6.  Entregamos el trabajo terminado y se paga el 40 % restante.",
      ], { fondo: LGRAY, size: FSB(8) });

      // ── OBSERVACIONES ──────────────────────────────────────────────────────
      if (data.generalNotes && data.generalNotes.trim()) {
        if (Y + 48 > PH - 48) { doc.addPage(); Y = 28; }
        doc.rect(ML, Y, CW, 18).fill(DGRAY);
        doc.fontSize(8.5).fillColor(WHITE).font("Helvetica-Bold")
           .text("OBSERVACIONES", ML + 8, Y + 5);
        Y += 18;
        // La garantía se dice una sola vez, en «Términos y condiciones»: se quita de las observaciones aunque venga en el texto guardado
        const nLines = data.generalNotes.split("\n").filter((l: string) => l.trim() && !/^\s*[•\-*]?\s*garant[ií]a/i.test(l))
          .map((l: string) => l.replace(/Incluye fabricación e instalación/i, "Incluye fabricación, transporte e instalación"));
        // FIX: renderizar línea a línea con control explícito de páginas.
        // La versión anterior calculaba noteH y dibujaba un solo rect, pero si las notas
        // superaban la página, PDFKit auto-paginaba y ny quedaba desincronizado,
        // generando páginas en blanco y líneas duplicadas.
        doc.fontSize(FSB(8.5)).font("Helvetica");   // las alturas se miden con la misma letra con la que se dibuja
        let obsStartY = Y;
        let obsPageStart = doc.page;
        // Calcular si todo cabe en la página actual
        const noteHEst = nLines.reduce((a: number, l: string) =>
          a + doc.heightOfString(l, { width: CW - 16, lineGap: 1.5 }) + 5, 8);
        if (Y + noteHEst <= PH - 48) {
          // Cabe todo en esta página: dibujar rect único como antes
          doc.rect(ML, Y, CW, noteHEst).fill(LGRAY).stroke(BORDER);
        }
        let ny = Y + 5;
        for (const l of nLines) {
          const lineH = doc.heightOfString(l, { width: CW - 16, lineGap: 1.5 });
          // Si esta línea no cabe en la página actual, abrir nueva página
          if (ny + lineH + 6 > PH - 48) {
            doc.addPage();
            doc.rect(0, 0, PW, 4).fill(TEAL);
            ny = 28;
            // Dibujar fondo para el resto de notas en la nueva página
            const remH = nLines.slice(nLines.indexOf(l)).reduce((a: number, ln: string) =>
              a + doc.heightOfString(ln, { width: CW - 16, lineGap: 1.5 }) + 5, 8);
            const remFit = Math.min(remH, PH - 48 - ny);
            if (remFit > 0) doc.rect(ML, ny, CW, remFit).fill(LGRAY).stroke(BORDER);
          }
          const pageBefore = doc.page;
          doc.fontSize(FSB(8.5)).fillColor(MGRAY).font("Helvetica")
             .text(l, ML + 8, ny, { width: CW - 16, lineGap: 1.5 });
          // FIX Bug 1 (obs): sincronizar ny con posición real de PDFKit
          if (doc.page !== pageBefore) {
            ny = doc.y + 5;
          } else {
            ny += lineH + 5;
          }
        }
        Y = ny + 8;
      }

      // ── TÉRMINOS Y CONDICIONES ─────────────────────────────────────────────
      const terms = [
        "Tiempo de entrega: 25 días hábiles a partir de la aprobación del render final.",
        "NO incluye obra civil, plomería, instalación de gas ni trabajos de albañilería.",
        "Validez de la cotización: 15 días calendario desde la fecha de emisión. Por la actualización de precios de enero, ninguna cotización tiene validez en la segunda quincena de diciembre: las emitidas hasta el 15 de diciembre vencen, como máximo, ese día.",
        "Garantía: 6 meses sobre la madera, la estructura y los herrajes. Los materiales cuentan además con la garantía del fabricante.",
        "Los diseños y renders son propiedad exclusiva de Innovar Cocinas de Diseño.",
      ];
      // Cada condición se mide con su alto real (las largas ocupan 2 líneas): así no se montan unas sobre otras
      const hTerm = terms.map((t) => doc.fontSize(FSB(8)).font("Helvetica").heightOfString(`• ${t}`, { width: CW - 16 }) + 6);
      const tH = hTerm.reduce((a, b) => a + b, 0) + 10;
      if (Y + 18 + tH + 10 > PH - 48) { doc.addPage(); Y = 28; }
      doc.rect(ML, Y, CW, 18).fill(DGRAY);
      doc.fontSize(8.5).fillColor(WHITE).font("Helvetica-Bold")
         .text("TÉRMINOS Y CONDICIONES", ML + 8, Y + 5);
      Y += 18;
      doc.rect(ML, Y, CW, tH).fill(WHITE).stroke(BORDER);
      let ty = Y + 8;
      terms.forEach((t, i) => {
        doc.fontSize(FSB(8)).fillColor(MGRAY).font("Helvetica")
           .text(`• ${t}`, ML + 8, ty, { width: CW - 16 });
        ty += hTerm[i];
      });
      Y += tH + 16;

      // ── ACEPTACIÓN, PAGOS Y VALOR LEGAL ──────────────────────────────────────────
      bloqueTexto("ACEPTACIÓN, PAGOS Y VALOR DE ESTE DOCUMENTO", [
        "• Al ser aprobada, esta cotización se convierte en el contrato oficial de la obra y en la factura del proyecto, porque contiene los precios de todo el trabajo.",
        "• La aprobación de la cotización y el pago del anticipo del 60 % se requieren para dar inicio al proyecto. Sin ambas no es posible avanzar.",
        "• El 40 % restante se paga el día de la entrega del trabajo terminado. El no pago de este saldo puede dar inicio a cobro jurídico por parte de Innovar Cocinas de Diseño.",
        "• Los diseños y distribuciones que se muestran con esta cotización son orientativos; el diseño definitivo se desarrolla y se aprueba después de la aprobación de la cotización.",
      ], { fondo: WHITE, size: FSB(8), juntoCon: 80 });

      // ── FIRMAS ─────────────────────────────────────────────────────────────
      if (Y + 108 > PH - 38) { doc.addPage(); doc.rect(0, 0, PW, 4).fill(TEAL); Y = 36; }
      Y += 26;   // espacio para la firma impresa de Innovar sobre su línea
      try {
        const firma = leerFirmaInnovar();
        if (firma) doc.image(firma, PW - MR - 190 + 55, Y + 29 - 52, { fit: [80, 52], align: "center", valign: "bottom" });
      } catch (e) { console.error("[pdf] firma de Innovar:", e); }
      doc.moveTo(ML,            Y + 28).lineTo(ML + 190,        Y + 28).strokeColor("#9CA3AF").lineWidth(0.8).stroke();
      doc.moveTo(PW - MR - 190, Y + 28).lineTo(PW - MR,         Y + 28).strokeColor("#9CA3AF").lineWidth(0.8).stroke();
      doc.fontSize(8.5).fillColor(DGRAY).font("Helvetica-Bold")
         .text("Firma del Cliente",        ML,            Y + 33)
         .text("INNOVAR Cocinas de Diseño", PW - MR - 190, Y + 33, { width: 190, align: "right" });
      doc.fontSize(8).fillColor(MGRAY).font("Helvetica")
         .text(data.clientName, ML, Y + 46)
         .text("NIT: 10021456-1 · @cocinasintegralesenpereira", PW - MR - 190, Y + 46, { width: 190, align: "right" });
      // Línea de fecha bajo firma del cliente
      doc.moveTo(ML, Y + 62).lineTo(ML + 130, Y + 62).strokeColor("#9CA3AF").lineWidth(0.8).stroke();
      doc.fontSize(7.5).fillColor(MGRAY).font("Helvetica").text("Fecha", ML, Y + 65);

      // ── ESQUEMA DE LA COCINA (última página, solo si la cotización tiene plano de módulos) ──
      try {
        if (data.schemes && data.schemes.length > 0) {
          drawSchemePages(doc, data.schemes, { PW, PH, ML, CW }, () => { doc.addPage(); doc.rect(0, 0, PW, 5).fill(TEAL); return 22; });
        }
      } catch (e) { console.error("[pdf] esquema de la cocina:", e); }

      // ── DISTRIBUCIÓN DEL CLOSET (solo si algún closet tiene distribución por módulos) ──
      try {
        if (data.closetSchemes && data.closetSchemes.length > 0) {
          drawClosetPages(doc, data.closetSchemes, { PW, PH, ML, CW }, () => { doc.addPage(); doc.rect(0, 0, PW, 5).fill(TEAL); return 22; });
        }
      } catch (e) { console.error("[pdf] distribución del closet:", e); }

      // ── FOOTER en todas las páginas ────────────────────────────────────────
      const { start, count } = doc.bufferedPageRange();
      for (let p = 0; p < count; p++) {
        doc.switchToPage(start + p);
        const FY = doc.page.height - 28;
        const PW2 = doc.page.width;
        doc.rect(0, FY, PW2, 28).fill(DARK);
        doc.rect(0, FY, PW2, 2).fill(TEAL);
        doc.fontSize(7).fillColor(TEAL).font("Helvetica-Bold")
           .text("Innovar Cocinas de Diseño", ML, FY + 7);
        doc.fontSize(6.5).fillColor("#90A4AE").font("Helvetica")
           .text("cocinasintegralespereira.co  ·  313 680 2025  ·  Km 9 vía Cerritos, Pereira, Colombia", ML, FY + 17);
        doc.fontSize(7).fillColor(TEAL).font("Helvetica-Bold")
           .text("Gracias por confiar en nosotros", ML, FY + 7, { width: CW, align: "right" });
      }

      const paginas = doc.bufferedPageRange().count;
      doc.end();
      stream.on("finish", () => resolve(paginas));
      stream.on("error", reject);
    } catch (e: any) { reject(e); }
  });
}

/**
 * Genera el PDF con la letra lo más grande posible SIN agregar hojas: primero con la letra normal (referencia de hojas) y luego
 * prueba +2, +1,5, +1 y +0,5 puntos; se queda con el primero que no necesita más hojas que la referencia.
 */
export async function generateQuotationPDF(data: QuotationData, outputPath: string): Promise<void> {
  const base = await renderQuotationPDF(data, outputPath, 0);
  // Las hojas nunca bajan al agrandar la letra: se busca el aumento más grande que no agrega hojas con una búsqueda binaria
  // (antes se probaban hasta 4 tamaños uno por uno; ahora bastan 2 o 3 pasadas de dibujo).
  const pasos = [0.5, 1, 1.5, 2];
  let lo = -1, hi = pasos.length;   // lo = último que cabe, hi = primero que no
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    const tmp = `${outputPath}.d${pasos[mid]}.tmp`;
    try {
      const n = await renderQuotationPDF(data, tmp, pasos[mid]);
      if (n <= base) { lo = mid; try { renameSync(tmp, outputPath); } catch (e) { console.error("[pdf] renombrar:", e); } continue; }
    } catch (e) { console.error("[pdf] prueba de letra +" + pasos[mid] + ":", e); }
    hi = mid;
    try { if (existsSync(tmp)) unlinkSync(tmp); } catch { /* temporal */ }
  }
}
