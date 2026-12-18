import { uploadProjectVideo } from "@/lib/portfolioMedia";
import { MAX_VIDEO_BYTES, canUploadPortfolioVideo } from "@shared/portfolio";
import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { trpc } from "@/lib/trpc";
import { ProjectModulePlan } from "@/components/ProjectModulePlan";
import { useAuth } from "@/_core/hooks/useAuth";
import { useLocation, useParams } from "wouter";
import { 
  Clock,
  CheckCircle2,
  AlertCircle,
  FileText,
  Upload,
  ZoomIn,
  MessageCircle,
  MessageSquare,
  FileDown,
  Plus,
  ArrowLeft,
  Info,
  Palette,
  Camera,
  ListTodo,
  History,
  Calendar,
  User,
  Phone,
  Mail,
  MapPin,
  DollarSign,
  Receipt,
  Trash2,
  RefreshCw,
  ArrowRight,
  XCircle,
  Box,
  Layers,
  ImageIcon,
  Truck,
  Hammer,
  Eye,
  EyeOff,
  Lock,
  Unlock,
  CreditCard,
  Pencil,
  Video
} from "lucide-react";
import { useEffect } from "react";
import { useFileViewer, FileViewer } from "@/components/FileViewer";
import { ProjectMaterialsPanel } from "@/components/ProjectMaterialsPanel";
import { ProjectDocsShare } from "@/components/ProjectDocsShare";
import { DespieceShare } from "@/components/DespieceShare";
import { ProjectResultCard } from "@/components/ProjectResultCard";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { AvisoInstalacion } from "@/components/AvisoInstalacion";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PhotoUploader } from "@/components/PhotoUploader";
import { PaymentsSection } from "@/components/PaymentsSection";
import { ProjectExpensesSection } from "@/components/ProjectExpensesSection";
import { PageHeader } from "@/components/PageHeader";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { ReportExportButtons } from "@/components/ReportExportButtons";
import { buildProjectReport } from "@shared/businessReports";
import { toast } from "sonner";
import { getChecklistView } from "@/lib/visitChecklist";
import { groupByVersion, type DesignVersionInfo } from "@shared/designVersions";


import { formatCurrency } from "@/lib/format";
import { PROJECT_STATUS as PROJECT_STATUSES, getProjectStatusLabel as getStatusLabel } from "@/lib/projectStatus";
const WORK_TYPES = {
  cocina: "Cocina Integral",
  closet: "Closet",
  puertas: "Puertas",
  centro_tv: "Centro de TV",
};

/**
 * Nombre que se guarda para identificar un archivo subido (p. ej. los PDF de despieces):
 * el nombre original sin extensión. Las fotos del celular (IMG_1234.jpg) no se nombran: no aportan.
 */
function fileLabel(name?: string): string {
  if (!name) return "";
  if (/\.(jpe?g|png|heic|heif|webp|gif)$/i.test(name)) return "";
  return name.replace(/\.[a-z0-9]{2,5}$/i, "").replace(/[_]+/g, " ").trim().slice(0, 200);
}

const isPdfPhoto = (p: any) => !!(p?.photoUrl?.toLowerCase().split("?")[0].endsWith(".pdf") || p?.photoUrl?.includes("application/pdf"));

