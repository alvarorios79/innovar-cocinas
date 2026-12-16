import { Toaster, toast } from "sonner";
import React from "react";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/NotFound";
import { Route, Switch, useLocation } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";
import { useAuth } from "./_core/hooks/useAuth";

import { MobileBottomNavigation } from "./components/navigation/MobileBottomNavigation";
import { OfflineIndicator } from "./components/OfflineIndicator";
const Home = cargarPagina(() => import("./pages/Home"));
const CitaPublica = cargarPagina(() => import("@/pages/CitaPublica"));
const Muestra = cargarPagina(() => import("@/pages/Muestra"));
const Admin = cargarPagina(() => import("./pages/Admin"));
const Projects = cargarPagina(() => import("./pages/Projects"));
import DashboardLayout from "./components/DashboardLayout";
const Tasks = cargarPagina(() => import("./pages/Tasks"));
const InstallationCalendar = cargarPagina(() => import("./pages/InstallationCalendar"));
const Quotations = cargarPagina(() => import("./pages/Quotations"));
const Login = cargarPagina(() => import("./pages/Login"));
const ForgotPassword = cargarPagina(() => import("./pages/ForgotPassword"));
const ResetPassword = cargarPagina(() => import("./pages/ResetPassword"));
const ProjectDetail = cargarPagina(() => import("./pages/ProjectDetail"));
const Comercial = cargarPagina(() => import("./pages/Comercial"));
const PublicGallery = cargarPagina(() => import("./pages/PublicGallery"));
const PublicQuotation = cargarPagina(() => import("./pages/PublicQuotation"));
const PricingConfig = cargarPagina(() => import("./pages/PricingConfig"));
const Accounting = cargarPagina(() => import("./pages/Accounting"));
const AppointmentsCalendar = cargarPagina(() => import("./pages/AppointmentsCalendar"));
const CEODashboard = cargarPagina(() => import("./pages/CEODashboard").then((m) => ({ default: m.CEODashboard })));
import { Redirect } from "wouter";
// ── Nuevos módulos (Fase 1 — placeholders) ───────────────────────────────────
const Clients = cargarPagina(() => import("./pages/Clients"));
const Design = cargarPagina(() => import("./pages/Design"));
const Production = cargarPagina(() => import("./pages/Production"));
const Postventa = cargarPagina(() => import("./pages/Postventa"));
const Portafolio = cargarPagina(() => import("./pages/Portafolio"));
const PortafolioProyecto = cargarPagina(() => import("./pages/PortafolioProyecto"));
const Redes = cargarPagina(() => import("./pages/Redes"));
const Contador = cargarPagina(() => import("./pages/Contador"));
const Medidor = cargarPagina(() => import("./pages/Medidor"));
const PideTuVisita = cargarPagina(() => import("./pages/PideTuVisita"));
import { ConfirmHost } from "@/lib/confirm";
const Interesados = cargarPagina(() => import("./pages/Interesados"));
const ConocimientoElena = cargarPagina(() => import("./pages/ConocimientoElena"));
const Texturas = cargarPagina(() => import("./pages/Texturas"));
const VisitasTecnicas = cargarPagina(() => import("./pages/VisitasTecnicas"));


// Cada pantalla se descarga SOLO cuando se entra a ella (antes todo el CRM, ~3–5 MB, se bajaba de una vez: lento en celular y para el cliente que abre su enlace).
// Si una pestaña vieja pide un archivo que ya no existe (después de un deploy), se recarga una sola vez para tomar la versión nueva.
function cargarPagina<T extends React.ComponentType<any>>(importar: () => Promise<{ default: T }>) {
  return React.lazy(() => importar().catch((err) => {
    try {
      const ultimo = Number(sessionStorage.getItem("recarga-por-version") || 0);
      if (Date.now() - ultimo > 15000) { sessionStorage.setItem("recarga-por-version", String(Date.now())); window.location.reload(); return new Promise<{ default: T }>(() => {}); }
    } catch { /* sin sessionStorage */ }
    throw err;
  }));
}

const Cargando = () => (
  <div className="min-h-[40vh] flex items-center justify-center text-sm text-muted-foreground">Cargando…</div>
);

function LayoutWrapper({ children }: { children: React.ReactNode }) {
  const [location] = useLocation();
  const { user, loading } = useAuth();

  // Rutas siempre públicas (nunca usan DashboardLayout)
  const alwaysPublicRoutes = ["/login", "/forgot-password", "/reset-password", "/gallery", "/cotizacion", "/agendar", "/visita", "/cita", "/muestra"];
  const isAlwaysPublic = alwaysPublicRoutes.some(
    route => location === route || location.startsWith("/gallery") || location.startsWith("/cotizacion") || location.startsWith("/agendar") || location.startsWith("/visita") || location.startsWith("/cita") || location.startsWith("/muestra")
  );
  if (isAlwaysPublic) return <>{children}</>;

  // "/" sin sesión → redirigir a /login
  if (location === "/" && !user && !loading) return <Redirect to="/login" />;

  // Todo lo demás (incluye "/" para usuarios autenticados) usa DashboardLayout
  return <DashboardLayout>{children}</DashboardLayout>;
}

