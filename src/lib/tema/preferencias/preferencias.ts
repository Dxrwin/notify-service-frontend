// Preferencias visuales del usuario en sesión: video de fondo, fondo neutro y
// estilo visual.
//
// Reglas (en este orden):
//  1. Con video, no hay fondo neutro ni estilo: los colores siguen a la entidad.
//  2. Sin video y sin estilo: fondo neutro elegido; los colores siguen a la entidad.
//  3. Sin video y con estilo: el estilo manda en todo (colores, fondo, barra
//     lateral, superficies, gráficas). El color por entidad y el fondo quedan
//     bloqueados, y también el interruptor del video.
//  Para volver a cambiar algo con un estilo aplicado hay que quitar el estilo:
//  vuelve el fondo neutro y se habilitan todas las opciones.
//
// Se guardan por usuario (su id, nunca su correo) en localStorage, para que
// sobrevivan al cierre de sesión, y una copia en sessionStorage para la sesión
// en curso. Sólo se aplican dentro del menú principal, con sesión iniciada.
import { CLAVES_SESION, type Almacen } from "../../autenticacion/sesion/almacenamiento-sesion";

// ── Color ───────────────────────────────────────────────────────────────────

type Rgb = [number, number, number];

function aRgb(hex: string): Rgb {
  const limpio = hex.replace("#", "");
  return [0, 2, 4].map((i) => parseInt(limpio.slice(i, i + 2), 16)) as Rgb;
}

function aHex([r, g, b]: Rgb): string {
  return `#${[r, g, b].map((c) => Math.round(Math.min(255, Math.max(0, c))).toString(16).padStart(2, "0")).join("")}`;
}

/** Mezcla `hex` con `con` en proporción `t` (0 = hex, 1 = con). */
export function mezclar(hex: string, con: string, t: number): string {
  const a = aRgb(hex);
  const b = aRgb(con);
  return aHex([0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * t) as Rgb);
}

