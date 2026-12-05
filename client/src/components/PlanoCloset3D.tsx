import { forwardRef, useEffect, useImperativeHandle, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { crearModuloCloset3D, crearPuertasBatientes, crearPuertasCorredizas, type FrenteCloset3D } from "./closet3d";
import { geometriaParedes, SEPARACION_PARALELA_POR_DEFECTO } from "@shared/cocinaParedes";
import { CATALOGO_CLOSET_POR_CLAVE, distribucionPared, indiceEnPared, moverModuloA, resumenPared, type AberturaClosetM, type PlanCloset } from "@shared/closetModulePlan";

// Plano del closet / vestier en 3D. Es la MISMA vista para el closet que viene del levantamiento del medidor y para el que se arma directamente en la cotización:
// solo lee el plano de módulos (closetConfig.modulePlan), el tipo de puertas y las ventanas/obstáculos; nada más.
//  · La cámara se mueve libre (girar, acercar, desplazar). Tocar un módulo lo selecciona; arrastrarlo lo cambia de lugar (o de pared); los módulos siempre quedan pegados.
//  · Tocar una pared la elige para agregarle módulos. «Puertas» deja ver el closet cerrado o abierto por dentro.
// Liviano para la tablet: cajas simples, sin sombras, y dibuja SOLO cuando algo cambia.

export type SelCloset = { p: number; id: string } | { e: number } | null;
export interface PlanoCloset3DRef {
  capturar(vista?: "iso" | "arriba" | "frente", conPuertas?: boolean): string | null;
  abrirPantalla(): void;
}
interface Props {
  plan: PlanCloset;
  aberturas?: AberturaClosetM[];
  doorType?: FrenteCloset3D;
  espejo?: boolean;
  sel?: SelCloset;
  onSelect?: (s: SelCloset) => void;
  /** Cambia el plano (copia, acomoda y guarda); sin esta función el 3D es solo para mirar */
  onEdit?: (fn: (p: PlanCloset) => PlanCloset) => void;
  activa?: number;
  onPickPared?: (i: number) => void;
  panel?: ReactNode;
  onFalla?: () => void;
  altura?: number | string;
}

const GROSOR = 0.08;
const COLOR = { pared: 0x8d9aa0, piso: 0x1f2a2e, libre: 0xffc107 };
const fm = (m: number) => (Math.round(m * 100) / 100).toFixed(2).replace(".", ",");
type Wall = { t: number; x1: number; z1: number; ux: number; uz: number; nx: number; nz: number; sg: number; largo: number };

const PlanoCloset3D = forwardRef<PlanoCloset3DRef, Props>(function PlanoCloset3D(props, ref) {
  const host = useRef<HTMLDivElement>(null);
  const [pantalla, setPantalla] = useState(false);
  const [verCotas, setVerCotas] = useState(true);
  const [verPuertas, setVerPuertas] = useState(false);
  const alternarPantalla = () => setPantalla((x) => !x);
  useEffect(() => {
    if (!pantalla) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setPantalla(false); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [pantalla]);
  const panelRef = useRef<HTMLDivElement>(null);
  // La ventana de la cotización bloquea el scroll de lo que queda fuera de ella: el panel atiende su propia rueda y su propio toque
  useEffect(() => {
    const el = panelRef.current;
    if (!pantalla || !el) return;
    const parar = (e: Event) => e.stopPropagation();
    el.addEventListener("wheel", parar, { passive: true });
    el.addEventListener("touchmove", parar, { passive: true });
    return () => { el.removeEventListener("wheel", parar); el.removeEventListener("touchmove", parar); };
  });
  const ultimo = useRef(props); ultimo.current = props;
  const cotasRef = useRef(true); cotasRef.current = verCotas;
  const puertasRef = useRef(false); puertasRef.current = verPuertas;
  const api = useRef<{ rebuild: () => void; vista: (v: "iso" | "arriba" | "frente") => void; desplazar: (dx: number, dy: number) => void; acercar: (f: number) => void; capturar: (v?: "iso" | "arriba" | "frente", p?: boolean) => string | null } | null>(null);
  useImperativeHandle(ref, () => ({ capturar: (v, p) => api.current?.capturar(v, p) ?? null, abrirPantalla: () => setPantalla(true) }), []);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power", preserveDrawingBuffer: true }); }
    catch { ultimo.current.onFalla?.(); return; }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    el.appendChild(renderer.domElement);
    const cv = renderer.domElement; cv.style.touchAction = "none"; cv.style.display = "block";

    const scene = new THREE.Scene();
    scene.add(new THREE.AmbientLight(0xffffff, 1.5));
    const sol = new THREE.DirectionalLight(0xffffff, 1.6); sol.position.set(4, 8, 6); scene.add(sol);
    const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
    const controls = new OrbitControls(camera, cv);
    controls.enableDamping = false; controls.maxPolarAngle = Math.PI / 2 - 0.02; controls.minDistance = 0.5; controls.maxDistance = 25;
    let raf = 0;
    const dibujar = () => { if (raf) return; raf = requestAnimationFrame(() => { raf = 0; renderer.render(scene, camera); }); };
    controls.addEventListener("change", dibujar);

    const contenido = new THREE.Group(); scene.add(contenido);
    const pickables: THREE.Object3D[] = [];
    let paredes: Wall[] = [];
    let encuadre = { cx: 0, cz: 0, radio: 3, alto: 2.4 };
    let ocultarSel = false, claro = false;
    let puertasCaptura: boolean | null = null;   // al tomar fotos se decide si se ven las puertas
    let movidoUsuario = false, movido = false;

    const limpiar = () => {
      contenido.traverse((o: any) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m: any) => { if (m.map) { m.map.dispose(); m.dispose(); } });
      });
      contenido.clear(); pickables.length = 0;
    };
    const texto = (txt: string, colorIn = "#ffffff", altoM = 0.1) => {
      const color = claro ? "#1b2b34" : colorIn;
      const c = document.createElement("canvas"); const g = c.getContext("2d")!;
      g.font = "bold 28px sans-serif";
      const w = Math.ceil(g.measureText(txt).width) + 16, h = 38; c.width = w; c.height = h;
      const g2 = c.getContext("2d")!;
      g2.fillStyle = claro ? "rgba(255,255,255,0.9)" : "rgba(15,26,29,0.72)"; g2.fillRect(0, 0, w, h);
      g2.font = "bold 28px sans-serif"; g2.fillStyle = color; g2.textAlign = "center"; g2.textBaseline = "middle"; g2.fillText(txt, w / 2, h / 2 + 1);
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false, transparent: true }));
      const k = claro ? 1.5 : 1; sp.scale.set(altoM * k * (w / h), altoM * k, 1); sp.renderOrder = 6;
      return sp;
    };

    // ── Paredes: del largo de cada pared del plano y la forma del closet ──
    const geometria = (): Wall[] => {
      const { plan } = ultimo.current;
      const lista = plan.paredes.map((p) => ({ ancho: Math.round((p.largo || 0) * 100) }));
      const geo = geometriaParedes(plan.forma, lista, SEPARACION_PARALELA_POR_DEFECTO);
      const xs = geo.flatMap((g) => [g.x1, g.x2]), zs = geo.flatMap((g) => [g.z1, g.z2]);
      const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2;
      return geo.map((g, i) => {
        const dx = g.x2 - g.x1, dz = g.z2 - g.z1, largo = Math.hypot(dx, dz) || 0.0001;
        const ux = dx / largo, uz = dz / largo, nx = -uz, nz = ux;
        const mx = g.x1 + dx / 2, mz = g.z1 + dz / 2;
        // los módulos van del lado de ADENTRO (hacia el centro de la forma); en una sola pared, hacia +z
        const sg = geo.length === 1 ? 1 : ((cx - mx) * nx + (cz - mz) * nz) >= 0 ? 1 : -1;
        return { t: i, x1: g.x1, z1: g.z1, ux, uz, nx, nz, sg, largo };
      });
    };
    const aMundo = (w: Wall, s: number, y: number, d: number): [number, number, number] => [w.x1 + w.ux * s + w.nx * w.sg * d, y, w.z1 + w.uz * s + w.nz * w.sg * d];

    const construir = () => {
      limpiar();
      const { plan, aberturas, doorType, espejo } = ultimo.current;
      const sel = ocultarSel ? null : ultimo.current.sel;
      paredes = geometria();
      if (!paredes.length) { dibujar(); return; }
      const alto = plan.alto, fondo = plan.fondo;
      const frente: FrenteCloset3D = doorType || "abierto";
      const conPuertas = frente !== "abierto" && (puertasCaptura ?? puertasRef.current);
      const opac = puertasCaptura ? 0.96 : 0.45;

      const xs = paredes.flatMap((w) => [w.x1, w.x1 + w.ux * w.largo]), zs = paredes.flatMap((w) => [w.z1, w.z1 + w.uz * w.largo]);
      const minX = Math.min(...xs) - 2.2, maxX = Math.max(...xs) + 2.2, minZ = Math.min(...zs) - 2.2, maxZ = Math.max(...zs) + 2.2;
      const piso = new THREE.Mesh(new THREE.PlaneGeometry(maxX - minX, maxZ - minZ), new THREE.MeshLambertMaterial({ color: claro ? 0xdde5e8 : COLOR.piso }));
      piso.rotation.x = -Math.PI / 2; piso.position.set((minX + maxX) / 2, -0.01, (minZ + maxZ) / 2); contenido.add(piso);
      const grid = new THREE.GridHelper(Math.max(maxX - minX, maxZ - minZ), Math.round(Math.max(maxX - minX, maxZ - minZ)), claro ? 0xb7c4ca : 0x35484f, claro ? 0xc9d4d9 : 0x2a3a40);
      grid.position.set((minX + maxX) / 2, 0.001, (minZ + maxZ) / 2); contenido.add(grid);

      paredes.forEach((W) => {
        const pared = plan.paredes[W.t];
        const sg = W.sg;
        const grp = new THREE.Group();
        grp.position.set(W.x1, 0, W.z1); grp.rotation.y = -Math.atan2(W.uz, W.ux);
        const activa = ultimo.current.activa === W.t && !claro;
        const muro = new THREE.Mesh(new THREE.BoxGeometry(W.largo, alto, GROSOR), new THREE.MeshLambertMaterial({ color: activa ? 0x00bcd4 : COLOR.pared, transparent: true, opacity: claro ? 0.4 : activa ? 0.34 : 0.22 }));
        muro.position.set(W.largo / 2, alto / 2, 0); muro.userData = { pick: true, kind: "pared", t: W.t }; grp.add(muro); pickables.push(muro);
        const base = new THREE.Mesh(new THREE.BoxGeometry(W.largo, 0.02, GROSOR + 0.02), new THREE.MeshLambertMaterial({ color: 0x00bcd4 })); base.position.set(W.largo / 2, 0.01, 0); grp.add(base);
        const et = texto(`${pared.nombre} · ${fm(W.largo)} m`, "#80f0ff", 0.12); et.position.set(W.largo / 2, alto + 0.18, 0); grp.add(et);

        const dist = distribucionPared(plan, W.t);
        const z0 = GROSOR / 2;
        dist.items.forEach((it) => {
          const cat = CATALOGO_CLOSET_POR_CLAVE[it.key]; if (!cat) return;
          if (it.tipo === "esquinero") {
            const k = it.esquina!;
            const selected = !!sel && "e" in sel && sel.e === k;
            const dat = { pick: true, kind: "esq", k };
            // brazo «a» (al final de la pared): el esquinero completo, de lado × fondo; brazo «b» (al inicio de la otra pared): solo lo que sobra del fondo
            const x0 = it.brazo === "b" ? Math.min(fondo, it.ancho) : it.x0;
            const w = it.brazo === "b" ? Math.max(0, it.ancho - fondo) : it.ancho;
            if (w < 0.02) return;
            const mu = crearModuloCloset3D(it.key, it.params, w, alto, fondo, { seleccionado: selected, claro });
            mu.grupo.position.set((it.brazo === "b" ? it.x0 + x0 : x0) + w / 2, 0, sg * (z0 + fondo / 2));
            mu.grupo.rotation.y = sg < 0 ? Math.PI : 0;
            mu.cuerpo.userData = dat; pickables.push(mu.cuerpo); grp.add(mu.grupo);
            if (it.brazo === "a" && cotasRef.current) { const l = texto(`${cat.short} ${fm(it.ancho)}`, "#ffffff", 0.095); l.position.set(it.x0 + it.ancho / 2, alto + 0.08, sg * (z0 + fondo / 2)); grp.add(l); }
            return;
          }
          const selected = !!sel && "id" in sel && sel.p === W.t && sel.id === it.id;
          const mu = crearModuloCloset3D(it.key, it.params, it.ancho, alto, fondo, { seleccionado: selected, claro });
          mu.grupo.position.set(it.x0 + it.ancho / 2, 0, sg * (z0 + fondo / 2));
          mu.grupo.rotation.y = sg < 0 ? Math.PI : 0;
          mu.cuerpo.userData = { pick: !!ultimo.current.onEdit || !!ultimo.current.onSelect, kind: "mod", p: W.t, id: it.id, x0: it.x0, w: it.ancho };
          pickables.push(mu.cuerpo); grp.add(mu.grupo);
          if (cotasRef.current && it.key !== "panelCierre") { const l = texto(`${cat.short} ${fm(it.ancho)}`, "#ffffff", 0.095); l.position.set(it.x0 + it.ancho / 2, alto + 0.08, sg * (z0 + fondo / 2)); grp.add(l); }
          if (conPuertas && frente === "batientes" && it.key !== "espacioLibre" && it.key !== "panelCierre") {
            const pu = crearPuertasBatientes(it.ancho, alto, fondo, opac);
            pu.position.copy(mu.grupo.position); pu.rotation.y = mu.grupo.rotation.y; grp.add(pu);
          }
        });
        // puertas corredizas: cubren toda la parte útil de la pared
        if (conPuertas && frente === "corredizas") {
          const util = Math.max(0.2, W.largo - dist.ini - dist.fin);
          const pu = crearPuertasCorredizas(util, alto, fondo, opac, !!espejo);
          pu.position.set(dist.ini + util / 2, 0, sg * (z0 + fondo / 2)); pu.rotation.y = sg < 0 ? Math.PI : 0; grp.add(pu);
        }
        // lo que falta por llenar de la pared: franja ámbar en el piso con su medida
        if (claro) { /* en las fotos del PDF no se muestra lo que falta por definir */ } else if (dist.libre > 0.01) {
          const usado = dist.ini + plan.paredes[W.t].modulos.reduce((s, m) => s + m.ancho, 0);
          const franja = new THREE.Mesh(new THREE.PlaneGeometry(dist.libre, fondo), new THREE.MeshBasicMaterial({ color: COLOR.libre, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false }));
          franja.rotation.x = -Math.PI / 2; franja.position.set(usado + dist.libre / 2, 0.006, sg * (z0 + fondo / 2)); grp.add(franja);
          if (cotasRef.current) { const l = texto(`Faltan ${fm(dist.libre)} m`, "#ffe082", 0.1); l.position.set(usado + dist.libre / 2, 0.25, sg * (z0 + fondo / 2)); grp.add(l); }
        } else if (dist.libre < -0.01 && cotasRef.current) {
          const l = texto(`Te pasas ${fm(-dist.libre)} m`, "#ffb4b4", 0.1); l.position.set(W.largo - 0.5, alto + 0.35, 0); grp.add(l);
        }
        // ventanas, puertas, columnas y vigas del levantamiento (de contexto)
        (aberturas || []).filter((a) => a.pared === W.t).forEach((a) => {
          const cx = a.desde + a.ancho / 2, cy = a.antepecho + a.alto / 2, zf = sg * (GROSOR / 2 + 0.012);
          const color = a.tipo === "ventana" ? 0x8fd8ff : a.tipo === "puerta" ? 0x8a5a2b : 0x9aa3a8;
          const bloque = new THREE.Mesh(new THREE.BoxGeometry(a.ancho, a.alto, a.tipo === "columna" || a.tipo === "viga" ? 0.2 : 0.03), new THREE.MeshLambertMaterial({ color, transparent: true, opacity: a.tipo === "ventana" ? 0.5 : 0.85 }));
          bloque.position.set(cx, cy, a.tipo === "columna" || a.tipo === "viga" ? sg * (GROSOR / 2 + 0.1) : zf); grp.add(bloque);
          const nombre = ({ ventana: "Ventana", puerta: "Puerta", columna: "Columna", viga: "Viga", desnivel: "Desnivel" } as Record<string, string>)[a.tipo] || "Obstáculo";
          const l = texto(`${nombre} ${fm(a.ancho)}`, "#b3e5fc", 0.09); l.position.set(cx, a.antepecho + a.alto + 0.12, sg * (GROSOR / 2 + 0.06)); grp.add(l);
        });
        contenido.add(grp);
      });

      const pts: Array<[number, number]> = [];
      paredes.forEach((w) => { pts.push([w.x1, w.z1], [w.x1 + w.ux * w.largo, w.z1 + w.uz * w.largo]); pts.push(aMundo(w, 0, 0, fondo).filter((_, i) => i !== 1) as [number, number]); });
      const mnx = Math.min(...pts.map((q) => q[0])), mxx = Math.max(...pts.map((q) => q[0])), mnz = Math.min(...pts.map((q) => q[1])), mxz = Math.max(...pts.map((q) => q[1]));
      encuadre = { cx: (mnx + mxx) / 2, cz: (mnz + mxz) / 2, radio: Math.max(1.5, Math.hypot(mxx - mnx, mxz - mnz, alto) * 0.46), alto };
      if (!movidoUsuario) vista("iso");
      dibujar();
    };

    controls.addEventListener("start", () => { if (!arrastrando) movidoUsuario = true; });
    // La cámara se aleja lo justo para que TODO el closet quepa, sea cual sea la forma y el tamaño de la pantalla
    const vista = (v: "iso" | "arriba" | "frente") => {
      const { cx, cz, radio, alto } = encuadre;
      const vf = (camera.fov * Math.PI) / 180, hf = 2 * Math.atan(Math.tan(vf / 2) * (camera.aspect || 1.5));
      const dist = (radio * 1.12) / Math.sin(Math.min(vf, hf) / 2);
      const forma = ultimo.current.plan.forma;
      const iso = forma === "L" ? [-0.62, 0.62, 0.78] : forma === "U" ? [0.2, 0.8, 0.9] : forma === "Paralela" ? [0.35, 1.0, 0.55] : [0.5, 0.55, 0.9];
      const dir = v === "arriba" ? [0, 1, 0.012] : v === "frente" ? [0, 0.3, 1] : iso;
      const len = Math.hypot(dir[0], dir[1], dir[2]);
      const ty = v === "arriba" ? 0 : alto * 0.45;
      controls.target.set(cx, ty, cz);
      camera.position.set(cx + (dir[0] / len) * dist, ty + (dir[1] / len) * dist, cz + (dir[2] / len) * dist);
      controls.update(); dibujar();
    };

    // ── Gestos: tocar = seleccionar; arrastrar = cambiar de lugar ──
    const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
    const apunta = (e: PointerEvent) => {
      const r = cv.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
    };
    const enPlano = (y: number): THREE.Vector3 | null => { const p = new THREE.Vector3(); return ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -y), p) ? p : null; };
    const paredCerca = (P: THREE.Vector3) => {
      let best: { w: Wall; s: number; dist: number } | null = null;
      paredes.forEach((w) => {
        const s = (P.x - w.x1) * w.ux + (P.z - w.z1) * w.uz;
        const dn = Math.abs((P.x - w.x1) * w.nx + (P.z - w.z1) * w.nz);
        const dist = Math.hypot(Math.max(0, -s, s - w.largo), dn);
        if (!best || dist < best.dist) best = { w, s, dist };
      });
      return best as { w: Wall; s: number; dist: number } | null;
    };
    let arrastrando: null | { d: any; x0: number; y0: number; grab: number; mundo0: THREE.Vector3; planoY: number; grupo?: THREE.Object3D; pos0?: THREE.Vector3; loc0?: THREE.Vector3 } = null;
    let paredToque: null | { t: number; x: number; y: number } = null;
    const alBajar = (e: PointerEvent) => {
      apunta(e);
      const impactos = ray.intersectObjects(pickables, false);
      const hit = impactos.find((h) => h.object.userData.kind !== "pared") ?? impactos[0];
      movido = false;
      if (!hit) { arrastrando = null; return; }
      const d = hit.object.userData;
      if (d.kind === "pared") { paredToque = { t: d.t, x: e.clientX, y: e.clientY }; arrastrando = null; return; }
      const p0 = enPlano(0.5) || hit.point.clone();
      const W = d.kind === "mod" ? paredes.find((q) => q.t === d.p) : undefined;
      const grab = W ? ((p0.x - W.x1) * W.ux + (p0.z - W.z1) * W.uz) - d.x0 : 0;
      controls.enabled = false;
      try { cv.setPointerCapture(e.pointerId); } catch { /* sin captura el arrastre igual funciona */ }
      const gm = hit.object.parent ?? undefined;
      arrastrando = { d, x0: e.clientX, y0: e.clientY, grab, mundo0: p0, planoY: 0.5, grupo: gm, pos0: gm?.position.clone(), loc0: gm?.parent ? gm.parent.worldToLocal(p0.clone()) : undefined };
    };
    const alMover = (e: PointerEvent) => {
      const a = arrastrando; if (!a || a.d.kind !== "mod" || !ultimo.current.onEdit) return;
      if (!movido && Math.hypot(e.clientX - a.x0, e.clientY - a.y0) < 6) return;
      movido = true; apunta(e);
      const P = enPlano(a.planoY); if (!P || !a.grupo || !a.pos0 || !a.loc0 || !a.grupo.parent) return;
      const loc = a.grupo.parent.worldToLocal(P.clone());
      a.grupo.position.set(a.pos0.x + (loc.x - a.loc0.x), a.pos0.y + 0.04, a.pos0.z + (loc.z - a.loc0.z));
      dibujar();
    };
    const alSoltar = (e: PointerEvent) => {
      if (paredToque) { const pt = paredToque; paredToque = null; if (Math.hypot(e.clientX - pt.x, e.clientY - pt.y) < 6) ultimo.current.onPickPared?.(pt.t); return; }
      const a = arrastrando; arrastrando = null; controls.enabled = true;
      try { cv.releasePointerCapture(e.pointerId); } catch { /* */ }
      if (!a) return;
      const d = a.d;
      if (!movido || d.kind !== "mod" || !ultimo.current.onEdit) {
        if (d.kind === "mod") ultimo.current.onSelect?.({ p: d.p, id: d.id });
        else if (d.kind === "esq") ultimo.current.onSelect?.({ e: d.k });
        return;
      }
      apunta(e);
      const P = enPlano(a.planoY);
      if (!P) { construir(); return; }
      const c = paredCerca(P); if (!c) { construir(); return; }
      const centro = c.s - a.grab + d.w / 2;
      const { plan, onEdit } = ultimo.current;
      const idx = indiceEnPared(plan, c.w.t, centro, c.w.t === d.p ? d.id : undefined);
      ultimo.current.onSelect?.({ p: c.w.t, id: d.id });
      onEdit!((p) => moverModuloA(p, d.p, d.id, c.w.t, idx));
      construir();
    };
    cv.addEventListener("pointerdown", alBajar, true);
    cv.addEventListener("pointermove", alMover);
    cv.addEventListener("pointerup", alSoltar);
    cv.addEventListener("pointercancel", alSoltar);

    const ajustar = () => {
      const w = el.clientWidth || 300, h = el.clientHeight || 300;
      renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
      cv.style.width = "100%"; cv.style.height = "100%";
      dibujar();
    };
    const ro = new ResizeObserver(ajustar); ro.observe(el); ajustar();

    api.current = {
      rebuild: construir, vista,
      desplazar: (dx, dy) => {
        camera.updateMatrixWorld();
        const paso = camera.position.distanceTo(controls.target) * 0.14;
        const der = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0), arr = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
        const v = der.multiplyScalar(dx * paso).add(arr.multiplyScalar(dy * paso));
        camera.position.add(v); controls.target.add(v); movidoUsuario = true; controls.update(); dibujar();
      },
      acercar: (f) => {
        const dir = camera.position.clone().sub(controls.target);
        dir.setLength(Math.min(controls.maxDistance, Math.max(controls.minDistance, dir.length() * f)));
        camera.position.copy(controls.target).add(dir); movidoUsuario = true; controls.update(); dibujar();
      },
      // Foto del 3D (1200×800) para el PDF: sin selección, con fondo claro y las medidas puestas
      capturar: (v, conPuertas) => {
        const prev = { p: camera.position.clone(), t: controls.target.clone() };
        try {
          ocultarSel = true; claro = true; puertasCaptura = !!conPuertas; scene.background = new THREE.Color(0xf4f7f8); construir();
          renderer.setPixelRatio(1); renderer.setSize(1200, 800, false);
          camera.aspect = 1.5; camera.updateProjectionMatrix();
          vista(v || "iso"); renderer.render(scene, camera);
          return cv.toDataURL("image/jpeg", 0.9);
        } catch { return null; }
        finally {
          ocultarSel = false; claro = false; puertasCaptura = null; scene.background = null;
          renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
          construir(); ajustar();
          camera.position.copy(prev.p); controls.target.copy(prev.t); controls.update(); dibujar();
        }
      },
    };
    construir();
    return () => {
      ro.disconnect(); cancelAnimationFrame(raf);
      cv.removeEventListener("pointerdown", alBajar, true); cv.removeEventListener("pointermove", alMover); cv.removeEventListener("pointerup", alSoltar); cv.removeEventListener("pointercancel", alSoltar);
      controls.dispose(); limpiar(); renderer.dispose(); renderer.forceContextLoss?.();
      if (cv.parentElement === el) el.removeChild(cv);
      api.current = null;
    };
  }, [pantalla]);

  // Reconstruir cuando cambia el plano, la selección, las puertas o las cotas
  const firma = JSON.stringify([props.plan, props.sel, props.activa, props.doorType, props.espejo, props.aberturas, verCotas, verPuertas]);
  useEffect(() => { api.current?.rebuild(); }, [firma]);

  const conPuertas = props.doorType && props.doorType !== "abierto";
  const marco = (
    <div data-pantalla-completa={pantalla ? "1" : undefined} className={`${pantalla ? "bg-[#0f1a1d] flex flex-col md:flex-row" : "relative rounded-lg border border-white/10 overflow-hidden bg-black/20"}`} style={pantalla ? { position: "fixed", inset: 0, zIndex: 100000, height: "100%", width: "100%" } : { height: props.altura ?? 420 }}>
      <div className={pantalla ? "relative flex-1 min-h-[45%] md:min-h-0" : "contents"}>
        <div ref={host} className="absolute inset-0" />
        <div className="absolute bottom-8 left-2 z-10 flex flex-col-reverse gap-1.5 max-w-[60%] pointer-events-none">
          {props.plan.paredes.map((p, i) => {
            const r = resumenPared(props.plan, i);
            const col = r.estado === "ok" ? "text-emerald-300" : r.estado === "falta" ? "text-amber-300" : "text-red-300";
            return (
              <div key={i} className={`rounded-lg border px-2.5 py-1.5 backdrop-blur-sm ${props.activa === i ? "bg-primary/30 border-primary" : "bg-black/60 border-white/15"}`}>
                <p className="text-[11px] font-bold text-white leading-tight">{p.nombre} · {fm(p.largo)} m</p>
                <p className={`text-xs font-bold leading-tight ${col}`}>{r.estado === "ok" ? "Completa ✓" : r.estado === "falta" ? `FALTAN ${fm(r.libre)}` : `Te pasas ${fm(-r.libre)}`} <span className="text-white/50 font-normal">(lleva {fm(r.suma)} de {fm(r.util)})</span></p>
              </div>
            );
          })}
        </div>
        <div className="absolute top-2 right-2 flex gap-1.5 flex-wrap justify-end">
          {([["iso", "3D"], ["arriba", "Arriba"], ["frente", "Frente"]] as const).map(([v, t]) => (
            <button key={v} type="button" onClick={() => api.current?.vista(v)} className="px-2.5 py-1.5 rounded bg-black/60 text-white text-xs font-semibold border border-white/20 min-h-[32px]">{t}</button>
          ))}
          {conPuertas && <button type="button" onClick={() => setVerPuertas((x) => !x)} className={`px-2.5 py-1.5 rounded text-xs font-semibold border min-h-[32px] ${verPuertas ? "bg-primary text-white border-primary" : "bg-black/60 text-white border-white/20"}`}>Puertas</button>}
          <button type="button" onClick={() => setVerCotas((x) => !x)} className={`px-2.5 py-1.5 rounded text-xs font-semibold border min-h-[32px] ${verCotas ? "bg-primary text-white border-primary" : "bg-black/60 text-white border-white/20"}`}>Medidas</button>
          <button type="button" onClick={alternarPantalla} className="px-2.5 py-1.5 rounded bg-black/60 text-white text-xs font-semibold border border-white/20 min-h-[32px]">{pantalla ? "Cerrar" : "Pantalla completa"}</button>
        </div>
        <div className="absolute bottom-7 right-2 flex flex-col items-center gap-1 select-none" aria-label="Mover el encuadre">
          <div className="grid grid-cols-3 gap-1">
            {([["", null, null], ["▲", 0, -1], ["", null, null], ["◀", -1, 0], ["●", "c", 0], ["▶", 1, 0], ["", null, null], ["▼", 0, 1], ["", null, null]] as const).map(([t, dx, dy], i) => t === "" ? <span key={i} /> : (
              <button key={i} type="button" title={t === "●" ? "Volver al encuadre inicial" : "Mover el encuadre"} aria-label={t === "●" ? "Volver al encuadre inicial" : "Mover el encuadre"}
                onClick={() => { if (dx === "c") api.current?.vista("iso"); else api.current?.desplazar(Number(dx), -Number(dy)); }}
                className="w-9 h-9 rounded bg-black/65 text-white text-sm font-bold border border-white/25 active:bg-primary/60">{t}</button>
            ))}
          </div>
          <div className="flex gap-1">
            <button type="button" aria-label="Alejar" title="Alejar" onClick={() => api.current?.acercar(1.25)} className="w-14 h-9 rounded bg-black/65 text-white text-lg font-bold border border-white/25 active:bg-primary/60">−</button>
            <button type="button" aria-label="Acercar" title="Acercar" onClick={() => api.current?.acercar(0.8)} className="w-14 h-9 rounded bg-black/65 text-white text-lg font-bold border border-white/25 active:bg-primary/60">+</button>
          </div>
        </div>
        <p className="absolute bottom-1.5 left-2 right-2 text-[10px] text-white/50 pointer-events-none">{props.onEdit ? "Gira y acerca con los dedos · toca un módulo para elegirlo · arrástralo para cambiarlo de lugar o de pared · toca una pared para agregarle módulos" : "Gira y acerca con los dedos"}</p>
      </div>
      {pantalla && props.panel && <div ref={panelRef} className="md:w-[470px] md:shrink-0 flex-1 md:flex-none overflow-y-auto overscroll-contain p-3 border-t md:border-t-0 md:border-l border-white/10 bg-background">{props.panel}</div>}
    </div>
  );
  return pantalla ? createPortal(<div style={{ pointerEvents: "auto" }}>{marco}</div>, document.body) : marco;
});

export default PlanoCloset3D;
