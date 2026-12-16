// client/src/pages/Medidor.tsx
import { CocinaParedes } from "@/components/CocinaParedes";
import { InputM } from "@/components/InputMetros";
import { componerPlanoLevantamiento } from "@/lib/planoLevantamiento";
import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { useSearch } from "wouter";
import { Pizarra, type PizarraRef, type PizarraStatus } from "@/components/Pizarra";
import { trpc } from "@/lib/trpc";
import { COCINA_ELECTRO, CLOSET_ACCESORIOS } from "@/lib/visitChecklist";
import { ClosetLevantamientoForm } from "@/components/ClosetLevantamientoForm";
import { useAuth } from "@/_core/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import {
  ArrowLeft,
  Camera,
  FileText,
  Plus,
  Save,
  Send,
  Trash2,
  Eye,
  Upload,
  ClipboardList,
  MapPin,
  User,
  Phone,
  Ruler,
  Image as ImageIcon,
  File,
  CheckCircle2,
  AlertCircle,
  Clock,
  AlertTriangle,
  XCircle,
  CheckSquare,
  Square,
  FileCheck,
  Signature,
  Navigation,
  Calendar,
  PenLine,
  Maximize2,
  X,
} from "lucide-react";

import { confirmAction } from "@/lib/confirm";
// ── Tipos ────────────────────────────────────────────────────────────────────
type WorkType = "cocina" | "closet" | "puertas" | "centro_tv" | "mueble_bano" | "otro";
type VisitStatus = "borrador" | "enviada" | "cot_hecha" | "cot_enviada" | "convertida";
type TechnicalEvaluation = "viable" | "requiere_revision" | "requiere_visita";
type PhotoCategory = "general" | "ventana" | "punto_hidraulico" | "punto_gas" | "tomacorrientes" | "detalle_tecnico";

type Measurements = {
  anchoTotal?: number;
  altoCielo?: number;
  profundidad?: number;
  anchoVentana?: number;
  altoVentana?: number;
  altoVentanaPiso?: number;
  ancho?: number;
  alto?: number;
  anchoPaso?: number;
  altoPaso?: number;
  grosorPared?: number;
  anchoEspacio?: number;
  altoEspacio?: number;
  tamanoTV?: number;
};

type TechnicalChecklist = {
  otroDescripcion?: string;
  puntoGas?: boolean;
  puntoHidraulico?: boolean;
  desague?: boolean;
  tomasElectricas?: boolean;
  ventanas?: boolean;
  columnas?: boolean;
  pisoNivelado?: boolean;
  techoNivelado?: boolean;
  murosTerminados?: boolean;
  pisoTerminado?: boolean;
  escuadraValidada?: boolean;
  grosorMuroValidado?: boolean;
  aperturaValidada?: boolean;
  puntoTV?: boolean;
  internet?: boolean;
  canalizaciones?: boolean;
  // Electrodomésticos de cocina (elec_*), accesorios de closet (closet_*), descripciones y nota especial
  [key: string]: boolean | string | undefined;
};

type GeoLocation = {
  latitude: number;
  longitude: number;
  timestamp: string;
};

type Visit = {
  id: string;
  clientName: string;
  clientPhone?: string | null;
  clientAddress?: string | null;
  visitCity?: string | null;
  workType: WorkType;
  status: VisitStatus;
  measurements?: Measurements;
  notes?: string;
  technicalEvaluation?: TechnicalEvaluation;
  criticalObservations?: string;
  checklist?: TechnicalChecklist;
  clientSignature?: string;
  geoLocation?: GeoLocation;
  photos?: Array<{
    id: string;
    url: string;
    fileName: string;
    category: PhotoCategory;
  }>;
  pdfs?: Array<{
    id: string;
    url: string;
    fileName: string;
    category: string;
  }>;
  createdAt: string;
  updatedAt?: string;
};

// ── Constantes ──────────────────────────────────────────────────────────────
const MEASUREMENT_FIELDS: Record<WorkType, Array<{ key: keyof Measurements; label: string; unit: string }>> = {
  cocina: [
    { key: "ancho", label: "Ancho", unit: "cm" },
    { key: "alto", label: "Alto", unit: "cm" },
    { key: "profundidad", label: "Profundidad", unit: "cm" },
    { key: "anchoTotal", label: "Ancho total espacio", unit: "cm" },
    { key: "altoCielo", label: "Alto al cielo", unit: "cm" },
    { key: "anchoVentana", label: "Ancho ventana", unit: "cm" },
    { key: "altoVentana", label: "Alto ventana", unit: "cm" },
  ],
  closet: [
    { key: "ancho", label: "Ancho", unit: "cm" },
    { key: "alto", label: "Alto", unit: "cm" },
    { key: "profundidad", label: "Profundidad", unit: "cm" },
  ],
  puertas: [
    { key: "ancho", label: "Ancho", unit: "cm" },
    { key: "alto", label: "Alto", unit: "cm" },
    { key: "profundidad", label: "Profundidad / Grosor pared", unit: "cm" },
    { key: "anchoPaso", label: "Ancho paso", unit: "cm" },
    { key: "altoPaso", label: "Alto paso", unit: "cm" },
  ],
  centro_tv: [
    { key: "ancho", label: "Ancho", unit: "cm" },
    { key: "alto", label: "Alto", unit: "cm" },
    { key: "profundidad", label: "Profundidad", unit: "cm" },
    { key: "tamanoTV", label: "Tamaño TV", unit: "pulg" },
  ],
  mueble_bano: [
    { key: "ancho", label: "Ancho", unit: "cm" },
    { key: "alto", label: "Alto", unit: "cm" },
    { key: "profundidad", label: "Profundidad", unit: "cm" },
  ],
  otro: [
    { key: "ancho", label: "Ancho", unit: "cm" },
    { key: "alto", label: "Alto", unit: "cm" },
    { key: "profundidad", label: "Profundidad", unit: "cm" },
  ],
};

// Partial: mueble_bano y otro no tienen checklist técnico (se usa `?? []` al leerlo)
const TECHNICAL_CHECKLIST: Partial<Record<WorkType, Array<{ key: keyof TechnicalChecklist; label: string }>>> = {
  cocina: [
    { key: "puntoGas", label: "Punto de gas" },
    { key: "puntoHidraulico", label: "Punto hidráulico" },
    { key: "desague", label: "Desagüe" },
    { key: "tomasElectricas", label: "Tomas eléctricas" },
    { key: "ventanas", label: "Ventanas" },
    { key: "columnas", label: "Columnas" },
    { key: "pisoNivelado", label: "Piso nivelado" },
    { key: "techoNivelado", label: "Techo nivelado" },
    { key: "otro", label: "Otro" },
  ],
  closet: [
    { key: "murosTerminados", label: "Muros terminados" },
    { key: "pisoTerminado", label: "Piso terminado" },
    { key: "tomasElectricas", label: "Tomas eléctricas" },
    { key: "ventanas", label: "Ventanas cercanas" },
    { key: "otro", label: "Otro" },
  ],
  puertas: [
    { key: "escuadraValidada", label: "Escuadra validada" },
    { key: "grosorMuroValidado", label: "Grosor de muro validado" },
    { key: "aperturaValidada", label: "Apertura validada" },
    { key: "otro", label: "Otro" },
  ],
  centro_tv: [
    { key: "tomasElectricas", label: "Tomas eléctricas" },
    { key: "puntoTV", label: "Punto TV" },
    { key: "internet", label: "Internet" },
    { key: "canalizaciones", label: "Canalizaciones" },
    { key: "otro", label: "Otro" },
  ],
};

const PHOTO_CATEGORIES: Array<{ value: PhotoCategory; label: string }> = [
  { value: "general", label: "Foto general" },
  { value: "ventana", label: "Ventana" },
  { value: "punto_hidraulico", label: "Punto hidráulico" },
  { value: "punto_gas", label: "Punto gas" },
  { value: "tomacorrientes", label: "Tomacorrientes" },
  { value: "detalle_tecnico", label: "Detalle técnico" },
];

const WORK_TYPE_LABELS: Record<WorkType, string> = {
  cocina: "Cocina Integral",
  closet: "Closet",
  puertas: "Puertas",
  centro_tv: "Centro de TV",
  mueble_bano: "Mueble de Baño",
  otro: "Otro",
};

const STATUS_CONFIG: Record<VisitStatus, { label: string; color: string; bg: string; icon: React.ReactNode }> = {
  borrador: { label: "Borrador", color: "text-gray-400", bg: "bg-gray-500/20", icon: <Clock className="h-4 w-4" /> },
  enviada: { label: "Enviada", color: "text-blue-400", bg: "bg-blue-500/20", icon: <Send className="h-4 w-4" /> },
  cot_hecha: { label: "Cot. Hecha", color: "text-green-400", bg: "bg-green-500/20", icon: <CheckCircle2 className="h-4 w-4" /> },
  cot_enviada: { label: "Cot. Enviada", color: "text-blue-400", bg: "bg-blue-500/20", icon: <CheckCircle2 className="h-4 w-4" /> },
  convertida: { label: "Convertida", color: "text-green-400", bg: "bg-green-500/20", icon: <CheckCircle2 className="h-4 w-4" /> },
};

const EVALUATION_CONFIG: Record<TechnicalEvaluation, { label: string; color: string; bg: string; icon: React.ReactNode; description: string }> = {
  viable: {
    label: "Proyecto viable",
    color: "text-green-400",
    bg: "bg-green-500/20 border-green-500/40",
    icon: <CheckCircle2 className="h-5 w-5" />,
    description: "El proyecto puede proceder sin problemas técnicos",
  },
  requiere_revision: {
    label: "Requiere revisión técnica",
    color: "text-amber-400",
    bg: "bg-amber-500/20 border-amber-500/40",
    icon: <AlertTriangle className="h-5 w-5" />,
    description: "Se necesitan ajustes o validaciones adicionales",
  },
  requiere_visita: {
    label: "Requiere visita adicional",
    color: "text-red-400",
    bg: "bg-red-500/20 border-red-500/40",
    icon: <XCircle className="h-5 w-5" />,
    description: "Se necesita una segunda visita para completar el levantamiento",
  },
};

// ── Componente SignaturePad ──────────────────────────────────────────────────
function SignaturePad({ onSave, onCancel }: { onSave: (signature: string) => void; onCancel: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [isDrawing, setIsDrawing] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.strokeStyle = "var(--primary)";
    ctx.lineWidth = 2;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    const resizeCanvas = () => {
      const parent = canvas.parentElement;
      if (parent) {
        canvas.width = parent.clientWidth;
        canvas.height = 200;
      }
    };

    resizeCanvas();
    window.addEventListener("resize", resizeCanvas);
    return () => window.removeEventListener("resize", resizeCanvas);
  }, []);

  const startDrawing = (e: React.MouseEvent | React.TouchEvent) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const rect = canvas.getBoundingClientRect();
    const x = "touches" in e ? e.touches[0].clientX - rect.left : e.clientX - rect.left;
    const y = "touches" in e ? e.touches[0].clientY - rect.top : e.clientY - rect.top;

    ctx.beginPath();
    ctx.moveTo(x, y);
    setIsDrawing(true);
  };

  const draw = (e: React.MouseEvent | React.TouchEvent) => {
    if (!isDrawing) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const rect = canvas.getBoundingClientRect();
    const x = "touches" in e ? e.touches[0].clientX - rect.left : e.clientX - rect.left;
    const y = "touches" in e ? e.touches[0].clientY - rect.top : e.clientY - rect.top;

    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const stopDrawing = () => {
    setIsDrawing(false);
  };

  const clearSignature = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  };

  const saveSignature = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dataUrl = canvas.toDataURL("image/png");
    onSave(dataUrl);
  };

  return (
    <div className="space-y-3">
      <div className="border-2 border-primary/40 rounded-lg overflow-hidden bg-white" style={{ touchAction: "none" }}>
        <canvas
          ref={canvasRef}
          onMouseDown={startDrawing}
          onMouseMove={draw}
          onMouseUp={stopDrawing}
          onMouseLeave={stopDrawing}
          onTouchStart={startDrawing}
          onTouchMove={draw}
          onTouchEnd={stopDrawing}
          className="w-full"
        />
      </div>
      <div className="flex gap-2">
        <Button type="button" onClick={clearSignature} variant="outline" className="flex-1 border-primary/40 text-primary">
          <Trash2 className="h-4 w-4 mr-2" />
          Limpiar
        </Button>
        <Button type="button" onClick={saveSignature} className="flex-1 bg-primary hover:bg-primary text-white">
          <CheckCircle2 className="h-4 w-4 mr-2" />
          Guardar firma
        </Button>
        <Button type="button" onClick={onCancel} variant="outline" className="flex-1">
          Cancelar
        </Button>
      </div>
    </div>
  );
}