export function luminancia(hex: string): number {
  const [r, g, b] = aRgb(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Relación de contraste WCAG entre dos colores. */
export function contraste(a: string, b: string): number {
  const [claro, oscuro] = [luminancia(a), luminancia(b)].sort((x, y) => y - x);
  return (claro + 0.05) / (oscuro + 0.05);
}

/** «h s% l%», el formato de las variables de HeroUI. */
export function aHslHeroui(hex: string): string {
  const [r, g, b] = aRgb(hex).map((c) => c / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
  }
  const r2 = (n: number) => Math.round(n * 100) / 100;
  return `${r2(h)} ${r2(s * 100)}% ${r2(l * 100)}%`;
}

// ── Fondos neutros ──────────────────────────────────────────────────────────

export type FamiliaFondo = "gris-claro" | "azul-claro" | "gris-oscuro";

export const FAMILIAS_FONDO: readonly { id: FamiliaFondo; nombre: string; base: string }[] = [
  { id: "gris-claro", nombre: "Gris claro", base: "#dee2e6" },
  { id: "azul-claro", nombre: "Azul claro", base: "#63c2de" },
  { id: "gris-oscuro", nombre: "Gris oscuro", base: "#919eab" },
];

export const TONOS_POR_FAMILIA = 5;
/** Del más claro (0) al color base (4). */
const MEZCLA_CON_BLANCO = [0.8, 0.6, 0.4, 0.2, 0] as const;
/** Base del modo oscuro: el tono se tiñe sobre una superficie casi negra. */
const OSCURO_BASE = "#0e1116";
const MEZCLA_OSCURA = 0.86;
/**
 * Texto secundario de HeroUI (default-500) y los pasos más oscuros de su gris.
 * Sobre un fondo donde no llega a 4,5:1 se usa el primer paso que sí llega.
 */
const PASOS_TEXTO_SECUNDARIO = [
  { paso: "500", hex: "#71717a" },
  { paso: "600", hex: "#52525b" },
  { paso: "700", hex: "#3f3f46" },
  { paso: "800", hex: "#27272a" },
] as const;

export interface TonoFondo {
  id: string;
  familia: FamiliaFondo;
  indice: number;
  claro: string;
  oscuro: string;
  /**
   * Texto secundario sobre este tono (hex), o null si el de siempre ya llega a
   * 4,5:1. Si no, «Seguimiento de la colocación…» no se leería sobre el fondo.
   */
  textoSecundario: string | null;
}

function textoSecundarioSobre(fondo: string): string | null {
  const paso = PASOS_TEXTO_SECUNDARIO.find((p) => contraste(p.hex, fondo) >= 4.5) ?? PASOS_TEXTO_SECUNDARIO[3];
  return paso.paso === "500" ? null : paso.hex;
}

export function tonosDe(familia: FamiliaFondo): TonoFondo[] {
  const base = FAMILIAS_FONDO.find((f) => f.id === familia)?.base ?? FAMILIAS_FONDO[0].base;
  return MEZCLA_CON_BLANCO.map((t, indice) => {
    const claro = mezclar(base, "#ffffff", t);
    return {
      id: `${familia}-${indice}`,
      familia,
      indice,
      claro,
      oscuro: mezclar(claro, OSCURO_BASE, MEZCLA_OSCURA),
      textoSecundario: textoSecundarioSobre(claro),
    };
  });
}

export const TODOS_LOS_TONOS: TonoFondo[] = FAMILIAS_FONDO.flatMap((f) => tonosDe(f.id));

// ── Estilos ─────────────────────────────────────────────────────────────────

export type IdEstilo = "adminlte" | "tabler" | "gentelella" | "sufee";

interface ColoresModo {
  pagina: string;
  superficie: string;
  borde: string;
  texto: string;
  barraLateral: string;
  /** Las gráficas: serie principal y secundaria (validadas, ver más abajo). */
  graficas: [string, string];
}

export interface EstiloVisual {
  id: IdEstilo;
  nombre: string;
  origen: string;
  descripcion: string;
  primario: string;
  /** Texto sobre el primario: blanco salvo que no llegue a 4,5:1. */
  textoPrimario: string;
  exito: string;
  aviso: string;
  peligro: string;
  /** La barra lateral es un bloque oscuro (sus botones van en claro). */
  barraOscura: boolean;
  claro: ColoresModo;
  oscuro: ColoresModo;
  notaOscuro: string;
}

// Series de las gráficas validadas con el validador de paletas (luminosidad,
// croma, separación para daltonismo y contraste sobre la superficie):
//   adminlte    #0d6efd + #e8590c   oscuro #3d8bfd + #e8590c
//   tabler      #066fd1 + #e8590c   oscuro #4299e1 + #e8590c
//   gentelella  #138d75 + #ae3ec9   oscuro #16a085 + #b65ad1
//   sufee       #187ea2 + #d9692b   oscuro #2b93bb + #d9692b
// El azul con morado de Tabler no se distingue con daltonismo: se usa naranja.
// El verde azulado de Gentelella (#1ABB9C) queda en 2,4:1 sobre blanco: en los
// botones lleva texto oscuro y en las gráficas su paso más oscuro.
export const ESTILOS: readonly EstiloVisual[] = [
  {
    id: "adminlte",
    nombre: "AdminLTE 4",
    origen: "MIT · Bootstrap 5",
    descripcion:
      "La barra lateral oscura clásica sobre una página gris muy clara. El primario es el azul de Bootstrap 5 y los estados usan su verde, amarillo y rojo.",
    primario: "#0d6efd",
    textoPrimario: "#ffffff",
    exito: "#198754",
    aviso: "#ffc107",
    peligro: "#dc3545",
    barraOscura: true,
    claro: { pagina: "#f8f9fa", superficie: "#ffffff", borde: "#dee2e6", texto: "#212529", barraLateral: "#343a40", graficas: ["#0d6efd", "#e8590c"] },
    oscuro: { pagina: "#212529", superficie: "#343a40", borde: "#495057", texto: "#dee2e6", barraLateral: "#2b3035", graficas: ["#3d8bfd", "#e8590c"] },
    notaOscuro: "En oscuro: página #212529, superficies #343a40 y texto #dee2e6.",
  },
  {
    id: "tabler",
    nombre: "Tabler",
    origen: "MIT · Bootstrap 5",
    descripcion:
      "Todo claro: la barra lateral es blanca y se separa con una línea fina. Grises fríos y un primario azul; la gama de acentos colorea las gráficas.",
    primario: "#066fd1",
    textoPrimario: "#ffffff",
    exito: "#2fb344",
    aviso: "#f59f00",
    peligro: "#d63939",
    barraOscura: false,
    claro: { pagina: "#f9fafb", superficie: "#ffffff", borde: "#e5e7eb", texto: "#1f2937", barraLateral: "#ffffff", graficas: ["#066fd1", "#e8590c"] },
    oscuro: { pagina: "#111827", superficie: "#1f2937", borde: "#374151", texto: "#e5e7eb", barraLateral: "#1f2937", graficas: ["#4299e1", "#e8590c"] },
    notaOscuro: "En oscuro: página gris 900 (#111827) y tarjetas gris 800 (#1f2937).",
  },
  {
    id: "gentelella",
    nombre: "Gentelella",
    origen: "MIT · Bootstrap 5",
    descripcion:
      "Un verde azulado como identidad, usado con medida: elemento activo, botón principal y línea de las gráficas, sobre una barra lateral azul noche.",
    primario: "#1abb9c",
    textoPrimario: "#0b2b24",
    exito: "#2fb344",
    aviso: "#f59f00",
    peligro: "#d63939",
    barraOscura: true,
    claro: { pagina: "#f5f7fb", superficie: "#ffffff", borde: "#e6e7eb", texto: "#1f2937", barraLateral: "#1a2332", graficas: ["#138d75", "#ae3ec9"] },
    oscuro: { pagina: "#0f1623", superficie: "#1a2332", borde: "#2a3547", texto: "#e2e8f0", barraLateral: "#1a2332", graficas: ["#16a085", "#b65ad1"] },
    notaOscuro: "En oscuro reutiliza el color de la barra como superficie: página #0f1623, tarjetas #1a2332.",
  },
  {
    id: "sufee",
    nombre: "Sufee",
    origen: "MIT · Bootstrap 5",
    descripcion:
      "Paleta ajustada por contraste: el cian original se oscureció a #187ea2 y el rojo coral a #c0504d. Barra lateral grafito y texto índigo oscuro.",
    primario: "#187ea2",
    textoPrimario: "#ffffff",
    exito: "#4dbd74",
    aviso: "#f59f00",
    peligro: "#c0504d",
    barraOscura: true,
    claro: { pagina: "#f1f2f7", superficie: "#ffffff", borde: "#e2e4ec", texto: "#373757", barraLateral: "#272c33", graficas: ["#187ea2", "#d9692b"] },
    oscuro: { pagina: "#0f172a", superficie: "#1e293b", borde: "#334155", texto: "#e2e8f0", barraLateral: "#1e293b", graficas: ["#2b93bb", "#d9692b"] },
    notaOscuro: "En oscuro pasa a una gama pizarra: página #0f172a, tarjetas #1e293b y texto #e2e8f0.",
  },
];

export function estiloPorId(id: IdEstilo | null): EstiloVisual | null {
  return ESTILOS.find((e) => e.id === id) ?? null;
}

// ── Preferencias y reglas ───────────────────────────────────────────────────

export interface PreferenciasVisuales {
  video: boolean;
  /** Tono del fondo neutro (se conserva aunque haya video o estilo). */
  fondo: string;
  estilo: IdEstilo | null;
}

/**
 * Para quien no tiene preferencias guardadas (o entra con API Key): fondo
 * neutro gris claro, sin video ni estilo. Los colores siguen a la entidad.
 * El video queda como opción que cada usuario activa en Preferencias.
 * Si cambia, actualizar también `public/tema-entidad.js` (lo comprueban las pruebas).
 */
export const PREFERENCIAS_POR_DEFECTO: PreferenciasVisuales = {
  video: false,
  fondo: "gris-claro-1",
  estilo: null,
};

const IDS_ESTILO = new Set<string>(ESTILOS.map((e) => e.id));
const IDS_TONO = new Set(TODOS_LOS_TONOS.map((t) => t.id));

/** Lo leído del almacenamiento, saneado. Un estilo implica video apagado. */
export function normalizarPreferencias(valor: unknown): PreferenciasVisuales {
  if (typeof valor !== "object" || valor === null) return { ...PREFERENCIAS_POR_DEFECTO };
  const v = valor as Record<string, unknown>;
  const estilo = typeof v.estilo === "string" && IDS_ESTILO.has(v.estilo) ? (v.estilo as IdEstilo) : null;
  const fondo = typeof v.fondo === "string" && IDS_TONO.has(v.fondo) ? v.fondo : PREFERENCIAS_POR_DEFECTO.fondo;
  const video = estilo ? false : typeof v.video === "boolean" ? v.video : PREFERENCIAS_POR_DEFECTO.video;
  return { video, fondo, estilo };
}

/** Qué se puede cambiar en cada momento. */
export function permisosPreferencias(p: PreferenciasVisuales) {
  return {
    video: p.estilo === null,
    fondo: p.estilo === null && !p.video,
    estilo: !p.video,
    /** Con un estilo aplicado, cambiar de entidad no cambia los colores. */
    colorPorEntidad: p.estilo === null,
  };
}

export function cambiarVideo(p: PreferenciasVisuales, activo: boolean): PreferenciasVisuales {
  return permisosPreferencias(p).video ? { ...p, video: activo } : p;
}

export function elegirFondo(p: PreferenciasVisuales, tono: string): PreferenciasVisuales {
  return permisosPreferencias(p).fondo && IDS_TONO.has(tono) ? { ...p, fondo: tono } : p;
}

/** null quita el estilo: vuelve el fondo neutro y todo queda habilitado. */
export function elegirEstilo(p: PreferenciasVisuales, estilo: IdEstilo | null): PreferenciasVisuales {
  if (estilo === null) return { ...p, estilo: null };
  return permisosPreferencias(p).estilo && IDS_ESTILO.has(estilo) ? { ...p, estilo, video: false } : p;
}

/** Atributos de <html> que aplican las preferencias (null = quitarlo). */
export const ATRIBUTOS_PREFERENCIAS = ["data-estilo", "data-fondo", "data-video", "data-barra"] as const;

export function atributosPreferencias(p: PreferenciasVisuales | null): Record<(typeof ATRIBUTOS_PREFERENCIAS)[number], string | null> {
  if (!p) return { "data-estilo": null, "data-fondo": null, "data-video": null, "data-barra": null };
  const estilo = estiloPorId(p.estilo);
  return {
    "data-estilo": estilo?.id ?? null,
    "data-fondo": !p.video && !estilo ? p.fondo : null,
    "data-video": p.video ? "on" : "off",
    "data-barra": estilo ? (estilo.barraOscura ? "oscura" : "clara") : null,
  };
}

// ── Almacenamiento por usuario ──────────────────────────────────────────────

/** Copia de la sesión en curso (sessionStorage). */
export const CLAVE_PREFERENCIAS_SESION = CLAVES_SESION.preferencias;
/** Por usuario, sobrevive al cierre de sesión (localStorage). */
export const prefijoPreferenciasLocal = "one2notify.preferencias.";

export function clavePreferenciasLocal(usuarioId: string): string {
  return `${prefijoPreferenciasLocal}${usuarioId}`;
}

function leerJson(almacen: Almacen, clave: string): unknown {
  try {
    const texto = almacen.getItem(clave);
    return texto ? JSON.parse(texto) : null;
  } catch {
    return null;
  }
}

/**
 * Preferencias del usuario: primero la copia de esta sesión (si es suya),
 * luego las guardadas en el navegador, si no las predeterminadas.
 */
export function leerPreferencias(
  almacenes: { sesion: Almacen; local: Almacen },
  usuarioId: string,
): PreferenciasVisuales {
  const copia = leerJson(almacenes.sesion, CLAVE_PREFERENCIAS_SESION) as { usuarioId?: unknown; preferencias?: unknown } | null;
  if (copia && copia.usuarioId === usuarioId) return normalizarPreferencias(copia.preferencias);
  return normalizarPreferencias(leerJson(almacenes.local, clavePreferenciasLocal(usuarioId)));
}

export function guardarPreferencias(
  almacenes: { sesion: Almacen; local: Almacen },
  usuarioId: string,
  preferencias: PreferenciasVisuales,
): void {
  const limpias = normalizarPreferencias(preferencias);
  try {
    almacenes.local.setItem(clavePreferenciasLocal(usuarioId), JSON.stringify(limpias));
  } catch {
    // Sin localStorage, al menos se conservan durante la sesión.
  }
  try {
    almacenes.sesion.setItem(CLAVE_PREFERENCIAS_SESION, JSON.stringify({ usuarioId, preferencias: limpias }));
  } catch {
    // Sin almacenamiento se aplican sólo en memoria.
  }
}

// ── Fondo de la pantalla de acceso ──────────────────────────────────────────
//
// En el acceso todavía no hay sesión, así que no se sabe de quién son las
// preferencias. Se usa el fondo de la última cuenta que entró en este
// navegador: se guarda ya resuelto (video o los dos colores, claro y oscuro)
// y sin ningún dato de la cuenta. Sobrevive al cierre de sesión, igual que
// las preferencias. `public/tema-entidad.js` lo lee antes del primer dibujo.

/** localStorage. Sin identificador de usuario: sólo cómo se ve el fondo. */
export const CLAVE_FONDO_ACCESO = "one2notify.fondo_acceso";

export type FondoAcceso = { tipo: "video" } | { tipo: "color"; claro: string; oscuro: string };

const HEX = /^#[0-9a-f]{6}$/i;

/** El fondo que corresponde a unas preferencias: el del estilo, el tono o el video. */
export function fondoDeAcceso(p: PreferenciasVisuales): FondoAcceso {
  const limpias = normalizarPreferencias(p);
  const estilo = estiloPorId(limpias.estilo);
  if (estilo) return { tipo: "color", claro: estilo.claro.pagina, oscuro: estilo.oscuro.pagina };
  if (limpias.video) return { tipo: "video" };
  const tono = TODOS_LOS_TONOS.find((t) => t.id === limpias.fondo) ?? TODOS_LOS_TONOS[0];
  return { tipo: "color", claro: tono.claro, oscuro: tono.oscuro };
}

/** Lo guardado, saneado; null si no hay nada o no es válido (vale `FONDO_ACCESO_POR_DEFECTO`). */
export function normalizarFondoAcceso(valor: unknown): FondoAcceso | null {
  if (typeof valor !== "object" || valor === null) return null;
  const v = valor as Record<string, unknown>;
  if (v.tipo === "video") return { tipo: "video" };
  if (v.tipo === "color" && typeof v.claro === "string" && typeof v.oscuro === "string" && HEX.test(v.claro) && HEX.test(v.oscuro)) {
    return { tipo: "color", claro: v.claro.toLowerCase(), oscuro: v.oscuro.toLowerCase() };
  }
  return null;
}

/** Sin nada guardado (navegador nuevo, sólo API Key): el fondo de las preferencias por defecto. */
export const FONDO_ACCESO_POR_DEFECTO: FondoAcceso = fondoDeAcceso(PREFERENCIAS_POR_DEFECTO);

export function leerFondoAcceso(local: Almacen): FondoAcceso {
  return normalizarFondoAcceso(leerJson(local, CLAVE_FONDO_ACCESO)) ?? FONDO_ACCESO_POR_DEFECTO;
}

/** Recuerda el fondo de estas preferencias para la próxima pantalla de acceso. */
export function guardarFondoAcceso(local: Almacen, p: PreferenciasVisuales): void {
  const nuevo = JSON.stringify(fondoDeAcceso(p));
  try {
    if (local.getItem(CLAVE_FONDO_ACCESO) !== nuevo) local.setItem(CLAVE_FONDO_ACCESO, nuevo);
  } catch {
    // Sin localStorage el acceso conserva su fondo propio.
  }
}