function Router() {
  return (
    <LayoutWrapper>
      <React.Suspense fallback={<Cargando />}>
      <Switch>
        <Route path={"/"} component={Home} />
        <Route path={"/admin"}><Admin /></Route>
        <Route path={"/comercial"}><Comercial /></Route>
        <Route path={"/projects"}><Projects /></Route>
        <Route path={"/projects/:id"}><ProjectDetail /></Route>
        <Route path={"/tasks"}><Tasks /></Route>
        <Route path={"/calendar"}><InstallationCalendar /></Route>
        <Route path={"/appointments-calendar"}><AppointmentsCalendar /></Route>
        <Route path={"/quotations"}><Quotations /></Route>
        <Route path={"/login"} component={Login} />
        <Route path={"/forgot-password"} component={ForgotPassword} />
        <Route path={"/reset-password"} component={ResetPassword} />
        <Route path={"/gallery"}><PublicGallery /></Route>
        <Route path={"/visita"} component={PideTuVisita} />
        <Route path={"/agendar"} component={PideTuVisita} />
        <Route path={"/interesados"}><Interesados /></Route>
        <Route path={"/conocimiento-elena"}><ConocimientoElena /></Route>
        <Route path={"/texturas"}><Texturas /></Route>
        <Route path={"/cita"}><CitaPublica /></Route>
        <Route path={"/muestra"}><Muestra /></Route>
        <Route path={"/cotizacion"}><PublicQuotation /></Route>
        <Route path={"/pricing-config"}><PricingConfig /></Route>
        <Route path={"/herrajes"}><Redirect to="/pricing-config" /></Route>
        <Route path={"/accounting"}><Accounting /></Route>
        <Route path={"/ceo-dashboard"}><CEODashboard /></Route>
        <Route path={"/profitability-dashboard"}><Redirect to="/ceo-dashboard" /></Route>
        {/* Nuevos módulos */}
        <Route path={"/clients"}><Clients /></Route>
        <Route path={"/design"}><Design /></Route>
        <Route path={"/production"}><Production /></Route>
        <Route path={"/postventa"}><Postventa /></Route>
        <Route path={"/portafolio"}><Portafolio /></Route>
        <Route path={"/portafolio/:id"}><PortafolioProyecto /></Route>
        <Route path={"/redes"}><Redes /></Route>
        <Route path={"/galerias"}><Redirect to="/portafolio" /></Route>
        <Route path={"/contador"}><Contador /></Route>
        <Route path={"/medidor"}><Medidor /></Route>
        <Route path={"/levantamientos"}><VisitasTecnicas /></Route>
        <Route path={"/404"} component={NotFound} />
        <Route component={NotFound} />
      </Switch>
      </React.Suspense>
    </LayoutWrapper>
  );
}

function App() {
  // Aviso de versión nueva: una pestaña o tablet que quedó abierta sigue corriendo el código VIEJO hasta que se recarga
  // (por eso a veces «no se veían los cambios» después de un deploy). Cada 2 min y al volver a la app se compara con el servidor.
  React.useEffect(() => {
    const hashDe = (t: string) => t.match(/assets\/index-([A-Za-z0-9_-]+)\.js/)?.[1];
    const actual = hashDe(Array.from(document.scripts).map((x) => x.src).find((x) => /\/assets\/index-/.test(x)) || "");
    if (!actual) return;   // en desarrollo no hay archivo con huella
    let avisado = false;
    const revisar = async () => {
      if (avisado) return;
      try {
        const html = await fetch("/", { cache: "no-store" }).then((r) => r.text());
        const nuevo = hashDe(html);
        if (nuevo && nuevo !== actual) {
          avisado = true;
          toast("Hay una versión nueva del CRM", { description: "Actualiza para ver los últimos cambios. Lo que anotaste ya está guardado.", duration: Infinity, action: { label: "Actualizar", onClick: () => window.location.reload() } });
        }
      } catch { /* sin señal: se vuelve a intentar */ }
    };
    const id = window.setInterval(revisar, 60000);
    const alVolver = () => { if (document.visibilityState === "visible") void revisar(); };
    // En el celular y la tablet la app «dormida» no siempre avisa con visibilitychange: también se revisa al enfocar, al restaurar la página y al volver la señal
    document.addEventListener("visibilitychange", alVolver);
    window.addEventListener("focus", alVolver);
    window.addEventListener("pageshow", alVolver);
    window.addEventListener("online", alVolver);
    void revisar();
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", alVolver);
      window.removeEventListener("focus", alVolver);
      window.removeEventListener("pageshow", alVolver);
      window.removeEventListener("online", alVolver);
    };
  }, []);

  React.useEffect(() => {
    if ('serviceWorker' in navigator) {
      // Desregistrar el service-worker.js antiguo: interceptaba fetch con caché agresivo
      // y competía con sw.js por el scope /, causando que cookies de sesión no se
      // enviaran correctamente en iOS Safari (ITP). El sw.js moderno (registrado
      // en index.html) maneja push notifications de forma segura sin cachear APIs.
      navigator.serviceWorker.getRegistrations().then((registrations) => {
        for (const registration of registrations) {
          const scriptUrl =
            registration.active?.scriptURL ||
            registration.installing?.scriptURL ||
            registration.waiting?.scriptURL ||
            '';
          if (scriptUrl.includes('service-worker.js')) {
            registration.unregister();
          }
        }
      });
    }
  }, []);

  return (
    <ErrorBoundary>
      <ThemeProvider defaultTheme="light">
        <TooltipProvider>
          <Toaster />
          <ConfirmHost />
          <Router />
          <MobileBottomNavigation />
          <OfflineIndicator />
        </TooltipProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
