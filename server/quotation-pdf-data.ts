// Fuente ÚNICA de los datos del PDF de una cotización.
// TODOS los caminos que muestran/descargan/envían el PDF (CRM, vista previa, correo,
// WhatsApp, portal del cliente, enlace público, versiones) deben usar esta función
// para que el PDF sea siempre idéntico.
import * as db from "./db";
import { buildKitchenQuoteDescription, appendHouseStandards, specialFinishesLines } from "./kitchen-description";
import { buildTVQuoteDescription } from "./tv-description";
import { coloresDelPlan, buildScheme } from "@shared/kitchenPlanScheme";
import { esquemaCloset } from "@shared/closetModulePlan";
import { lineasSubMeson, textoLavaplatos } from "@shared/mesonPrecios";
import { lineasCloset } from "@shared/closetTexto";
import { lineasFrentePieza, lineaPintadoPieza } from "@shared/piezasTexto";

const r2 = (n: number) => (Math.round((Number(n) || 0) * 100 + 1e-9) / 100).toFixed(2); // 0.245 -> 0.25
// Si el ítem lleva transporte e imprevistos (casilla del ítem), se dice en el texto con su valor.
/** Nombre del concepto del desglose, en palabras claras para el cliente */
export function etiquetaDesglose(label: string): string {
  if (/^Muebles inferiores y superiores/i.test(label)) return "Muebles en madera (inferiores y superiores)";
  if (/^M[oó]dulos especiales/i.test(label)) return "Módulos de piso a techo (nevecón, nevera, alacena o torre)";
  if (/^Mes[oó]n principal/i.test(label)) return "Mesón en piedra";
  if (/^Isla/i.test(label)) return "Isla (muebles y mesón)";
  if (/^Barra/i.test(label)) return "Barra";
  if (/^Luz LED/i.test(label)) return "Luz LED";
  if (/^Pintado/i.test(label)) return "Pintado alto brillo";
  if (/^Acabados/i.test(label)) return "Acabados especiales";
  if (/^Desmonte/i.test(label)) return "Desmonte de la cocina existente";
  if (/^Transporte/i.test(label)) return "Transporte e imprevistos";
  return label;
}

export function appendTransporte(description: string, _item: any): string {
  // El transporte NO se menciona como cobro aparte: su valor ya va dentro del precio (en la madera) y los textos dicen que el trabajo incluye fabricación, transporte e instalación.
  return description;
}

