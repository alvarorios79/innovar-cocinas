import { registrarAlVolverDeWhatsApp } from "@/lib/whatsappEnvio";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Eye, EyeOff, Edit, FileText, Send, Copy, Download, FolderPlus, FileEdit, Lock, Trash2, Image as ImageIcon, Archive, GitCompare, MoreHorizontal, ChevronUp } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import { downloadPDFiOS } from "@/lib/pdf-download";
import { QuotationVersionComparator } from "@/components/QuotationVersionComparator";
import { ExportQuotationWordButton } from "@/components/ExportQuotationWordButton";

import { confirmAction } from "@/lib/confirm";
interface QuotationGroupCardProps {
  group: {
    baseQuotationId: number;
    quotationNumber: string;
    clientId: number;
    versions: any[];
    activeVersion: any;
    versionCount: number;
    hasProject?: boolean;
    projectId?: number;
    activeProjectQuotationId?: number | null;
  };
  client: any;
  onEdit: (quotation: any) => void;
  onViewPDF: (quotation: any) => void;
  onSend: (quotation: any) => void;
  onCreateVersion: (quotation: any) => void;
  onCreateProject: (quotation: any) => void;
  onEditPDF?: (quotation: any) => void;
  onToggleLock?: (quotation: any) => void;
  onDelete?: (quotation: any) => void;
}

// Producto de la cotización (junto al número), para distinguir varias cotizaciones del mismo cliente. «otro» no se muestra.
const PRODUCTO_ETIQUETA: Record<string, string> = {
  cocina: "Cocina", closet: "Closet", puerta: "Puerta", "baño": "Baño", centro_tv: "Centro de TV",
  mueble_cocina: "Piezas de cocina", mesones: "Mesón", herrajes: "Herrajes", acabados_especiales: "Acabados",
};
function etiquetaProducto(tipo?: string | null): string | null {
  return tipo ? PRODUCTO_ETIQUETA[tipo] ?? null : null;
}

