import { useState } from "react";
import { trpc } from "@/lib/trpc";

import { toast } from "sonner";
function useTokenFromUrl(): string {
  const params = new URLSearchParams(window.location.search);
  return params.get("token") ?? "";
}

export default function PublicQuotation() {
  const token = useTokenFromUrl();
  const [approved, setApproved] = useState(false);
  const [approving, setApproving] = useState(false);
  const [rejected, setRejected] = useState(false);
  const [showRejectDialog, setShowRejectDialog] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const [rejecting, setRejecting] = useState(false);
  const [notes, setNotes] = useState("");
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  const downloadPdfMutation = trpc.quotationsDownload.downloadPDFByToken.useMutation({
    onSuccess: (data) => {
      const byteChars = atob(data.pdf);
      const byteArr = new Uint8Array(byteChars.length);
      for (let i = 0; i < byteChars.length; i++) byteArr[i] = byteChars.charCodeAt(i);
      const blob = new Blob([byteArr], { type: 'application/pdf' });
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = data.fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(blobUrl);
      setDownloadingPdf(false);
    },
    onError: () => {
      setDownloadingPdf(false);
      // Fallback al pdfUrl de S3 si el endpoint falla
      if (token) window.open(`/api/quotation-pdf-fallback?token=${token}`, '_blank');
    },
  });

  const handleDownloadPdf = () => {
    if (!token) return;
    setDownloadingPdf(true);
    downloadPdfMutation.mutate({ token });
  };

  const { data, isLoading, error } = trpc.quotations.publicGetByToken.useQuery(
    { token },
    { enabled: !!token, retry: false }
  );

  const approveMutation = trpc.quotations.publicApprove.useMutation({
    onSuccess: () => { setApproved(true); },
    onError: (err) => {
      toast.error(err.message || "Error al aprobar. Intente de nuevo.");
      setApproving(false);
    },
  });

  const handleApprove = () => {
    if (!token) return;
    setApproving(true);
    approveMutation.mutate({ token, notes: notes || undefined });
  };

  const rejectMutation = trpc.quotations.publicReject.useMutation({
    onSuccess: () => { setRejected(true); setShowRejectDialog(false); },
    onError: (err) => {
      toast.error(err.message || "Error al rechazar. Intente de nuevo.");
      setRejecting(false);
    },
  });

  const handleReject = () => {
    if (!token) return;
    setRejecting(true);
    rejectMutation.mutate({ token, reason: rejectReason || undefined });
  };

  if (!token) return <ErrorScreen message="Enlace no válido. Por favor use el enlace enviado por WhatsApp." />;

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#0a1a1a] flex items-center justify-center">
        <div className="text-center">
          <div className="w-10 h-10 border-4 border-primary border-t-transparent rounded-full animate-spin mx-auto mb-4" />
          <p className="text-gray-400">Cargando su cotización...</p>
        </div>
      </div>
    );
  }

  if (error || !data) return <ErrorScreen message="Este enlace no es válido o ya expiró. Contáctenos para más información." />;

  const isAlreadyApproved = data.status === "approved" || approved;
  const isRejected = data.status === "rejected" || rejected;
  const isClosed = isAlreadyApproved || isRejected; // cotización ya procesada

  return (
    <div className="min-h-screen bg-[#0a1a1a] text-white">

      {/* Header */}
      <div className="bg-gradient-to-r from-primary to-[#148f84] px-4 py-6">
        <div className="max-w-2xl mx-auto flex items-center gap-3">
          <img src="/logo-innovar-blanco.png" alt="Innovar Cocinas de Diseño" className="h-14 w-auto" width={159} height={56} />
          <div className="border-l border-white/30 pl-3">
            <p className="text-white/90 text-sm leading-tight">Fábrica directa</p>
            <p className="text-white/80 text-sm leading-tight">Pereira, Risaralda</p>
          </div>
        </div>
      </div>

      <div className="max-w-2xl mx-auto px-4 py-8 space-y-6">

        {/* ── AVISO DE DESCARGA — solo cuando está pendiente ── */}
        {!isClosed && (
          <div className="rounded-xl p-4 flex gap-3" style={{ background: "rgba(255,180,0,0.08)", border: "1px solid rgba(255,180,0,0.35)" }}>
            <span className="text-2xl shrink-0">⚠️</span>
            <div>
              <p className="text-amber-300 font-semibold text-sm">Guarda una copia de tu cotización</p>
              <p className="text-amber-200/70 text-xs mt-0.5">
                Descarga el PDF cuando quieras. Si apruebas, podrás seguir descargando la cotización aprobada desde este mismo enlace.
              </p>
            </div>
          </div>
        )}

        {/* ── ESTADO: APROBADA ── */}
        {isAlreadyApproved && (
          <div className="bg-green-900/30 border border-green-500/40 rounded-xl p-6 text-center space-y-3">
            <div className="text-5xl">✅</div>
            <h2 className="text-green-400 font-bold text-xl">¡Cotización Aprobada!</h2>
            <p className="text-gray-300 text-sm">
              Gracias, <strong>{data.clientName}</strong>. Nuestro equipo se comunicará contigo pronto para iniciar tu proyecto.
            </p>
            <div className="pt-1 space-y-2 text-sm text-gray-400">
              <p>📋 Número: <span className="text-white font-medium">{data.quotationNumber}</span></p>
              <p>💰 Total aprobado: <span className="text-primary font-bold">{data.total}</span></p>
            </div>
            {(data as any).projectId && (
              <a href={`/gallery?project=${(data as any).projectId}&token=${token}`}
                className="inline-flex items-center gap-2 mt-2 bg-primary hover:bg-primary text-white font-bold px-6 py-3 rounded-xl transition-colors text-sm">
                📷 Ver avance de tu proyecto →
              </a>
            )}
            <button
              onClick={handleDownloadPdf}
              disabled={downloadingPdf}
              className="flex items-center justify-center gap-2 w-full bg-card border border-primary/40 hover:border-primary rounded-xl p-4 text-primary font-semibold transition-colors disabled:opacity-60">
              <span>📄</span> {downloadingPdf ? "Generando PDF..." : "Descargar cotización aprobada (PDF)"}
            </button>
            <p className="text-xs text-gray-600 pt-2">
              Este enlace siempre te permitirá descargar tu cotización.{" "}
              <a href="https://wa.me/573136802025" className="text-primary hover:underline">¿Dudas? Escríbenos por WhatsApp</a>
            </p>
          </div>
        )}

        {/* ── ESTADO: RECHAZADA ── */}
        {isRejected && !isAlreadyApproved && (
          <div className="bg-red-900/30 border border-red-500/40 rounded-xl p-6 text-center space-y-3">
            <div className="text-5xl">❌</div>
            <h2 className="text-red-400 font-bold text-xl">Cotización Rechazada</h2>
            <p className="text-gray-300 text-sm">Si deseas ajustar la propuesta, contáctanos.</p>
            <a href="https://wa.me/573136802025"
              className="inline-flex items-center gap-2 bg-primary text-white font-bold px-5 py-3 rounded-xl text-sm">
              Hablar con nosotros
            </a>
          </div>
        )}

        {/* ── RESUMEN DE COTIZACIÓN ── */}
        <div className="bg-[#0f2424] border border-primary/20 rounded-xl p-5 space-y-4">
          <div className="flex justify-between items-start">
            <div>
              <p className="text-primary text-xs uppercase tracking-widest font-semibold">Cotización</p>
              <h2 className="text-white font-bold text-2xl">{data.quotationNumber}</h2>
            </div>
            <StatusBadge status={approved ? "approved" : rejected ? "rejected" : data.status} />
          </div>
          <div className="grid grid-cols-2 gap-4 text-sm">
            <div>
              <p className="text-gray-500 text-xs">Cliente</p>
              <p className="text-white font-medium">{data.clientName}</p>
            </div>
            {data.validUntil && (
              <div>
                <p className="text-gray-500 text-xs">Válida hasta</p>
                <p className="text-white font-medium">{data.validUntil}</p>
              </div>
            )}
          </div>
          <div className="border-t border-primary/10 pt-4 flex justify-between items-center">
            <span className="text-gray-400">Total</span>
            <span className="text-primary font-bold text-2xl">{data.total}</span>
          </div>
        </div>

        {/* ── DETALLE DE ÍTEMS — solo si NO está cerrada ── */}
        {!isClosed && data.items.length > 0 && (
          <div className="bg-[#0f2424] border border-primary/20 rounded-xl p-5">
            <h3 className="text-gray-400 text-xs uppercase tracking-widest font-semibold mb-3">Detalle</h3>
            <div className="space-y-3">
              {data.items.map((item: any, idx: number) => (
                <div key={idx} className="flex justify-between items-start gap-2 text-sm">
                  <span className="text-gray-300 flex-1">{item.description}</span>
                  <span className="text-white font-medium whitespace-nowrap">{item.total}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ── PDF — solo si NO está cerrada ── */}
        {!isClosed && (
          <button
            onClick={handleDownloadPdf}
            disabled={downloadingPdf}
            className="flex items-center justify-center gap-2 w-full bg-card border border-primary/30 hover:border-primary rounded-xl p-4 text-primary font-medium transition-colors disabled:opacity-60">
            <span>📄</span> {downloadingPdf ? "Generando PDF..." : "Descargar cotización PDF"}
          </button>
        )}

        {/* ── BOTÓN DE APROBACIÓN — solo si está pendiente ── */}
        {!isClosed && data.status === "sent" && (
          <div className="bg-[#0f2424] border border-primary/20 rounded-xl p-5 space-y-4">
            <h3 className="text-white font-semibold">¿Deseas aprobar esta cotización?</h3>
            <p className="text-gray-400 text-sm">
              Al aprobar, nuestro equipo se comunicará contigo para coordinar los próximos pasos.
            </p>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Comentarios opcionales (ajustes de diseño, preferencias de color, etc.)..."
              rows={3}
              className="w-full bg-[#0a1a1a] border border-primary/20 rounded-lg px-3 py-2 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-primary/60 resize-none"
            />
            <button onClick={handleApprove} disabled={approving}
              className="w-full bg-primary hover:bg-primary disabled:opacity-60 disabled:cursor-not-allowed text-white font-bold py-4 rounded-xl text-lg transition-colors">
              {approving ? "Aprobando..." : "✅ Aprobar Cotización"}
            </button>
          </div>
        )}

        {/* ── BOTÓN DE RECHAZO — solo si está pendiente ── */}
        {!isClosed && data.status === "sent" && !approved && (
          <div className="text-center">
            <p className="text-gray-600 text-xs mb-2">¿No deseas continuar con esta cotización?</p>
            <button
              onClick={() => setShowRejectDialog(true)}
              className="text-red-400/70 hover:text-red-400 text-sm underline transition-colors"
            >
              ❌ No me interesa por ahora
            </button>
          </div>
        )}

        {/* Diálogo de rechazo */}
        {showRejectDialog && (
          <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 px-4">
            <div className="bg-[#0f2424] border border-red-500/30 rounded-xl p-6 w-full max-w-md space-y-4">
              <h3 className="text-white font-semibold text-lg">¿Confirmar rechazo?</h3>
              <p className="text-gray-400 text-sm">Nos ayuda saber el motivo para mejorar nuestro servicio.</p>
              <textarea
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="Motivo (opcional)..."
                rows={3}
                className="w-full bg-[#0a1a1a] border border-red-500/20 rounded-lg px-3 py-2 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-red-500/50 resize-none"
              />
              <div className="flex gap-3">
                <button
                  onClick={() => { setShowRejectDialog(false); setRejecting(false); }}
                  className="flex-1 border border-white/20 text-gray-300 hover:bg-white/5 font-medium py-3 rounded-xl transition-colors"
                >
                  Cancelar
                </button>
                <button
                  onClick={handleReject}
                  disabled={rejecting}
                  className="flex-1 bg-red-700 hover:bg-red-800 disabled:opacity-60 text-white font-bold py-3 rounded-xl transition-colors"
                >
                  {rejecting ? "Enviando..." : "Confirmar rechazo"}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Footer */}
        <div className="text-center text-gray-600 text-xs pt-4 pb-8">
          <p>Innovar Cocinas de Diseño · Km 9 vía Cerritos, Pereira</p>
          <p className="mt-1">WhatsApp: <a href="https://wa.me/573136802025" className="text-primary">313 680 2025</a></p>
        </div>
      </div>
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, { label: string; class: string }> = {
    draft:    { label: "Borrador",  class: "bg-gray-700 text-gray-300" },
    sent:     { label: "Enviada",   class: "bg-blue-900/50 text-blue-300" },
    approved: { label: "Aprobada",  class: "bg-green-900/50 text-green-400" },
    rejected: { label: "Rechazada", class: "bg-red-900/50 text-red-400" },
  };
  const s = map[status] ?? { label: status, class: "bg-gray-700 text-gray-300" };
  return <span className={`text-xs font-semibold px-3 py-1 rounded-full ${s.class}`}>{s.label}</span>;
}

function ErrorScreen({ message }: { message: string }) {
  return (
    <div className="min-h-screen bg-[#0a1a1a] flex items-center justify-center px-4">
      <div className="text-center max-w-sm">
        <div className="text-5xl mb-4">🔗</div>
        <h1 className="text-white font-bold text-xl mb-2">Enlace no disponible</h1>
        <p className="text-gray-400 text-sm mb-6">{message}</p>
        <a href="https://wa.me/573136802025"
          className="inline-flex items-center gap-2 bg-primary text-white font-medium px-5 py-3 rounded-xl text-sm">
          Contactar por WhatsApp
        </a>
      </div>
    </div>
  );
}