export async function buildQuotationPdfData(quotation: any, client: any, items: any[]) {
  // Preparar datos para el PDF
  // Ordenar items por itemNumber
  const sortedItems = [...items].sort((a, b) => (a.itemNumber || 0) - (b.itemNumber || 0));

  // Capturas del plano en 3D (distribución de la cocina) de cada cocina: se descargan aquí para dibujarlas en la última hoja del PDF
  const imagenes3dDe = new Map<any, Buffer[]>();
  for (const it of sortedItems) {
    try {
      const esCocina = it.itemType === 'cocina' && it.kitchenConfig, esCloset = it.itemType === 'closet' && it.closetConfig;
      if (!esCocina && !esCloset) continue;
      let cfg: any = esCocina ? it.kitchenConfig : it.closetConfig;
      if (typeof cfg === 'string') cfg = JSON.parse(cfg);
      const urls: string[] = Array.isArray(cfg?.plano3d?.urls) ? cfg.plano3d.urls.slice(0, 3) : [];
      const bufs: Buffer[] = [];
      for (const u of urls) {
        try {
          if (u.startsWith('/local-uploads/')) {   // desarrollo local: el archivo está en la carpeta .local-uploads
            const fs = await import('fs/promises');
            bufs.push(await fs.readFile('.' + u.replace('/local-uploads/', '/.local-uploads/')));
            continue;
          }
          const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 10000);
          const r = await fetch(u, { signal: ctl.signal }); clearTimeout(timer);
          if (r.ok) bufs.push(Buffer.from(await r.arrayBuffer()));
        } catch (e) { console.error('[pdf] no se pudo bajar la imagen 3D:', e); }
      }
      if (bufs.length) imagenes3dDe.set(it, bufs);
    } catch (e) { console.error('[pdf] imágenes 3D:', e); }
  }

  const pdfData = {
    quotationNumber: quotation.quotationNumber,
    date: new Date().toLocaleDateString('es-CO', { timeZone: 'America/Bogota' }),
    clientName: client?.name || 'Cliente',
    clientPhone: client?.whatsappPhone || undefined,
    clientAddress: client?.address || undefined,
    vendorName: quotation.vendorName,
    productType: quotation.productType,
    validUntil: quotation.validUntil ? new Date(quotation.validUntil).toLocaleDateString('es-CO', { timeZone: 'America/Bogota' }) : '',
    items: sortedItems.map(item => {
      let description = item.description;
      
      // Parsear hardwareSelections si es string JSON
      const hardwareSelections = item.hardwareSelections && typeof item.hardwareSelections === 'string'
        ? JSON.parse(item.hardwareSelections)
        : item.hardwareSelections;
      
      // Parsear closetConfig si es string JSON (manejar doble serialización)
      let closetConfig = item.closetConfig;
      if (closetConfig && typeof closetConfig === 'string') {
        try {
          closetConfig = JSON.parse(closetConfig);
          // Si el resultado es un string, hacer otro parse
          if (typeof closetConfig === 'string') {
            closetConfig = JSON.parse(closetConfig);
          }
        } catch (e) {
          closetConfig = null;
        }
      }
      
      // Parsear doorConfig si es string JSON
      const doorConfig = item.doorConfig && typeof item.doorConfig === 'string'
        ? JSON.parse(item.doorConfig)
        : item.doorConfig;
      
      // Parsear tvCenterConfig si es string JSON
      const tvCenterConfig = item.tvCenterConfig && typeof item.tvCenterConfig === 'string'
        ? JSON.parse(item.tvCenterConfig)
        : item.tvCenterConfig;
      
      // Si es closet y tiene closetConfig, generar descripción detallada
      if (item.itemType === 'closet' && closetConfig) {
        description = lineasCloset(closetConfig).join('\n');
      }
      // Si es herrajes y tiene hardwareSelections, generar descripción detallada
      else if (item.itemType === 'herrajes' && hardwareSelections && Array.isArray(hardwareSelections) && hardwareSelections.length > 0) {
        const lines: string[] = [];
        lines.push('HERRAJES SELECCIONADOS');
        lines.push('');
        
        hardwareSelections.forEach((hw: any) => {
          const price = parseFloat(hw.price || '0');
          const subtotal = hw.subtotal || (price * hw.quantity);
          lines.push(`• ${hw.name}`);
          lines.push(`  Cantidad: ${hw.quantity} | Precio unitario: ${new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', minimumFractionDigits: 0 }).format(price)} | Subtotal: ${new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', minimumFractionDigits: 0 }).format(subtotal)}`);
        });
        
        description = lines.join('\n');
      }
      // Si es puerta y tiene doorConfig, generar descripción detallada
      else if (item.itemType === 'puerta' && doorConfig) {
        const lines: string[] = [];
        const typeLabels: Record<string, string> = {
          'batiente': 'Puerta Batiente',
          'corrediza': 'Puerta Corrediza'
        };
        const colorLabels: Record<string, string> = {
          'aluminio': 'Color Aluminio',
          'negro': 'Color Negro'
        };
        
        // Verificar si es estructura nueva (lista de puertas) o antigua (puerta única)
        if (doorConfig.doors && Array.isArray(doorConfig.doors)) {
          // Nueva estructura: lista de puertas
          const totalDoors = doorConfig.doors.reduce((sum: number, d: any) => sum + (d.quantity || 1), 0);
          lines.push('PUERTAS - MADERA MACIZA TIPO RH');
          lines.push(`Total: ${totalDoors} ${totalDoors === 1 ? 'puerta' : 'puertas'}`);
          lines.push('');
          
          doorConfig.doors.forEach((door: any, idx: number) => {
            const qty = door.quantity || 1;
            const lineTotal = door.lineTotal || (door.pricePerUnit * qty);
            lines.push(`Puerta ${idx + 1}: ${typeLabels[door.type] || door.type}`);
            lines.push(`  • Medidas: ${door.width}cm × ${door.height}m`);
            lines.push(`  • Cantidad: ${qty} ${qty === 1 ? 'unidad' : 'unidades'}`);
            lines.push(`  • Accesorios: ${colorLabels[door.hardwareColor] || door.hardwareColor}`);
            lines.push(`  • Dintel: ${door.hasLintel ? 'Sí' : 'No'}`);
            if (door.location) {
              lines.push(`  • Ubicación: ${door.location}`);
            }
            if (door.notes) {
              lines.push(`  • Notas: ${door.notes}`);
            }
            if (door.height > 2.40) {
              lines.push(`  • Precio base: ${new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', minimumFractionDigits: 0 }).format(door.pricePerUnit)}`);
              lines.push(`  • Plus empate extra (altura >2.40m): ${new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', minimumFractionDigits: 0 }).format(350000)} / unidad`);
              lines.push(`  • Precio total c/plus: ${new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', minimumFractionDigits: 0 }).format(door.pricePerUnit + 350000)}`);
            } else {
              lines.push(`  • Precio unitario: ${new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', minimumFractionDigits: 0 }).format(door.pricePerUnit)}`);
            }
            if (qty > 1) {
              lines.push(`  • Subtotal: ${new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', minimumFractionDigits: 0 }).format(lineTotal)}`);
            }
            if (idx < doorConfig.doors.length - 1) lines.push('');
          });
          
          lines.push('');
          lines.push('Puertas macizas de 36 mm de espesor, enchapada a 4 lados con marco y material RH. con chapa gama alta, tope de puerta y totalmente instalada.');
          
          // Transporte e imprevistos
          if (doorConfig.includeTransport && doorConfig.transportCost) {
            lines.push('');
            lines.push(`Entrega e instalación en obra: ${new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', minimumFractionDigits: 0 }).format(doorConfig.transportCost)}`);
          }
        } else {
          // Estructura antigua: puerta única (compatibilidad)
          lines.push(`${typeLabels[doorConfig.type] || doorConfig.type.toUpperCase()} - MADERA MACIZA TIPO RH`);
          lines.push(`Cantidad: ${doorConfig.quantity || 1} ${(doorConfig.quantity || 1) === 1 ? 'unidad' : 'unidades'}`);
          lines.push(`Ancho: ${doorConfig.width}cm (Rango: ${doorConfig.widthRange}cm)`);
          lines.push(`Altura: ${doorConfig.height}m (máx 2.40m)`);
          lines.push(`Precio por unidad: ${new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', minimumFractionDigits: 0 }).format(doorConfig.pricePerUnit)}`);
          lines.push('');
          lines.push('Incluye:');
          lines.push('• Marco RH');
          lines.push('• Chapa gama alta');
          lines.push('• Bisagras omega');
          lines.push('• Tope de puerta');
          lines.push(`• Accesorios: ${colorLabels[doorConfig.hardwareColor] || doorConfig.hardwareColor}`);
          lines.push('• Instalación completa');
          
          if (doorConfig.type === 'corrediza') {
            lines.push('• Sistema de riel incluido');
          }
        }
        
        // Agregar notas si existen
        if (doorConfig.notes && doorConfig.notes.trim()) {
          lines.push('');
          lines.push('Notas adicionales:');
          lines.push(doorConfig.notes);
        }
        
        description = lines.join('\n');
      }
      // Si es baño y tiene bathroomConfig, generar descripción detallada
      else if (item.itemType === 'baño' && item.bathroomConfig) {
        const bc = item.bathroomConfig;
        const fmtCOP = (n: number) => new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', minimumFractionDigits: 0 }).format(n);
        const typeLabel = bc.furnitureType === 'flotante' ? 'Mueble de Baño Flotante' : 'Mueble de Baño de Piso con Pata';
        const lines: string[] = [];
        lines.push(typeLabel.toUpperCase());
        lines.push(`Medidas: ${bc.width}cm (ancho) × ${bc.depth}cm (prof.) × ${bc.height}cm (alto)`);
        lines.push(`Tipo de lavabo: ${bc.sinkType === 'excavado' ? 'Excavado (lavamanos integrado en piedra)' : 'Lavamanos de sobreponer'}`);
        if (bc.widthRange === 'mayor-120') {
          lines.push(`Ancho superior a 120cm — precio calculado proporcionalmente`);
        }
        lines.push('');
        lines.push('Madera aglomerada tipo RH de alta presión, cantos rígidos en puertas y tapas.');
        if (bc.hasExcavado && bc.excavadoMaterial) {
          lines.push(`Excavado en ${bc.excavadoMaterial} — incluye salpicadero de 10cm. Llave/grifo no incluida.`);
        }
        if (bc.hasMeson && bc.mesonMaterial) {
          lines.push(`Mesón en ${bc.mesonMaterial} — incluye salpicadero de 10cm. Llave/grifo no incluida. Lavamanos de sobreponer no incluido.`);
        }
        lines.push('');
        if (bc.quantity > 1) lines.push(`Cantidad: ${bc.quantity} unidades`);
        if (bc.notes && bc.notes.trim()) {
          lines.push('');
          lines.push(`Notas: ${bc.notes}`);
        }
        description = lines.join('\n');
      }
      // Si es centro_tv y tiene tvCenterConfig, generar descripción detallada
      else if (item.itemType === 'centro_tv' && tvCenterConfig && buildTVQuoteDescription(tvCenterConfig)) {
        description = buildTVQuoteDescription(tvCenterConfig) as string;
      }
      // (centro de TV de cotizaciones antiguas: texto original)
      else if (item.itemType === 'centro_tv' && tvCenterConfig) {
        const lines: string[] = [];
        const formatCurrency = (value: number) => new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', minimumFractionDigits: 0 }).format(value);
        
        lines.push('CENTRO DE TV - MUEBLE FLOTANTE');
        lines.push(`Ancho: ${tvCenterConfig.width}m`);
        lines.push(`Repisas flotantes: ${tvCenterConfig.floatingShelves}`);
        lines.push('');
        lines.push('Incluye:');
        lines.push('• Mueble flotante');
        lines.push('• Panel para TV con alistonado');
        lines.push(`• ${tvCenterConfig.floatingShelves} repisas flotantes`);
        
        if (tvCenterConfig.hasHighGloss) {
          lines.push('• Acabado alto brillo');
        }
        if (tvCenterConfig.hasLedLights) {
          lines.push('• Iluminación LED');
        }
        if (tvCenterConfig.equipmentSpaces > 0) {
          lines.push(`• ${tvCenterConfig.equipmentSpaces} espacios para equipos`);
        }
        
        lines.push('');
        lines.push('Desglose:');
        lines.push(`• Mueble base ${tvCenterConfig.width}m: ${formatCurrency(tvCenterConfig.basePrice)}`);
        if (tvCenterConfig.hasHighGloss) {
          lines.push(`• Alto brillo: ${formatCurrency(tvCenterConfig.highGlossPrice)}`);
        }
        if (tvCenterConfig.hasLedLights) {
          lines.push(`• Iluminación LED: ${formatCurrency(tvCenterConfig.ledLightsPrice)}`);
        }
        if (tvCenterConfig.extraShelvesPrice > 0) {
          lines.push(`• Repisas adicionales: ${formatCurrency(tvCenterConfig.extraShelvesPrice)}`);
        }
        if (tvCenterConfig.equipmentSpacesPrice > 0) {
          lines.push(`• Espacios para equipos: ${formatCurrency(tvCenterConfig.equipmentSpacesPrice)}`);
        }
        if (tvCenterConfig.includeTransport && tvCenterConfig.transportCost) {
          lines.push(`• Entrega e instalación en obra: ${formatCurrency(tvCenterConfig.transportCost)}`);
        }
        
        if (tvCenterConfig.notes && tvCenterConfig.notes.trim()) {
          lines.push('');
          lines.push('Notas adicionales:');
          lines.push(tvCenterConfig.notes);
        }
        
        description = lines.join('\n');
      }
      // Si es mesones y tiene countertopConfig, generar descripción detallada
      else if (item.itemType === 'mesones' && item.countertopConfig) {
        const config = typeof item.countertopConfig === 'string' 
          ? JSON.parse(item.countertopConfig) 
          : item.countertopConfig;
        
        const lines: string[] = [];
        const formatCurrency = (value: number) => new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', minimumFractionDigits: 0 }).format(value);
        
        // Verificar si es el nuevo formato con múltiples mesones
        if (config.mesones && Array.isArray(config.mesones)) {
          lines.push('MESONES EN PIEDRA');
          lines.push('');
          
          config.mesones.forEach((meson: any, index: number) => {
            lines.push(...lineasSubMeson(meson, index, formatCurrency));
          });
          
          if (config.includeTransport && config.transportCost) {
            lines.push(`Entrega e instalación en obra: ${formatCurrency(config.transportCost)}`);
          }
          
          if (config.notes && config.notes.trim()) {
            lines.push('');
            lines.push('Notas: ' + config.notes);
          }
        } else {
          // Formato antiguo (un solo mesón)
          const tipoTexto = config.tipo === 'meson' ? 'MESÓN' : config.tipo === 'isla' ? 'ISLA' : 'BARRA';
          const materialTexto = config.material === 'quarzo' ? 'QUARZO' : 'SINTERIZADO';
          
          lines.push(`${tipoTexto} EN ${materialTexto}`);
          lines.push(`Metros lineales: ${config.metrosLineales}ML`);
          lines.push(`Fondo: ${config.fondo}cm`);
          lines.push('');
          lines.push('Incluye:');
          lines.push('• Regrueso en el visto');
          
          if (config.tipo === 'meson') {
            if (!config.incluyeSalpicaderoAlto) {
              lines.push('• Salpicadero bajo 10cm');
            } else {
              lines.push('• Salpicadero alto (duplica metraje)');
            }
            lines.push('• Pegado de lavaplatos (incluye lavaplatos 45x37cm)');
          } else if (config.tipo === 'barra') {
            if (!config.incluyeSalpicaderoAlto) {
              lines.push('• Salpicadero bajo 10cm');
            } else {
              lines.push('• Salpicadero alto (duplica metraje)');
            }
          }
          
          if (config.tipo === 'isla' && config.incluyeLaterales) {
            lines.push('• Laterales de isla (1.8ML)');
          }
          if (config.tipo === 'isla' && config.incluyeRegrueso) {
            lines.push('• Regrueso de isla (0.9ML x 60cm)');
          }
          if (config.tipo === 'barra' && config.alturaLateral > 0) {
            lines.push(`• Lateral de barra (${config.alturaLateral}cm)`);
          }
          
          if (config.includeTransport && config.transportCost) {
            lines.push(`• Entrega e instalación en obra: ${formatCurrency(config.transportCost)}`);
          }
          
          if (config.notes && config.notes.trim()) {
            lines.push('');
            lines.push('Notas adicionales:');
            lines.push(config.notes);
          }
        }
        
        description = lines.join('\n');
      }
      // Si es cocina y tiene kitchenConfig, generar descripción detallada
      else if (item.itemType === 'cocina' && item.kitchenConfig) {
        description = buildKitchenQuoteDescription(item.kitchenConfig, item.description);
      }
      // Si es mueble_cocina y tiene kitchenConfig, generar descripción
      else if (item.itemType === 'mueble_cocina' && item.kitchenConfig) {
        const cfg: any = typeof item.kitchenConfig === 'string'
          ? JSON.parse(item.kitchenConfig)
          : item.kitchenConfig;
        if (cfg?.tipoPieza) {
          const lines: string[] = [];
          const pieceLabels: Record<string, string> = {
            'isla': 'Isla',
            'barra': 'Barra',
            'mueble_alto': 'Mueble Alto',
            'mueble_bajo': 'Mueble Bajo',
            'nicho_nevecon': 'Nicho Nevecon',
            'nicho_nevera': 'Nicho Nevera',
            'alacena_entrepanos': 'Alacena (Entrepaños)',
            'alacena_herraje': 'Alacena (Herraje)',
            'torre_hornos': 'Torre de Hornos',
          };
          const pieceLabel = pieceLabels[cfg.tipoPieza] || cfg.tipoPieza;
          const madreraStr = cfg.madreraML ? ` — ${cfg.madreraML}ml` : '';
          const frente = lineasFrentePieza(cfg);
          if (frente) lines.push(...frente);
          else lines.push(`${pieceLabel.toUpperCase()} A MEDIDA${madreraStr}`);
          if (cfg.tipoPieza === 'alacena_herraje' && cfg.alacenaHerrajePrecio > 0) {
            lines.push(`• Precio herraje: $${Number(cfg.alacenaHerrajePrecio).toLocaleString('es-CO')}`);
          }
          const moduloLabels: Record<string, string> = {
            'esquineroSuperior': 'Esquinero superior',
            'moduloExtractor': 'Módulo extractor',
            'moduloMicroondas': 'Módulo microondas',
            'especiero': 'Especiero',
            'botellero': 'Botellero',
            'moduloRepisa': 'Módulo repisa',
            'moduloAlmacSup': 'Módulo almacenamiento sup.',
            'esquinero1x1': 'Esquinero 1×1 inferior',
            'cajoneroTriple': 'Cajonero triple',
            'cajoneroDoble': 'Cajonero doble',
            'basurero': 'Basurero integrado',
            'moduloEstufaHorno': 'Módulo estufa/horno',
            'moduloAlmacInf': 'Módulo almacenamiento inf.',
          };
          const mods = cfg.modulosDescriptivos || {};
          const activeModulos = Object.entries(moduloLabels)
            .filter(([key]) => (mods as any)[key] === true)
            .map(([, label]) => `  • ${label}`);
          if (activeModulos.length > 0) {
            lines.push('Módulos:');
            lines.push(...activeModulos);
          }
          if (cfg.incluyeMeson) {
            const mesonMaterials: Record<string, string> = { 'granito': 'Granito', 'cuarzo': 'Cuarzo', 'sinterizado': 'Sinterizado' };
            const matBase = mesonMaterials[cfg.mesonMaterial] || cfg.mesonMaterial || '';
            const matLabel = cfg.mesonEsImportado ? `${matBase} Importado` : matBase;
            const mesonParts: string[] = [`Mesón: ${matLabel}`];
            if (cfg.mesonML) mesonParts.push(`${cfg.mesonML}ml`);
            if (cfg.mesonFondo) { const f = cfg.mesonFondo > 5 ? (cfg.mesonFondo / 100).toFixed(2) : cfg.mesonFondo; mesonParts.push(`fondo ${f}m`); }
            lines.push(mesonParts.join(' — '));
            const mesonExtras: string[] = [];
            { const nl = typeof cfg.mesonCantLaterales === 'number' ? cfg.mesonCantLaterales : (cfg.mesonIncluyeLaterales ? 2 : 0); if (nl > 0) mesonExtras.push(nl === 1 ? '1 lateral' : '2 laterales'); }
            if (cfg.mesonIncluyeRegrueso) mesonExtras.push('regrueso');
            if (cfg.mesonIncluyeSalpicaderoAlto) mesonExtras.push('salpicadero alto');
            if (mesonExtras.length > 0) lines.push(`  Extras mesón: ${mesonExtras.join(', ')}`);
            { const lv = cfg.lavaplatosTipo === undefined ? (cfg.incluyeLavaplatos ? 'Lavaplatos y pegado' : null) : textoLavaplatos(cfg); if (lv) lines.push('  ' + lv); }
          }
          if (cfg.incluyeLed && cfg.ledML) {
            lines.push(`LED: ${cfg.ledML}ml`);
          }
          if (cfg.tipoPieza === 'barra' && cfg.reglaBarraV2) {
            if (cfg.incluyeHerraje) lines.push(`Herraje de hierro para barra de ${cfg.mesonML}ml (armazón anclado a pared y suelo); lateral y regrueso interior de ${cfg.barraAlturaLateral || 90} cm`);
            else lines.push('Solo mesón superior (sin lateral)');
            if (cfg.incluyePedestal) lines.push(`${cfg.cantPedestales > 1 ? cfg.cantPedestales + ' pedestales metálicos' : 'Pedestal metálico'} (pata de soporte)`);
          }
          if (cfg.incluyePintado) {
            lines.push(lineaPintadoPieza(cfg) || 'Incluye pintado');
          }
          if (cfg.notas?.trim()) {
            lines.push('');
            lines.push(cfg.notas.trim());
          }
          description = lines.join('\n');
        }
      }
      // Si es acabados_especiales y tiene kitchenConfig, generar descripción
      else if (item.itemType === 'acabados_especiales' && item.kitchenConfig) {
        const cfg: any = typeof item.kitchenConfig === 'string'
          ? JSON.parse(item.kitchenConfig)
          : item.kitchenConfig;
        const sfLines = specialFinishesLines(cfg);
        if (sfLines.length > 0) {
          const sfNotes = typeof cfg?.notes === 'string' ? cfg.notes.trim() : '';
          description = ['ACABADOS ESPECIALES:', ...sfLines, ...(sfNotes ? ['', 'NOTAS ADICIONALES:', sfNotes] : [])].join('\n');
        }
      }
      
      // Usar descripción personalizada si existe
      description = appendHouseStandards(item.itemType, description, item);
      description = appendTransporte(description, item);
      const customDescriptions = quotation.customDescriptions as Record<number, string> | null;
      const itemIndex = item.itemNumber - 1; // itemNumber es 1-based
      if (customDescriptions && customDescriptions[itemIndex]) {
        description = customDescriptions[itemIndex];
      }

    // Para puerta: mostrar cantidad real de puertas desde doorConfig
    let pdfQuantity = item.quantity;
    if (item.itemType === 'puerta' && doorConfig) {
      if (doorConfig.doors && Array.isArray(doorConfig.doors)) {
        const totalDoors = doorConfig.doors.reduce((s: number, d: any) => s + (d.quantity || 1), 0);
        pdfQuantity = String(totalDoors);
      } else if (doorConfig.quantity) {
        pdfQuantity = String(doorConfig.quantity);
      }
    }
      // Desglose de valores de la cocina (opcional): solo se muestra si está activo y su suma COINCIDE con el total del ítem (si no, mejor no mostrarlo)
      let desglose: Array<{ label: string; amount: number }> | undefined;
      try {
        if (item.itemType === 'cocina' && item.kitchenConfig) {
          const kc: any = typeof item.kitchenConfig === 'string' ? JSON.parse(item.kitchenConfig) : item.kitchenConfig;
          if (Array.isArray(kc?.desglose) && kc.mostrarDesglose !== false) {
            const filas = kc.desglose
              .map((b: any) => ({ label: etiquetaDesglose(String(b?.label ?? '')), amount: Number(b?.amount) || 0 }))
              .filter((b: any) => Math.abs(b.amount) >= 1);
            // El transporte va implícito en la madera: no sale como renglón aparte (el total no cambia)
            const iT = filas.findIndex((f: any) => /^Transporte/i.test(f.label));
            if (iT >= 0) {
              const t = filas[iT].amount;
              filas.splice(iT, 1);
              const iM = filas.findIndex((f: any) => /^Muebles en madera/i.test(f.label));
              if (iM >= 0) filas[iM].amount += t; else if (filas.length) filas[0].amount += t; else filas.push({ label: "Muebles en madera (inferiores y superiores)", amount: t });
            }
            const suma = filas.reduce((a: number, b: any) => a + b.amount, 0);
            if (filas.length > 0 && Math.abs(suma - (parseFloat(String(item.totalPrice)) || 0)) <= 1) desglose = filas;
          }
        }
      } catch { /* sin desglose */ }
      return {
        itemNumber: item.itemNumber,
        description,
        quantity: pdfQuantity,
        unitPrice: item.unitPrice || '',
        totalPrice: item.totalPrice,
        desglose,
      };
    }),
    // Esquemas del plano de módulos (última página del PDF); si algo falla, el PDF sale igual sin esquema
    schemes: (() => {
      const out: any[] = [];
      try {
        for (const it of sortedItems) {
          if (it.itemType !== 'cocina' || !it.kitchenConfig) continue;
          let cfg: any = it.kitchenConfig;
          if (typeof cfg === 'string') cfg = JSON.parse(cfg);
          const sc = cfg?.modulePlan?.enabled ? buildScheme(cfg.modulePlan, cfg, `Cocina integral${sortedItems.filter((x: any) => x.itemType === 'cocina').length > 1 ? ` · ítem ${it.itemNumber}` : ''}`) : null;
          if (sc) { (sc as any).imagenes3d = imagenes3dDe.get(it) || undefined; (sc as any).colores = coloresDelPlan(cfg.modulePlan); out.push(sc); }
        }
      } catch (e) { console.error('[pdf] esquema del plano:', e); }
      return out;
    })(),
    // Distribución de los closets por módulos (hoja «Distribución del closet»); si algo falla, el PDF sale igual
    closetSchemes: (() => {
      const out: any[] = [];
      try {
        const closets = sortedItems.filter((x: any) => x.itemType === 'closet');
        for (const it of closets) {
          let cfg: any = it.closetConfig;
          if (typeof cfg === 'string') cfg = JSON.parse(cfg);
          const esq = esquemaCloset(cfg?.modulePlan);
          if (esq) out.push({ ...esq, title: `Closet${closets.length > 1 ? ` · ítem ${it.itemNumber}` : ''}`, imagenes3d: imagenes3dDe.get(it) || undefined });
        }
      } catch (e) { console.error('[pdf] distribución del closet:', e); }
      return out;
    })(),
    subtotal: String(parseFloat(String(quotation.subtotal)) || 0),
    transportCost: String(parseFloat(String(quotation.transportCost)) || 0),
    discountPercent: String(parseFloat(String(quotation.discountPercent)) || 0),
    discountAmount: String(parseFloat(String(quotation.discountAmount)) || 0),
    includeIva: (quotation as any).includeIva === 1,
    ivaAmount: (quotation as any).includeIva === 1
      ? String((parseFloat(String(quotation.subtotal)) - parseFloat(String(quotation.discountAmount || "0"))) * 0.19)
      : undefined,
    total: String(parseFloat(String(quotation.total)) || 0),
    generalNotes: quotation.generalNotes || '',
    anticipoPercent: (() => { const m = String(quotation.generalNotes || '').match(/(\d{1,3})\s*%\s*anticipo/i); const n = m ? parseInt(m[1], 10) : 0; return n > 0 && n < 100 ? n : undefined; })(),
    versionNumber: quotation.versionNumber || 1,
    baseQuotationNumber: quotation.baseQuotationId ? (await db.getQuotationById(quotation.baseQuotationId))?.quotationNumber : undefined,
  };

  return pdfData;
}