export default function ProjectDetail() {
  const { user } = useAuth();
  const [, navigate] = useLocation();
  const params = useParams();
  const projectId = parseInt(params.id || "0");
  const utils = trpc.useUtils();
  const fileViewer = useFileViewer();
  
  const [showPhotoDialog, setShowPhotoDialog] = useState(false);
  // Si se abrió desde una carpeta, el archivo va a ESA carpeta: no se muestran las categorías (evita que se vaya a otra)
  const [photoFolderLocked, setPhotoFolderLocked] = useState(false);
  const [showDetailDialog, setShowDetailDialog] = useState(false);
  const [showEditDateDialog, setShowEditDateDialog] = useState(false);
  const [generatingPdf, setGeneratingPdf] = useState(false);
  
  // Video de la obra → Portafolio (sección «Después»), para aprovechar en redes
  const [videoUpload, setVideoUpload] = useState<{ name: string; pct: number } | null>(null);
  const onPickPortfolioVideos = async (input: HTMLInputElement) => {
    const list = Array.from(input.files || []);
    input.value = "";
    for (const file of list) {
      if (file.type && !file.type.startsWith("video/")) { toast.error(`${file.name} no es un video`); continue; }
      if (file.size > MAX_VIDEO_BYTES) { toast.error(`${file.name} pesa más de 1 GB`); continue; }
      setVideoUpload({ name: file.name, pct: 0 });
      try {
        await uploadProjectVideo(projectId, file, (pct) => setVideoUpload({ name: file.name, pct }));
        toast.success("Video subido al Portafolio");
      } catch (e: any) {
        toast.error(e.message || "No se pudo subir el video", { duration: 10000 });
      }
    }
    setVideoUpload(null);
  };

  const [photoForm, setPhotoForm] = useState({
    category: "medidas" as "cotizacion" | "medidas" | "disenos" | "avance" | "instalacion" | "entrega",
    subcategory: "" as string,
    photoUrls: [] as string[],
    description: "",
  });

  // Taller (jefe_taller / operario) solo puede subir en Avance, Instalación y Entrega:
  // el formulario nunca debe quedar en "Medidas" (el servidor lo rechaza con "No tienes permisos")
  useEffect(() => {
    const isWorkshop = user?.role === "jefe_taller" || user?.role === "operario";
    if (isWorkshop && !["avance", "instalacion", "entrega"].includes(photoForm.category)) {
      setPhotoForm((f: any) => ({ ...f, category: "avance", subcategory: "" }));
    }
  }, [user?.role, photoForm.category]);
  const [detailForm, setDetailForm] = useState({
    type: "nota_importante" as "medida_especial" | "nota_importante" | "foto_referencia",
    title: "",
    content: "",
    photoUrl: "",
  });
  const [editDateForm, setEditDateForm] = useState({
    estimatedInstallDate: "",
    reason: "",
  });
  const [photoToDelete, setPhotoToDelete] = useState<{ id: number; description?: string } | null>(null);
  const [advanceConfirmDialog, setAdvanceConfirmDialog] = useState<{ open: boolean; subcategory: string; nextStatus: string; hasPhotos: boolean }>({ open: false, subcategory: "", nextStatus: "", hasPhotos: false });
  
  // Toggle para ocultar información financiera (CEO, admin, comercial)
  const [showFinancialInfo, setShowFinancialInfo] = useState(false);
  const [materialExpensesTotal, setMaterialExpensesTotal] = useState(0);
  
  // Candado para evitar clics accidentales en aprobación del cliente
  const [approvalUnlocked, setApprovalUnlocked] = useState(false);
  
  // Diálogo para enviar directo a taller (saltar diseño)
  const [showDirectToWorkshopDialog, setShowDirectToWorkshopDialog] = useState(false);

  const { data: projectDetail, isLoading, error } = trpc.projects.getById.useQuery(
    { id: projectId },
    {
      enabled: !!projectId,
      staleTime: 0,
      refetchOnMount: true,
      refetchOnWindowFocus: true,
    }
  );

  // Levantamiento técnico vinculado al proyecto (diseñador, admins y jefe de taller en solo lectura; el operario no)
  const isWorkshop = user?.role === "jefe_taller" || user?.role === "operario";
  const { data: technicalVisit, isLoading: loadingVisit } = trpc.technicalVisits.getByProjectId.useQuery(
    { projectId },
    { enabled: !!projectId && user?.role !== "operario", staleTime: 30000 }
  );
  // Ubicación del trabajo (solo dirección y GPS del levantamiento): para TODOS, incluido el taller,
  // que la necesita para llegar a la instalación
  const { data: siteLocation } = trpc.technicalVisits.getLocationByProjectId.useQuery(
    { projectId },
    { enabled: !!projectId, staleTime: 60000 }
  );

  // Cargar gastos de materiales del proyecto
  const { data: expensesData } = trpc.expenses.getProjectMaterialExpenses.useQuery(
    { projectId },
    {
      enabled: !!projectId,
    }
  );

  // Actualizar total de gastos cuando cambien
  useEffect(() => {
    if (expensesData?.total) {
      setMaterialExpensesTotal(expensesData.total);
    }
  }, [expensesData?.total]);

  const uploadPhoto = trpc.projectPhotos.upload.useMutation({
    onSuccess: () => {
      utils.projects.getById.invalidate({ id: projectId });
      toast.success("Archivo subido exitosamente");
      setShowPhotoDialog(false);
      setPhotoForm({ category: "medidas", subcategory: "", photoUrls: [], description: "" });
    },
    onError: (error) => {
      toast.error(error.message || "Error al subir archivo");
    },
  });

  // Poner nombre a un archivo (p. ej. PDF de despieces) para saber cuál es cuál
  const [renameTarget, setRenameTarget] = useState<{ id: number; name: string } | null>(null);
  const renamePhoto = trpc.projectPhotos.rename.useMutation({
    onSuccess: () => {
      utils.projects.getById.invalidate({ id: projectId });
      toast.success("Nombre guardado");
      setRenameTarget(null);
    },
    onError: (error) => toast.error(error.message || "No se pudo guardar el nombre"),
  });

  const deletePhoto = trpc.projectPhotos.delete.useMutation({
    onSuccess: () => {
      utils.projects.getById.invalidate({ id: projectId });
      toast.success("Foto eliminada correctamente");
      setPhotoToDelete(null);
    },
    onError: (error) => {
      toast.error(error.message || "Error al eliminar foto");
    },
  });

  // Mutación para agregar detalles del proyecto
  const createDetail = trpc.projectDetails.create.useMutation({
    onSuccess: () => {
      utils.projects.getById.invalidate({ id: projectId });
      toast.success("Detalle agregado correctamente");
      setShowDetailDialog(false);
      setDetailForm({ type: "nota_importante", title: "", content: "", photoUrl: "" });
    },
    onError: (error) => {
      toast.error(error.message || "Error al agregar detalle");
    },
  });

  const updateDate = trpc.projects.updateEstimatedDate.useMutation({
    onSuccess: () => {
      utils.projects.getById.invalidate({ id: projectId });
      setShowEditDateDialog(false);
      setEditDateForm({ estimatedInstallDate: "", reason: "" });
      toast.success("Fecha actualizada correctamente");
    },
  });

  const approveDesign = trpc.projects.approveDesign.useMutation({
    onSuccess: () => {
      utils.projects.getById.invalidate({ id: projectId });
      toast.success("Diseño procesado correctamente");
    },
  });

  const updateStatus = trpc.projects.updateStatus.useMutation({
    onSuccess: () => {
      utils.projects.getById.invalidate({ id: projectId });
      toast.success("Proyecto avanzado a la siguiente etapa");
    },
    onError: (error) => {
      toast.error(error.message || "Error al avanzar el proyecto");
    },
  });

  // Mutaciones para enviar modelado y renders al cliente
  const sendModeladoToClient = trpc.publicGallery.sendModeladoToClient.useMutation({
    onSuccess: (data) => {
      utils.projects.getById.invalidate({ id: projectId });
      toast.success(data.message);
      if ((data as any).whatsAppLink) {
        window.open((data as any).whatsAppLink, "_blank");
      }
    },
    onError: (error) => {
      toast.error(error.message || "Error al enviar modelado");
    },
  });

  const sendRendersToClient = trpc.publicGallery.sendRendersToClient.useMutation({
    onSuccess: (data) => {
      utils.projects.getById.invalidate({ id: projectId });
      toast.success(data.message);
      if ((data as any).whatsAppLink) {
        window.open((data as any).whatsAppLink, "_blank");
      }
    },
    onError: (error) => {
      toast.error(error.message || "Error al enviar renders");
    },
  });

  const resetRendersApproval = trpc.publicGallery.resetRendersApproval.useMutation({
    onSuccess: (data) => {
      utils.projects.getById.invalidate({ id: projectId });
      toast.success("Aprobación de renders reiniciada");
    },
    onError: (error) => {
      toast.error(error.message || "Error al reiniciar aprobación");
    },
  });

  const resetModeladoApproval = trpc.publicGallery.resetModeladoApproval.useMutation({
    onSuccess: (data) => {
      utils.projects.getById.invalidate({ id: projectId });
      toast.success("Aprobacion de modelado reiniciada");
    },
    onError: (error) => {
      toast.error(error.message || "Error al reiniciar aprobacion");
    },
  });

  const sendSectionNotification = trpc.projects.sendSectionNotification.useMutation({
    onSuccess: (data) => {
      utils.projects.getById.invalidate({ id: projectId });
      toast.success(data.message || "Notificacion enviada por WhatsApp");
    },
    onError: (error) => {
      toast.error(error.message || "Error al enviar notificacion");
    },
  });

  const notifyStageAdvanceFromDetail = trpc.publicGallery.notifyStageAdvance.useMutation({
    onSuccess: (result) => {
      toast.success(result.message);
      if (user?.role === "jefe_taller" || user?.role === "operario") {
        // Jefe/operario: abre WhatsApp de la empresa para que admin reenvie al cliente
        const projectName = projectDetail?.name || '';
        const msg = `📋 Avance listo: *${result.stageLabel}* - Proyecto "${projectName}"

Por favor envie la notificacion al cliente desde el numero oficial de Innovar.${result.whatsAppLink ? `\n\nEnlace directo al cliente:\n${result.whatsAppLink}` : ''}`;
        window.open(`https://wa.me/573136802025?text=${encodeURIComponent(msg)}`, "_blank");
      } else if (result.whatsAppLink) {
        // Admin/super_admin/comercial: abrir directamente al cliente
        window.open(result.whatsAppLink, "_blank");
      }
    },
    onError: (error) => {
      toast.error(error.message || "Error al notificar al cliente");
    },
  });

  // Funcion para enviar notificacion de seccion
  const handleSendSectionNotification = (subcategory: string) => {
    if (!projectId) return;
    // Convertir subcategory a sectionKey válido
    const sectionKey = subcategoryToSectionKey[subcategory] || "corte";
    sendSectionNotification.mutate({
      projectId,
      sectionKey,
    });
  };

  // Mapeo de subcategory a stageName para notifyStageAdvance
  const subcategoryToStageName: Record<string, "corte" | "enchape" | "ensamble" | "listo_instalacion" | "trabajando_instalacion" | "entregado"> = {
    corte: "corte",
    enchape: "enchape",
    armado: "ensamble",
    proceso_instalacion: "trabajando_instalacion",
    fotos_finales: "entregado",
    fotos_iniciales: "corte",
    renders: "corte",
    despieces: "corte",
    detalles: "corte",
    modelado_3d: "corte",
    dibujo: "corte",
  };

  // Funcion para notificar via WhatsApp directo al cliente (todos los roles)
  const handleNotifyViaWhatsApp = (subcategory: string) => {
    if (!projectId) return;
    const stageName = subcategoryToStageName[subcategory] || "corte";
    notifyStageAdvanceFromDetail.mutate({ projectId, stageName });
  };

  // Verificar si el usuario puede enviar notificaciones de seccion
  const canSendSectionNotification = () => {
    const role = user?.role;
    return role === "super_admin" || role === "admin" || role === "comercial" || role === "jefe_taller" || role === "operario";
  };

  // Mapeo de subcategory a sectionKey válido para el backend
  const subcategoryToSectionKey: Record<string, "corte" | "enchape" | "armado" | "instalacion" | "entrega"> = {
    // Fotos de avance
    corte: "corte",
    enchape: "enchape",
    armado: "armado",
    // Fotos de instalación
    proceso_instalacion: "instalacion",
    // Fotos finales
    fotos_finales: "entrega",
    // Fallback para otros valores
    fotos_iniciales: "corte",
    renders: "corte",
    despieces: "corte",
    detalles: "corte",
    modelado_3d: "corte",
    dibujo: "corte",
  };

  // Mapeo de seccion a emoji y nombre
  const sectionNotificationMap: Record<string, { emoji: string; name: string }> = {
    corte: { emoji: "📦", name: "Corte" },
    enchape: { emoji: "🎨", name: "Enchape" },
    armado: { emoji: "🔧", name: "Armado" },
    instalacion: { emoji: "🏠", name: "Instalacion" },
    entrega: { emoji: "✅", name: "Entrega" },
  }

  // Mapeo de subcategoría de foto a siguiente estado del proyecto
  const photoToNextStatus: Record<string, string> = {
    despiece: "corte",
    corte: "enchape",
    enchape: "ensamble",
    armado: "listo_instalacion",
    proceso_instalacion: "trabajando_instalacion",
    fotos_finales: "entregado",
  };

  // Mapeo de subcategoría a estado requerido para mostrar botón de avanzar
  // El botón aparece cuando el proyecto está en la etapa correspondiente o en etapas anteriores de producción
  const photoToCurrentStatus: Record<string, string[]> = {
    despiece: ["despiece", "pendiente_render", "aprobacion_final"],
    corte: ["corte", "despiece"],
    enchape: ["enchape", "corte"],
    armado: ["ensamble", "enchape"],
    proceso_instalacion: ["trabajando_instalacion", "listo_instalacion"],
    fotos_finales: ["trabajando_instalacion", "entregado"],
  };

  // Verificar si el usuario tiene rol permitido para avanzar
  const canShowAdvanceButton = (subcategory: string) => {
    const role = user?.role;
    const allowedRoles = ["super_admin", "admin", "jefe_taller", "operario"];
    if (!role || !allowedRoles.includes(role)) return false;
    return !!photoToNextStatus[subcategory];
  };

  // Mapeo de subcategoría a la etapa anterior requerida
  const previousStageMap: Record<string, string> = {
    corte: "despieces",  // despieces con 's' es la subcategoría correcta
    enchape: "corte",
    armado: "enchape",
    proceso_instalacion: "armado",
    fotos_finales: "proceso_instalacion",
  };

  // Verificar si la etapa anterior tiene al menos una foto
  const hasPreviousStagePhotos = (subcategory: string): boolean => {
    const previousStage = previousStageMap[subcategory];
    if (!previousStage) return true; // despiece no tiene etapa anterior
    
    const photos = projectDetail?.photos || [];
    return photos.some((p: any) => p.subcategory === previousStage);
  };

  // Verificar si se puede subir fotos a esta etapa
  const canUploadToStage = (subcategory: string): { allowed: boolean; message?: string } => {
    // Siempre permitir para admin, super_admin, jefe_taller y operario
    if (user?.role === "super_admin" || user?.role === "admin" || user?.role === "jefe_taller" || user?.role === "operario") {
      return { allowed: true };
    }
    
    // Verificar si la etapa anterior tiene fotos
    if (!hasPreviousStagePhotos(subcategory)) {
      const previousStage = previousStageMap[subcategory];
      const previousLabel = subcategoryLabels[previousStage] || previousStage;
      return { 
        allowed: false, 
        message: `Debe completar la etapa de ${previousLabel} primero (subir al menos 1 foto)` 
      };
    }
    
    return { allowed: true };
  };

  // Abrir diálogo de confirmación para avanzar
  const openAdvanceConfirmDialog = (subcategory: string) => {
    const nextStatus = photoToNextStatus[subcategory];
    const photos = projectDetail?.photos || [];
    const hasPhotos = photos.some((p: any) => p.subcategory === subcategory);
    
    setAdvanceConfirmDialog({
      open: true,
      subcategory,
      nextStatus: nextStatus || "",
      hasPhotos
    });
  };

  const handleAdvanceFromPhoto = () => {
    const { subcategory, nextStatus } = advanceConfirmDialog;
    if (!nextStatus || !projectDetail?.id) return;
    
    updateStatus.mutate({
      projectId: projectDetail.id,
      newStatus: nextStatus as any,
    });
    setAdvanceConfirmDialog({ open: false, subcategory: "", nextStatus: "", hasPhotos: false });
  };

  // Nota: exportPdf se implementará después

  const handleExportPdf = () => {
    toast.info("Función de exportar PDF en desarrollo");
  };

  const categoryLabels: Record<string, string> = {
    cotizacion: "Cotización",
    medidas: "Levantamiento de proyecto",
    disenos: "Diseños",
    avance: "Avance",
    instalacion: "Instalación",
    entrega: "Entrega",
  };

  const subcategoryLabels: Record<string, string> = {
    documento_cotizacion: "Documento",
    fotos_iniciales: "Fotos Iniciales",
    dibujo: "Dibujo",
    renders: "Renders",
    despieces: "Despieces",
    detalles: "Planos técnicos y medidas",
    medidas_electrodomesticos: "Planos técnicos · Medidas electrodomésticos",
    modelado_3d: "Modelado 3D",
    corte: "Corte",
    enchape: "Enchape",
    armado: "Armado",
    proceso_instalacion: "Proceso",
    fotos_finales: "Fotos Finales",
  };

  const canUploadToFolder = (folder: string) => {
    const role = user?.role;
    const uploadPermissions: Record<string, string[]> = {
      // Pre-producción: diseñador + comercial según su fase
      documento_cotizacion: ["super_admin", "admin", "comercial", "disenador"],
      fotos_iniciales: ["super_admin", "admin", "comercial", "disenador"],
      dibujo: ["super_admin", "admin", "comercial", "disenador"],
      renders: ["super_admin", "admin", "disenador"],
      despieces: ["super_admin", "admin", "disenador"],
      detalles: ["super_admin", "admin", "disenador"],
      medidas_electrodomesticos: ["super_admin", "admin", "comercial", "disenador"],
      modelado_3d: ["super_admin", "admin", "disenador"],
      // Producción: jefe_taller y operario suben fotos
      corte: ["super_admin", "admin", "jefe_taller", "operario"],
      enchape: ["super_admin", "admin", "jefe_taller", "operario"],
      armado: ["super_admin", "admin", "jefe_taller", "operario"],
      proceso_instalacion: ["super_admin", "admin", "jefe_taller", "operario"],
      fotos_finales: ["super_admin", "admin", "jefe_taller", "operario"],
    };
    const allowedRoles = uploadPermissions[folder] || [];
    return allowedRoles.includes(role || "");
  };

  const getFilteredFolders = () => {
    const role = user?.role;
    const allFolders = {
      cotizacion: ["documento_cotizacion"],
      medidas: ["fotos_iniciales", "dibujo"],
      disenos: ["modelado_3d", "renders", "detalles", "despieces"],
      avance: ["corte", "enchape", "armado"],
      instalacion: ["proceso_instalacion"],
      entrega: ["fotos_finales"],
    };

    if (role === "super_admin" || role === "admin") {
      return allFolders;
    }

    const filtered: Record<string, string[]> = {};
    Object.entries(allFolders).forEach(([category, subcategories]) => {
      const allowedSubs = subcategories.filter((sub) => {
        const viewPermissions: Record<string, string[]> = {
          // Todos ven todo (jefe/operario ven pre-producción en solo lectura)
          // Taller (jefe_taller/operario) NO ve nada comercial: sin cotización ni precios
          documento_cotizacion: ["super_admin", "admin", "comercial"],
          fotos_iniciales: ["super_admin", "admin", "comercial", "disenador", "jefe_taller", "operario"],
          dibujo: ["super_admin", "admin", "comercial", "disenador", "jefe_taller", "operario"],
          renders: ["super_admin", "admin", "comercial", "disenador", "jefe_taller", "operario"],
          despieces: ["super_admin", "admin", "comercial", "disenador", "jefe_taller", "operario"],
          detalles: ["super_admin", "admin", "comercial", "disenador", "jefe_taller", "operario"],
          medidas_electrodomesticos: ["super_admin", "admin", "comercial", "disenador", "jefe_taller", "operario"],
          modelado_3d: ["super_admin", "admin", "comercial", "disenador", "jefe_taller", "operario"],
          corte: ["super_admin", "admin", "comercial", "disenador", "jefe_taller", "operario"],
          enchape: ["super_admin", "admin", "comercial", "disenador", "jefe_taller", "operario"],
          armado: ["super_admin", "admin", "comercial", "disenador", "jefe_taller", "operario"],
          proceso_instalacion: ["super_admin", "admin", "comercial", "disenador", "jefe_taller", "operario"],
          fotos_finales: ["super_admin", "admin", "comercial", "disenador", "jefe_taller", "operario"],
        };
        return viewPermissions[sub]?.includes(role || "") ?? false;
      });
      if (allowedSubs.length > 0) {
        filtered[category] = allowedSubs;
      }
    });

    return filtered;
  };

  const filteredFolders = getFilteredFolders();
  const disenoFolders = Object.fromEntries(
    Object.entries(filteredFolders).filter(([cat]) => ['medidas', 'disenos'].includes(cat))
  );
  const produccionFolders = Object.fromEntries(
    Object.entries(filteredFolders).filter(([cat]) => ['avance'].includes(cat))
  );
  const instalacionFolders = Object.fromEntries(
    Object.entries(filteredFolders).filter(([cat]) => ['instalacion', 'entrega'].includes(cat))
  );

  if (!user) {
    return (
      <div className="min-h-screen bg-background">
        
        <div className="container py-8">
          <p>Debes iniciar sesión para ver este proyecto.</p>
        </div>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background">
        
        <div className="container py-8">
          <div className="flex items-center justify-center h-64">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
          </div>
        </div>
      </div>
    );
  }

  if (!projectDetail) {
    // Proyecto en proceso de diseño — no disponible aún para taller/operario
    const isEnDiseno = (error as any)?.message === "EN_DISENO";
    return (
      <div className="min-h-screen bg-background">
        <div className="container py-8 flex items-center justify-center min-h-[60vh]">
          <div className="text-center space-y-4 max-w-sm">
            {isEnDiseno ? (
              <>
                <div className="text-6xl">🎨</div>
                <h2 className="text-xl font-semibold text-white">En proceso de diseño</h2>
                <p className="text-sm text-gray-400">
                  Este proyecto aún está en etapa de diseño. Estará disponible aquí cuando sea aprobado y pase a taller.
                </p>
              </>
            ) : (
              <>
                <div className="text-5xl">🔍</div>
                <h2 className="text-lg font-semibold text-white">Proyecto no encontrado</h2>
                {error && <p className="text-red-400 text-sm">{error.message}</p>}
              </>
            )}
            <Button onClick={() => window.history.back()} variant="outline" className="mt-2">
              <ArrowLeft className="h-4 w-4 mr-2" />
              Volver a Proyectos
            </Button>
          </div>
        </div>
      </div>
    );
  }

  const formatDate = (date: Date | string | null | undefined) => {
    if (!date) return "No definida";
    return new Date(date).toLocaleDateString("es-CO", { year: "numeric", month: "long", day: "numeric" });
  };

  return (
    <div className="min-h-screen pb-20 md:pb-0 bg-background">
      
      <FileViewer
        files={fileViewer.files}
        initialIndex={fileViewer.initialIndex}
        isOpen={fileViewer.isOpen}
        onClose={fileViewer.closeViewer}
      />
      
      <div className="container py-6">
        {/* Breadcrumbs (en celular sobra: ya está el botón Atrás y la barra de abajo) */}
        <div className="hidden sm:block">
          <Breadcrumbs
            items={[
              { label: "Proyectos", href: "/projects" },
              { label: projectDetail.name },
            ]}
          />
        </div>
        
        {/* Header */}
        <PageHeader
          title={projectDetail.name}
          subtitle={WORK_TYPES[projectDetail.workType as keyof typeof WORK_TYPES] || projectDetail.workType}
          showBack={true}
          actions={
            <Badge className={`${PROJECT_STATUSES[projectDetail.status as keyof typeof PROJECT_STATUSES]?.color || "bg-gray-500"} text-white text-sm px-3 py-1`}>
              {getStatusLabel(projectDetail.status, (projectDetail as any).modeladoRevisionNumber, (projectDetail as any).renderRevisionNumber)}
            </Badge>
          }
        />

        {/* Acciones rápidas: en celular una sola fila que se desliza */}
        <div className="flex gap-2 mb-4 sm:mb-6 overflow-x-auto scrollbar-hide -mx-3.5 px-3.5 sm:mx-0 sm:px-0 sm:flex-wrap sm:overflow-visible [&>button]:shrink-0">
          {/* (Se quitó el botón "WhatsApp" que solo abría el chat vacío con el cliente: cada etapa ya tiene su envío con mensaje y enlace) */}
          <Button variant="outline" size="sm" onClick={handleExportPdf} disabled={generatingPdf}>
            <FileDown className="h-4 w-4 mr-1" />
            {generatingPdf ? "Generando..." : "Exportar PDF"}
          </Button>
          <Button variant="outline" size="sm" onClick={() => { setPhotoFolderLocked(false); setShowPhotoDialog(true); }}>
            <Upload className="h-4 w-4 mr-1" />
            Subir Foto
          </Button>
          {(user?.role === "admin" || user?.role === "super_admin" || user?.role === "jefe_taller") && (
            <Button
              variant="outline"
              size="sm"
              className="bg-amber-400 hover:bg-amber-500 text-amber-100 border-amber-500"
              onClick={() => {
                setEditDateForm({
                  estimatedInstallDate: projectDetail.estimatedInstallDate 
                    ? new Date(projectDetail.estimatedInstallDate).toISOString().split("T")[0] 
                    : "",
                  reason: "",
                });
                setShowEditDateDialog(true);
              }}
            >
              <Calendar className="h-4 w-4 mr-1" />
              Editar Fechas
            </Button>
          )}
          {/* Botón Enviar directo a Taller - Solo para super_admin y admin, y solo cuando se puede usar */}
          {(user?.role === "admin" || user?.role === "super_admin") &&
            ["adelanto_recibido", "en_diseno", "pendiente_modelado", "pendiente_render"].includes(projectDetail.status as string) && (
            <Button
              variant="outline"
              size="sm"
              className={`${
                ["adelanto_recibido", "en_diseno", "pendiente_modelado", "pendiente_render"].includes(projectDetail.status as string)
                  ? "bg-orange-500 hover:bg-orange-600 text-white border-orange-600"
                  : "bg-white/[0.10] text-gray-400 border-white/[0.15] cursor-not-allowed"
              }`}
              disabled={
                !["adelanto_recibido", "en_diseno", "pendiente_modelado", "pendiente_render"].includes(projectDetail.status as string) ||
                updateStatus.isPending
              }
              onClick={() => setShowDirectToWorkshopDialog(true)}
              title={
                ["adelanto_recibido", "en_diseno", "pendiente_modelado", "pendiente_render"].includes(projectDetail.status as string)
                  ? "Saltar etapas de diseño y enviar proyecto directamente al taller"
                  : "Solo disponible en etapas de diseño (adelanto recibido, en diseño, pendiente modelado, pendiente render)"
              }
            >
              <Hammer className="h-4 w-4 mr-1" />
              Directo a Taller
            </Button>
          )}
        </div>

        {/* Centro de Control de Diseño — ahora dentro del tab Diseño */}

        {/* Tabs — estructura por área */}
        <Tabs defaultValue="info" className="w-full">
          <TabsList className="flex overflow-x-auto w-full gap-1 h-auto p-1 bg-muted/50 mb-4 scrollbar-hide">
            <TabsTrigger
              value="info"
              className="flex-shrink-0 text-xs sm:text-sm px-2 sm:px-3 py-2 transition-colors rounded-md whitespace-nowrap"
            >
              <Info className="h-3.5 w-3.5 mr-1" />
              <span>Info</span>
            </TabsTrigger>
            {user?.role !== "disenador" && user?.role !== "jefe_taller" && user?.role !== "operario" && (
              <TabsTrigger
                value="financiero"
                className="flex-shrink-0 text-xs sm:text-sm px-2 sm:px-3 py-2 transition-colors rounded-md whitespace-nowrap"
              >
                <DollarSign className="h-3.5 w-3.5 mr-1" />
                <span>Financiero</span>
              </TabsTrigger>
            )}
            <TabsTrigger
              value="diseno"
              className="flex-shrink-0 text-xs sm:text-sm px-2 sm:px-3 py-2 transition-colors rounded-md whitespace-nowrap"
            >
              <Palette className="h-3.5 w-3.5 mr-1" />
              <span>Diseño</span>
            </TabsTrigger>
            <TabsTrigger
              value="materiales"
              className="flex-shrink-0 text-xs sm:text-sm px-2 sm:px-3 py-2 transition-colors rounded-md whitespace-nowrap"
            >
              <Layers className="h-3.5 w-3.5 mr-1" />
              <span>Materiales</span>
            </TabsTrigger>
            <TabsTrigger
              value="produccion"
              className="flex-shrink-0 text-xs sm:text-sm px-2 sm:px-3 py-2 transition-colors rounded-md whitespace-nowrap"
            >
              <Hammer className="h-3.5 w-3.5 mr-1" />
              <span>Producción</span>
            </TabsTrigger>
            <TabsTrigger
              value="instalacion"
              className="flex-shrink-0 text-xs sm:text-sm px-2 sm:px-3 py-2 transition-colors rounded-md whitespace-nowrap"
            >
              <Truck className="h-3.5 w-3.5 mr-1" />
              <span>Instalación</span>
            </TabsTrigger>
            {user?.role !== "disenador" && user?.role !== "jefe_taller" && user?.role !== "operario" && (
              <TabsTrigger
                value="postventa"
                className="flex-shrink-0 text-xs sm:text-sm px-2 sm:px-3 py-2 transition-colors rounded-md whitespace-nowrap"
              >
                <CheckCircle2 className="h-3.5 w-3.5 mr-1" />
                <span>Postventa</span>
              </TabsTrigger>
            )}
            {user?.role !== "jefe_taller" && user?.role !== "operario" && user?.role !== "disenador" && (
              <TabsTrigger
                value="history"
                className="flex-shrink-0 text-xs sm:text-sm px-2 sm:px-3 py-2 text-muted-foreground transition-colors rounded-md whitespace-nowrap"
              >
                <History className="h-3.5 w-3.5 mr-1" />
                <span>Historial</span>
              </TabsTrigger>
            )}
          </TabsList>

          {/* Tab Información */}
          <TabsContent value="info" className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              <Card style={{ background: "var(--card)", border: "1px solid rgba(255,255,255,0.08)" }}>
                <CardHeader className="py-3 bg-blue-500/10">
                  <CardTitle className="text-sm flex items-center gap-2">
                    <User className="h-4 w-4 text-blue-400" />
                    Información del Cliente
                  </CardTitle>
                </CardHeader>
                <CardContent className="text-sm space-y-2 pt-4">
                  <p className="flex items-center gap-2">
                    <User className="h-4 w-4 text-muted-foreground" />
                    <strong>Nombre:</strong> {projectDetail.client?.name}
                  </p>
                  {user?.role !== "disenador" && user?.role !== "jefe_taller" && user?.role !== "operario" && (
                    <>
                      <p className="flex items-center gap-2">
                        <Phone className="h-4 w-4 text-muted-foreground" />
                        <strong>Teléfono:</strong> {projectDetail.client?.whatsappPhone}
                      </p>
                      <AvisoInstalacion nombre={projectDetail.client?.name || ""} telefono={projectDetail.client?.whatsappPhone} projectId={projectId} instalando={(projectDetail.photos || []).some((ph: any) => ph.subcategory === "proceso_instalacion")} alerta={(projectDetail.photos || []).some((ph: any) => ph.subcategory === "armado") && !["trabajando_instalacion", "entregado"].includes(projectDetail.status as string)} producto={({ cocina: "cocina", closet: "closet", puertas: "puertas", centro_tv: "centro de TV" } as Record<string, string>)[projectDetail.workType as string] || "proyecto"} />
                      <p className="flex items-center gap-2">
                        <Mail className="h-4 w-4 text-muted-foreground" />
                        <strong>Email:</strong> {projectDetail.client?.email || "N/A"}
                      </p>
                    </>
                  )}
                  <p className="flex items-center gap-2">
                    <MapPin className="h-4 w-4 text-muted-foreground" />
                    <strong>Dirección:</strong> {projectDetail.client?.address || "N/A"}
                  </p>
                  {(() => {
                    // GPS del levantamiento (o, si no hay GPS, búsqueda por dirección)
                    const lat = (technicalVisit as any)?.geoLocation?.latitude ?? siteLocation?.latitude;
                    const lng = (technicalVisit as any)?.geoLocation?.longitude ?? siteLocation?.longitude;
                    const addr = [siteLocation?.address || projectDetail.client?.address, siteLocation?.city].filter(Boolean).join(", ");
                    const href = lat != null && lng != null
                      ? `https://www.google.com/maps/dir//${lat},${lng}`
                      : addr ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(addr)}` : null;
                    if (!href) return null;
                    return (
                      <>
                        {siteLocation?.address && siteLocation.address !== projectDetail.client?.address && (
                          <p className="flex items-center gap-2 text-xs text-muted-foreground">
                            <MapPin className="h-3.5 w-3.5" /> Sitio de la obra: {siteLocation.address}{siteLocation.city ? `, ${siteLocation.city}` : ""}
                          </p>
                        )}
                        <a
                          href={href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-2 flex items-center justify-center gap-2 px-4 py-2.5 bg-green-600 hover:bg-green-500 text-white text-sm font-bold rounded-lg transition-colors w-full"
                        >
                          📍 {lat != null ? "Navegar al domicilio" : "Buscar dirección en Maps"}
                        </a>
                      </>
                    );
                  })()}
                </CardContent>
              </Card>

              {user?.role !== "disenador" && user?.role !== "jefe_taller" && user?.role !== "operario" && (
                <Card style={{ background: "var(--card)", border: "1px solid rgba(255,255,255,0.08)" }}>
                  <CardHeader className="py-3 bg-green-500/10">
                    <div className="flex items-center justify-between">
                      <CardTitle className="text-sm flex items-center gap-2">
                        <DollarSign className="h-4 w-4 text-green-400" />
                        Información Financiera
                      </CardTitle>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setShowFinancialInfo(!showFinancialInfo)}
                        className="h-7 px-2 text-xs"
                      >
                        {showFinancialInfo ? (
                          <><EyeOff className="h-4 w-4 mr-1" /> Ocultar</>
                        ) : (
                          <><Eye className="h-4 w-4 mr-1" /> Mostrar</>
                        )}
                      </Button>
                    </div>
                  </CardHeader>
                  {showFinancialInfo ? (
                    <CardContent className="text-sm space-y-3 pt-4">
                      {/* Total del proyecto */}
                      <div className="flex justify-between items-center py-2 border-b">
                        <div>
                          <span className="text-muted-foreground">Total del Proyecto</span>
                          {(projectDetail as any).quotation?.quotationNumber && (
                            <p className="text-[10px] text-indigo-500 mt-0.5">
                              💰 Según {(projectDetail as any).quotation.quotationNumber}
                              {(projectDetail as any).quotation.versionNumber > 1 && (
                                <span className="font-semibold"> (V{(projectDetail as any).quotation.versionNumber} — precio vigente)</span>
                              )}
                            </p>
                          )}
                        </div>
                        <span className="font-bold text-lg">{formatCurrency((projectDetail as any).financialInfo?.totalAmount || 0)}</span>
                      </div>
                      
                      {/* Desglose de Pagos Dinámico */}
                      <div className="bg-blue-500/10 border border-blue-500/25 rounded-lg p-3 mb-3">
                        <p className="text-xs font-semibold text-blue-300 mb-2">Desglose de Pagos</p>
                        <div className="space-y-1 text-xs text-blue-400">
                          {(projectDetail as any).payments && (projectDetail as any).payments.length > 0 ? (
                            (projectDetail as any).payments.map((payment: any, idx: number) => (
                              <p key={idx}>
                                • {payment.movementType === 'discount' ? '🔴 Descuento' :
                                   payment.movementType === 'surcharge' ? '🟠 Recargo' :
                                   payment.type === 'adelanto' ? 'Pago 1 (Adelanto)' :
                                   payment.type === 'saldo_final' ? 'Pago 2 (Final)' :
                                   payment.type === 'abono' ? `Abono ${idx}` : 'Otro Pago'}
                                : {formatCurrency(payment.amount)}
                              </p>
                            ))
                          ) : (
                            <p>Sin pagos registrados</p>
                          )}
                        </div>
                      </div>
                      
                      {/* Total Pagado */}
                      <div className="flex justify-between items-center py-2 border-b">
                        <span className="text-muted-foreground">Total Pagado ({Math.round(((projectDetail as any).financialInfo?.totalCobrado || 0) / ((projectDetail as any).financialInfo?.totalAmount || 1) * 100)}%)</span>
                        <span className="font-semibold text-green-400">{formatCurrency((projectDetail as any).financialInfo?.totalCobrado || 0)}</span>
                      </div>
                      
                      {/* Saldo pendiente - DESTACADO */}
                      <div className={`border rounded-lg p-3 ${
                        (projectDetail as any).financialInfo?.remainingAmount > 0
                          ? "bg-amber-500/10 border-amber-500/25"
                          : "bg-green-500/10 border-green-500/25"
                      }`}>
                        <div className="flex justify-between items-center">
                          <span className={`font-medium ${
                            (projectDetail as any).financialInfo?.remainingAmount > 0
                              ? "text-amber-300"
                              : "text-green-300"
                          }`}>
                            {(projectDetail as any).financialInfo?.remainingAmount > 0
                              ? `Saldo Pendiente (${Math.round(((projectDetail as any).financialInfo?.remainingAmount || 0) / ((projectDetail as any).financialInfo?.totalAmount || 1) * 100)}%)`
                              : "✅ Cancelado 100%"}
                          </span>
                          <span className={`font-bold text-xl ${
                            (projectDetail as any).financialInfo?.remainingAmount > 0
                              ? "text-amber-400"
                              : "text-green-400"
                          }`}>
                            {(projectDetail as any).financialInfo?.remainingAmount > 0
                              ? formatCurrency((projectDetail as any).financialInfo?.remainingAmount || 0)
                              : "✓ Completado"}
                          </span>
                        </div>
                        {projectDetail.status === "entregado" && (projectDetail as any).financialInfo?.remainingAmount > 0 && (
                          <p className="text-xs text-amber-300 mt-1">
                            ⚠️ Proyecto entregado - Pendiente de cobro
                          </p>
                        )}
                      </div>
                      
                      {/* Botones de documentos */}
                      <div className="flex gap-2 pt-2">
                        {projectDetail.advanceReceiptUrl && (
                          <Button
                            variant="outline"
                            size="sm"
                            className="flex-1"
                            onClick={() => fileViewer.openViewer([{ url: projectDetail.advanceReceiptUrl!, title: "Comprobante de Pago" }], 0)}
                          >
                            <Receipt className="h-4 w-4 mr-1" />
                            Ver Recibo 60%
                          </Button>
                        )}
                        {(projectDetail as any).quotationPdfUrl && (
                          <Button
                            variant="outline"
                            size="sm"
                            className="flex-1"
                            onClick={() => fileViewer.openViewer([{ url: (projectDetail as any).quotationPdfUrl!, title: "PDF Cotización" }], 0)}
                          >
                            <FileText className="h-4 w-4 mr-1" />
                            Cotización
                          </Button>
                        )}
                      </div>
                    </CardContent>
                  ) : (
                    <CardContent className="py-8 flex flex-col items-center justify-center">
                      <div className="w-20 h-20 rounded-full bg-gradient-to-br from-green-900/30 to-green-200 flex items-center justify-center mb-2">
                        <DollarSign className="h-10 w-10 text-green-400" />
                      </div>
                    </CardContent>
                  )}
                </Card>
              )}

              {projectDetail && user?.role !== "disenador" && user?.role !== "jefe_taller" && user?.role !== "operario" && (
                <ProjectResultCard
                  totalAmount={Number((projectDetail as any).financialInfo?.totalAmount || 0)}
                  materialExpenses={materialExpensesTotal}
                  status={projectDetail.status}
                />
              )}

              <Card style={{ background: "var(--card)", border: "1px solid rgba(255,255,255,0.08)" }}>
                <CardHeader className="py-3 bg-purple-500/10">
                  <CardTitle className="text-sm flex items-center gap-2">
                    <Calendar className="h-4 w-4 text-purple-400" />
                    Fechas del Proyecto
                  </CardTitle>
                </CardHeader>
                <CardContent className="text-sm space-y-2 pt-4">
                  {/* Fechas de la cotización */}
                  {(projectDetail as any).quotation?.createdAt && (
                    <p className="text-blue-400">
                      <strong>📋 Cotización creada:</strong> {formatDate((projectDetail as any).quotation.createdAt)}
                    </p>
                  )}
                  {(projectDetail as any).quotation?.validUntil && (
                    <p className={new Date((projectDetail as any).quotation.validUntil) < new Date() ? "text-red-500" : "text-blue-400"}>
                      <strong>📅 Válida hasta:</strong> {formatDate((projectDetail as any).quotation.validUntil)}
                      {new Date((projectDetail as any).quotation.validUntil) < new Date() && " (Vencida)"}
                    </p>
                  )}
                  
                  {/* Fecha de creación del proyecto */}
                  <p><strong>Creado:</strong> {formatDate(projectDetail.createdAt)}</p>
                  
                  {/* Fechas de instalación - Tentativa (roja) y Oficial (verde) - Siempre visibles */}
                  {projectDetail.tentativeInstallDate && (
                    <p className="text-red-400 font-medium">
                      <strong>🔴 Instalación tentativa:</strong> {formatDate(projectDetail.tentativeInstallDate)}
                    </p>
                  )}
                  {projectDetail.estimatedInstallDate && projectDetail.isInstallDateOfficial && (
                    <p className="text-green-400 font-medium">
                      <strong>🟢 Instalación oficial:</strong> {formatDate(projectDetail.estimatedInstallDate)}
                    </p>
                  )}
                  {projectDetail.estimatedInstallDate && !projectDetail.isInstallDateOfficial && !projectDetail.tentativeInstallDate && (
                    <p><strong>Instalación Est.:</strong> {formatDate(projectDetail.estimatedInstallDate)}</p>
                  )}

                </CardContent>
              </Card>
            </div>

            {((projectDetail as any).file3dUrl || (projectDetail as any).fileDesgloseUrl) && (
              <Card style={{ background: "var(--card)", border: "1px solid rgba(255,255,255,0.08)" }}>
                <CardHeader className="py-3">
                  <CardTitle className="text-sm">Archivos de Diseño</CardTitle>
                </CardHeader>
                <CardContent className="flex flex-wrap gap-2">
                  {(projectDetail as any).file3dUrl && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => fileViewer.openViewer([{ url: (projectDetail as any).file3dUrl!, title: "Archivo 3D" }], 0)}
                    >
                      <FileText className="h-4 w-4 mr-1" />
                      Ver 3D
                    </Button>
                  )}
                  {(projectDetail as any).fileDesgloseUrl && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => fileViewer.openViewer([{ url: (projectDetail as any).fileDesgloseUrl!, title: "Despiece" }], 0)}
                    >
                      <FileText className="h-4 w-4 mr-1" />
                      Ver Despiece
                    </Button>
                  )}
                </CardContent>
              </Card>
            )}
          </TabsContent>

          {/* Tab Materiales — oficina elige, taller consulta */}
          <TabsContent value="materiales" className="space-y-4">
            <ProjectMaterialsPanel projectId={projectDetail.id} />
          </TabsContent>

          {/* Tab Producción */}
          <TabsContent value="produccion" className="space-y-4">
            {(user?.role === "jefe_taller" || user?.role === "operario") && (
              <ProjectModulePlan projectId={projectId} defaultOpen={false} />
            )}
            {/* Fotos avance producción */}
            {Object.entries(produccionFolders).map(([category, subcategories]) => (
              <Card key={category}>
                <CardHeader className="py-3 bg-gradient-to-r from-orange-500 to-amber-500">
                  <CardTitle className="text-base font-bold text-white">{categoryLabels[category] || category}</CardTitle>
                </CardHeader>
                <CardContent className="pt-4">
                  <div className="space-y-4">
                    {(subcategories as string[]).map((subcategory) => {
                      const photos = projectDetail.photos?.filter(
                        (p: any) => p.category === category && p.subcategory === subcategory
                      ) || [];
                      return (
                        <div key={subcategory} className="border rounded-lg p-3">
                          <div className="flex items-center justify-between mb-2">
                            <h5 className="font-semibold text-sm text-orange-300 flex items-center gap-2">
                              <span className="w-2 h-2 bg-orange-500 rounded-full"></span>
                              {subcategoryLabels[subcategory] || subcategory}
                              <span className={`ml-2 px-2 py-0.5 rounded-full text-xs ${photos.length > 0 ? 'bg-orange-500/15 text-orange-300' : 'bg-white/[0.06] text-gray-500'}`}>
                                {photos.length} fotos
                              </span>
                            </h5>
                            {canUploadToFolder(subcategory) && (() => {
                              const uc = canUploadToStage(subcategory);
                              return (
                                <Button variant="ghost" size="sm" disabled={!uc.allowed} title={uc.message || "Subir foto"}
                                  onClick={() => { if (!uc.allowed) { toast.error(uc.message); return; } setPhotoForm({ ...photoForm, category: category as any, subcategory }); setPhotoFolderLocked(true); setShowPhotoDialog(true); }}>
                                  <Upload className={`h-4 w-4 ${!uc.allowed ? 'text-gray-300' : ''}`} />
                                </Button>
                              );
                            })()}
                          </div>
                          {photos.length > 0 ? (
                            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2">
                              {photos.map((photo: any, idx: number) => (
                                <div key={photo.id} className="relative group aspect-square rounded-md overflow-hidden cursor-pointer hover:opacity-80"
                                  onClick={() => fileViewer.openViewer(photos.map((p: any) => ({ url: p.photoUrl, title: p.description || "Foto" })), idx)}>
                                  <img src={photo.photoUrl || ''} alt={photo.description || "Foto"} className="w-full h-full object-cover" />
                                  {/* Botón eliminar — jefe/operario eliminan sus propias fotos en producción */}
                                  {(user?.role === "super_admin" || user?.role === "admin" ||
                                    ((user?.role === "jefe_taller" || user?.role === "operario") && photo.uploadedBy === user?.id)) && (
                                    <button
                                      className="absolute top-1 right-1 bg-red-500 hover:bg-red-600 text-white rounded-full p-2 opacity-100 xl:opacity-0 xl:group-hover:opacity-100 transition-opacity z-10 shadow-md"
                                      onClick={(e) => { e.stopPropagation(); setPhotoToDelete({ id: photo.id, description: photo.description }); }}
                                    >
                                      <Trash2 className="h-4 w-4" />
                                    </button>
                                  )}
                                </div>
                              ))}
                            </div>
                          ) : (
                            <p className="text-sm text-muted-foreground">Sin fotos en esta etapa</p>
                          )}
                          {canShowAdvanceButton(subcategory) && photoToCurrentStatus[subcategory]?.includes(projectDetail.status as string) && (
                            <div className="flex flex-col gap-2 mt-3">
                              <Button size="sm" onClick={() => openAdvanceConfirmDialog(subcategory)} disabled={updateStatus.isPending}
                                className="w-full bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white font-semibold">
                                {updateStatus.isPending ? <RefreshCw className="h-4 w-4 mr-2 animate-spin" /> : <ArrowRight className="h-4 w-4 mr-2" />}
                                Avanzar etapa
                              </Button>
                              {canSendSectionNotification() && (
                                <Button size="sm" variant="outline" disabled={notifyStageAdvanceFromDetail.isPending}
                                  onClick={() => handleNotifyViaWhatsApp(subcategory)}
                                  className="w-full text-xs">
                                  {notifyStageAdvanceFromDetail.isPending ? "Enviando..." : "📲 Enviar avance a cliente"}
                                </Button>
                              )}
                            </div>
                          )}
                          {/* Botón de notificación siempre visible en etapas de producción */}
                          {canSendSectionNotification() && !photoToCurrentStatus[subcategory]?.includes(projectDetail.status as string) && photoToNextStatus[subcategory] && (
                            <Button size="sm" variant="outline" disabled={notifyStageAdvanceFromDetail.isPending}
                              onClick={() => handleNotifyViaWhatsApp(subcategory)}
                              className="w-full mt-2 text-xs">
                              {notifyStageAdvanceFromDetail.isPending ? "Enviando..." : "📲 Enviar avance a cliente"}
                            </Button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </CardContent>
              </Card>
            ))}
          </TabsContent>

          {/* Tab Diseño */}
          <TabsContent value="diseno" className="space-y-4">

            {/* Plano de módulos de la cocina (solo lectura): diseñador, taller y equipo */}
            {(user?.role === "admin" || user?.role === "super_admin" || user?.role === "comercial" || user?.role === "disenador" || user?.role === "jefe_taller" || user?.role === "operario") && (
              <ProjectModulePlan projectId={projectId} />
            )}

            {/* Centro de Control de Diseño */}
            {(user?.role === "admin" || user?.role === "super_admin" || user?.role === "comercial" || user?.role === "disenador" || user?.role === "jefe_taller" || user?.role === "operario") && (
              <div className="mb-4 rounded-xl overflow-hidden shadow-lg border border-white/[0.10]">
                {/* Header del Panel */}
                <div className="bg-gradient-to-r from-teal-600 to-primary px-6 py-4">
                  <h3 className="text-lg font-bold text-white flex items-center gap-2">
                    <Palette className="h-5 w-5" />
                    Centro de Control de Diseño
                  </h3>
                  <p className="text-teal-100 text-sm mt-1">Gestiona el envío y aprobación de diseños del cliente</p>
                </div>
                
                <div className="bg-card p-6">
                  {/* Grid de Tarjetas de Acción */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
                    
                    {/* Tarjeta Modelado 3D */}
                    <div className={`relative rounded-xl p-5 transition-all duration-300 ${projectDetail.photos?.filter((p: any) => p.subcategory === "modelado_3d").length > 0 ? 'bg-purple-500/15 border-2 border-purple-500/25 hover:shadow-md' : 'bg-white/[0.03] border-2 border-dashed border-white/[0.15]'}`}>
                      <div className="flex items-start gap-4">
                        <div className={`p-3 rounded-xl ${projectDetail.photos?.filter((p: any) => p.subcategory === "modelado_3d").length > 0 ? 'bg-purple-500 text-white' : 'bg-white/[0.10] text-muted-foreground'}`}>
                          <Box className="h-6 w-6" />
                        </div>
                        <div className="flex-1">
                          <h4 className="font-semibold text-foreground">Modelado 3D</h4>
                          <p className="text-sm text-muted-foreground mt-1">
                            {projectDetail.photos?.filter((p: any) => p.subcategory === "modelado_3d").length > 0
                              ? `${projectDetail.photos?.filter((p: any) => p.subcategory === "modelado_3d").length} imagen(es) listas`
                              : 'Sin imágenes aún'}
                          </p>
                          {projectDetail.modeladoApprovedAt && (
                            <div className="mt-2 flex items-center gap-1 text-xs text-green-400">
                              <CheckCircle2 className="h-3 w-3" />
                              Aprobado por {projectDetail.modeladoApprovedBy}
                            </div>
                          )}
                        </div>
                      </div>
                      {projectDetail.photos?.filter((p: any) => p.subcategory === "modelado_3d").length > 0 && (user?.role !== "jefe_taller" && user?.role !== "operario") && (
                        <Button
                          size="sm"
                          className={`w-full mt-4 shadow-sm ${(projectDetail.modeladoRevisionNumber || 0) >= 1 ? 'bg-purple-500 hover:bg-purple-600' : 'bg-purple-600 hover:bg-purple-700'} text-white`}
                          onClick={() => sendModeladoToClient.mutate({ projectId: projectDetail.id })}
                          disabled={sendModeladoToClient.isPending}
                          title={(projectDetail.modeladoRevisionNumber || 0) >= 1 ? 'Reenviar enlace de aprobación al cliente (incrementará la revisión)' : 'Enviar modelado al cliente para aprobación'}
                        >
                          <MessageCircle className={`h-4 w-4 mr-2 ${sendModeladoToClient.isPending ? 'animate-spin' : ''}`} />
                          {sendModeladoToClient.isPending ? 'Enviando...' : (projectDetail.modeladoRevisionNumber || 0) >= 1 ? `Reenviar (Rev. ${(projectDetail.modeladoRevisionNumber || 0) + 1})` : 'Enviar Modelado'}
                        </Button>
                      )}
                    </div>
                    
                    {/* Tarjeta Renders */}
                    <div className={`relative rounded-xl p-5 transition-all duration-300 ${projectDetail.photos?.filter((p: any) => p.subcategory === "renders").length > 0 ? 'bg-green-500/15 border-2 border-green-500/25 hover:shadow-md' : 'bg-white/[0.03] border-2 border-dashed border-white/[0.15]'}`}>
                      <div className="flex items-start gap-4">
                        <div className={`p-3 rounded-xl ${projectDetail.photos?.filter((p: any) => p.subcategory === "renders").length > 0 ? 'bg-green-500 text-white' : 'bg-white/[0.10] text-muted-foreground'}`}>
                          <ImageIcon className="h-6 w-6" />
                        </div>
                        <div className="flex-1">
                          <h4 className="font-semibold text-foreground">Renders Finales</h4>
                          <p className="text-sm text-muted-foreground mt-1">
                            {projectDetail.photos?.filter((p: any) => p.subcategory === "renders").length > 0
                              ? `${projectDetail.photos?.filter((p: any) => p.subcategory === "renders").length} imagen(es) listas`
                              : 'Sin imágenes aún'}
                          </p>
                          {projectDetail.rendersApprovedAt && (
                            <div className="mt-2 flex items-center gap-1 text-xs text-green-400">
                              <CheckCircle2 className="h-3 w-3" />
                              Aprobado por {projectDetail.rendersApprovedBy}
                            </div>
                          )}
                        </div>
                      </div>
                      {projectDetail.photos?.filter((p: any) => p.subcategory === "renders").length > 0 && (user?.role !== "jefe_taller" && user?.role !== "operario") && (
                        <Button
                          size="sm"
                          className={`w-full mt-4 shadow-sm ${(projectDetail.renderRevisionNumber || 0) >= 1 ? 'bg-green-500 hover:bg-green-600' : 'bg-green-600 hover:bg-green-700'} text-white`}
                          onClick={() => sendRendersToClient.mutate({ projectId: projectDetail.id })}
                          disabled={sendRendersToClient.isPending}
                          title={(projectDetail.renderRevisionNumber || 0) >= 1 ? 'Reenviar enlace de aprobación al cliente (incrementará la revisión)' : 'Enviar renders al cliente para aprobación'}
                        >
                          <MessageCircle className={`h-4 w-4 mr-2 ${sendRendersToClient.isPending ? 'animate-spin' : ''}`} />
                          {sendRendersToClient.isPending ? 'Enviando...' : (projectDetail.renderRevisionNumber || 0) >= 1 ? `Reenviar (Rev. ${(projectDetail.renderRevisionNumber || 0) + 1})` : 'Enviar Renders'}
                        </Button>
                      )}
                    </div>
                  </div>
                  
                  {/* Sección de Aprobación — solo admin/super_admin/comercial/disenador */}
                  {(user?.role !== "jefe_taller" && user?.role !== "operario") && (() => {
                    const isInDesignPhase = ["en_diseno", "pendiente_modelado", "pendiente_render"].includes(projectDetail.status as string);
                    const isPendingApproval = (projectDetail.status as string) === "pendiente_modelado" || (projectDetail.status as string) === "pendiente_render";
                    const isApproved = projectDetail.rendersApprovedAt || projectDetail.modeladoApprovedAt;
                    const hasDesignContent = (projectDetail.photos?.filter((p: any) => p.subcategory === "modelado_3d" || p.subcategory === "renders").length || 0) > 0;
                    
                    let statusMessage = "";
                    let statusColor = "gray";
                    
                    if (isPendingApproval) {
                      statusMessage = "Esperando confirmación del cliente por WhatsApp";
                      statusColor = "amber";
                    } else if (projectDetail.rendersApprovedAt) {
                      statusMessage = `Renders aprobados el ${new Date(projectDetail.rendersApprovedAt).toLocaleDateString('es-CO')}`;
                      statusColor = "green";
                    } else if (projectDetail.modeladoApprovedAt) {
                      statusMessage = `Modelado aprobado el ${new Date(projectDetail.modeladoApprovedAt).toLocaleDateString('es-CO')}`;
                      statusColor = "green";
                    } else if ((projectDetail.status as string) === "en_diseno") {
                      statusMessage = "En proceso de diseño - Puedes aprobar si el cliente confirma por teléfono/WhatsApp";
                      statusColor = "blue";
                    } else if (!hasDesignContent) {
                      statusMessage = "Sube imágenes de modelado o renders primero";
                      statusColor = "gray";
                    } else {
                      statusMessage = "Envía el diseño al cliente para solicitar aprobación";
                      statusColor = "blue";
                    }
                    
                    return (
                      <div className={`rounded-xl p-5 border mb-4 ${
                        statusColor === "amber" ? "bg-amber-500/10 border-amber-500/25" :
                        statusColor === "green" ? "bg-green-500/10 border-green-500/25" :
                        statusColor === "blue" ? "bg-blue-500/10 border-blue-500/25" :
                        "bg-white/[0.03] border-white/[0.10]"
                      }`}>
                        <div className="flex items-center gap-3 mb-4">
                          <div className={`p-2 rounded-lg text-white ${
                            statusColor === "amber" ? "bg-amber-500" :
                            statusColor === "green" ? "bg-green-500" :
                            statusColor === "blue" ? "bg-blue-500" :
                            "bg-gray-400"
                          }`}>
                            {statusColor === "green" ? <CheckCircle2 className="h-5 w-5" /> : <AlertCircle className="h-5 w-5" />}
                          </div>
                          <div>
                            <h4 className={`font-semibold ${
                              statusColor === "amber" ? "text-amber-300" :
                              statusColor === "green" ? "text-green-300" :
                              statusColor === "blue" ? "text-blue-300" :
                              "text-muted-foreground"
                            }`}>
                              {isPendingApproval ? "Pendiente de Aprobación" : isApproved ? "Diseño Aprobado" : "Aprobar en Nombre del Cliente"}
                            </h4>
                            <p className={`text-sm ${
                              statusColor === "amber" ? "text-amber-400" :
                              statusColor === "green" ? "text-green-400" :
                              statusColor === "blue" ? "text-blue-400" :
                              "text-gray-500"
                            }`}>{statusMessage}</p>
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-3 items-center">
                          {isInDesignPhase && (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => setApprovalUnlocked(!approvalUnlocked)}
                              className={`${
                                approvalUnlocked 
                                  ? "border-green-500 text-green-300 bg-green-500/10 hover:bg-green-500/15" 
                                  : "border-white/[0.15] text-gray-500 hover:bg-white/[0.03]"
                              }`}
                              title={approvalUnlocked ? "Clic para bloquear" : "Clic para desbloquear y poder aprobar"}
                            >
                              {approvalUnlocked ? <Unlock className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
                            </Button>
                          )}
                          <Button
                            onClick={() => {
                              approveDesign.mutate({ projectId: projectDetail.id, approved: true });
                              setApprovalUnlocked(false);
                            }}
                            disabled={approveDesign.isPending || !isInDesignPhase || !approvalUnlocked}
                            className={`shadow-sm ${
                              isInDesignPhase && approvalUnlocked
                                ? "bg-green-600 hover:bg-green-700 text-white" 
                                : "bg-gray-300 text-gray-500 cursor-not-allowed"
                            }`}
                            title={!isInDesignPhase ? "Solo disponible durante el proceso de diseño" : !approvalUnlocked ? "Desbloquea primero con el candado" : "Aprobar en nombre del cliente (confirmación por teléfono/WhatsApp)"}
                          >
                            <CheckCircle2 className="h-4 w-4 mr-2" />
                            Aprobar
                          </Button>
                          <Button
                            variant="outline"
                            className={`${
                              isInDesignPhase && approvalUnlocked
                                ? "border-orange-500/40 text-orange-300 hover:bg-orange-500/10" 
                                : "border-white/[0.15] text-gray-400 cursor-not-allowed"
                            }`}
                            onClick={() => {
                              if (isInDesignPhase && approvalUnlocked) {
                                const notes = prompt("Indica qué cambios se necesitan:");
                                if (notes) {
                                  approveDesign.mutate({ projectId: projectDetail.id, approved: false, notes });
                                  setApprovalUnlocked(false);
                                }
                              }
                            }}
                            disabled={approveDesign.isPending || !isInDesignPhase || !approvalUnlocked}
                            title={!isInDesignPhase ? "Solo disponible durante el proceso de diseño" : !approvalUnlocked ? "Desbloquea primero con el candado" : "Registrar cambios solicitados por el cliente"}
                          >
                            <XCircle className="h-4 w-4 mr-2" />
                            Solicitar Cambios
                          </Button>
                        </div>
                        {projectDetail.clientApprovalNotes && (
                          <div className="mt-4 p-3 bg-orange-500/15 rounded-lg border border-orange-500/25">
                            <p className="text-sm text-orange-300">
                              <strong>📝 Últimos cambios solicitados:</strong> {projectDetail.clientApprovalNotes}
                            </p>
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>
              </div>
            )}

            {Object.entries(disenoFolders).map(([category, subcategories]) => (
              <Card key={category}>
                <CardHeader className="py-3 bg-gradient-to-r from-green-500 to-primary">
                  <CardTitle className="text-base font-bold text-white tracking-wide">
                    {categoryLabels[category] || category}
                  </CardTitle>
                </CardHeader>
                <CardContent className="pt-4">
                  <div className="space-y-4">
                    {/* Sin levantamiento vinculado todavía */}
                    {category === "medidas" && !technicalVisit && !loadingVisit && (
                      <p className="text-xs text-gray-400 bg-white/[0.04] rounded p-3">
                        Este proyecto aún no tiene un levantamiento del medidor vinculado.
                      </p>
                    )}
                    {category === "medidas" && loadingVisit && (
                      <p className="text-xs text-gray-400">Cargando levantamiento…</p>
                    )}
                    {/* Levantamiento del medidor — solo en la sección Medidas */}
                    {category === "medidas" && technicalVisit && (
                      <div className="mb-4 pb-4 border-b border-primary/20 space-y-3">
                        <h5 className="text-sm font-semibold text-teal-300 flex items-center gap-2">
                          📋 Levantamiento del Medidor
                          <span className="text-xs font-normal bg-primary/20 text-primary px-2 py-0.5 rounded-full">
                            {technicalVisit.clientName}
                          </span>
                        </h5>
                        {technicalVisit.measurements != null && Object.keys(technicalVisit.measurements as Record<string, unknown>).length > 0 && (
                          <div>
                            <p className="text-xs text-gray-400 mb-1">Dimensiones</p>
                            <div className="grid grid-cols-2 gap-2">
                              {Object.entries(technicalVisit.measurements as Record<string, unknown>).map(([key, val]) => (
                                <div key={key} className="bg-white/[0.04] rounded p-2 text-xs">
                                  <span className="text-gray-400">{key}: </span>
                                  <span className="text-white font-medium">{String(val)}</span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                        {technicalVisit.checklist != null && Object.keys(technicalVisit.checklist as Record<string, unknown>).length > 0 && (
                          <div>
                            <p className="text-xs text-gray-400 mb-1">Checklist técnico</p>
                            <div className="grid grid-cols-2 gap-1">
                              {(() => {
                                const view = getChecklistView(technicalVisit.checklist as Record<string, unknown>);
                                return (
                                  <>
                                    {view.general.map(({ key, label, done }) => (
                                      <div key={key} className="flex items-center gap-1 text-xs">
                                        <span className={done ? "text-green-400" : "text-red-400"}>{done ? "✓" : "✗"}</span>
                                        <span className="text-gray-300">{label}</span>
                                      </div>
                                    ))}
                                    {view.electro.length > 0 && (
                                      <div className="col-span-2 mt-1 text-xs">
                                        <span className="text-gray-400">Electrodomésticos: </span>
                                        <span className="text-gray-200">{view.electro.join(", ")}</span>
                                      </div>
                                    )}
                                    {view.closet.length > 0 && (
                                      <div className="col-span-2 mt-1 text-xs">
                                        <span className="text-gray-400">Accesorios de closet: </span>
                                        <span className="text-gray-200">{view.closet.join(", ")}</span>
                                      </div>
                                    )}
                                    {view.nota && (
                                      <div className="col-span-2 mt-1 text-xs rounded border border-amber-500/30 bg-amber-500/10 p-2">
                                        <span className="text-amber-300 font-semibold">Nota especial: </span>
                                        <span className="text-gray-200 whitespace-pre-wrap">{view.nota}</span>
                                      </div>
                                    )}
                                  </>
                                );
                              })()}
                            </div>
                          </div>
                        )}
                        {technicalVisit.technicalEvaluation && (
                          <div>
                            <p className="text-xs text-gray-400 mb-1">Evaluación técnica</p>
                            <span className={`text-xs px-2 py-1 rounded-full ${
                              technicalVisit.technicalEvaluation === 'viable' ? 'bg-green-500/20 text-green-300' :
                              technicalVisit.technicalEvaluation === 'requiere_revision' ? 'bg-amber-500/20 text-amber-300' :
                              'bg-red-500/20 text-red-300'
                            }`}>
                              {technicalVisit.technicalEvaluation === 'viable' ? 'Viable' :
                               technicalVisit.technicalEvaluation === 'requiere_revision' ? 'Requiere revisión' :
                               'Requiere visita adicional'}
                            </span>
                          </div>
                        )}
                        {technicalVisit.criticalObservations && (
                          <div>
                            <p className="text-xs text-amber-400 font-semibold mb-1">⚠ Observaciones críticas</p>
                            <p className="text-xs text-gray-300 bg-amber-500/10 rounded p-2">{technicalVisit.criticalObservations}</p>
                          </div>
                        )}
                        {technicalVisit.notes && (
                          <div>
                            <p className="text-xs text-gray-400 mb-1">Notas del medidor</p>
                            <p className="text-xs text-gray-300 bg-white/[0.04] rounded p-2">{technicalVisit.notes}</p>
                          </div>
                        )}
                        {technicalVisit.photos && (technicalVisit.photos as any[]).length > 0 && (
                          <div>
                            <p className="text-xs text-gray-400 mb-1">Fotos del sitio ({(technicalVisit.photos as any[]).length})</p>
                            <div className="grid grid-cols-3 gap-2">
                              {(technicalVisit.photos as any[]).map((photo: any) => (
                                <a key={photo.id} href={photo.url} target="_blank" rel="noopener noreferrer">
                                  <img src={photo.url} alt={photo.category} className="rounded-lg object-cover w-full h-20 hover:opacity-80 transition-opacity" />
                                </a>
                              ))}
                            </div>
                          </div>
                        )}
                        {technicalVisit.pdfs && (technicalVisit.pdfs as any[]).length > 0 && (
                          <div>
                            <p className="text-xs text-gray-400 mb-1">Planos GoodNotes</p>
                            <div className="space-y-2">
                              {(technicalVisit.pdfs as any[]).map((pdf: any) => (
                                <a key={pdf.id} href={pdf.url} target="_blank" rel="noopener noreferrer"
                                  className="flex items-center gap-2 bg-white/[0.04] rounded-lg p-2 hover:bg-white/[0.08] transition-colors">
                                  <span className="text-red-400 text-lg">📄</span>
                                  <div className="flex-1 min-w-0">
                                    <p className="text-xs text-white truncate">{pdf.fileName}</p>
                                    {pdf.savedPercent > 0 && (
                                      <p className="text-[10px] text-green-400">Comprimido {pdf.savedPercent}%</p>
                                    )}
                                  </div>
                                </a>
                              ))}
                            </div>
                          </div>
                        )}
                        {["disenador", "jefe_taller", "admin", "super_admin", "comercial"].includes(user?.role || "") && (
                          <div className="pt-2">
                            <button
                              onClick={() => navigate(`/levantamientos?visitId=${technicalVisit.id}&from=${encodeURIComponent(`/projects/${projectId}`)}`)}
                              className="flex items-center gap-2 text-xs text-primary hover:text-teal-300 bg-primary/10 hover:bg-primary/20 px-3 py-1.5 rounded-lg transition-colors w-full justify-center"
                            >
                              <ArrowRight className="h-3.5 w-3.5" />
                              Ver levantamiento completo
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                    {category !== "medidas" && subcategories.map((subcategory) => {
                      const rawPhotos = projectDetail.photos?.filter(
                        (p: any) => p.category === category && (p.subcategory === subcategory ||
                          // Planos técnicos y medidas: una sola carpeta (incluye lo subido como "medidas electrodomésticos")
                          (subcategory === "detalles" && p.subcategory === "medidas_electrodomesticos"))
                      ) || [];
                      // Renders y modelado: agrupar por versión (la más reciente primero, numeradas),
                      // igual que el enlace del cliente (shared/designVersions.ts)
                      const dv = (projectDetail as any).designVersions as DesignVersionInfo | undefined;
                      const isDesign = subcategory === "renders" || subcategory === "modelado_3d";
                      const vGroups = isDesign && dv ? groupByVersion(rawPhotos as any[], dv) : null;
                      const photos = vGroups ? vGroups.flatMap(g => g.photos) : rawPhotos;
                      const multiV = (vGroups?.length ?? 0) > 1;
                      const vLabel: Record<number, { text: string; isNew: boolean; old: boolean }> = {};
                      vGroups?.forEach((g, gi) => g.photos.forEach((p: any, i: number) => {
                        vLabel[p.id] = { text: `${multiV ? `V${g.version} · ` : ""}${i + 1}`, isNew: gi === 0 && multiV, old: gi > 0 };
                      }));
                      return (
                        <div key={subcategory} className="border rounded-lg p-3">
                          <div className="flex items-center justify-between mb-2">
                            <h5 className="font-semibold text-base text-green-300 flex items-center gap-2">
                              <span className="w-2 h-2 bg-green-500 rounded-full"></span>
                              {subcategoryLabels[subcategory] || subcategory}
                              <span className={`ml-2 px-2 py-0.5 rounded-full text-xs font-medium ${photos.length > 0 ? 'bg-green-500/15 text-green-300' : 'bg-white/[0.06] text-gray-500'}`}>
                                {photos.length} {subcategory === "detalles" || subcategory === "medidas_electrodomesticos" || subcategory === "despieces" ? (photos.length === 1 ? 'archivo' : 'archivos') : (photos.length === 1 ? 'foto' : 'fotos')}
                              </span>
                            </h5>
                            {canUploadToFolder(subcategory) && (() => {
                              const uploadCheck = canUploadToStage(subcategory);
                              return (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  disabled={!uploadCheck.allowed}
                                  title={uploadCheck.message || "Subir foto"}
                                  onClick={() => {
                                    if (!uploadCheck.allowed) {
                                      toast.error(uploadCheck.message);
                                      return;
                                    }
                                    setPhotoForm({
                                      ...photoForm,
                                      category: category as any,
                                      subcategory,
                                    });
                                    setPhotoFolderLocked(true);
                                    setShowPhotoDialog(true);
                                  }}
                                >
                                  <Upload className={`h-4 w-4 ${!uploadCheck.allowed ? 'text-gray-300' : ''}`} />
                                </Button>
                              );
                            })()}
                          </div>
                          {photos.length > 0 ? (
                            <>
                              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2">
                                {photos.map((photo: any, idx: number) => {
                                  return (
                                  <div
                                    key={photo.id}
                                    className="aspect-square rounded-md overflow-hidden cursor-pointer hover:opacity-80 transition-opacity relative group"
                                    onClick={() => fileViewer.openViewer(
                                      photos.map((p: any) => ({ url: p.photoUrl, title: p.description || "Foto" })),
                                      idx
                                    )}
                                  >
                                    {isPdfPhoto(photo) ? (
                                      <div className="w-full h-full bg-red-500/10 flex flex-col items-center justify-center gap-1 px-1.5 text-center">
                                        <FileText className="h-8 w-8 text-red-500 shrink-0" />
                                        <span
                                          className={`text-[11px] leading-tight font-medium break-words line-clamp-3 ${photo.description ? "text-foreground" : "text-red-400/80 italic"}`}
                                          title={photo.description || "PDF sin nombre"}
                                        >
                                          {photo.description || "PDF sin nombre"}
                                        </span>
                                      </div>
                                    ) : (
                                      <img
                                        src={photo.photoUrl || ''}
                                        alt={photo.description || "Foto"}
                                        className={`w-full h-full object-cover ${vLabel[photo.id]?.old ? "opacity-50" : ""}`}
                                        onError={(e) => {
                                          (e.target as HTMLImageElement).src = 'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%22100%22 height=%22100%22%3E%3Crect fill=%22%23f0f0f0%22 width=%22100%22 height=%22100%22/%3E%3C/svg%3E';
                                        }}
                                      />
                                    )}
                                    <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                                      <ZoomIn className="h-6 w-6 text-white" />
                                    </div>
                                    {vLabel[photo.id] && (
                                      <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded text-[10px] font-bold whitespace-nowrap bg-black/70 text-white">
                                        {vLabel[photo.id].text}
                                      </span>
                                    )}
                                    {vLabel[photo.id]?.isNew && (
                                      <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded text-[9px] font-extrabold whitespace-nowrap bg-amber-500 text-black">
                                        NUEVO
                                      </span>
                                    )}
                                    {/* Lápiz: poner/cambiar el nombre del PDF */}
                                    {isPdfPhoto(photo) && (user?.role === "super_admin" || user?.role === "admin" ||
                                      user?.role === "comercial" || user?.role === "disenador" || photo.uploadedBy === user?.id) && (
                                      <button
                                        className="absolute bottom-1 right-1 bg-black/60 hover:bg-black/80 text-white rounded-full p-1.5 z-10"
                                        title="Poner nombre"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setRenameTarget({ id: photo.id, name: photo.description || "" });
                                        }}
                                      >
                                        <Pencil className="h-3.5 w-3.5" />
                                      </button>
                                    )}
                                    {/* Botón eliminar — solo admin/comercial/diseñador en pre-producción; jefe/operario solo ven */}
                                    {(user?.role === "super_admin" || user?.role === "admin" ||
                                      user?.role === "comercial" || user?.role === "disenador") && (
                                      <button
                                        className="absolute top-1 right-1 bg-red-500 hover:bg-red-600 text-white rounded-full p-2 opacity-100 xl:opacity-0 xl:group-hover:opacity-100 transition-opacity z-10 shadow-md"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setPhotoToDelete({ id: photo.id, description: photo.description });
                                        }}
                                      >
                                        <Trash2 className="h-5 w-5" />
                                      </button>
                                    )}
                                  </div>
                                );
                                })}
                              </div>
                              {subcategory === "detalles" && (
                                <ProjectDocsShare projectId={projectDetail.id} files={photos as any[]} role={user?.role} />
                              )}
                              {subcategory === "despieces" && (
                                <DespieceShare projectId={projectDetail.id} files={photos as any[]} role={user?.role} />
                              )}
                              {/* Botón de avanzar etapa - siempre visible para roles permitidos */}
                              {canShowAdvanceButton(subcategory) && (
                                <div className="mt-3 pt-3 border-t border-dashed border-green-200">
                                  <Button
                                    onClick={() => openAdvanceConfirmDialog(subcategory)}
                                    disabled={updateStatus.isPending}
                                    className="w-full bg-gradient-to-r from-green-500 to-primary hover:from-green-600 hover:to-teal-600 text-white font-semibold"
                                  >
                                    {updateStatus.isPending ? (
                                      <RefreshCw className="h-4 w-4 mr-2 animate-spin" />
                                    ) : (
                                      <ArrowRight className="h-4 w-4 mr-2" />
                                    )}
                                    Avanzar a {photoToNextStatus[subcategory] === "corte" ? "Corte" :
                                               photoToNextStatus[subcategory] === "enchape" ? "Enchape" :
                                               photoToNextStatus[subcategory] === "ensamble" ? "Ensamble" :
                                               photoToNextStatus[subcategory] === "listo_instalacion" ? "Listo Instalación" :
                                               photoToNextStatus[subcategory] === "trabajando_instalacion" ? "Instalando" :
                                               photoToNextStatus[subcategory] === "entregado" ? "Entregado" : "Siguiente Etapa"}
                                  </Button>
                                  {canSendSectionNotification() && (
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      disabled={notifyStageAdvanceFromDetail.isPending}
                                      onClick={() => handleNotifyViaWhatsApp(subcategory)}
                                      className="w-full sm:w-auto mt-2 text-xs sm:text-sm"
                                    >
                                      {notifyStageAdvanceFromDetail.isPending ? "Enviando..." : "📲 Enviar a cliente por WhatsApp"}
                                    </Button>
                                  )}
                                </div>
                              )}
                            </>
                          ) : (
                            <>
                              <div className="flex flex-col items-center justify-center py-8 text-center bg-white/[0.03] rounded-lg border-2 border-dashed border-white/[0.10]">
                                <Camera className="h-10 w-10 text-gray-300 mb-2" />
                                <p className="text-sm text-gray-400 font-medium">Sin fotos aún</p>
                                {canUploadToFolder(subcategory) && (
                                  <p className="text-xs text-gray-400 mt-1">Haz clic en el botón de subir para agregar</p>
                                )}
                              </div>
                              {/* Botón de avanzar etapa - siempre visible para roles permitidos */}
                              {canShowAdvanceButton(subcategory) && (
                                <div className="mt-3 pt-3 border-t border-dashed border-amber-500/25">
                                  <Button
                                    onClick={() => openAdvanceConfirmDialog(subcategory)}
                                    disabled={updateStatus.isPending}
                                    className="w-full bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white font-semibold"
                                  >
                                    {updateStatus.isPending ? (
                                      <RefreshCw className="h-4 w-4 mr-2 animate-spin" />
                                    ) : (
                                      <ArrowRight className="h-4 w-4 mr-2" />
                                    )}
                                    Avanzar a {photoToNextStatus[subcategory] === "corte" ? "Corte" :
                                               photoToNextStatus[subcategory] === "enchape" ? "Enchape" :
                                               photoToNextStatus[subcategory] === "ensamble" ? "Ensamble" :
                                               photoToNextStatus[subcategory] === "listo_instalacion" ? "Listo Instalación" :
                                               photoToNextStatus[subcategory] === "trabajando_instalacion" ? "Instalando" :
                                               photoToNextStatus[subcategory] === "entregado" ? "Entregado" : "Siguiente Etapa"}
                                  </Button>
                                  {canSendSectionNotification() && (
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      disabled={notifyStageAdvanceFromDetail.isPending}
                                      onClick={() => handleNotifyViaWhatsApp(subcategory)}
                                      className="w-full sm:w-auto mt-2 text-xs sm:text-sm"
                                    >
                                      {notifyStageAdvanceFromDetail.isPending ? "Enviando..." : "📲 Enviar a cliente por WhatsApp"}
                                    </Button>
                                  )}
                                </div>
                              )}
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </CardContent>
              </Card>
            ))}

            {/* Revisiones del cliente */}
            {projectDetail.clientRevisions && projectDetail.clientRevisions.length > 0 && (
              <Card className="border-purple-500/30 bg-purple-500/10/50">
                <CardHeader className="py-3 bg-gradient-to-r from-purple-500 to-purple-600">
                  <CardTitle className="text-sm text-white flex items-center gap-2">
                    <MessageSquare className="h-4 w-4" />
                    Revisiones del Cliente ({projectDetail.clientRevisions.length})
                  </CardTitle>
                </CardHeader>
                <CardContent className="pt-4">
                  <div className="space-y-3 max-h-96 overflow-y-auto">
                    {projectDetail.clientRevisions.map((revision: any, index: number) => (
                      <div key={revision.id || index} className="p-3 bg-card rounded-lg border border-orange-500/25">
                        <div className="flex items-center justify-between mb-2">
                          <span className={`text-xs font-medium px-2 py-1 rounded ${revision.type === 'modelado_3d' ? 'bg-blue-500/15 text-blue-300' : 'bg-purple-500/15 text-purple-300'}`}>
                            {revision.type === 'modelado_3d' ? '📎 Modelado 3D' : '🎨 Renders'} - Rev. {revision.revisionNumber}
                          </span>
                          <span className="text-xs text-gray-500">
                            {revision.clientName}
                          </span>
                        </div>
                        <p className="text-sm text-muted-foreground">{revision.changes}</p>
                        <p className="text-xs text-gray-500 mt-2 flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          {new Date(revision.createdAt).toLocaleDateString('es-CO', { 
                            weekday: 'long', 
                            day: 'numeric', 
                            month: 'long', 
                            year: 'numeric',
                            hour: '2-digit', 
                            minute: '2-digit' 
                          })}
                        </p>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            )}
            {/* Mostrar último cambio si no hay historial pero sí hay nota */}
            {(!projectDetail.clientRevisions || projectDetail.clientRevisions.length === 0) && projectDetail.clientApprovalNotes && (
              <Card className="border-orange-500/30 bg-orange-500/10/50">
                <CardHeader className="py-3 bg-gradient-to-r from-orange-500 to-orange-600">
                  <CardTitle className="text-sm text-white flex items-center gap-2">
                    <MessageSquare className="h-4 w-4" />
                    Cambios Solicitados por el Cliente
                  </CardTitle>
                </CardHeader>
                <CardContent className="pt-4">
                  <div className="space-y-3">
                    <div className="p-3 bg-card rounded-lg border border-orange-500/25">
                      <p className="text-sm text-muted-foreground">{projectDetail.clientApprovalNotes}</p>
                      {projectDetail.changesRequestedAt && (
                        <p className="text-xs text-gray-500 mt-2 flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          Solicitado: {new Date(projectDetail.changesRequestedAt).toLocaleDateString('es-CO', { 
                            weekday: 'long', 
                            day: 'numeric', 
                            month: 'long', 
                            year: 'numeric',
                            hour: '2-digit', 
                            minute: '2-digit' 
                          })}
                        </p>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            )}

            <Card>
              <CardHeader className="py-3 bg-orange-500/10 flex flex-row items-center justify-between">
                <CardTitle className="text-sm">Notas y Detalles del Proyecto</CardTitle>
                {/* Solo Super Admin, Admin, Comercial y Diseñador pueden agregar detalles */}
                {(user?.role === "super_admin" || user?.role === "admin" || user?.role === "comercial" || user?.role === "disenador") && (
                  <Button variant="ghost" size="sm" onClick={() => setShowDetailDialog(true)}>
                    <Plus className="h-4 w-4 mr-1" />
                    Agregar
                  </Button>
                )}
              </CardHeader>
              <CardContent className="pt-4">
                {(projectDetail as any)?.details && (projectDetail as any)?.details?.length > 0 ? (
                  <div className="space-y-3">
                    {projectDetail.details.map((detail: any) => (
                      <div key={detail.id} className="border rounded-lg p-3">
                        <div className="flex items-start justify-between">
                          <div>
                            <Badge variant="outline" className="mb-1">
                              {detail.type === "medida_especial" ? "Medida Especial" : 
                               detail.type === "nota_importante" ? "Nota Importante" : "Foto Referencia"}
                            </Badge>
                            <h5 className="font-medium break-words min-w-0">{detail.title}</h5>
                            <p className="text-sm text-muted-foreground break-words min-w-0">{detail.content}</p>
                          </div>
                          {detail.photoUrl && (
                            <img
                              src={detail.photoUrl}
                              alt={detail.title}
                              className="w-16 h-16 object-cover rounded cursor-pointer"
                              onClick={() => fileViewer.openViewer([{ url: detail.photoUrl, title: detail.title }], 0)}
                            />
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">No hay detalles registrados</p>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* Tab Instalación */}
          <TabsContent value="instalacion" className="space-y-4">
            {/* Fechas de instalación */}
            {(projectDetail.tentativeInstallDate || projectDetail.estimatedInstallDate) && (
              <Card>
                <CardHeader className="py-3 bg-primary/10">
                  <CardTitle className="text-sm flex items-center gap-2">
                    <Calendar className="h-4 w-4 text-primary" />
                    Fechas de Instalación
                  </CardTitle>
                </CardHeader>
                <CardContent className="text-sm space-y-2 pt-4">
                  {projectDetail.tentativeInstallDate && (
                    <p className="text-red-400 font-medium">
                      <strong>🔴 Fecha tentativa:</strong> {formatDate(projectDetail.tentativeInstallDate)}
                    </p>
                  )}
                  {projectDetail.estimatedInstallDate && projectDetail.isInstallDateOfficial && (
                    <p className="text-green-400 font-medium">
                      <strong>🟢 Fecha oficial:</strong> {formatDate(projectDetail.estimatedInstallDate)}
                    </p>
                  )}
                  {projectDetail.estimatedInstallDate && !projectDetail.isInstallDateOfficial && (
                    <p><strong>Instalación estimada:</strong> {formatDate(projectDetail.estimatedInstallDate)}</p>
                  )}
                </CardContent>
              </Card>
            )}

            {/* Fotos de instalación y entrega */}
            {Object.entries(instalacionFolders).map(([category, subcategories]) => (
              <Card key={category}>
                <CardHeader className="py-3 bg-gradient-to-r from-teal-600 to-primary">
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle className="text-base font-bold text-white">{categoryLabels[category] || category}</CardTitle>
                    {(category === "instalacion" || category === "entrega") && canUploadPortfolioVideo(user?.role) && (
                      <label className={`relative inline-flex items-center gap-1.5 rounded-md bg-white/20 hover:bg-white/30 px-3 py-1.5 text-xs font-semibold text-white overflow-hidden ${videoUpload ? "opacity-60 pointer-events-none" : "cursor-pointer"}`}>
                        <Video className="h-4 w-4" />
                        {videoUpload ? `Subiendo ${videoUpload.pct}%` : "Subir video al Portafolio"}
                        <input
                          type="file"
                          accept="video/*"
                          aria-label="Subir video al Portafolio"
                          disabled={!!videoUpload}
                          className="absolute inset-0 h-full w-full opacity-0 cursor-pointer"
                          onChange={(e) => onPickPortfolioVideos(e.currentTarget)}
                        />
                      </label>
                    )}
                  </div>
                </CardHeader>
                <CardContent className="pt-4">
                  <div className="space-y-4">
                    {(subcategories as string[]).map((subcategory) => {
                      const photos = projectDetail.photos?.filter(
                        (p: any) => p.category === category && p.subcategory === subcategory
                      ) || [];
                      return (
                        <div key={subcategory} className="border rounded-lg p-3">
                          <div className="flex items-center justify-between mb-2">
                            <h5 className="font-semibold text-sm text-teal-300 flex items-center gap-2">
                              <span className="w-2 h-2 bg-primary rounded-full"></span>
                              {subcategoryLabels[subcategory] || subcategory}
                              <span className={`ml-2 px-2 py-0.5 rounded-full text-xs ${photos.length > 0 ? 'bg-primary/15 text-teal-300' : 'bg-white/[0.06] text-gray-500'}`}>
                                {photos.length} fotos
                              </span>
                            </h5>
                            {canUploadToFolder(subcategory) && (() => {
                              const uc = canUploadToStage(subcategory);
                              return (
                                <Button variant="ghost" size="sm" disabled={!uc.allowed} title={uc.message || "Subir foto"}
                                  onClick={() => { if (!uc.allowed) { toast.error(uc.message); return; } setPhotoForm({ ...photoForm, category: category as any, subcategory }); setPhotoFolderLocked(true); setShowPhotoDialog(true); }}>
                                  <Upload className={`h-4 w-4 ${!uc.allowed ? 'text-gray-300' : ''}`} />
                                </Button>
                              );
                            })()}
                          </div>
                          {photos.length > 0 ? (
                            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2">
                              {photos.map((photo: any, idx: number) => (
                                <div key={photo.id} className="relative group aspect-square rounded-md overflow-hidden cursor-pointer hover:opacity-80"
                                  onClick={() => fileViewer.openViewer(photos.map((p: any) => ({ url: p.photoUrl, title: p.description || "Foto" })), idx)}>
                                  <img src={photo.photoUrl || ''} alt={photo.description || "Foto"} className="w-full h-full object-cover" />
                                  {/* Botón eliminar — jefe/operario eliminan sus propias fotos en instalación */}
                                  {(user?.role === "super_admin" || user?.role === "admin" ||
                                    ((user?.role === "jefe_taller" || user?.role === "operario") && photo.uploadedBy === user?.id)) && (
                                    <button
                                      className="absolute top-1 right-1 bg-red-500 hover:bg-red-600 text-white rounded-full p-2 opacity-100 xl:opacity-0 xl:group-hover:opacity-100 transition-opacity z-10 shadow-md"
                                      onClick={(e) => { e.stopPropagation(); setPhotoToDelete({ id: photo.id, description: photo.description }); }}
                                    >
                                      <Trash2 className="h-4 w-4" />
                                    </button>
                                  )}
                                </div>
                              ))}
                            </div>
                          ) : (
                            <p className="text-sm text-muted-foreground">Sin fotos en esta etapa</p>
                          )}
                          {canShowAdvanceButton(subcategory) && photoToCurrentStatus[subcategory]?.includes(projectDetail.status as string) && (
                            <div className="flex flex-col gap-2 mt-3">
                              <Button size="sm" onClick={() => openAdvanceConfirmDialog(subcategory)} disabled={updateStatus.isPending}
                                className="w-full bg-gradient-to-r from-primary to-teal-600 hover:from-teal-600 hover:to-teal-700 text-white font-semibold">
                                {updateStatus.isPending ? <RefreshCw className="h-4 w-4 mr-2 animate-spin" /> : <ArrowRight className="h-4 w-4 mr-2" />}
                                Avanzar a entregado
                              </Button>
                              {canSendSectionNotification() && (
                                <Button size="sm" variant="outline" disabled={notifyStageAdvanceFromDetail.isPending}
                                  onClick={() => handleNotifyViaWhatsApp(subcategory)}
                                  className="w-full text-xs">
                                  {notifyStageAdvanceFromDetail.isPending ? "Enviando..." : "📲 Enviar avance a cliente"}
                                </Button>
                              )}
                            </div>
                          )}
                          {/* Botón de notificación siempre visible en instalación */}
                          {canSendSectionNotification() && !photoToCurrentStatus[subcategory]?.includes(projectDetail.status as string) && (
                            <Button size="sm" variant="outline" disabled={notifyStageAdvanceFromDetail.isPending}
                              onClick={() => handleNotifyViaWhatsApp(subcategory)}
                              className="w-full mt-2 text-xs">
                              {notifyStageAdvanceFromDetail.isPending ? "Enviando..." : "📲 Enviar avance a cliente"}
                            </Button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </CardContent>
              </Card>
            ))}

            {Object.keys(instalacionFolders).length === 0 && (
              <Card>
                <CardContent className="py-12 flex flex-col items-center justify-center text-center">
                  <Truck className="h-16 w-16 text-gray-200 mb-4" />
                  <p className="text-gray-400 font-medium">Sin fotos de instalación aún</p>
                  <p className="text-xs text-gray-300 mt-1">Las fotos del proceso de instalación y entrega aparecerán aquí</p>
                </CardContent>
              </Card>
            )}
          </TabsContent>

          {/* Tab Historial — oculto para jefe_taller y operario */}
          {user?.role !== "jefe_taller" && user?.role !== "operario" && user?.role !== "disenador" && (
          <TabsContent value="history" className="space-y-4">
            <Card>
              <CardHeader className="py-3 bg-gradient-to-r from-gray-600 to-gray-700">
                <CardTitle className="text-base font-bold text-white flex items-center gap-2">
                  <History className="h-5 w-5" />
                  Historial del Proyecto
                  {projectDetail.history && projectDetail.history.length > 0 && (
                    <span className="ml-2 px-2 py-0.5 bg-card/20 rounded-full text-xs">
                      {projectDetail.history.length} eventos
                    </span>
                  )}
                </CardTitle>
              </CardHeader>
              <CardContent className="pt-4">
                {projectDetail.history && projectDetail.history.length > 0 ? (
                  <div className="relative">
                    {/* Línea vertical de timeline */}
                    <div className="absolute left-4 top-0 bottom-0 w-0.5 bg-gradient-to-b from-green-500 via-blue-500 to-purple-500"></div>
                    <div className="space-y-4">
                      {projectDetail.history.map((entry: any, index: number) => {
                        // Determinar icono y color según tipo de evento (unificado)
                        const getEventStyle = (eventType: string, newStatus: string | null) => {
                          // Estilos por tipo de evento
                          if (eventType === 'client') {
                            return { bg: 'bg-primary', icon: <User className="h-3 w-3 text-white" />, label: 'Cliente' };
                          }
                          if (eventType === 'appointment') {
                            return { bg: 'bg-indigo-500', icon: <Calendar className="h-3 w-3 text-white" />, label: 'Cita' };
                          }
                          if (eventType === 'quotation') {
                            return { bg: 'bg-amber-500', icon: <FileText className="h-3 w-3 text-white" />, label: 'Cotización' };
                          }
                          // Tipo 'project' - usar colores según estado
                          if (!newStatus) return { bg: 'bg-gray-500', icon: <Clock className="h-3 w-3 text-white" />, label: 'Proyecto' };
                          const statusLower = newStatus.toLowerCase();
                          if (statusLower.includes('cotizacion_enviada') || statusLower.includes('nuevo')) 
                            return { bg: 'bg-green-500', icon: <Plus className="h-3 w-3 text-white" />, label: 'Proyecto' };
                          if (statusLower.includes('aprobad') || statusLower.includes('confirm') || statusLower.includes('aprobacion')) 
                            return { bg: 'bg-green-500', icon: <CheckCircle2 className="h-3 w-3 text-white" />, label: 'Proyecto' };
                          if (statusLower.includes('adelanto') || statusLower.includes('pagado')) 
                            return { bg: 'bg-amber-500', icon: <DollarSign className="h-3 w-3 text-white" />, label: 'Proyecto' };
                          if (statusLower.includes('pendiente_modelado') || statusLower.includes('pendiente_render')) 
                            return { bg: 'bg-purple-500', icon: <AlertCircle className="h-3 w-3 text-white" />, label: 'Proyecto' };
                          if (statusLower.includes('diseno') || statusLower.includes('diseño') || statusLower.includes('pendiente_cliente')) 
                            return { bg: 'bg-purple-500', icon: <Palette className="h-3 w-3 text-white" />, label: 'Proyecto' };
                          if (statusLower.includes('corte') || statusLower.includes('enchape') || statusLower.includes('ensamble') || statusLower.includes('despiece')) 
                            return { bg: 'bg-orange-500', icon: <Hammer className="h-3 w-3 text-white" />, label: 'Proyecto' };
                          if (statusLower.includes('instalacion') || statusLower.includes('entregado')) 
                            return { bg: 'bg-primary', icon: <Truck className="h-3 w-3 text-white" />, label: 'Proyecto' };
                          return { bg: 'bg-gray-500', icon: <Clock className="h-3 w-3 text-white" />, label: 'Proyecto' };
                        };
                        
                        const style = getEventStyle(entry.type || 'project', entry.newStatus);
                        
                        // Construir texto de acción según tipo de evento
                        let actionText = '';
                        if (entry.type === 'client') {
                          actionText = 'Contacto Inicial';
                        } else if (entry.type === 'appointment') {
                          actionText = 'Visita / Cita';
                        } else if (entry.type === 'quotation') {
                          actionText = 'Cotización';
                        } else {
                          actionText = entry.newStatus 
                            ? `Cambio de estado: ${entry.previousStatus || 'Nuevo'} → ${entry.newStatus}`
                            : 'Evento registrado';
                        }
                        return (
                          <div key={entry.id} className="relative flex items-start gap-4 pl-8">
                            {/* Punto del timeline */}
                            <div className={`absolute left-2 w-5 h-5 rounded-full ${style.bg} flex items-center justify-center shadow-md`}>
                              {style.icon}
                            </div>
                            {/* Contenido */}
                            <div className="flex-1 bg-card border rounded-lg p-3 shadow-sm hover:shadow-md transition-shadow">
                              <div className="flex items-start justify-between gap-2">
                                <p className="text-sm font-semibold text-foreground">{actionText}</p>
                                <span className="text-xs text-gray-400 whitespace-nowrap">
                                  {new Date(entry.createdAt).toLocaleDateString("es-CO", { day: '2-digit', month: 'short' })}
                                </span>
                              </div>
                              {entry.notes && (
                                <p className="text-sm text-muted-foreground mt-1 bg-white/[0.03] rounded p-2 italic">
                                  "{entry.notes}"
                                </p>
                              )}
                              <div className="flex items-center gap-2 mt-2 text-xs text-gray-400">
                                <Clock className="h-3 w-3" />
                                {new Date(entry.createdAt).toLocaleTimeString("es-CO", { hour: '2-digit', minute: '2-digit' })}
                                {entry.user && (
                                  <>
                                    <span>•</span>
                                    <User className="h-3 w-3" />
                                    {entry.user.name}
                                  </>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col items-center justify-center py-12 text-center">
                    <History className="h-16 w-16 text-gray-200 mb-4" />
                    <p className="text-gray-400 font-medium">Sin historial aún</p>
                    <p className="text-xs text-gray-300 mt-1">Los eventos del proyecto aparecerán aquí</p>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>
          )}

          {/* Tab Postventa */}
          <TabsContent value="postventa" className="space-y-4">
            <Card>
              <CardHeader className="py-3 bg-purple-500/10">
                <CardTitle className="text-sm flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-purple-400" />
                  Seguimiento Postventa
                </CardTitle>
              </CardHeader>
              <CardContent className="py-12 flex flex-col items-center justify-center text-center">
                <CheckCircle2 className="h-16 w-16 text-gray-200 mb-4" />
                <p className="text-gray-400 font-medium">Módulo de postventa en desarrollo</p>
                <p className="text-xs text-gray-300 mt-1">Aquí se registrará el seguimiento postventa del proyecto</p>
              </CardContent>
            </Card>
          </TabsContent>

          {/* Tab Financiero */}
          {user?.role !== "disenador" && user?.role !== "jefe_taller" && user?.role !== "operario" && (
            <TabsContent value="financiero" className="space-y-4">
              {/* Botones de exportación */}
              {(user?.role === "admin" || user?.role === "super_admin") && (
                <div className="flex gap-2 justify-end">
                  <ReportExportButtons
                    filename={`Reporte_Proyecto_${projectId}_${new Date().toISOString().slice(0, 10)}`}
                    pdfLabel="PDF Reporte"
                    wordLabel="Word Reporte"
                    load={async () => buildProjectReport(await utils.projects.exportReport.fetch({ projectId }))}
                  />
                </div>
              )}
              <PaymentsSection
                projectId={projectId}
                totalAmount={(projectDetail as any).financialInfo?.totalAmount || 0}
                totalPaid={(projectDetail as any).financialInfo?.totalPaid || 0}
                balance={(projectDetail as any).financialInfo?.dynamicBalance || 0}
                discounts={(projectDetail as any).financialInfo?.totalDiscounts || 0}
                surcharges={(projectDetail as any).financialInfo?.totalSurcharges || 0}
                totalCobrado={(projectDetail as any).financialInfo?.totalCobrado || 0}
                isAdmin={user?.role === "admin" || user?.role === "super_admin"}
              />
              <ProjectExpensesSection
                projectId={projectId}
                isAdmin={user?.role === "admin" || user?.role === "super_admin"}
                onTotalChange={(total) => setMaterialExpensesTotal(total)}
              />
            </TabsContent>
          )}
        </Tabs>
      </div>

      {/* Diálogos */}
      <Dialog open={showPhotoDialog} onOpenChange={(o) => { setShowPhotoDialog(o); if (!o) setPhotoFolderLocked(false); }}>
        <DialogContent className="w-full max-w-[95vw] sm:max-w-[85vw] md:max-w-2xl p-3 sm:p-6 max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Subir Archivos (JPG / PDF)</DialogTitle>
            <DialogDescription>
              {photoFolderLocked && photoForm.subcategory === "detalles"
                ? "Planos de obra civil y fichas/medidas de los electrodomésticos. Al enviar al cliente eliges cuáles le llegan; lo demás solo lo ve el equipo."
                : "Agrega fotos o documentos PDF al proyecto"}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            {photoFolderLocked && (
              <div className="rounded-lg border border-primary/30 bg-primary/10 px-3 py-2 text-sm">
                Se guarda en: <b>{subcategoryLabels[photoForm.subcategory] || photoForm.subcategory || photoForm.category}</b>
              </div>
            )}
            {!photoFolderLocked && (
            <div className="space-y-2">
              <Label>Categoría *</Label>
              <Select
                value={photoForm.category}
                onValueChange={(v) => setPhotoForm({ ...photoForm, category: v as any, subcategory: "" })}
              >
                <SelectTrigger><SelectValue placeholder="Selecciona la categoría" /></SelectTrigger>
                <SelectContent>
                  {["super_admin", "admin", "comercial", "disenador"].includes(user?.role || "") && (
                    <SelectItem value="cotizacion">Cotización</SelectItem>
                  )}
                  {["super_admin", "admin", "comercial", "disenador"].includes(user?.role || "") && (
                    <SelectItem value="medidas">Medidas</SelectItem>
                  )}
                  {["super_admin", "admin", "disenador"].includes(user?.role || "") && (
                    <SelectItem value="disenos">Diseños</SelectItem>
                  )}
                  {["super_admin", "admin", "jefe_taller", "operario"].includes(user?.role || "") && (
                    <SelectItem value="avance">Avance</SelectItem>
                  )}
                  {["super_admin", "admin", "jefe_taller", "operario"].includes(user?.role || "") && (
                    <SelectItem value="instalacion">Instalación</SelectItem>
                  )}
                  {["super_admin", "admin", "jefe_taller", "operario"].includes(user?.role || "") && (
                    <SelectItem value="entrega">Entrega</SelectItem>
                  )}
                </SelectContent>
              </Select>
            </div>

            )}
            {/* Subcategoría según la categoría seleccionada */}
            {!photoFolderLocked && photoForm.category && photoForm.category !== "cotizacion" && (
              <div className="space-y-2">
                <Label>Subcategoría *</Label>
                <Select
                  value={photoForm.subcategory}
                  onValueChange={(v) => setPhotoForm({ ...photoForm, subcategory: v })}
                >
                  <SelectTrigger><SelectValue placeholder="Selecciona subcategoría" /></SelectTrigger>
                  <SelectContent>
                    {photoForm.category === "medidas" && (
                      <>
                        <SelectItem value="fotos_iniciales">Fotos Iniciales</SelectItem>
                        <SelectItem value="dibujo">Dibujo</SelectItem>
                      </>
                    )}
                    {photoForm.category === "disenos" && (
                      <>
                        <SelectItem value="modelado_3d">Modelado</SelectItem>
                        <SelectItem value="renders">Renders</SelectItem>
                        <SelectItem value="detalles">Planos técnicos y medidas</SelectItem>
                        <SelectItem value="despieces">Despieces</SelectItem>
                      </>
                    )}
                    {photoForm.category === "avance" && (
                      <>
                        <SelectItem value="corte">Corte</SelectItem>
                        <SelectItem value="enchape">Enchape</SelectItem>
                        <SelectItem value="armado">Armado</SelectItem>
                      </>
                    )}
                    {photoForm.category === "instalacion" && (
                      <SelectItem value="proceso_instalacion">Proceso de Instalación</SelectItem>
                    )}
                    {photoForm.category === "entrega" && (
                      <SelectItem value="fotos_finales">Fotos Finales</SelectItem>
                    )}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="space-y-2">
              <Label>{photoForm.subcategory === "detalles" || photoForm.subcategory === "medidas_electrodomesticos" ? "Nombre (opcional)" : "Descripción (opcional)"}</Label>
              <Input
                value={photoForm.description}
                onChange={(e) => setPhotoForm({ ...photoForm, description: e.target.value })}
                placeholder={photoForm.subcategory === "detalles" ? "Ej.: Plano de adecuaciones · Ficha técnica horno Haceb" : "Descripción de los archivos..."}
              />
            </div>
            {(photoForm.category === "cotizacion" || photoForm.subcategory) && (
              <PhotoUploader
                projectId={projectId}
                stage={photoForm.category === "cotizacion" ? "inicial" : 
                       photoForm.category === "medidas" ? "inicial" :
                       photoForm.category === "disenos" ? "diseno" :
                       photoForm.category === "avance" ? "corte" :
                       photoForm.category === "instalacion" ? "final" : "final"}
                category={photoForm.category as "cotizacion" | "medidas" | "disenos" | "avance" | "instalacion" | "entrega"}
                maxFiles={10}
                accept="image/*,application/pdf"
                onUploadComplete={(urls, names) => {
                  // Guardar cada archivo en la base de datos
                  const stage = photoForm.category === "cotizacion" ? "inicial" : 
                               photoForm.category === "medidas" ? "inicial" :
                               photoForm.category === "disenos" ? "diseno" :
                               photoForm.category === "avance" ? "corte" :
                               photoForm.category === "instalacion" ? "final" : "final";
                  urls.forEach((url, i) => {
                    // Mapear subcategoría a stage correcto para avance
                    let finalStage: "corte" | "enchape" | "ensamble" | "final" | "inicial" | "diseno" = stage as "corte" | "enchape" | "ensamble" | "final" | "inicial" | "diseno";
                    if (photoForm.category === "avance" && photoForm.subcategory) {
                      const subcategoryToStage: Record<string, "corte" | "enchape" | "ensamble" | "final" | "inicial" | "diseno"> = {
                        "corte": "corte",
                        "enchape": "enchape",
                        "armado": "ensamble",
                      };
                      finalStage = subcategoryToStage[photoForm.subcategory] || stage as "corte" | "enchape" | "ensamble" | "final" | "inicial" | "diseno";
                    }
                    
                    uploadPhoto.mutate({
                      projectId: projectId,
                      stage: finalStage as "corte" | "enchape" | "ensamble" | "final" | "inicial" | "diseno",
                      category: photoForm.category,
                      subcategory: (photoForm.category === "cotizacion" ? "documento_cotizacion" : photoForm.subcategory || undefined) as "corte" | "enchape" | "fotos_iniciales" | "dibujo" | "renders" | "despieces" | "detalles" | "medidas_electrodomesticos" | "modelado_3d" | "armado" | "proceso_instalacion" | "fotos_finales" | "documento_cotizacion" | undefined,
                      photoUrl: url,
                      // Nombre del archivo (sin extensión) para identificar los PDF; la descripción escrita, si hay, va primero
                      description: [photoForm.description.trim(), fileLabel(names?.[i])].filter(Boolean).join(" · ") || undefined,
                    });
                  });
                  setShowPhotoDialog(false);
                  setPhotoFolderLocked(false);
                  setPhotoForm({ category: "medidas", subcategory: "", photoUrls: [], description: "" });
                }}
              />
            )}

          </div>
        </DialogContent>
      </Dialog>

      {/* Poner nombre a un archivo */}
      <Dialog open={!!renameTarget} onOpenChange={(o) => !o && setRenameTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Nombre del archivo</DialogTitle>
            <DialogDescription>Para saber cuál es cuál (por ejemplo: "Despiece cocina inferiores").</DialogDescription>
          </DialogHeader>
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (renameTarget) renamePhoto.mutate({ id: renameTarget.id, name: renameTarget.name });
            }}
          >
            <Input
              autoFocus
              value={renameTarget?.name || ""}
              maxLength={200}
              onChange={(e) => setRenameTarget((r) => (r ? { ...r, name: e.target.value } : r))}
              placeholder="Ej.: Despiece closet habitación principal"
            />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setRenameTarget(null)}>Cancelar</Button>
              <Button type="submit" disabled={renamePhoto.isPending}>Guardar</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={showDetailDialog} onOpenChange={setShowDetailDialog}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Agregar Detalle</DialogTitle>
            <DialogDescription>Agrega una nota o detalle importante</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label>Tipo</Label>
              <Select
                value={detailForm.type}
                onValueChange={(v) => setDetailForm({ ...detailForm, type: v as any })}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="nota_importante">Nota Importante</SelectItem>
                  <SelectItem value="medida_especial">Medida Especial</SelectItem>
                  <SelectItem value="foto_referencia">Foto de Referencia</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Título</Label>
              <Input
                value={detailForm.title}
                onChange={(e) => setDetailForm({ ...detailForm, title: e.target.value })}
                placeholder="Título del detalle"
              />
            </div>
            <div>
              <Label>Contenido</Label>
              <Textarea
                value={detailForm.content}
                onChange={(e) => setDetailForm({ ...detailForm, content: e.target.value })}
                placeholder="Descripción o contenido"
              />
            </div>
            {detailForm.type === "foto_referencia" && (
              <div>
                <Label>Foto</Label>
                <PhotoUploader
                  onUploadComplete={(urls: string[]) => {
                    if (urls.length > 0) {
                      setDetailForm({ ...detailForm, photoUrl: urls[0] });
                    }
                  }}
                  maxFiles={1}
                />
                {detailForm.photoUrl && (
                  <img src={detailForm.photoUrl} alt="Preview" className="w-20 h-20 object-cover rounded mt-2" />
                )}
              </div>
            )}
            <Button
              className="w-full"
              disabled={!detailForm.title || !detailForm.content || createDetail.isPending}
              onClick={() => {
                createDetail.mutate({
                  projectId: projectId,
                  type: detailForm.type,
                  title: detailForm.title,
                  content: detailForm.content,
                  photoUrl: detailForm.photoUrl || undefined,
                });
              }}
            >
              {createDetail.isPending ? "Guardando..." : "Guardar Detalle"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={showEditDateDialog} onOpenChange={setShowEditDateDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Editar Fecha de Instalación</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label>Fecha Estimada de Instalación</Label>
              <Input
                type="date"
                value={editDateForm.estimatedInstallDate}
                onChange={(e) => setEditDateForm({ ...editDateForm, estimatedInstallDate: e.target.value })}
              />
            </div>
            <div>
              <Label>Motivo del cambio</Label>
              <Textarea
                value={editDateForm.reason}
                onChange={(e) => setEditDateForm({ ...editDateForm, reason: e.target.value })}
                placeholder="Explica el motivo del cambio de fecha"
              />
            </div>
            <Button
              className="w-full"
              disabled={!editDateForm.estimatedInstallDate || updateDate.isPending}
              onClick={() => {
                updateDate.mutate({
                  projectId: projectDetail.id,
                  estimatedInstallDate: new Date(editDateForm.estimatedInstallDate),
                  reason: editDateForm.reason,
                });
              }}
            >
              {updateDate.isPending ? "Guardando..." : "Guardar Fecha"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Diálogo de confirmación para eliminar foto */}
      <AlertDialog open={!!photoToDelete} onOpenChange={(open) => !open && setPhotoToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Estás seguro de eliminar esta foto?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta acción no se puede deshacer. La foto {photoToDelete?.description ? `"${photoToDelete.description}"` : ''} será eliminada permanentemente del proyecto.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-red-500 hover:bg-red-600"
              onClick={() => {
                if (photoToDelete) {
                  deletePhoto.mutate({ id: photoToDelete.id });
                }
              }}
            >
              {deletePhoto.isPending ? "Eliminando..." : "Sí, eliminar"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Diálogo de confirmación para avanzar etapa */}
      <AlertDialog open={advanceConfirmDialog.open} onOpenChange={(open) => !open && setAdvanceConfirmDialog({ open: false, subcategory: "", nextStatus: "", hasPhotos: false })}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {advanceConfirmDialog.hasPhotos 
                ? "¿Avanzar a la siguiente etapa?" 
                : "⚠️ Sin fotos en esta etapa"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {advanceConfirmDialog.hasPhotos ? (
                <>
                  El proyecto pasará de <strong>{subcategoryLabels[advanceConfirmDialog.subcategory] || advanceConfirmDialog.subcategory}</strong> a{" "}
                  <strong>
                    {advanceConfirmDialog.nextStatus === "corte" ? "Corte" :
                     advanceConfirmDialog.nextStatus === "enchape" ? "Enchape" :
                     advanceConfirmDialog.nextStatus === "ensamble" ? "Ensamble" :
                     advanceConfirmDialog.nextStatus === "listo_instalacion" ? "Listo para Instalación" :
                     advanceConfirmDialog.nextStatus === "trabajando_instalacion" ? "Instalando" :
                     advanceConfirmDialog.nextStatus === "entregado" ? "Entregado" : "Siguiente Etapa"}
                  </strong>.
                  <br /><br />
                  ¿Está seguro de continuar?
                </>
              ) : (
                <>
                  No hay fotos subidas en la etapa de <strong>{subcategoryLabels[advanceConfirmDialog.subcategory] || advanceConfirmDialog.subcategory}</strong>.
                  <br /><br />
                  Se recomienda subir al menos una foto antes de avanzar para documentar el progreso del proyecto.
                  <br /><br />
                  ¿Desea avanzar de todas formas?
                </>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className={advanceConfirmDialog.hasPhotos 
                ? "bg-green-500 hover:bg-green-600" 
                : "bg-amber-500 hover:bg-amber-600"}
              onClick={handleAdvanceFromPhoto}
              disabled={updateStatus.isPending}
            >
              {updateStatus.isPending ? "Avanzando..." : (advanceConfirmDialog.hasPhotos ? "Sí, avanzar" : "Avanzar sin fotos")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Diálogo de confirmación para Enviar directo a Taller */}
      <AlertDialog open={showDirectToWorkshopDialog} onOpenChange={setShowDirectToWorkshopDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <Hammer className="h-5 w-5 text-orange-500" />
              Enviar Directo a Taller
            </AlertDialogTitle>
            <AlertDialogDescription className="space-y-3">
              <p>
                Esta acción saltará las etapas de diseño (modelado 3D, renders) y enviará el proyecto 
                directamente al estado <strong>"Diseño Aprobado"</strong>.
              </p>
              <p>
                Esto es útil para proyectos pequeños que se fabrican directamente en el taller sin 
                necesidad de diseño formal.
              </p>
              <p className="text-amber-400 font-medium">
                ⚠️ Las secciones de diseño seguirán disponibles si deseas subir archivos después.
              </p>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-orange-500 hover:bg-orange-600"
              onClick={() => {
                if (projectDetail?.id) {
                  updateStatus.mutate({
                    projectId: projectDetail.id,
                    newStatus: "aprobacion_final",
                    notes: "Proyecto enviado directo a taller (sin proceso de diseño formal)",
                  });
                }
                setShowDirectToWorkshopDialog(false);
              }}
              disabled={updateStatus.isPending}
            >
              {updateStatus.isPending ? (
                <>
                  <RefreshCw className="h-4 w-4 mr-2 animate-spin" />
                  Enviando...
                </>
              ) : (
                <>
                  <Hammer className="h-4 w-4 mr-2" />
                  Sí, enviar a Taller
                </>
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