// ── Componente principal ─────────────────────────────────────────────────────
/** Ubicación del domicilio del cliente: el medidor la captura con un botón, estando dentro del domicilio. */
function HomeLocationCard({ visitId, geo, capture, onSaved }: {
  visitId: number;
  geo: { latitude: number; longitude: number } | null;
  capture: () => Promise<GeoLocation | null>;
  onSaved: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const save = trpc.technicalVisits.setLocation.useMutation();
  const take = async () => {
    if (geo && !(await confirmAction({ title: "¿Volver a capturar la ubicación?", description: "Se reemplaza por la ubicación donde estás ahora. Hazlo solo si estás dentro del domicilio del cliente.", confirmText: "Capturar" }))) return;
    setBusy(true);
    try {
      const g = await capture();
      if (!g) { toast.error("No se pudo obtener la ubicación. Revisa que el GPS y el permiso de ubicación estén activos."); return; }
      await save.mutateAsync({ visitId, latitude: g.latitude, longitude: g.longitude });
      const acc = (g as any).accuracy as number | undefined;
      if (acc && acc > 80) toast.warning(`Ubicación guardada, pero con poca precisión (±${Math.round(acc)} m). Si puedes, sal a un lugar abierto y vuelve a capturar.`);
      else toast.success(`Ubicación del domicilio guardada${acc ? ` (±${Math.round(acc)} m)` : ""}`);
      onSaved();
    } catch (e: any) {
      toast.error(e?.message || "No se pudo guardar la ubicación");
    } finally {
      setBusy(false);
    }
  };
  const maps = geo ? `https://www.google.com/maps/search/?api=1&query=${geo.latitude},${geo.longitude}` : null;
  return (
    <div className="bg-card border border-primary/20 rounded-lg p-4 space-y-3">
      <div className="flex items-start gap-3">
        <Navigation className="h-5 w-5 text-primary shrink-0 mt-0.5" />
        <div className="min-w-0">
          <p className="text-sm font-semibold text-white">Ubicación del domicilio</p>
          {geo ? (
            <p className="text-xs text-gray-400">
              {geo.latitude.toFixed(6)}, {geo.longitude.toFixed(6)} ·{" "}
              <a href={maps!} target="_blank" rel="noopener noreferrer" className="text-primary underline">Ver en Maps</a>
            </p>
          ) : (
            <p className="text-xs text-amber-300">Aún sin ubicación. Captúrala cuando estés <b>dentro del domicilio</b> del cliente: con ella el equipo llega directo a la obra.</p>
          )}
        </div>
      </div>
      <Button onClick={take} disabled={busy} className="w-full h-11 bg-primary hover:bg-primary text-white font-semibold">
        <MapPin className="h-4 w-4 mr-2" />
        {busy ? "Buscando tu ubicación…" : geo ? "Volver a capturar (estoy en el domicilio)" : "Usar mi ubicación actual"}
      </Button>
    </div>
  );
}

export default function Medidor() {
  const searchStr = useSearch();

  // Pre-fill desde cita agendada: /medidor?from=apt&id=X&name=...&phone=...&address=...&workType=...
  const prefill = useMemo(() => {
    const p = new URLSearchParams(searchStr);
    if (p.get("from") === "apt") {
      return {
        appointmentId: p.get("id") || "",
        name: p.get("name") || "",
        phone: p.get("phone") || "",
        address: p.get("address") || "",
        workType: (p.get("workType") || "") as WorkType | "",
      };
    }
    return null;
  }, [searchStr]);

  const [manualPrefill, setManualPrefill] = useState<{
    appointmentId: string;
    name: string;
    phone: string;
    address: string;
    workType: WorkType | "";
  } | null>(null);
  const effectivePrefill = manualPrefill || prefill;

  const { user } = useAuth();
  const [view, setView] = useState<"list" | "new" | "detail">("list");
  const [selectedVisit, setSelectedVisit] = useState<Visit | null>(null);
  const [visitDetail, setVisitDetail] = useState<Visit | null>(null);
  const [showSignature, setShowSignature] = useState(false);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const pdfInputRef = useRef<HTMLInputElement>(null);
  const pizarraRef = useRef<PizarraRef>(null);
  // Fecha congelada: se calcula una sola vez al montar Medidor para que el src del iframe no cambie
  const pizarraDate = useRef(new Date().toISOString());
  const [pizarraUploading, setPizarraUploading] = useState(false);
  // null = todavía no llegó pizarra:status; true/false = estado real
  const [pizarraHasContent, setPizarraHasContent] = useState<boolean | null>(null);
  const [pizarraFullscreen, setPizarraFullscreen] = useState(false);
  // Plano 3D del levantamiento → hoja automática y BLOQUEADA en la pizarra (la ven comercial, admin y diseñador)
  const captura3DRef = useRef<((pose?: any) => string | null) | null>(null);
  const [pizarraListo, setPizarraListo] = useState(false);
  // Callback estable para evitar que el useEffect de Pizarra.tsx se re-ejecute en cada render
  const onPizarraStatus = useCallback((s: PizarraStatus) => setPizarraHasContent(s.hasContent), []);

  useEffect(() => {
    if (pizarraFullscreen) {
      document.body.style.overflow = 'hidden';
      document.body.style.overscrollBehavior = 'none';
    } else {
      document.body.style.overflow = '';
      document.body.style.overscrollBehavior = '';
    }
    return () => {
      document.body.style.overflow = '';
      document.body.style.overscrollBehavior = '';
    };
  }, [pizarraFullscreen]);

  // Auto-abrir formulario nuevo si viene desde cita (URL o clic en cita asignada)
  useEffect(() => {
    if (effectivePrefill) setView("new");
  }, [effectivePrefill]);
  const [showSummary, setShowSummary] = useState(false);
  const [tab, setTab] = useState<"hoy" | "proximas" | "tareas">("hoy");

  // Sincronizar tab con ?tab= y abrir visita directa con ?visitId=
  useEffect(() => {
    const p = new URLSearchParams(searchStr);
    const t = p.get("tab");
    const visitIdParam = p.get("visitId");
    if (visitIdParam) {
      const id = parseInt(visitIdParam, 10);
      if (!isNaN(id)) {
        setSelectedVisit({ id, clientName: "Cargando...", workType: "cocina", status: "enviada", createdAt: new Date().toISOString() } as any);
        setView("detail");
      }
    } else if (t === "proximas" || t === "tareas") {
      setTab(t);
    } else if (!t) {
      setTab("hoy");
    }
  }, [searchStr]);
  const [showNewTask, setShowNewTask] = useState(false);
  const [newTaskTitle, setNewTaskTitle] = useState("");
  const [newTaskDesc, setNewTaskDesc] = useState("");
  const [newTaskPriority, setNewTaskPriority] = useState<"alta" | "media" | "baja">("media");
  const [newTaskAssignedTo, setNewTaskAssignedTo] = useState<number | null>(null);
  const [selectedPhotoCategory, setSelectedPhotoCategory] = useState<PhotoCategory>("general");

  // Estados locales
  const [localMeasurements, setLocalMeasurements] = useState<Measurements>({});
  const [localNotes, setLocalNotes] = useState("");
  const [complementNote, setComplementNote] = useState("");
  const [localEvaluation, setLocalEvaluation] = useState<TechnicalEvaluation | undefined>();
  const [localCriticalObservations, setLocalCriticalObservations] = useState("");
  const [localChecklist, setLocalChecklist] = useState<TechnicalChecklist>({});
  // Guardado automático: lo anotado se guarda solo (y queda copia en la tablet) para no perderlo si el medidor se sale
  const [listoAuto, setListoAuto] = useState<number | string | null>(null);   // id del levantamiento cuyos datos ya se cargaron en pantalla
  const [autoEstado, setAutoEstado] = useState<"" | "guardando" | "guardado" | "local">("");
  const snapshotRef = useRef<string>("");                                         // lo último que ya está guardado en el servidor
  const pendienteRef = useRef<{ key: string; snap: string; body: any } | null>(null);

  // Queries
  const { data: visits = [], refetch: refetchVisits } = trpc.technicalVisits.list.useQuery(undefined, {
    enabled: view === "list",
  });

  // Citas asignadas al medidor (filtradas por el servidor)
  const { data: assignedAppointments = [], refetch: refetchAppointments } = trpc.appointments.list.useQuery(undefined, {
    enabled: view === "list",
    refetchOnMount: true,
    refetchOnWindowFocus: true,
  });
  const pendingAppointments = (assignedAppointments as any[]).filter(
    (a: any) => a.status === "pendiente" || a.status === "confirmada" || a.status === "enviada"
  );

  // Tareas asignadas al medidor
  const { data: myTasks = [], refetch: refetchTasks } = trpc.tasks.getMyTasks.useQuery(undefined, {
    enabled: view === "list",
  });
  const pendingTasks = (myTasks as any[]).filter((t: any) => t.status !== "completada");

  // Usuarios a quienes medidor puede asignar tareas
  const { data: assignableUsers = [] } = trpc.tasks.getAssignableUsers.useQuery(undefined, {
    enabled: view === "list" && tab === "tareas",
  });

  const { data: detailData, refetch: refetchDetail } = trpc.technicalVisits.getById.useQuery(
    { visitId: selectedVisit?.id || "" },
    {
      enabled: view === "detail" && (!!selectedVisit || !!visitDetail),
    }
  );

  // Sincronizar detailData con visitDetail (onSuccess deprecado en tRPC v11)
  useEffect(() => {
    if (detailData) setVisitDetail(detailData as any);
  }, [detailData]);

  // Mutations
  const createVisit = trpc.technicalVisits.create.useMutation();
  const [clientSearch, setClientSearch] = useState("");
  const [pickedClientId, setPickedClientId] = useState<number | null>(null);
  const { data: clientResults } = trpc.technicalVisits.searchClients.useQuery(
    { query: clientSearch.trim() },
    { enabled: clientSearch.trim().length >= 2 && pickedClientId === null, refetchOnWindowFocus: false }
  );
  const fillFormField = (name: string, value: string) => {
    const el = document.querySelector(`form input[name="${name}"]`) as HTMLInputElement | null;
    if (el) el.value = value;
  };
  const updateVisit = trpc.technicalVisits.update.useMutation();
  const addPhoto = trpc.technicalVisits.addPhoto.useMutation();
  const deletePhoto = trpc.technicalVisits.deletePhoto.useMutation();
  const compressPdf = trpc.technicalVisits.compressPdf.useMutation();
  const deletePdf = trpc.technicalVisits.deletePdf.useMutation();
  const utils = trpc.useUtils();
  const submitVisit = trpc.technicalVisits.submit.useMutation();
  const saveSignature = trpc.technicalVisits.saveSignature.useMutation();
  const deleteVisitMutation = trpc.technicalVisits.delete.useMutation();
  const deleteAppointmentMutation = trpc.appointments.delete.useMutation();
  const updateTaskStatus = trpc.tasks.updateStatus.useMutation();
  const createTask = trpc.tasks.create.useMutation();

  // Efecto para inicializar datos
  useEffect(() => {
    if (visitDetail) {
      const delServidor = { m: visitDetail.measurements || {}, n: visitDetail.notes || "", e: visitDetail.technicalEvaluation ?? null, o: visitDetail.criticalObservations || "", c: visitDetail.checklist || {} };
      snapshotRef.current = JSON.stringify(delServidor);
      pendienteRef.current = null;
      let d = delServidor;
      // Si quedó algo anotado sin guardar (se salió, se cayó la señal…), se recupera de la copia de la tablet
      try {
        const raw = localStorage.getItem(`medidor_borrador_${visitDetail.id}`);
        const b = raw ? JSON.parse(raw) : null;
        if (b?.d && b.snap && b.snap !== snapshotRef.current && (visitDetail.status === "borrador" || visitDetail.status === "enviada")) {
          d = b.d;
          toast.info("Recuperé lo que habías anotado y no se había guardado");
        }
      } catch { /* sin copia local: se usa lo del servidor */ }
      setLocalMeasurements(d.m || {});
      setLocalNotes(d.n || "");
      setLocalEvaluation(d.e ?? undefined);
      setLocalCriticalObservations(d.o || "");
      setLocalChecklist(d.c || {});
      setAutoEstado("");
      setListoAuto(visitDetail.id);
    } else {
      setListoAuto(null);
    }
  }, [visitDetail?.id]);

  // Capturar geolocalización
  const captureGeoLocation = async (): Promise<GeoLocation | null> => {
    return new Promise((resolve) => {
      if (!navigator.geolocation) {
        resolve(null);
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (position) => {
          resolve({
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
            timestamp: new Date().toISOString(),
            accuracy: position.coords.accuracy,
          } as GeoLocation);
        },
        () => resolve(null),
        // Precisa y nueva (sin ubicación guardada de antes)
        { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 }
      );
    });
  };

  // Handlers
  const handleCreateVisit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const selectedWorkTypes = Array.from(document.querySelectorAll('input[name="workTypes"]:checked')).map(el => (el as HTMLInputElement).value);
    const formData = {
      clientName: form.get("clientName") as string,
      clientPhone: form.get("clientPhone") as string,
      clientAddress: form.get("clientAddress") as string,
      visitCity: (form.get("visitCity") as string) || undefined,
      workType: (selectedWorkTypes[0] || form.get("workType")) as WorkType,
      identificationNumber: (form.get("identificationNumber") as string) || undefined,
      clientEmail: (form.get("clientEmail") as string) || undefined,
      workTypes: selectedWorkTypes.length > 0 ? selectedWorkTypes : undefined,
      clientId: pickedClientId ?? undefined,
      appointmentId: effectivePrefill?.appointmentId && !isNaN(Number(effectivePrefill.appointmentId)) ? Number(effectivePrefill.appointmentId) : undefined,
    };
    const initialNotes = (form.get("initialNotes") as string) || "";

    try {
      // La ubicación NO se toma aquí: el medidor la captura con "Usar mi ubicación actual" dentro del domicilio
      const { id } = await createVisit.mutateAsync({ ...formData });
      // Guardar notas iniciales si se ingresaron
      if (initialNotes.trim()) {
        await updateVisit.mutateAsync({ visitId: id, notes: initialNotes });
      }
      setPickedClientId(null);
      setClientSearch("");
      setView("list");
      refetchVisits();
      toast.success("Visita agendada — ábrela cuando estés en el domicilio del cliente");
    } catch (error) {
      toast.error("Error al crear visita");
    }
  };

  // ── Helpers para medidas por unidad ────────────────────────────────────────
  const getUnidades = (wt: WorkType): Array<Record<string, number | string | undefined>> => {
    const stored = (localMeasurements as any)[`_${wt}_unidades`];
    if (stored && Array.isArray(stored)) return stored;
    // Retrocompat: convertir formato plano anterior
    const ancho = (localMeasurements as any)[`_${wt}_ancho`];
    return [{ ancho: ancho ?? undefined, alto: (localMeasurements as any)[`_${wt}_alto`] ?? undefined, profundo: (localMeasurements as any)[`_${wt}_profundo`] ?? undefined }];
  };

  const updateUnidad = (wt: WorkType, idx: number, dim: string, val: string) => {
    const units = [...getUnidades(wt)];
    units[idx] = { ...units[idx], [dim]: dim === 'descripcion' ? val : (val ? parseFloat(val) : undefined) };
    setLocalMeasurements((prev: any) => ({ ...prev, [`_${wt}_unidades`]: units }));
  };

  const patchUnidad = (wt: WorkType, idx: number, cambios: Record<string, any>) => {
    const units = [...getUnidades(wt)];
    units[idx] = { ...units[idx], ...cambios };
    setLocalMeasurements((prev: any) => ({ ...prev, [`_${wt}_unidades`]: units }));
  };

  const addUnidad = (wt: WorkType) => {
    const units = [...getUnidades(wt), {}];
    setLocalMeasurements((prev: any) => ({ ...prev, [`_${wt}_unidades`]: units }));
  };

  const removeUnidad = (wt: WorkType, idx: number) => {
    const units = getUnidades(wt).filter((_, i) => i !== idx);
    setLocalMeasurements((prev: any) => ({ ...prev, [`_${wt}_unidades`]: units.length > 0 ? units : [{}] }));
  };

    const handleSaveComplementChecklist = async () => {
    if (!visit) return;
    // Solo se envían los datos complementarios; el servidor los mezcla sin tocar el checklist original
    const extras = Object.fromEntries(
      Object.entries(localChecklist).filter(([k]) => k.startsWith("elec_") || k.startsWith("closet_") || k === "notaEspecial"),
    );
    try {
      await updateVisit.mutateAsync({ visitId: (visit as any).id, checklist: extras } as any);
      await refetchDetail();
      toast.success("Checklist complementario guardado");
    } catch (error) {
      toast.error("No se pudo guardar el checklist");
    }
  };

    const handleAddComplementNote = async () => {
    if (!visit || !complementNote.trim()) return;
    const stamp = new Date().toLocaleDateString("es-CO", { timeZone: "America/Bogota" });
    const author = (user as any)?.name || "Equipo";
    const previous = String((visit as any).notes || "").trim();
    const added = `[Complemento ${stamp} · ${author}] ${complementNote.trim()}`;
    try {
      await updateVisit.mutateAsync({ visitId: (visit as any).id, notes: previous ? `${previous}\n\n${added}` : added } as any);
      setComplementNote("");
      await refetchDetail();
      toast.success("Nota agregada");
    } catch (error) {
      toast.error("No se pudo guardar la nota");
    }
  };

  const handleSaveMeasurements = async () => {
    if (!visitDetail) return;
    try {
      await updateVisit.mutateAsync({
        visitId: visitDetail.id,
        measurements: localMeasurements,
        notes: localNotes,
        technicalEvaluation: localEvaluation,
        criticalObservations: localCriticalObservations,
        checklist: localChecklist,
      });
      snapshotRef.current = JSON.stringify({ m: localMeasurements, n: localNotes, e: localEvaluation ?? null, o: localCriticalObservations, c: localChecklist });
      pendienteRef.current = null;
      try { localStorage.removeItem(`medidor_borrador_${visitDetail.id}`); } catch { /* */ }
      setAutoEstado("guardado");
      toast.success("Cambios actualizados en levantamiento");
    } catch (error) {
      toast.error("Error al guardar cambios");
    }
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    const visitId = visitDetail?.id ?? selectedVisit?.id;
    if (!visitId) {
      toast.error("No hay visita seleccionada");
      return;
    }

    let uploaded = 0;
    for (const file of files) {
      try {
        await new Promise<void>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = async () => {
            try {
              await addPhoto.mutateAsync({
                visitId,
                fileName: file.name,
                fileData: reader.result as string,
                contentType: file.type,
                category: selectedPhotoCategory,
              });
              uploaded++;
              resolve();
            } catch (err) { reject(err); }
          };
          reader.onerror = () => reject(new Error("Error leyendo archivo"));
          reader.readAsDataURL(file);
        });
      } catch (err: any) {
        const msg = err?.message || "Error desconocido";
        toast.error(`Error al subir ${file.name}: ${msg}`);
        console.error("Photo upload error:", err);
      }
    }
    if (uploaded > 0) {
      toast.success(uploaded === 1 ? "Foto subida" : `${uploaded} fotos subidas`);
      refetchDetail();
      refetchVisits();
    }
    if (photoInputRef.current) photoInputRef.current.value = "";
  };

  const handleDeletePhoto = async (photoId: string) => {
    try {
      await deletePhoto.mutateAsync({ photoId });
      toast.success("Foto eliminada");
      refetchDetail();
      refetchVisits();
    } catch (error) {
      toast.error("Error al eliminar foto");
    }
  };

  const handlePdfUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const visitId = visitDetail?.id ?? selectedVisit?.id;
    if (!visitId) {
      toast.error("No hay visita seleccionada");
      return;
    }

    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const base64 = reader.result as string;
        const result = await compressPdf.mutateAsync({
          visitId,
          fileName: file.name,
          fileData: base64,
          category: "pdf_plano",
        });
        toast.success(`PDF comprimido: ${result.savedPercent}% de reducción`);
        refetchDetail();
        refetchVisits();
        if (pdfInputRef.current) pdfInputRef.current.value = "";
      } catch (err: any) {
        const msg = err?.message || "Error desconocido";
        toast.error(`Error al subir PDF: ${msg}`);
        console.error("PDF upload error:", err);
      }
    };
    reader.onerror = () => toast.error("Error al leer el archivo PDF");
    reader.readAsDataURL(file);
  };

  const handleDeletePdf = async (pdfId: string) => {
    if (!(await confirmAction("¿Eliminar este PDF?"))) return;
    try {
      await deletePdf.mutateAsync({ pdfId: Number(pdfId) });
      toast.success("PDF eliminado");
      refetchDetail();
      refetchVisits();
    } catch (err: any) {
      toast.error(`Error al eliminar PDF: ${err?.message || "Error desconocido"}`);
    }
  };

  const handleExportPizarra = async () => {
    const visitId = visitDetail?.id ?? selectedVisit?.id;
    if (!visitId) { toast.error("No hay visita seleccionada"); return; }
    setPizarraUploading(true);
    try {
      // requestPdf() lanza Error si la pizarra envía pizarra:pdfError (hoja vacía, fallo, etc.)
      // Devuelve null solo en timeout (15 s sin respuesta) — no debería ocurrir normalmente
      const pdf = await pizarraRef.current?.requestPdf();
      if (!pdf) {
        // Timeout de 20 s sin respuesta (pizarra no respondió)
        toast.error("No se pudo generar el PDF — inténtalo de nuevo");
        setPizarraUploading(false);
        return;
      }
      const result = await compressPdf.mutateAsync({
        visitId,
        fileName: `plano-levantamiento-${visitId}.pdf`,
        fileData: pdf.dataUrl,
        category: "pdf_plano",
        reemplazarPizarra: true,
      });
      toast.success(`Pizarra guardada (${pdf.mb} MB)`);
      // Actualizar visitDetail de inmediato sin esperar el refetch
      setVisitDetail(prev => prev ? {
        ...prev,
        pdfs: [...(prev.pdfs ?? []).filter((x: any) => !/^(Levantamiento_|plano-levantamiento-)/i.test(String(x.fileName ?? x.originalFileName ?? ""))), { id: result.id, url: result.url, fileName: `plano-levantamiento-${visitId}.pdf` } as any],
      } : prev);
      // Invalidar la query para que se refresque en background (funciona aunque la query esté disabled)
      utils.technicalVisits.getById.invalidate({ visitId: Number(visitId) });
    } catch (err: any) {
      const reason = err?.data?.message ?? err?.message ?? "Error desconocido";
      const httpCode = err?.data?.httpStatus;
      const msg =
        reason === "empty"       ? "La pizarra está vacía — dibuja o mide algo primero" :
        reason === "empty-area"  ? "No hay nada en el área seleccionada" :
                                   `Error al exportar pizarra: ${reason}${httpCode ? ` (HTTP ${httpCode})` : ""}`;
      console.error("[handleExportPizarra] Error completo:", err);
      toast.error(msg);
    } finally {
      setPizarraUploading(false);
    }
  };

  const handleSaveSignature = async (signature: string) => {
    if (!visitDetail) return;
    try {
      await saveSignature.mutateAsync({ visitId: visitDetail.id, signature });
      toast.success("Firma guardada");
      setShowSignature(false);
      refetchDetail();
      refetchVisits();
    } catch (error) {
      toast.error("Error al guardar firma");
    }
  };

  const handleSubmitVisit = async () => {
    if (!visitDetail) return;
    try {
      // PRIMERO se guarda todo lo anotado (medidas, 3D, notas, checklist): si no, el levantamiento se enviaba vacío
      const instantanea = JSON.stringify({ m: localMeasurements, n: localNotes, e: localEvaluation ?? null, o: localCriticalObservations, c: localChecklist });
      await updateVisit.mutateAsync({
        visitId: visitDetail.id, measurements: localMeasurements, notes: localNotes, technicalEvaluation: localEvaluation,
        criticalObservations: localCriticalObservations, checklist: localChecklist,
      });
      snapshotRef.current = instantanea; pendienteRef.current = null;
      try { localStorage.removeItem(`medidor_borrador_${visitDetail.id}`); } catch { /* */ }
      // El plano de la cocina (dibujo 3D + medidas) queda guardado como PDF en el levantamiento para comercial, administrador y diseñador.
      // Si algo falla aquí, el levantamiento se envía igual.
      const mm = localMeasurements as any;
      if (pizarraListo && mm._tipo_cocina && mm._cocina_forma && pizarraHasContent !== false) {
        try {
          toast.info("Guardando el plano del levantamiento…");
          const pdf = await pizarraRef.current?.requestPdf();
          if (pdf) {
            await compressPdf.mutateAsync({ visitId: visitDetail.id, fileName: `plano-levantamiento-${visitDetail.id}.pdf`, fileData: pdf.dataUrl, category: "pdf_plano", reemplazarPizarra: true });
          }
        } catch (errPlano) {
          console.warn("[plano del levantamiento → PDF]", errPlano);
        }
      }
      await submitVisit.mutateAsync({ visitId: visitDetail.id });
      toast.success("Levantamiento técnico enviado al equipo");
      setView("list");
      setSelectedVisit(null);
      setVisitDetail(null);
    } catch (error: any) {
      const msg = error?.message || error?.data?.message || "Error al enviar levantamiento";
      toast.error(msg);
    }
  };

  // Calcular completitud
  const calculateCompletion = (): number => {
    const v = visitDetail ?? selectedVisit;
    if (!v) return 0;
    let score = 0;
    const max = 100;

    // Cliente + dirección: 20 pts
    if (v.clientName && v.clientPhone) score += 10;
    if (v.clientAddress) score += 10;

    // Medidas: 20 pts
    if (v.measurements && Object.keys(v.measurements).length > 0) score += 20;

    // Fotos: 25 pts
    if (v.photos && v.photos.length > 0) score += 25;

    // Checklist: 15 pts
    const checklistKeys = v.checklist ? Object.keys(v.checklist).filter(k => !k.endsWith('Descripcion') && k !== 'notaEspecial') : [];
    if (checklistKeys.length > 0) score += 15;

    // Firma: 10 pts
    if (v.clientSignature) score += 10;

    return Math.round((score / max) * 100);
  };

  const visit = visitDetail ?? selectedVisit;
  const isEditable = visit?.status === "borrador" || visit?.status === "enviada";
  // Con cotización generada: managers y el medidor dueño pueden agregar fotos, PDFs y notas (sin tocar lo cotizado)
  const isQuotedVisit = visit?.status === "cot_hecha" || visit?.status === "cot_enviada" || visit?.status === "convertida";
  const canComplement = !!visit && isQuotedVisit && (
    user?.role === "admin" || user?.role === "super_admin" || user?.role === "comercial" ||
    (user?.role === "medidor" && (visit as any).createdBy === user?.id)
  );
  const canAddMaterial = isEditable || canComplement;
  // La pizarra queda activa siempre (también con cotización): cada PDF exportado es una captura nueva que no toca los anteriores
  const canUsePizarra = !!visit && (isEditable || canComplement || user?.role === "admin" || user?.role === "super_admin" || user?.role === "comercial" || (user?.role === "medidor" && (visit as any).createdBy === user?.id));

  // ── GUARDADO AUTOMÁTICO del levantamiento ──
  // Cada cambio se guarda solo a los 1,5 s (y siempre queda una copia en la tablet, por si no hay señal). Al salir de la pantalla o minimizar la app se guarda de inmediato.
  const guardarAuto = useCallback(async () => {
    const pend = pendienteRef.current;
    if (!pend || pend.snap === snapshotRef.current) return;
    setAutoEstado("guardando");
    try {
      await updateVisit.mutateAsync(pend.body);
      snapshotRef.current = pend.snap;
      if (pendienteRef.current?.snap === pend.snap) { pendienteRef.current = null; try { localStorage.removeItem(pend.key); } catch { /* */ } }
      setAutoEstado("guardado");
    } catch {
      setAutoEstado("local");   // sin señal o error: queda la copia en la tablet y se reintenta
    }
  }, [updateVisit]);
  const guardarAutoRef = useRef(guardarAuto);
  guardarAutoRef.current = guardarAuto;
  useEffect(() => {
    if (!visitDetail || !isEditable || listoAuto !== visitDetail.id) return;
    const snap = JSON.stringify({ m: localMeasurements, n: localNotes, e: localEvaluation ?? null, o: localCriticalObservations, c: localChecklist });
    if (snap === snapshotRef.current) return;
    const key = `medidor_borrador_${visitDetail.id}`;
    pendienteRef.current = { key, snap, body: { visitId: visitDetail.id, measurements: localMeasurements, notes: localNotes, technicalEvaluation: localEvaluation, criticalObservations: localCriticalObservations, checklist: localChecklist } };
    try { localStorage.setItem(key, JSON.stringify({ ts: Date.now(), snap, d: { m: localMeasurements, n: localNotes, e: localEvaluation ?? null, o: localCriticalObservations, c: localChecklist } })); } catch { /* tablet sin espacio: igual se guarda en el servidor */ }
    const t = setTimeout(() => { void guardarAutoRef.current(); }, 1500);
    return () => clearTimeout(t);
  }, [localMeasurements, localNotes, localEvaluation, localCriticalObservations, localChecklist, visitDetail?.id, isEditable, listoAuto]);
  useEffect(() => {
    const salir = () => { void guardarAutoRef.current(); };
    const alOcultar = () => { if (document.visibilityState === "hidden") salir(); };
    document.addEventListener("visibilitychange", alOcultar);
    window.addEventListener("pagehide", salir);
    window.addEventListener("online", salir);
    return () => { document.removeEventListener("visibilitychange", alOcultar); window.removeEventListener("pagehide", salir); window.removeEventListener("online", salir); salir(); };   // al salir de la pantalla también se guarda
  }, [visitDetail?.id]);

  // Cada vez que cambian las medidas de la cocina, la hoja del levantamiento (foto 3D + medidas) se pone sola y BLOQUEADA en la pizarra
  const claveCocina = JSON.stringify([
    (localMeasurements as any)._tipo_cocina, (localMeasurements as any)._cocina_forma, (localMeasurements as any)._cocina_paredes,
    (localMeasurements as any)._cocina_aberturas, (localMeasurements as any)._cocina_alto, (localMeasurements as any)._cocina_profundo, (localMeasurements as any)._cocina_zocalo,
    (localMeasurements as any)._cocina_separacion, (localMeasurements as any)._cocina_isla, (localMeasurements as any)._cocina_isla_profundo,
    (localMeasurements as any)._cocina_isla_alto, (localMeasurements as any)._cocina_barra, (localMeasurements as any)._cocina_barra_profundo,
    (localMeasurements as any)._cocina_barra_alto, (localMeasurements as any)._cocina_camara,
  ]);
  useEffect(() => {
    const mm = localMeasurements as any;
    if (!canUsePizarra || !pizarraListo || !mm._tipo_cocina || !mm._cocina_forma) return;
    const t = setTimeout(async () => {
      try {
        const foto = captura3DRef.current?.(mm._cocina_camara ?? null);
        if (!foto) return;
        const pieza = (base: string) => (Number(mm[base]) > 0 ? { ancho: Number(mm[base]), profundo: Number(mm[base + "_profundo"]) || 0, alto: Number(mm[base + "_alto"]) || 0 } : null);
        const hoja = await componerPlanoLevantamiento(foto, {
          cliente: visitDetail?.clientName ?? selectedVisit?.clientName ?? "",
          forma: mm._cocina_forma, paredes: mm._cocina_paredes, aberturas: mm._cocina_aberturas,
          altoGeneralCm: Number(mm._cocina_alto) || undefined, profundoCm: Number(mm._cocina_profundo) || undefined, profundoSupCm: Number(mm._cocina_profundo_sup) || undefined, esquinas: Array.isArray(mm._cocina_esquinas) ? mm._cocina_esquinas : undefined,
          isla: pieza("_cocina_isla"), barra: pieza("_cocina_barra"),
        });
        pizarraRef.current?.setLockedPhoto({ id: "plano-levantamiento", ...hoja });
      } catch (err) { console.error("[plano 3D → pizarra]", err); }
    }, 1800);
    return () => clearTimeout(t);
  }, [claveCocina, pizarraListo, canUsePizarra]);
  const completion = calculateCompletion();

  // ── Vistas ────────────────────────────────────────────────────────────────

  if (view === "list") {
    // Helper: parsear scheduledDate (Drizzle retorna string sin timezone)
    // Chrome lo interpreta como hora local → forzar UTC con 'Z'
    const parseScheduledDate = (ds: string): Date => {
      if (!ds.includes('T') && !ds.includes('Z') && !ds.includes('+')) {
        return new Date(ds.replace(' ', 'T') + 'Z');
      }
      return new Date(ds);
    };

    // Filtros de fecha
    const todayStart = new Date(); todayStart.setHours(0, 0, 0, 0);
    const tomorrowStart = new Date(todayStart); tomorrowStart.setDate(todayStart.getDate() + 1);

    // Citas que ya tienen levantamiento creado — por appointmentId o por nombre de cliente
    const visitAptIds = new Set(
      (visits as Visit[]).map(v => (v as any).appointmentId).filter(Boolean)
    );
    const visitClientNames = new Set(
      (visits as Visit[]).map(v => v.clientName?.trim().toLowerCase()).filter(Boolean)
    );
    const todayApts = (assignedAppointments as any[]).filter((apt: any) => {
      if (apt.status === "cancelada") return false;
      if (visitAptIds.has(apt.id)) return false;
      if (!apt.scheduledDate) return false; // sin fecha = no mostrar
      const aptClientName = apt.client?.name?.trim().toLowerCase();
      if (aptClientName && visitClientNames.has(aptClientName)) return false;
      const d = parseScheduledDate(apt.scheduledDate);
      return d >= todayStart && d < tomorrowStart;
    });
    const proximasApts = pendingAppointments.filter((apt: any) => {
      if (!apt.scheduledDate) return false;
      const d = parseScheduledDate(apt.scheduledDate);
      return d >= tomorrowStart;
    });
    const borradorVisits = (visits as Visit[]).filter(v => v.status === "borrador");
    const historialVisits = (visits as Visit[]).filter(v => ["enviada", "cot_hecha", "cot_enviada", "convertida"].includes(v.status));

    // Agrupar próximas por fecha
    const proximasByDate: Record<string, any[]> = {};
    proximasApts.forEach((apt: any) => {
      const d = parseScheduledDate(apt.scheduledDate);
      const key = d.toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'America/Bogota' });
      if (!proximasByDate[key]) proximasByDate[key] = [];
      proximasByDate[key].push(apt);
    });

    // Render de tarjeta de cita
    const AptCard = ({ apt }: { apt: any }) => {
      const aptDate = apt.scheduledDate ? parseScheduledDate(apt.scheduledDate) : null;
      const aptTimeStr = aptDate ? aptDate.toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit', hour12: true, timeZone: 'America/Bogota' }) : null;
      const aptDateStr = aptDate ? aptDate.toLocaleDateString('es-CO', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'America/Bogota' }) : null;
      const wtLabels: Record<string, string> = { cocina: "Cocina Integral", closet: "Closet", puertas: "Puertas", centro_tv: "Centro de TV" };
      const workTypeText = apt.workTypes?.map((wt: string) => wtLabels[wt] || wt).join(", ") || "";
      return (
        <div className="bg-teal-900/25 border border-primary/50 rounded-xl p-4 space-y-3">
          {/* Fecha y hora — primera línea visible */}
          <div className="flex items-center gap-2">
            {aptDate ? (
              <>
                <span className="bg-primary text-black font-bold text-base px-3 py-0.5 rounded-lg tabular-nums">
                  {aptTimeStr}
                </span>
                <span className="text-xs text-gray-300 capitalize">{aptDateStr}</span>
              </>
            ) : (
              <span className="bg-gray-600 text-gray-300 text-xs font-medium px-3 py-0.5 rounded-lg">
                Sin hora asignada
              </span>
            )}
          </div>
          <div className="flex items-start justify-between">
            <div className="flex-1 min-w-0">
              <h3 className="font-bold text-white text-lg truncate">{apt.client?.name || "Cliente"}</h3>
              {workTypeText && <p className="text-sm text-primary font-medium">{workTypeText}</p>}
              {apt.client?.address && (
                <p className="text-xs text-gray-400 mt-1 flex items-center gap-1">
                  <MapPin className="h-3 w-3 flex-shrink-0" />
                  <span className="truncate">{apt.client.address}</span>
                </p>
              )}
              {apt.client?.whatsappPhone && (
                <p className="text-xs text-gray-400 flex items-center gap-1 mt-0.5">
                  <Phone className="h-3 w-3 flex-shrink-0" />
                  {apt.client.whatsappPhone}
                </p>
              )}
            </div>
          </div>
          <div className="flex gap-2">
            <Button
              onClick={async () => {
                try {
                  const workType = (apt.workTypes?.[0] || "cocina") as WorkType;
                  const { id } = await createVisit.mutateAsync({
                    clientName: apt.client?.name || "",
                    clientPhone: apt.client?.whatsappPhone || "",
                    clientAddress: apt.client?.address || "",
                    workType,
                    workTypes: apt.workTypes || [workType],
                    appointmentId: apt.id,
                    clientId: apt.client?.id ?? undefined,
                  });
                  setSelectedVisit({ id, clientName: apt.client?.name || "Cargando...", workType, status: "borrador", createdAt: new Date().toISOString() } as any);
                  setView("detail");
                } catch {
                  toast.error("Error al iniciar visita");
                }
              }}
              className="flex-1 h-11 bg-primary hover:bg-primary text-white font-semibold"
            >
              <ClipboardList className="h-4 w-4 mr-2" />
              Abrir cuestionario
            </Button>
            <Button
              variant="outline"
              onClick={async (e) => {
                e.stopPropagation();
                if (!(await confirmAction("¿Eliminar esta cita? Esta acción no se puede deshacer."))) return;
                try {
                  await deleteAppointmentMutation.mutateAsync({ id: apt.id });
                  refetchVisits();
                  refetchAppointments();
                  toast.success("Cita eliminada");
                } catch (err: any) {
                  toast.error(err?.message || "Error al eliminar cita");
                }
              }}
              className="h-11 w-11 border-red-500/40 text-red-400 hover:bg-red-500/10 hover:border-red-500/70 p-0 flex items-center justify-center flex-shrink-0"
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        </div>
      );
    };

    return (
      <div className="min-h-screen bg-background pb-24">
        <div className="max-w-lg mx-auto p-4">
          {/* Header */}
          <div className="flex items-center justify-between mb-5">
            <div>
            <p className="text-xs font-semibold text-primary uppercase tracking-widest mb-0.5">Portal de Medidor</p>
            <h1 className="text-2xl font-bold text-white">Visitas</h1>
          </div>
            {user?.role !== "disenador" && (
              <Button onClick={() => setView("new")} className="bg-primary hover:bg-primary text-white">
                <Plus className="h-4 w-4 mr-2" />
                Nueva visita
              </Button>
            )}
          </div>

          {/* Tabs */}
          <div className="flex gap-1 bg-card rounded-xl p-1 mb-5">
            {([
              { key: "hoy", label: "Visitas", count: todayApts.length + borradorVisits.length },
              { key: "proximas", label: "Próximas", count: proximasApts.length },
              { key: "tareas", label: "Tareas", count: pendingTasks.length },
            ] as const).map(({ key, label, count }) => (
              <button
                key={key}
                onClick={() => setTab(key)}
                className={`flex-1 py-2 rounded-lg text-sm font-medium transition-colors flex items-center justify-center gap-1.5 ${
                  tab === key
                    ? "bg-primary text-white"
                    : "text-gray-400 hover:text-white"
                }`}
              >
                {label}
                {count > 0 && (
                  <span className={`text-xs px-1.5 py-0.5 rounded-full ${
                    tab === key ? "bg-white/20" : "bg-primary/20 text-primary"
                  }`}>{count}</span>
                )}
              </button>
            ))}
          </div>

          {/* Tab: Hoy */}
          {tab === "hoy" && (
            <div className="space-y-4">
              {todayApts.length === 0 && borradorVisits.length === 0 && (
                <div className="text-center py-12 text-gray-500">
                  <Calendar className="h-12 w-12 mx-auto mb-3 opacity-30" />
                  <p className="font-medium">Sin visitas para hoy</p>
                  <p className="text-sm mt-1">Las citas asignadas aparecerán aquí</p>
                </div>
              )}

              {/* Citas de hoy */}
              {todayApts.length > 0 && (
                <>
                  <p className="text-xs font-semibold text-primary uppercase tracking-wide">
                    Citas del día ({todayApts.length})
                  </p>
                  {todayApts.map((apt: any) => <AptCard key={apt.id} apt={apt} />)}
                </>
              )}

              {/* Visitas abiertas — borrador: en proceso, aún no enviadas */}
              {borradorVisits.length > 0 && (
                <>
                  <p className="text-xs font-semibold text-amber-400 uppercase tracking-wide mt-2">
                    Visitas abiertas ({borradorVisits.length})
                  </p>
                  <div className="space-y-2">
                    {borradorVisits.map((visit: Visit) => (
                      <div
                        key={visit.id}
                        className="bg-card border border-amber-500/30 rounded-lg p-3 hover:border-amber-500/60 transition-colors flex items-center justify-between"
                      >
                        <div
                          className="flex-1 min-w-0 cursor-pointer"
                          onClick={() => { setSelectedVisit(visit); setView("detail"); }}
                        >
                          <h3 className="font-semibold text-white text-sm">{visit.clientName}</h3>
                          <p className="text-xs text-amber-400">{WORK_TYPE_LABELS[visit.workType]} · En proceso</p>
                        </div>
                        <div className="flex items-center gap-2 ml-2">
                          <AlertCircle className="h-5 w-5 text-amber-400" />
                          <button
                            onClick={async (e) => {
                              e.stopPropagation();
                              if (!(await confirmAction("¿Eliminar esta visita? Esta acción no se puede deshacer."))) return;
                              try {
                                await deleteVisitMutation.mutateAsync({ id: visit.id });
                                refetchVisits();
                                toast.success("Visita eliminada");
                              } catch (err: any) {
                                toast.error(err?.message || "Error al eliminar");
                              }
                            }}
                            className="text-red-400 hover:text-red-300 p-1 rounded hover:bg-red-500/10"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}

          {/* Tab: Próximas */}
          {tab === "proximas" && (
            <div className="space-y-5">
              {proximasApts.length === 0 ? (
                <div className="text-center py-12 text-gray-500">
                  <Calendar className="h-12 w-12 mx-auto mb-3 opacity-30" />
                  <p className="font-medium">Sin visitas próximas</p>
                </div>
              ) : (
                Object.entries(proximasByDate).map(([fecha, apts]) => (
                  <div key={fecha}>
                    <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2 capitalize">{fecha}</p>
                    <div className="space-y-3">
                      {apts.map((apt: any) => <AptCard key={apt.id} apt={apt} />)}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* Tab: Tareas */}
          {tab === "tareas" && (
            <div className="space-y-3">
              {/* Botón nueva tarea */}
              <Button
                onClick={() => { setShowNewTask(true); setNewTaskTitle(""); setNewTaskDesc(""); setNewTaskPriority("media"); setNewTaskAssignedTo(null); }}
                className="w-full h-10 bg-card border border-primary/30 hover:border-primary text-primary hover:text-white hover:bg-primary/20 transition-colors"
                variant="outline"
              >
                <Plus className="h-4 w-4 mr-2" />
                Asignar tarea a un colaborador
              </Button>

              {/* Formulario nueva tarea */}
              {showNewTask && (
                <div className="bg-card border border-primary/40 rounded-xl p-4 space-y-3">
                  <p className="text-sm font-semibold text-white">Nueva tarea</p>
                  <Input
                    placeholder="Título de la tarea *"
                    value={newTaskTitle}
                    onChange={(e) => setNewTaskTitle(e.target.value)}
                    className="bg-background border-primary/30 text-white placeholder:text-gray-500"
                  />
                  <Textarea
                    placeholder="Descripción o contexto (opcional)"
                    value={newTaskDesc}
                    onChange={(e) => setNewTaskDesc(e.target.value)}
                    rows={2}
                    className="bg-background border-primary/30 text-white placeholder:text-gray-500 resize-none"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={newTaskPriority}
                      onChange={(e) => setNewTaskPriority(e.target.value as any)}
                      className="bg-background border border-primary/30 text-white rounded-md px-3 py-2 text-sm"
                    >
                      <option value="alta">🔴 Alta</option>
                      <option value="media">🟡 Media</option>
                      <option value="baja">🟢 Baja</option>
                    </select>
                    <select
                      value={newTaskAssignedTo ?? ""}
                      onChange={(e) => setNewTaskAssignedTo(e.target.value ? Number(e.target.value) : null)}
                      className="bg-background border border-primary/30 text-white rounded-md px-3 py-2 text-sm"
                    >
                      <option value="">Asignar a…</option>
                      {(assignableUsers as any[]).map((u: any) => (
                        <option key={u.id} value={u.id}>{u.name || u.email}</option>
                      ))}
                    </select>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      onClick={() => setShowNewTask(false)}
                      variant="outline"
                      className="flex-1 border-gray-600 text-gray-400"
                    >
                      Cancelar
                    </Button>
                    <Button
                      disabled={!newTaskTitle.trim() || !newTaskAssignedTo || createTask.isPending}
                      onClick={() => {
                        if (!newTaskTitle.trim() || !newTaskAssignedTo) return;
                        createTask.mutate(
                          { title: newTaskTitle.trim(), description: newTaskDesc || undefined, priority: newTaskPriority, assignedTo: newTaskAssignedTo },
                          { onSuccess: () => { setShowNewTask(false); toast.success("Tarea asignada"); refetchTasks(); } }
                        );
                      }}
                      className="flex-1 bg-primary hover:bg-primary text-white"
                    >
                      {createTask.isPending ? "Enviando…" : "Asignar"}
                    </Button>
                  </div>
                </div>
              )}

              {(myTasks as any[]).length === 0 && !showNewTask ? (
                <div className="text-center py-12 text-gray-500">
                  <CheckSquare className="h-12 w-12 mx-auto mb-3 opacity-30" />
                  <p className="font-medium">Sin tareas asignadas</p>
                  <p className="text-sm mt-1">Las tareas que te asignen aparecerán aquí</p>
                </div>
              ) : (
                (myTasks as any[]).map((task: any) => {
                  const priorityConfig: Record<string, { color: string; label: string }> = {
                    alta:  { color: "text-red-400",   label: "Alta" },
                    media: { color: "text-amber-400", label: "Media" },
                    baja:  { color: "text-green-400", label: "Baja" },
                  };
                  const isCompleted = task.status === "completada";
                  const pc = priorityConfig[task.priority] || priorityConfig.media;
                  const overdue = task.dueDate && !isCompleted && new Date(task.dueDate) < new Date();
                  return (
                    <div
                      key={task.id}
                      className={`bg-card border rounded-lg p-4 transition-colors ${
                        isCompleted
                          ? "border-primary/10 opacity-60"
                          : overdue
                          ? "border-red-500/30"
                          : "border-primary/20"
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <button
                          onClick={() => updateTaskStatus.mutate(
                            { taskId: task.id, status: isCompleted ? "pendiente" : "completada" },
                            { onSuccess: () => refetchTasks() }
                          )}
                          className="mt-0.5 flex-shrink-0"
                        >
                          {isCompleted
                            ? <CheckSquare className="h-5 w-5 text-primary" />
                            : <Square className="h-5 w-5 text-gray-500 hover:text-gray-300" />
                          }
                        </button>
                        <div className="flex-1 min-w-0">
                          <p className={`font-medium text-sm ${isCompleted ? "line-through text-gray-500" : "text-white"}`}>
                            {task.title}
                          </p>
                          {task.description && (
                            <p className="text-xs text-gray-400 mt-0.5 line-clamp-2">{task.description}</p>
                          )}
                          <div className="flex items-center gap-3 mt-2 text-xs">
                            <span className={pc.color}>{pc.label}</span>
                            {task.dueDate && (
                              <span className={`flex items-center gap-1 ${overdue ? "text-red-400" : "text-gray-500"}`}>
                                <Clock className="h-3 w-3" />
                                {new Date(task.dueDate).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' })}
                              </span>
                            )}
                            {task.status === "en_progreso" && (
                              <span className="text-blue-400">En progreso</span>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  if (view === "new") {
    return (
      <div className="min-h-screen bg-background pb-24">
        <div className="max-w-lg mx-auto p-4">
          <div className="flex items-center gap-3 mb-6">
            <Button onClick={() => { setView("list"); setManualPrefill(null); }} variant="outline" size="icon" className="border-primary/40 text-primary">
              <ArrowLeft className="h-4 w-4" />
            </Button>
            <h1 className="text-2xl font-bold text-white">Nueva Visita Técnica</h1>
          </div>

          {effectivePrefill && (
            <div className="bg-teal-900/30 border border-primary/40 rounded-lg p-3 mb-4 text-sm text-teal-300">
              Datos pre-llenados desde cita agendada #{effectivePrefill.appointmentId}
            </div>
          )}

          <form onSubmit={handleCreateVisit} className="space-y-4">
            <div className="bg-card border border-primary/20 rounded-lg p-4 space-y-4">
              <div>
                <label className="block text-sm font-semibold text-primary mb-2">Buscar cliente existente</label>
                <Input
                  value={clientSearch}
                  onChange={(e) => { setClientSearch(e.target.value); setPickedClientId(null); }}
                  placeholder="Escribe nombre o teléfono..."
                  className="bg-background border-primary/20 text-white placeholder:text-gray-500"
                />
                {pickedClientId !== null && (
                  <p className="text-xs text-green-400 mt-1">✓ Cliente existente seleccionado</p>
                )}
                {pickedClientId === null && clientSearch.trim().length >= 2 && (clientResults as any[] | undefined)?.length ? (
                  <div className="mt-2 border border-primary/30 rounded-lg overflow-hidden">
                    {(clientResults as any[]).map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          setPickedClientId(c.id);
                          setClientSearch(c.name);
                          fillFormField("clientName", c.name || "");
                          fillFormField("clientPhone", c.whatsappPhone || "");
                          fillFormField("clientAddress", c.address || "");
                          fillFormField("clientEmail", c.email || "");
                          fillFormField("identificationNumber", c.identificationNumber || "");
                        }}
                        className="w-full text-left px-3 py-2 bg-background hover:bg-primary/10 border-b border-primary/10 last:border-b-0"
                      >
                        <div className="text-sm text-white">{c.name}</div>
                        <div className="text-xs text-gray-400">{c.whatsappPhone}</div>
                      </button>
                    ))}
                  </div>
                ) : null}
                <p className="text-xs text-gray-500 mt-1">Si el cliente ya existe, selecciónalo para no duplicarlo.</p>
              </div>

              <div>
                <label className="block text-sm font-semibold text-primary mb-2">Nombre del cliente *</label>
                <Input name="clientName" required defaultValue={effectivePrefill?.name || ""} className="bg-background border-primary/20 text-white" />
              </div>

              <div>
                <label className="block text-sm font-semibold text-primary mb-2">Cédula / Identificación</label>
                <Input name="identificationNumber" placeholder="Ej: 1234567890" className="bg-background border-primary/20 text-white placeholder:text-gray-500" />
              </div>

              <div>
                <label className="block text-sm font-semibold text-primary mb-2">Correo electrónico</label>
                <Input name="clientEmail" type="email" placeholder="Ej: cliente@gmail.com" className="bg-background border-primary/20 text-white placeholder:text-gray-500" />
              </div>

              <div>
                <label className="block text-sm font-semibold text-primary mb-2">Teléfono WhatsApp *</label>
                <Input name="clientPhone" required defaultValue={effectivePrefill?.phone || ""} className="bg-background border-primary/20 text-white" />
              </div>

              <div>
                <label className="block text-sm font-semibold text-primary mb-2">Dirección *</label>
                <Input name="clientAddress" required defaultValue={effectivePrefill?.address || ""} className="bg-background border-primary/20 text-white" />
              </div>

              <div>
                <label className="block text-sm font-semibold text-primary mb-2">Ciudad</label>
                <Input name="visitCity" placeholder="Ej: Pereira, Dosquebradas..." className="bg-background border-primary/20 text-white placeholder:text-gray-500" />
              </div>

              <div>
                <label className="block text-sm font-semibold text-primary mb-2">Notas iniciales</label>
                <Textarea name="initialNotes" rows={3} placeholder="Observaciones previas a la visita..." className="bg-background border-primary/20 text-white placeholder:text-gray-500 resize-none" />
              </div>

              <div>
                <label className="block text-sm font-semibold text-primary mb-2">Tipo de trabajo * <span className="text-xs text-gray-400 font-normal">(selecciona uno o más)</span></label>
                <div className="grid grid-cols-2 gap-3">
                  {(Object.keys(WORK_TYPE_LABELS) as WorkType[]).map((type) => (
                    <label key={type} className="relative flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        name="workTypes"
                        value={type}
                        defaultChecked={effectivePrefill?.workType === type}
                        className="peer sr-only"
                      />
                      <div className="w-full border border-primary/20 rounded-lg p-3 cursor-pointer peer-checked:bg-primary/20 peer-checked:border-primary transition-colors flex items-center gap-2">
                        <div className="w-4 h-4 rounded border border-primary/40 peer-checked:bg-primary flex-shrink-0 flex items-center justify-center">
                        </div>
                        <p className="text-sm font-medium text-white">{WORK_TYPE_LABELS[type]}</p>
                      </div>
                    </label>
                  ))}
                </div>
              </div>
            </div>

            <Button type="submit" className="w-full h-12 bg-primary hover:bg-primary text-white font-semibold">
              <Plus className="h-5 w-5 mr-2" />
              Crear visita
            </Button>
          </form>
        </div>
      </div>
    );
  }

  // Vista: Detalle
  if (view === "detail" && visit) {
    return (
      <div className="min-h-screen bg-background pb-24">
        <div className="max-w-lg mx-auto p-4 space-y-6">
          {/* Header */}
          <div className="flex items-center gap-3 mb-6">
            <Button onClick={() => setView("list")} variant="outline" size="icon" className="border-primary/40 text-primary">
              <ArrowLeft className="h-4 w-4" />
            </Button>
            <div className="flex-1">
              <h1 className="text-xl font-bold text-white">{visit.clientName}</h1>
              <p className="text-sm text-primary">{WORK_TYPE_LABELS[visit.workType]}</p>
            </div>
            <div className={`px-2 py-1 rounded-full text-xs font-medium ${(STATUS_CONFIG[visit.status as VisitStatus] ?? STATUS_CONFIG.enviada).bg} ${(STATUS_CONFIG[visit.status as VisitStatus] ?? STATUS_CONFIG.enviada).color}`}>
              {(STATUS_CONFIG[visit.status as VisitStatus] ?? STATUS_CONFIG.enviada).label}
            </div>
          </div>

          {/* Barra de completitud */}
          {isEditable && (
            <div className="bg-card border border-primary/20 rounded-lg p-4">
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm font-semibold text-primary">Completitud del levantamiento</span>
                <span className="text-sm font-bold text-white">{completion}%</span>
              </div>
              <div className="w-full bg-background rounded-full h-2">
                <div className="bg-primary h-2 rounded-full transition-all" style={{ width: `${completion}%` }} />
              </div>
            </div>
          )}

          {/* Ubicación del domicilio: se captura con el botón estando DENTRO del domicilio */}
          <HomeLocationCard
            visitId={Number(visit.id)}
            geo={visit.geoLocation ?? null}
            capture={captureGeoLocation}
            onSaved={() => refetchDetail()}
          />

          {/* Datos del cliente */}
          {isEditable && (
            <div className="bg-card border border-primary/20 rounded-lg p-4 space-y-4">
              <h2 className="text-lg font-semibold text-white flex items-center gap-2">
                <User className="h-5 w-5 text-primary" />
                Datos del cliente
              </h2>
              <div className="grid grid-cols-1 gap-3">
                <div>
                  <label className="block text-xs text-primary/70 mb-1">Nombre completo *</label>
                  <Input
                    value={visit.clientName}
                    onChange={(e) => updateVisit.mutateAsync({ visitId: visit.id, clientName: e.target.value })}
                    placeholder="Nombre"
                    className="bg-background border-primary/20 text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-primary/70 mb-1">Cédula / Identificación</label>
                  <Input
                    value={(visit as any).clientIdentificationNumber || ""}
                    onChange={(e) => updateVisit.mutateAsync({ visitId: visit.id, clientIdentificationNumber: e.target.value } as any)}
                    placeholder="Ej: CC 1234567890"
                    className="bg-background border-primary/20 text-white placeholder:text-gray-500"
                  />
                </div>
                <div>
                  <label className="block text-xs text-primary/70 mb-1">Correo electrónico</label>
                  <Input
                    type="email"
                    value={(visit as any).clientEmail || ""}
                    onChange={(e) => updateVisit.mutateAsync({ visitId: visit.id, clientEmail: e.target.value } as any)}
                    placeholder="cliente@gmail.com"
                    className="bg-background border-primary/20 text-white placeholder:text-gray-500"
                  />
                </div>
                <div>
                  <label className="block text-xs text-primary/70 mb-1">Teléfono WhatsApp *</label>
                  <Input
                    value={visit.clientPhone || ""}
                    onChange={(e) => updateVisit.mutateAsync({ visitId: visit.id, clientPhone: e.target.value })}
                    placeholder="Ej: 3001234567"
                    className="bg-background border-primary/20 text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-primary/70 mb-1">Dirección</label>
                  <Input
                    value={visit.clientAddress || ""}
                    onChange={(e) => updateVisit.mutateAsync({ visitId: visit.id, clientAddress: e.target.value })}
                    placeholder="Dirección"
                    className="bg-background border-primary/20 text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-primary/70 mb-1">Ciudad</label>
                  <Input
                    value={visit.visitCity || ""}
                    onChange={(e) => updateVisit.mutateAsync({ visitId: visit.id, visitCity: e.target.value })}
                    placeholder="Ej: Pereira, Dosquebradas..."
                    className="bg-background border-primary/20 text-white placeholder:text-gray-500"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Medidas */}
          {isEditable && (
            <div className="bg-card border border-primary/20 rounded-lg p-4 space-y-4">
              <h2 className="text-lg font-semibold text-white flex items-center gap-2">
                <Ruler className="h-5 w-5 text-primary" />
                Tipos de trabajo y medidas
              </h2>

              {/* Checklist de tipos de trabajo */}
              {(Object.keys(WORK_TYPE_LABELS) as WorkType[]).map((wt) => {
                const isChecked = !!(localMeasurements as any)[`_tipo_${wt}`];
                return (
                  <div key={wt} className="border border-primary/15 rounded-lg overflow-hidden">
                    {/* Cabecera tipo de trabajo */}
                    <button
                      type="button"
                      onClick={() => {
                        const key = `_tipo_${wt}`;
                        setLocalMeasurements({ ...localMeasurements, [key]: isChecked ? undefined : true });
                      }}
                      className={`w-full flex items-center gap-3 p-3 text-left transition-colors ${isChecked ? "bg-primary/15" : "bg-background/60"}`}
                    >
                      <div className={`w-5 h-5 rounded border-2 flex items-center justify-center flex-shrink-0 ${isChecked ? "bg-primary border-primary" : "border-primary/40"}`}>
                        {isChecked && <CheckCircle2 className="h-3 w-3 text-white" />}
                      </div>
                      <span className="text-sm font-semibold text-white">{WORK_TYPE_LABELS[wt]}</span>
                    </button>

                    {/* Campos de medidas cuando está seleccionado */}
                    {isChecked && (
                      <div className="p-3 space-y-3 bg-card/50">
                        {wt === "cocina" ? (
                          /* ── Cocina: forma con gráfico + medidas de cada pared (inferiores y superiores aparte) ── */
                          <CocinaParedes
                            forma={(localMeasurements as any)._cocina_forma}
                            paredes={(localMeasurements as any)._cocina_paredes}
                            medidas={localMeasurements as any}
                            capturaRef={captura3DRef}
                            separacionCm={(localMeasurements as any)._cocina_separacion}
                            aberturas={(localMeasurements as any)._cocina_aberturas}
                            altoCm={(localMeasurements as any)._cocina_alto}
                            profundoCm={(localMeasurements as any)._cocina_profundo}
                            zocaloCm={(localMeasurements as any)._cocina_zocalo}
                            onChange={(cambios) => setLocalMeasurements((prev: any) => ({ ...prev, ...cambios }))}
                          />
                        ) : (
                          /* ── Otros tipos: una o varias unidades con medidas independientes ── */
                          <>
                            {getUnidades(wt).map((unit, uIdx) => (
                              <div key={uIdx} className="border border-primary/20 rounded-lg p-3 space-y-2">
                                <div className="flex items-center justify-between">
                                  <span className="text-xs font-semibold text-primary">
                                    {getUnidades(wt).length > 1 ? `${WORK_TYPE_LABELS[wt]} #${uIdx + 1}` : WORK_TYPE_LABELS[wt]}
                                  </span>
                                  {getUnidades(wt).length > 1 && (
                                    <button type="button" onClick={() => removeUnidad(wt, uIdx)} className="text-red-400 hover:text-red-300 text-xs px-2 py-0.5 rounded border border-red-500/30 hover:border-red-400/50 transition-colors">
                                      Eliminar
                                    </button>
                                  )}
                                </div>
                                {wt === "closet" ? (
                                  <ClosetLevantamientoForm unit={unit as any} onPatch={(cambios) => patchUnidad(wt, uIdx, cambios as any)} />
                                ) : (
                                <div className="grid grid-cols-3 gap-2">
                                  {[{ dim: "ancho", label: "Ancho" }, { dim: "alto", label: "Alto" }, { dim: "profundo", label: "Profundo" }].map(({ dim, label }) => (
                                    <div key={dim}>
                                      <label className="block text-xs font-semibold text-primary mb-1">{label} (m)</label>
                                      <InputM valorCm={(unit as any)[dim]} onCm={(cm) => updateUnidad(wt, uIdx, dim, cm === undefined ? "" : String(cm))} placeholder="0,00" className="bg-background border-primary/20 text-white h-9 text-sm" />
                                    </div>
                                  ))}
                                </div>
                                )}
                                <div>
                                  <label className="block text-xs font-semibold text-primary mb-1">
                                    {wt === "otro" ? "¿Qué tipo de mueble? *" : "Descripción (opcional)"}
                                  </label>
                                  <Input
                                    value={(unit as any).descripcion || ""}
                                    onChange={(e) => updateUnidad(wt, uIdx, "descripcion", e.target.value)}
                                    placeholder={wt === "otro" ? "Ej: cómoda, mueble de sala, zapatera..." : "Ej: habitación principal, sala..."}
                                    className="bg-background border-primary/20 text-white placeholder:text-gray-500 text-sm h-9"
                                  />
                                </div>
                              </div>
                            ))}
                            <button
                              type="button"
                              onClick={() => addUnidad(wt)}
                              className="w-full py-2 border border-dashed border-primary/40 rounded-lg text-xs text-primary hover:bg-primary/10 transition-colors flex items-center justify-center gap-1"
                            >
                              <span className="text-base leading-none">+</span> Agregar otra unidad ({WORK_TYPE_LABELS[wt]})
                            </button>
                          </>
                        )}
                        {wt === "cocina" && (
                          <div className="space-y-2 border-t border-primary/15 pt-3">
                            <p className="text-xs font-semibold text-primary">Electrodomésticos que llevará la cocina</p>
                            <div className="grid grid-cols-2 gap-2">
                              {COCINA_ELECTRO.map((item) => (
                                <label key={item.key} className="flex items-center gap-3 p-2 rounded hover:bg-background cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={!!localChecklist[item.key]}
                                    onChange={(e) => setLocalChecklist((prev) => ({ ...prev, [item.key]: e.target.checked }))}
                                    className="h-4 w-4 rounded border-primary/40 text-primary focus:ring-primary"
                                  />
                                  <span className="text-sm text-white">{item.label}</span>
                                </label>
                              ))}
                            </div>
                            {!!localChecklist["elec_otro"] && (
                              <input
                                type="text"
                                placeholder="¿Cuál?"
                                value={(localChecklist["elec_otroDescripcion"] as string) || ""}
                                onChange={(e) => setLocalChecklist((prev) => ({ ...prev, elec_otroDescripcion: e.target.value }))}
                                className="w-full px-3 py-1.5 rounded bg-background border border-primary/30 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-primary"
                              />
                            )}
                          </div>
                        )}
                        {wt === "closet" && (
                          <div className="space-y-2 border-t border-primary/15 pt-3">
                            <p className="text-xs font-semibold text-primary">Accesorios del closet</p>
                            <div className="grid grid-cols-2 gap-2">
                              {CLOSET_ACCESORIOS.map((item) => (
                                <label key={item.key} className="flex items-center gap-3 p-2 rounded hover:bg-background cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={!!localChecklist[item.key]}
                                    onChange={(e) => setLocalChecklist((prev) => ({ ...prev, [item.key]: e.target.checked }))}
                                    className="h-4 w-4 rounded border-primary/40 text-primary focus:ring-primary"
                                  />
                                  <span className="text-sm text-white">{item.label}</span>
                                </label>
                              ))}
                            </div>
                            {!!localChecklist["closet_otro"] && (
                              <input
                                type="text"
                                placeholder="¿Cuál?"
                                value={(localChecklist["closet_otroDescripcion"] as string) || ""}
                                onChange={(e) => setLocalChecklist((prev) => ({ ...prev, closet_otroDescripcion: e.target.value }))}
                                className="w-full px-3 py-1.5 rounded bg-background border border-primary/30 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-primary"
                              />
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
              <Textarea
                value={localNotes}
                onChange={(e) => setLocalNotes(e.target.value)}
                placeholder="Notas adicionales..."
                className="bg-background border-primary/20 text-white min-h-[100px]"
              />
              {autoEstado && (
                <p className={`text-xs text-center ${autoEstado === "local" ? "text-amber-300" : "text-emerald-300"}`}>
                  {autoEstado === "guardando" ? "Guardando…" : autoEstado === "guardado" ? "✓ Guardado automáticamente" : "Sin señal: lo anotado queda en la tablet y se guarda cuando vuelva la conexión"}
                </p>
              )}
              <Button onClick={handleSaveMeasurements} className="w-full bg-primary hover:bg-primary text-white">
                <Save className="h-4 w-4 mr-2" />
                Guardar medidas
              </Button>
            </div>
          )}

          {/* Checklist técnico */}
          {isEditable && (
            <div className="bg-card border border-primary/20 rounded-lg p-4 space-y-4">
              <h2 className="text-lg font-semibold text-white flex items-center gap-2">
                <CheckSquare className="h-5 w-5 text-primary" />
                Checklist técnico
              </h2>
              <div className="grid grid-cols-1 gap-2">
                {(TECHNICAL_CHECKLIST[visit.workType] ?? []).map((item) => (
                  <div key={item.key}>
                    <label className="flex items-center gap-3 p-2 rounded hover:bg-background cursor-pointer">
                      <input
                        type="checkbox"
                        checked={!!localChecklist[item.key]}
                        onChange={(e) => setLocalChecklist({ ...localChecklist, [item.key]: e.target.checked })}
                        className="h-4 w-4 rounded border-primary/40 text-primary focus:ring-primary"
                      />
                      <span className="text-sm text-white">{item.label}</span>
                    </label>
                    {item.key === "otro" && !!localChecklist["otro"] && (
                      <input
                        type="text"
                        placeholder="Describe qué es..."
                        value={(localChecklist["otroDescripcion"] as string) || ""}
                        onChange={(e) => setLocalChecklist({ ...localChecklist, otroDescripcion: e.target.value })}
                        className="mt-1 ml-9 w-[calc(100%-2.25rem)] px-3 py-1.5 rounded bg-background border border-primary/30 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-primary"
                      />
                    )}
                  </div>
                ))}
              </div>
              <div className="space-y-1 border-t border-primary/15 pt-3">
                <label className="block text-xs font-semibold text-primary">Nota especial (opcional)</label>
                <Textarea
                  value={(localChecklist["notaEspecial"] as string) || ""}
                  onChange={(e) => setLocalChecklist((prev) => ({ ...prev, notaEspecial: e.target.value }))}
                  placeholder="Algo especial para dejar registro: acceso difícil, pared inclinada, pedido particular del cliente..."
                  className="bg-background border-primary/20 text-white min-h-[80px]"
                />
              </div>
            </div>
          )}

          {/* Evaluación técnica */}
          {isEditable && (
            <div className="bg-card border border-primary/20 rounded-lg p-4 space-y-4">
              <h2 className="text-lg font-semibold text-white flex items-center gap-2">
                <FileCheck className="h-5 w-5 text-primary" />
                Evaluación técnica
              </h2>
              <div className="space-y-2">
                {(Object.keys(EVALUATION_CONFIG) as TechnicalEvaluation[]).map((evalType) => (
                  <label
                    key={evalType}
                    className={`flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-colors ${
                      localEvaluation === evalType ? EVALUATION_CONFIG[evalType].bg : "border-primary/20"
                    }`}
                  >
                    <input
                      type="radio"
                      name="evaluation"
                      value={evalType}
                      checked={localEvaluation === evalType}
                      onChange={(e) => setLocalEvaluation(e.target.value as TechnicalEvaluation)}
                      className="mt-1 h-4 w-4 text-primary focus:ring-primary"
                    />
                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        {EVALUATION_CONFIG[evalType].icon}
                        <span className={`font-semibold ${EVALUATION_CONFIG[evalType].color}`}>
                          {EVALUATION_CONFIG[evalType].label}
                        </span>
                      </div>
                      <p className="text-xs text-gray-400 mt-1">{EVALUATION_CONFIG[evalType].description}</p>
                    </div>
                  </label>
                ))}
              </div>
              <Textarea
                value={localCriticalObservations}
                onChange={(e) => setLocalCriticalObservations(e.target.value)}
                placeholder="Observaciones críticas (tuberías, columnas, redes eléctricas, etc.)..."
                className="bg-background border-primary/20 text-white min-h-[80px]"
              />
            </div>
          )}

          {/* Fotos */}
          <div className="bg-card border border-primary/20 rounded-lg p-4 space-y-4">
            <h2 className="text-lg font-semibold text-white flex items-center gap-2">
              <Camera className="h-5 w-5 text-primary" />
              Fotos del espacio
            </h2>
            {canAddMaterial && (
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-primary">Categoría de la foto</label>
                <select
                  value={selectedPhotoCategory}
                  onChange={(e) => setSelectedPhotoCategory(e.target.value as PhotoCategory)}
                  className="w-full bg-background border border-primary/20 rounded-lg px-3 py-2 text-white text-sm"
                >
                  {PHOTO_CATEGORIES.map((cat) => (
                    <option key={cat.value} value={cat.value}>{cat.label}</option>
                  ))}
                </select>
              </div>
            )}
            <div className="grid grid-cols-3 gap-2">
              {visit.photos?.map((photo) => (
                <div key={photo.id} className="relative aspect-square">
                  <img src={photo.url} alt={photo.fileName} className="w-full h-full object-cover rounded-lg cursor-pointer" onClick={() => window.open(photo.url, "_blank")} />
                  {isEditable && (
                    <button
                      onClick={() => handleDeletePhoto(photo.id)}
                      className="absolute top-1 right-1 bg-red-500 text-white p-1 rounded-full hover:bg-red-600"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  )}
                </div>
              ))}
            </div>
            {canAddMaterial && (
              <>
                <button
                  type="button"
                  onClick={() => photoInputRef.current?.click()}
                  className="w-full rounded-lg border-2 border-dashed border-primary/40 hover:border-primary transition-colors cursor-pointer bg-transparent"
                >
                  <div className="flex flex-col items-center justify-center py-8">
                    <Camera className="h-8 w-8 text-primary mb-2" />
                    <span className="text-sm text-primary font-medium">
                      {addPhoto.isPending ? "Subiendo..." : "Subir fotos"}
                    </span>
                  </div>
                </button>
                <input
                  ref={photoInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={handlePhotoUpload}
                  className="hidden"
                />
              </>
            )}
          </div>

          {/* PDFs */}
          <div className="bg-card border border-primary/20 rounded-lg p-4 space-y-4">
            <h2 className="text-lg font-semibold text-white flex items-center gap-2">
              <FileText className="h-5 w-5 text-primary" />
              Planos y documentos
            </h2>
            <div className="space-y-2">
              {(visitDetail?.pdfs ?? visit.pdfs)?.map((pdf) => (
                <div key={pdf.id} className="flex items-center justify-between bg-background rounded-lg p-3">
                  <div className="flex items-center gap-2">
                    <File className="h-4 w-4 text-primary" />
                    <span className="text-sm text-white truncate">{pdf.fileName}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <a href={`${pdf.url}${pdf.url.includes("?") ? "&" : "?"}v=${encodeURIComponent(pdf.id)}`} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline text-sm">
                      Ver PDF
                    </a>
                    {isEditable && (
                      <button
                        type="button"
                        onClick={() => handleDeletePdf(pdf.id)}
                        disabled={deletePdf.isPending}
                        className="text-red-400 hover:text-red-300 disabled:opacity-50 p-1"
                        title="Eliminar PDF"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
            {canAddMaterial && (
              <>
                <button
                  type="button"
                  onClick={() => pdfInputRef.current?.click()}
                  className="w-full rounded-lg border-2 border-dashed border-primary/40 hover:border-primary transition-colors cursor-pointer bg-transparent"
                >
                  <div className="flex flex-col items-center justify-center py-6">
                    <FileText className="h-8 w-8 text-primary mb-2" />
                    <span className="text-sm text-primary font-medium">
                      {compressPdf.isPending ? "Subiendo PDF..." : "Subir PDF (GoodNotes, planos, etc.)"}
                    </span>
                  </div>
                </button>
                <input
                  ref={pdfInputRef}
                  type="file"
                  accept=".pdf"
                  onChange={handlePdfUpload}
                  className="hidden"
                />
              </>
            )}
          </div>

          {/* Pizarra del medidor — fullscreen CSS, no nativo (evita gestos iOS) */}
          {canComplement && (
            <div className="bg-card border border-amber-500/30 rounded-lg p-4 space-y-3">
              <h2 className="text-lg font-semibold text-white">Información complementaria</h2>
              <p className="text-xs text-gray-400">
                Este levantamiento ya tiene cotización. Aquí puedes agregar notas, fotos y PDF para el diseñador; las medidas y datos cotizados no se modifican.
              </p>
              {(visit as any).notes && (
                <p className="text-sm text-gray-300 whitespace-pre-wrap bg-background rounded-lg p-3">{(visit as any).notes}</p>
              )}
              <Textarea
                value={complementNote}
                onChange={(e) => setComplementNote(e.target.value)}
                placeholder="Nueva nota para el diseñador..."
                className="bg-background border-primary/20 text-white min-h-[80px]"
              />
              <Button
                onClick={handleAddComplementNote}
                disabled={!complementNote.trim() || updateVisit.isPending}
                className="w-full bg-primary hover:bg-primary text-white"
              >
                Guardar nota
              </Button>
            </div>
          )}

          {canComplement && (
            <div className="bg-card border border-amber-500/30 rounded-lg p-4 space-y-3">
              <h2 className="text-lg font-semibold text-white">Checklist complementario</h2>
              <p className="text-xs text-gray-400">
                Marca o agrega datos para ayudar al diseñador. Lo que ya estaba en el levantamiento no se modifica.
              </p>
              {((visit as any).workType === "cocina" || !!(localMeasurements as any)._tipo_cocina) && (
                <div className="space-y-2 border-t border-primary/15 pt-3">
                  <p className="text-sm font-semibold text-primary">Electrodomésticos que llevará la cocina</p>
                  <div className="grid grid-cols-2 gap-2">
                    {COCINA_ELECTRO.map((item) => (
                      <label key={item.key} className="flex items-center gap-3 p-2 rounded hover:bg-background cursor-pointer">
                        <input
                          type="checkbox"
                          checked={!!localChecklist[item.key]}
                          onChange={(e) => setLocalChecklist((prev) => ({ ...prev, [item.key]: e.target.checked }))}
                          className="h-4 w-4 rounded border-primary/40 text-primary focus:ring-primary"
                        />
                        <span className="text-sm text-white">{item.label}</span>
                      </label>
                    ))}
                  </div>
                  {!!localChecklist["elec_otro"] && (
                    <input
                      type="text"
                      placeholder="¿Cuál?"
                      value={(localChecklist["elec_otroDescripcion"] as string) || ""}
                      onChange={(e) => setLocalChecklist((prev) => ({ ...prev, elec_otroDescripcion: e.target.value }))}
                      className="w-full px-3 py-1.5 rounded bg-background border border-primary/30 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-primary"
                    />
                  )}
                </div>
              )}
              {((visit as any).workType === "closet" || !!(localMeasurements as any)._tipo_closet) && (
                <div className="space-y-2 border-t border-primary/15 pt-3">
                  <p className="text-sm font-semibold text-primary">Accesorios del closet</p>
                  <div className="grid grid-cols-2 gap-2">
                    {CLOSET_ACCESORIOS.map((item) => (
                      <label key={item.key} className="flex items-center gap-3 p-2 rounded hover:bg-background cursor-pointer">
                        <input
                          type="checkbox"
                          checked={!!localChecklist[item.key]}
                          onChange={(e) => setLocalChecklist((prev) => ({ ...prev, [item.key]: e.target.checked }))}
                          className="h-4 w-4 rounded border-primary/40 text-primary focus:ring-primary"
                        />
                        <span className="text-sm text-white">{item.label}</span>
                      </label>
                    ))}
                  </div>
                  {!!localChecklist["closet_otro"] && (
                    <input
                      type="text"
                      placeholder="¿Cuál?"
                      value={(localChecklist["closet_otroDescripcion"] as string) || ""}
                      onChange={(e) => setLocalChecklist((prev) => ({ ...prev, closet_otroDescripcion: e.target.value }))}
                      className="w-full px-3 py-1.5 rounded bg-background border border-primary/30 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-primary"
                    />
                  )}
                </div>
              )}
              <div className="space-y-1 border-t border-primary/15 pt-3">
                <label className="block text-xs font-semibold text-primary">Nota especial</label>
                <Textarea
                  value={(localChecklist["notaEspecial"] as string) || ""}
                  onChange={(e) => setLocalChecklist((prev) => ({ ...prev, notaEspecial: e.target.value }))}
                  placeholder="Algo especial para dejar registro..."
                  className="bg-background border-primary/20 text-white min-h-[80px]"
                />
              </div>
              <Button
                onClick={handleSaveComplementChecklist}
                disabled={updateVisit.isPending}
                className="w-full bg-primary hover:bg-primary text-white"
              >
                Guardar checklist
              </Button>
            </div>
          )}

          {canUsePizarra && (
            <div className={pizarraFullscreen
              ? "fixed inset-0 z-50 flex flex-col bg-white"
              : "bg-card border border-primary/20 rounded-lg overflow-hidden"
            }>
              <div className={pizarraFullscreen
                ? "flex items-center justify-between px-4 py-2 bg-card border-b border-primary/20 shrink-0"
                : "flex items-center justify-between px-4 py-3 border-b border-primary/20"
              }>
                <h2 className="text-lg font-semibold text-white flex items-center gap-2">
                  <PenLine className="h-5 w-5 text-primary" />
                  Pizarra del medidor
                </h2>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPizarraFullscreen(f => !f)}
                    className="text-sm font-medium px-3 py-1.5 rounded-lg border border-primary/40 text-primary hover:bg-primary/10 flex items-center gap-1.5"
                    title={pizarraFullscreen ? "Salir de pantalla completa" : "Abrir en pantalla completa"}
                  >
                    {pizarraFullscreen ? (
                      <><X className="h-4 w-4" /> Cerrar</>
                    ) : (
                      <><Maximize2 className="h-4 w-4" /> Pantalla completa</>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={handleExportPizarra}
                    disabled={pizarraUploading || pizarraHasContent === false}
                    title={pizarraHasContent === false ? "La pizarra está vacía" : undefined}
                    className="text-sm font-medium px-3 py-1.5 rounded-lg bg-primary hover:bg-primary disabled:opacity-50 text-white flex items-center gap-1.5"
                  >
                    <FileText className="h-4 w-4" />
                    {pizarraUploading ? "Exportando..." : "Guardar como PDF"}
                  </button>
                </div>
              </div>
              <Pizarra
                ref={pizarraRef}
                levantamientoId={String(selectedVisit?.id ?? visitDetail?.id ?? "new")}
                job={visitDetail?.clientName ?? selectedVisit?.clientName ?? ""}
                who={user?.name ?? ""}
                date={pizarraDate.current}
                height={pizarraFullscreen ? "calc(100dvh - 53px)" : "580px"}
                onStatus={onPizarraStatus}
                onReady={() => setPizarraListo(true)}
              />
            </div>
          )}

          {/* Firma digital */}
          {isEditable && (
            <div className="bg-card border border-primary/20 rounded-lg p-4 space-y-4">
              <h2 className="text-lg font-semibold text-white flex items-center gap-2">
                <Signature className="h-5 w-5 text-primary" />
                Firma del cliente
              </h2>
              {visit.clientSignature ? (
                <div className="space-y-3">
                  <img src={visit.clientSignature} alt="Firma del cliente" className="w-full border border-primary/20 rounded-lg bg-white" />
                  <p className="text-xs text-gray-400 text-center">El cliente confirmó la visita y las medidas tomadas</p>
                  <Button onClick={() => setShowSignature(true)} variant="outline" className="w-full border-primary/40 text-primary">
                    <Signature className="h-4 w-4 mr-2" />
                    Volver a firmar
                  </Button>
                </div>
              ) : (
                <Button onClick={() => setShowSignature(true)} className="w-full bg-primary hover:bg-primary text-white">
                  <Signature className="h-4 w-4 mr-2" />
                  Capturar firma del cliente
                </Button>
              )}
            </div>
          )}

          {/* Modal de firma */}
          {showSignature && (
            <div className="fixed inset-0 bg-black/80 flex items-center justify-center p-4 z-50">
              <div className="bg-card border border-primary/40 rounded-xl p-6 w-full max-w-md">
                <h3 className="text-lg font-bold text-white mb-4">Firma del cliente</h3>
                <p className="text-sm text-gray-400 mb-4">El técnico realizó la visita y tomó las medidas.</p>
                <SignaturePad onSave={handleSaveSignature} onCancel={() => setShowSignature(false)} />
              </div>
            </div>
          )}

          {/* Resumen antes de enviar */}
          {isEditable && showSummary && (
            <div className="fixed inset-0 bg-black/80 flex items-center justify-center p-4 z-50">
              <div className="bg-card border border-primary/40 rounded-xl p-6 w-full max-w-md space-y-4">
                <h3 className="text-lg font-bold text-white mb-4">Resumen del levantamiento</h3>
                <div className="space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span className="text-gray-400">Cliente:</span>
                    <span className="text-white font-medium">{visit.clientName}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-400">Tipo de trabajo:</span>
                    <span className="text-white font-medium">{WORK_TYPE_LABELS[visit.workType]}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-400">Fotos:</span>
                    <span className="text-white font-medium">{visit.photos?.length || 0}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-400">PDFs:</span>
                    <span className="text-white font-medium">{visit.pdfs?.length || 0}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-400">Medidas:</span>
                    <span className="text-white font-medium">{Object.keys(localMeasurements).length} campos</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-400">Evaluación:</span>
                    <span className={`font-medium ${localEvaluation ? EVALUATION_CONFIG[localEvaluation].color : "text-gray-400"}`}>
                      {localEvaluation ? EVALUATION_CONFIG[localEvaluation].label : "No definida"}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-400">Firma:</span>
                    <span className="text-white font-medium">{visit.clientSignature ? "✓ Capturada" : "✗ Pendiente"}</span>
                  </div>
                </div>
                <div className="flex gap-2 pt-4">
                  <Button onClick={() => setShowSummary(false)} variant="outline" className="flex-1 border-primary/40 text-primary">
                    Volver
                  </Button>
                  <Button onClick={handleSubmitVisit} className="flex-1 bg-primary hover:bg-primary text-white">
                    <Send className="h-4 w-4 mr-2" />
                    Finalizar levantamiento
                  </Button>
                </div>
              </div>
            </div>
          )}

          {/* Banner de estado */}
          {visit.status === "enviada" && (
            <div className="bg-blue-500/20 border border-blue-500/40 rounded-lg p-4 flex items-center gap-3">
              <AlertCircle className="h-5 w-5 text-blue-400" />
              <div>
                <p className="text-sm font-semibold text-blue-400">Levantamiento enviado</p>
                <p className="text-xs text-blue-300">El equipo de diseño está revisando la información</p>
              </div>
            </div>
          )}

          {visit.status === "cot_hecha" || visit.status === "cot_enviada" || visit.status === "convertida" && (
            <div className="bg-green-500/20 border border-green-500/40 rounded-lg p-4 flex items-center gap-3">
              <CheckCircle2 className="h-5 w-5 text-green-400" />
              <div>
                <p className="text-sm font-semibold text-green-400">Proyecto aprobado</p>
                <p className="text-xs text-green-300">El levantamiento fue convertido en proyecto</p>
              </div>
            </div>
          )}

          {/* Botón de acción según estado */}
          {isEditable && (
            <div className="fixed bottom-0 left-0 right-0 p-4 bg-background/95 backdrop-blur border-t border-primary/20">
              <div className="max-w-lg mx-auto flex gap-3">
                {visit.status === "borrador" ? (
                  <Button onClick={() => setShowSummary(true)} className="flex-1 h-14 bg-primary hover:bg-primary text-white font-semibold text-lg">
                    <Send className="h-5 w-5 mr-2" />
                    Finalizar levantamiento técnico
                  </Button>
                ) : (
                  <Button
                    onClick={handleSaveMeasurements}
                    disabled={updateVisit.isPending}
                    className="flex-1 h-14 bg-primary hover:bg-primary text-white font-semibold text-lg"
                  >
                    <CheckCircle2 className="h-5 w-5 mr-2" />
                    {updateVisit.isPending ? "Guardando..." : "Guardar cambios"}
                  </Button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  return null;
}