export function QuotationGroupCard({
  group,
  client,
  onEdit,
  onViewPDF,
  onSend,
  onCreateVersion,
  onCreateProject,
  onEditPDF,
  onToggleLock,
  onDelete,
}: QuotationGroupCardProps) {
  const utils = trpc.useUtils();
  const [selectedVersionId, setSelectedVersionId] = useState(group.activeVersion.id);
  // Si aparece una versión nueva (o cambia la más reciente), la tarjeta pasa a mostrarla
  useEffect(() => { setSelectedVersionId(group.activeVersion.id); }, [group.activeVersion.id]);
  const [showValues, setShowValues] = useState(false);
  const [showComparator, setShowComparator] = useState(false);
  // Celular: los botones menos usados van detrás de "Más"
  const [showMore, setShowMore] = useState(false);
  
  const archiveQuotation = trpc.quotations.archive.useMutation({
    onSuccess: () => {
      utils.quotations.listPaginatedGrouped.invalidate();
      toast.success("Cotización archivada correctamente");
    },
    onError: (error: any) => {
      console.error("ERROR ARCHIVING:", error);
      toast.error("Error al archivar la cotización");
    },
  });

  const unarchiveQuotation = trpc.quotations.unarchive.useMutation({
    onSuccess: () => {
      utils.quotations.listPaginatedGrouped.invalidate();
      toast.success("Cotización restaurada correctamente");
    },
    onError: (error: any) => {
      console.error("ERROR UNARCHIVING:", error);
      toast.error("Error al restaurar la cotización");
    },
  });

  // El enlace se guarda ANTES de abrir WhatsApp (si no, un enlace enviado sin volver a esta pantalla queda «no válido»)
  const reserveShareLink = trpc.quotations.reserveShareLink.useMutation({
    onSuccess: () => { utils.quotations.listPaginatedGrouped.invalidate(); },
    onError: () => {
      toast.error("No se pudo guardar el enlace de la cotización", {
        description: "Vuelve a tocar WhatsApp antes de enviar el mensaje; si no, el cliente verá «enlace no válido».",
        duration: 20000,
      });
    },
  });

  const sendWhatsApp = trpc.quotations.sendByWhatsApp.useMutation({
    onSuccess: () => {
      utils.quotations.listPaginatedGrouped.invalidate();
      toast.success("PDF generado y cotización marcada como enviada ✅");
    },
    onError: (error: any) => {
      toast.error(error.message || "Error enviando cotización por WhatsApp");
    },
  });

  const manualApproveMutation = trpc.quotations.manualApprove.useMutation({
    onSuccess: () => {
      utils.quotations.listPaginatedGrouped.invalidate();
      toast.success("✅ Cotización marcada como Aprobada");
    },
    onError: (error: any) => {
      toast.error(error.message || "Error al aprobar la cotización");
    },
  });
  
  const selectedVersion = group.versions.find(v => v.id === selectedVersionId) || group.activeVersion;
  const isActiveVersion = selectedVersionId === group.activeVersion.id;
  const isLocked = selectedVersion.isLocked;

  const getStatusColor = (status: string) => {
    switch (status) {
      case "draft": return "bg-white/[0.06] text-foreground";
      case "sent": return "bg-blue-500/15 text-blue-300";
      case "approved": return "bg-green-500/15 text-green-300";
      case "rejected": return "bg-red-500/15 text-red-300";
      default: return "bg-white/[0.06] text-foreground";
    }
  };

  const getStatusLabel = (status: string) => {
    switch (status) {
      case "draft": return "Borrador";
      case "sent": return "Enviada";
      case "approved": return "Aprobada";
      case "rejected": return "Rechazada";
      default: return status;
    }
  };

  const calculateEstimatedDelivery = (createdDate: Date | string) => {
    const startDate = new Date(createdDate);
    let businessDays = 0;
    let currentDate = new Date(startDate);

    while (businessDays < 25) {
      currentDate.setDate(currentDate.getDate() + 1);
      const dayOfWeek = currentDate.getDay();
      if (dayOfWeek !== 0 && dayOfWeek !== 6) {
        businessDays++;
      }
    }
    return currentDate;
  };

  const createdDate = new Date(selectedVersion.createdAt);
  const validUntilDate = selectedVersion.validUntil ? new Date(selectedVersion.validUntil) : new Date(createdDate.getTime() + 7 * 24 * 60 * 60 * 1000);
  const estimatedDeliveryDate = calculateEstimatedDelivery(createdDate);
  
  // Calcular días hasta vencimiento
  const daysUntilExpiry = Math.ceil((validUntilDate.getTime() - new Date().getTime()) / (1000 * 60 * 60 * 24));
  const isExpiringSoon = daysUntilExpiry <= 2 && daysUntilExpiry > 0;
  const isExpired = daysUntilExpiry <= 0;

  const approvedStatus = selectedVersion?.status === "approved" || group.activeVersion?.status === "approved" || (group as any).status === "approved";
  const isApprovedWithoutProject = approvedStatus && !group.hasProject;
  const cardBorderClass = isApprovedWithoutProject ? 'border-l-amber-400' : isExpired ? 'border-l-red-500' : isExpiringSoon ? 'border-l-yellow-500' : 'border-l-[#14B8A6]';
  const cardBgClass = 'bg-card';

  return (
    <>
    <Card className={`w-full overflow-hidden shadow-sm border-l-2 ${cardBorderClass} ${cardBgClass}`}>
      {/* ALERTA: APROBADA SIN PROYECTO */}
      {isApprovedWithoutProject && (
        <div className="bg-amber-400 text-black text-xs font-bold px-3 py-1.5 flex items-center gap-2 animate-pulse">
          <span className="text-base">⚡</span>
          <span>CLIENTE APROBÓ — Pendiente crear proyecto</span>
        </div>
      )}
      {/* HEADER COMPACTO - UNA SOLA LÍNEA */}
      <div className="px-3 py-2 md:px-3 md:py-2 border-b border-[rgba(106,207,199,0.12)] bg-card">
        <div className="flex items-center gap-2 md:gap-3">
          {/* Logo Innovar pequeño (32px) */}
          <div className="hidden sm:flex flex-shrink-0 w-8 h-8 rounded-md items-center justify-center overflow-hidden">
            <img
              src="/logo-light.png"
              alt="Innovar"
              className="w-full h-full object-contain p-0.5"
              onError={(e) => {
                // Fallback si el logo no existe
                (e.target as HTMLImageElement).style.display = 'none';
              }}
            />
          </div>

          {/* Información principal - Nombre cliente primero */}
          <div className="flex-1 min-w-0">
            {/* Nombre del cliente - Primero */}
            <h3 className="text-sm md:text-base font-semibold text-white truncate">
              {client?.name || "Cliente"}
            </h3>
            {/* Número de cotización - Debajo */}
            <div className="flex items-center gap-2 flex-wrap mt-0.5">
              <p className="text-xs text-white/45 truncate">
                {group.quotationNumber}
              </p>
              {etiquetaProducto(selectedVersion?.productType) && (
                <Badge className="bg-teal-500/15 text-teal-300 text-xs py-0 px-2 border border-teal-500/30" title="Producto de esta cotización">
                  {etiquetaProducto(selectedVersion?.productType)}
                </Badge>
              )}
              {group.versionCount > 1 && (
                <Badge className="bg-primary text-white text-xs font-bold py-0 px-2 border-0" title={`Está viendo la versión ${selectedVersion.versionNumber} de ${group.versionCount}`}>
                  V{selectedVersion.versionNumber}
                </Badge>
              )}
              {isActiveVersion && group.versionCount > 1 && (
                <Badge className="bg-primary text-white text-xs py-0 px-2">
                  Versión actual
                </Badge>
              )}
              {group.versionCount > 1 && (
                <button
                  onClick={() => setShowComparator(true)}
                  className="flex items-center gap-1 text-xs text-indigo-400 hover:text-indigo-300 border border-indigo-200 hover:border-indigo-400 rounded-full px-2 py-0 transition-colors"
                  title="Comparar versiones"
                >
                  <GitCompare className="w-3 h-3" />
                  {group.versionCount}v
                </button>
              )}
              <Badge className={`${getStatusColor(selectedVersion.status)} text-xs py-0 px-2 border-0`}>
                {getStatusLabel(selectedVersion.status)}
              </Badge>
              {isExpired && (
                <Badge className="bg-red-500 text-white text-xs py-0 px-2 border-0">
                  Vencida
                </Badge>
              )}
              {isExpiringSoon && !isExpired && (
                <Badge className="bg-amber-500 text-white text-xs py-0 px-2 border-0">
                  Vence pronto
                </Badge>
              )}
              {group.hasProject ? (
                <Badge className="bg-green-500/15 text-green-300 text-xs py-0 px-2 border border-green-500/40">
                  Con proyecto
                </Badge>
              ) : (
                selectedVersion?.status === "approved" ? (
                  // Aprobada pero aún sin proyecto: el proyecto se crea cuando el cliente registra el anticipo y se comprueba el pago
                  <Badge className="bg-green-500/25 text-green-100 text-xs py-0 px-2 border border-green-400/70 animate-pulse ring-2 ring-green-400/40" title="El cliente la aprobó. Falta el anticipo: cuando se registre y se compruebe el pago, se crea el proyecto.">
                    ✅ Aprobada · falta el anticipo
                  </Badge>
                ) : (
                  <Badge className="bg-red-500/15 text-red-300 text-xs py-0 px-2 border border-red-500/40">
                    Sin proyecto
                  </Badge>
                )
              )}
              {group.hasProject && selectedVersion.id === group.activeProjectQuotationId && (
                <Badge className="bg-indigo-500/15 text-indigo-300 text-xs py-0 px-2 border border-indigo-200 flex items-center gap-1">
                  <span>💰 Precio vigente</span>
                </Badge>
              )}
              {group.hasProject && selectedVersion.id !== group.activeProjectQuotationId && (
                <Badge className="bg-white/[0.06] text-white/45 text-xs py-0 px-2 border border-[rgba(106,207,199,0.12)]">
                  Versión anterior
                </Badge>
              )}
            </div>
            {client?.phone && (
              <p className="text-xs text-white/45 truncate mt-0.5">
                {client.phone}
              </p>
            )}
          </div>

          {/* Total y fechas compactas */}
          <div className="flex-shrink-0 text-right">
            <button
              type="button"
              onClick={() => setShowValues(!showValues)}
              className="inline-flex items-center gap-1 text-sm md:text-base font-bold text-white"
              title={showValues ? "Ocultar valores" : "Ver valores"}
            >
              {showValues ? (
                `$${parseFloat(selectedVersion.total || "0").toLocaleString("es-CO", {
                  minimumFractionDigits: 0,
                  maximumFractionDigits: 0,
                })}`
              ) : (
                <span className="text-white/30 text-xs">••••••</span>
              )}
              {showValues ? <EyeOff className="w-3 h-3 text-white/45" /> : <Eye className="w-3 h-3 text-white/45" />}
            </button>
            <div className="text-xs text-white/45 mt-0.5 space-y-0.5">
              <div>Crea: {createdDate.toLocaleDateString('es-CO', { month: '2-digit', day: '2-digit' })}</div>
              <div>Vence: {validUntilDate.toLocaleDateString('es-CO', { month: '2-digit', day: '2-digit' })}</div>
            </div>
          </div>
        </div>

        {/* Selector de versión - solo si hay más de una */}
        {group.versionCount > 1 && (
        <div className="flex items-center gap-2 mt-2">
          <label className="text-xs font-medium text-white/60">Versión:</label>
          <Select
            value={selectedVersionId.toString()}
            onValueChange={(value) => setSelectedVersionId(parseInt(value))}
          >
            <SelectTrigger className="w-32 h-7 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {group.versions.map((version) => {
                const isProjectVersion = version.id === group.activeProjectQuotationId;
                const isActive = version.id === group.activeVersion.id;
                return (
                  <SelectItem key={version.id} value={version.id.toString()}>
                    V{version.versionNumber}
                    {isProjectVersion && group.hasProject ? " ✓ Precio vigente" : isActive && !group.hasProject ? " (Versión actual)" : " (Anterior)"}
                  </SelectItem>
                );
              })}
            </SelectContent>
          </Select>
        </div>
        )}
      </div>

      <CardContent className="px-3 py-2 md:px-3 md:py-2 space-y-2">
        {/* Desglose de precios (se abre tocando el total) */}
        {isActiveVersion && showValues && (
          <div className="p-2 rounded bg-primary/5 border border-primary/20 text-xs flex flex-wrap gap-x-4 gap-y-1">
            <span><span className="text-white/60">Subtotal:</span> <span className="font-semibold">${parseFloat(selectedVersion.subtotal || "0").toLocaleString("es-CO", { maximumFractionDigits: 0 })}</span></span>
            <span><span className="text-white/60">Transporte:</span> <span className="font-semibold">${parseFloat(selectedVersion.transportCost || "0").toLocaleString("es-CO", { maximumFractionDigits: 0 })}</span></span>
          </div>
        )}

        {/* Botones - Jerarquía clara y compacta */}
        <div className="flex flex-wrap gap-1">
          {/* PRIMARIOS - Editar disponible para cualquier versión */}
          <Button
            size="sm"
            className="text-xs py-1 px-2 h-7 gap-1 bg-primary hover:bg-[#0d9488] text-white"
            onClick={() => onEdit(selectedVersion)}
            disabled={isLocked}
          >
            <Edit className="w-3 h-3" />
            <span className="hidden sm:inline">Editar</span>
          </Button>
          
          {isActiveVersion && (
            <Button
              size="sm"
              variant="outline"
              className={`text-xs py-1 px-2 h-7 gap-1 ${showMore ? "" : "hidden"} sm:inline-flex`}
              onClick={async () => {
                if (group.hasProject) {
                  const confirmed = (await confirmAction(
                    '⚠️ Esta cotización tiene un proyecto vinculado.\n\n' +
                    'Al crear una nueva versión y modificar los precios, ' +
                    'el valor del proyecto se actualizará automáticamente con el nuevo total.\n\n' +
                    '¿Continuar?'
                  ));
                  if (!confirmed) return;
                }
                onCreateVersion(selectedVersion);
              }}
              disabled={isLocked}
              title={group.hasProject ? 'Al modificar precios en la nueva versión, el valor del proyecto se actualizará automáticamente' : 'Crear nueva versión de esta cotización'}
            >
              <Copy className="w-3 h-3" />
              <span className="hidden sm:inline">V.Nueva</span>
            </Button>
          )}
          
          <Button
            size="sm"
            variant="outline"
            className="text-xs py-1 px-2 h-7 gap-1"
            onClick={() => onViewPDF(selectedVersion)}
          >
            <FileText className="w-3 h-3" />
            <span className="hidden sm:inline">PDF</span>
          </Button>

          <span className={`${showMore ? "" : "hidden"} sm:inline-flex`}>
            <ExportQuotationWordButton
              quotationId={selectedVersion.id}
              quotationNumber={selectedVersion.quotationNumber || group.quotationNumber}
            />
          </span>

          {/* SECUNDARIOS */}
          {isActiveVersion && !group.activeVersion.projectId && !(group as any).hasProject && (
            <Button
              size="sm"
              className="text-xs py-1 px-2 h-7 gap-1 bg-green-600 hover:bg-green-700 text-white"
              onClick={() => onCreateProject(group.activeVersion)}
              disabled={isLocked}
              title="Crea proyecto con la ultima version aprobada"
            >
              <FolderPlus className="w-3 h-3" />
              <span className="hidden sm:inline">Proyecto</span>
            </Button>
          )}

          {isActiveVersion && onEditPDF && (
            <Button
              size="sm"
              variant="outline"
              className={`text-xs py-1 px-2 h-7 gap-1 ${showMore ? "" : "hidden"} sm:inline-flex`}
              onClick={() => onEditPDF(selectedVersion)}
              disabled={isLocked}
            >
              <FileEdit className="w-3 h-3" />
              <span className="hidden sm:inline">Edit.PDF</span>
            </Button>
          )}

          {isActiveVersion && (
            <Button
              size="sm"
              variant="outline"
              className={`text-xs py-1 px-2 h-7 gap-1 ${showMore ? "" : "hidden"} sm:inline-flex`}
              onClick={() => onSend(selectedVersion)}
              disabled={isLocked}
            >
              <Send className="w-3 h-3" />
              <span className="hidden sm:inline">Enviar</span>
            </Button>
          )}

          {isActiveVersion && (
            <Button
              size="sm"
              className="text-xs py-1 px-2 h-7 gap-1 bg-primary hover:bg-[#0d9488] text-white"
              onClick={() => {
                if (!client?.whatsappPhone) {
                  toast.error("El cliente no tiene número de teléfono registrado");
                  return;
                }
                // Generar token y abrir WhatsApp sincrónicamente (nunca bloqueado por popup blocker)
                // Se conserva el enlace de la cotización si ya tiene (un solo enlace permanente); si no, se crea uno
                // y se guarda en el servidor YA, antes de abrir WhatsApp.
                const tokExistente = (selectedVersion as any).publicToken as string | null | undefined;
                const tok = tokExistente || crypto.randomUUID().replace(/-/g, '');
                if (!tokExistente) reserveShareLink.mutate({ id: selectedVersion.id, publicToken: tok });
                const publicLink = `https://innovar-cocinas.onrender.com/cotizacion?token=${tok}`;
                const rawPh = client.whatsappPhone.replace(/\D/g, '');
                const ph = rawPh.length > 10 ? rawPh : '57' + rawPh;
                const totalFmt = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', minimumFractionDigits: 0 }).format(Number(selectedVersion.total || 0));
                const validStr = selectedVersion.validUntil ? new Date(selectedVersion.validUntil).toLocaleDateString('es-CO', { timeZone: 'America/Bogota' }) : '30 días';
                const msg = `Hola ${client.name || 'Cliente'}, 👋\n\nLe enviamos la cotización *${group.quotationNumber}* de *Innovar Cocinas de Diseño* por un valor de *${totalFmt}*.\n\n📄 Vea el detalle y apruébela desde aquí:\n${publicLink}\n\n📋 Válida hasta: *${validStr}*\n⏱️ Entrega estimada: *3 a 4 semanas* desde aprobación.\n\n¡Gracias por confiar en Innovar Cocinas! 🙌`;
                window.open(`https://wa.me/${ph}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
                registrarAlVolverDeWhatsApp(() => sendWhatsApp.mutate({ id: selectedVersion.id, publicToken: tok }));
              }}
              disabled={isLocked || !client?.whatsappPhone || sendWhatsApp.isPending}
              title={client?.whatsappPhone ? "Enviar cotización por WhatsApp" : "Cliente sin teléfono registrado"}
            >
              <Send className="w-3 h-3" />
              <span className="hidden sm:inline">WhatsApp</span>
            </Button>
          )}

          {!isActiveVersion && selectedVersion.pdfUrl && (
            <Button
              size="sm"
              variant="outline"
              className="text-xs py-1 px-2 h-7 gap-1"
              onClick={() => {
                const filename = `${group.quotationNumber}-V${selectedVersion.versionNumber}.pdf`;
                downloadPDFiOS(selectedVersion.pdfUrl, filename);
              }}
            >
              <Download className="w-3 h-3" />
              <span className="hidden sm:inline">Descar</span>
            </Button>
          )}

          {/* Botón Aprobar — solo cuando está enviada */}
          {isActiveVersion && (selectedVersion?.status === "sent") && (
            <Button
              size="sm"
              variant="outline"
              className="text-xs py-1 px-2 h-7 gap-1 border-green-500 text-green-400 hover:bg-green-500/20"
              onClick={async () => {
                if ((await confirmAction("¿Marcar esta cotización como APROBADA? Esto indica que el cliente confirmó por teléfono o WhatsApp."))) {
                  manualApproveMutation.mutate({ quotationId: group.activeVersion.id });
                }
              }}
              disabled={manualApproveMutation.isPending}
              title="Marcar como aprobada manualmente"
            >
              <span>✓</span>
              <span className="hidden sm:inline">Aprobar</span>
            </Button>
          )}

          {/* CONTROL - Discretos */}
          {isActiveVersion && onToggleLock && (
            <Button
              size="sm"
              variant={isLocked ? "default" : "outline"}
              className={`text-xs py-1 px-2 h-7 gap-1 ${isLocked ? "bg-gray-800 hover:bg-gray-900" : ""} ${showMore ? "" : "hidden"} sm:inline-flex`}
              onClick={() => onToggleLock(selectedVersion)}
            >
              <Lock className="w-3 h-3" />
              <span className="hidden sm:inline">{isLocked ? "Bloq" : "Bloquear"}</span>
            </Button>
          )}

          {isActiveVersion && onDelete && (
            <Button
              size="sm"
              variant="destructive"
              className={`text-xs py-1 px-2 h-7 gap-1 ${showMore ? "" : "hidden"} sm:inline-flex`}
              onClick={() => onDelete(selectedVersion)}
              disabled={isLocked}
              title={isLocked ? "Desbloquea la cotización para poder eliminar" : "Eliminar cotización"}
            >
              <Trash2 className="w-3 h-3" />
              <span className="hidden sm:inline">Elim</span>
            </Button>
          )}

          <Button
            size="sm"
            variant="ghost"
            className="sm:hidden text-xs py-1 px-2 h-7 gap-1 text-muted-foreground ml-auto"
            onClick={() => setShowMore(!showMore)}
          >
            {showMore ? <ChevronUp className="w-3.5 h-3.5" /> : <MoreHorizontal className="w-3.5 h-3.5" />}
            {showMore ? "Menos" : "Más"}
          </Button>
        </div>

        {/* Indicador de versión histórica */}
        {!isActiveVersion && (
          <div className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/25 rounded px-2 py-1">
            Versión histórica - Solo lectura
          </div>
        )}

        {/* Respuesta del cliente (llega desde el enlace público). Antes había un cuadro para escribir que no guardaba nada. */}
        {isActiveVersion && (selectedVersion as any).status === "rejected" && (
          <div className="text-xs text-red-300 bg-red-500/10 border border-red-500/25 rounded px-2 py-1">
            <span className="font-semibold">Cliente rechazó.</span>{" "}
            Motivo: {(selectedVersion as any).rejectionReason?.trim() || selectedVersion.clientResponseNotes?.trim() || "no indicó motivo"}
          </div>
        )}
        {isActiveVersion && (selectedVersion as any).status !== "rejected" && selectedVersion.clientResponseNotes?.trim() && (
          <div className="text-xs text-white/80 bg-white/[0.04] border border-border rounded px-2 py-1">
            <span className="font-semibold text-white/60">Nota del cliente:</span> {selectedVersion.clientResponseNotes}
          </div>
        )}
      </CardContent>
    </Card>

    {/* Comparador de versiones */}
    {showComparator && (
      <QuotationVersionComparator
        open={showComparator}
        onClose={() => setShowComparator(false)}
        quotationId={group.activeVersion.id}
        quotationNumber={group.quotationNumber}
      />
    )}
    </>
  );
}
