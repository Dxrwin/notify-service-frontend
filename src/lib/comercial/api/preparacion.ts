// Reglas de la preparación con progreso (POST /consultas y su sondeo).
//
//  - Se sondea cada 2 s y, pasados 30 s, cada 5 s. Cada sondeo espera la
//    respuesta anterior: nunca hay dos en vuelo.
//  - Sin conexión o con la pestaña oculta se pausa; se reanuda al volver.
//  - El progreso describe trabajo («8 páginas · 800 registros examinados ·
//    16 s»): no hay porcentaje, porque el total no se conoce.
//  - Una versión reutilizada se anuncia con su fecha de datos y su vencimiento.
import { ErrorAcceso } from "../../api/normalizar-error";
import type { ConsultaPreparada } from "../../../types/comercial";
import { formatearInstante } from "../calculos/calendario";
import { formatearEntero } from "../presentacion/formato";

export const SONDEO_INICIAL_MS = 2_000;
export const SONDEO_LENTO_MS = 5_000;
export const UMBRAL_SONDEO_LENTO_MS = 30_000;
/** Reintentos automáticos ante «sin capacidad» (503 con Retry-After). */
export const MAXIMO_REINTENTOS_CAPACIDAD = 3;
/** Fallos de red seguidos tolerados durante el sondeo antes de rendirse. */
export const MAXIMO_FALLOS_SONDEO = 3;

/** Reintentos automáticos de un componente que falló (como máximo 3). */
export const MAXIMO_REINTENTOS_COMPONENTE = 3;
const ESPERAS_REINTENTO_MS = [1_000, 2_000, 4_000] as const;

/**
 * Espera antes del reintento `intento` (0, 1, 2): creciente, o la que pida el
 * servidor con `Retry-After`, sin pasar de 30 s.
 */
export function esperaReintento(intento: number, reintentarEnSegundos?: number | null): number {
  if (reintentarEnSegundos) return Math.min(30_000, reintentarEnSegundos * 1000);
  return ESPERAS_REINTENTO_MS[Math.min(intento, ESPERAS_REINTENTO_MS.length - 1)];
}

/** Espera antes del siguiente sondeo, según el tiempo que lleva la preparación. */
export function intervaloSondeo(transcurridoMs: number): number {
  return transcurridoMs < UMBRAL_SONDEO_LENTO_MS ? SONDEO_INICIAL_MS : SONDEO_LENTO_MS;
}

function plural(cantidad: number, singular: string, varios: string): string {
  return `${formatearEntero(cantidad)} ${cantidad === 1 ? singular : varios}`;
}

/** «8 páginas · 800 registros examinados · 16 s». */
export function textoProgreso(
  progreso: Pick<ConsultaPreparada, "paginas_leidas" | "registros_examinados" | "segundos_transcurridos">,
): string {
  const segundos = Math.max(0, Math.round(progreso.segundos_transcurridos));
  return [
    plural(progreso.paginas_leidas, "página", "páginas"),
    plural(progreso.registros_examinados, "registro examinado", "registros examinados"),
    `${formatearEntero(segundos)} s`,
  ].join(" · ");
}

/** Lo que dice la franja de datos sobre la versión que se está mostrando. */
export function etiquetaDatos(meta: {
  desde_cache: boolean;
  consultado_en: string | null;
  expira_en: string | null;
}): { titulo: string; vence: string | null } {
  const actualizados = formatearInstante(meta.consultado_en);
  const base = meta.desde_cache ? "Datos guardados temporalmente" : "Datos consultados";
  const vence = formatearInstante(meta.expira_en);
  return {
    titulo: actualizados ? `${base} · actualizados el ${actualizados}` : base,
    vence: vence ? `Disponibles hasta el ${vence}` : null,
  };
}

/** Milisegundos hasta `expira_en`; null si no hay vencimiento legible. */
export function msHastaVencimiento(expiraEn: string | null | undefined, ahora: number): number | null {
  if (!expiraEn) return null;
  const instante = Date.parse(expiraEn);
  return Number.isNaN(instante) ? null : instante - ahora;
}

// ── Esperas cancelables ─────────────────────────────────────────────────────

function abortada(): DOMException {
  return new DOMException("Solicitud cancelada", "AbortError");
}

/** Espera `ms` o se rechaza con AbortError si se cancela antes. */
export function esperar(ms: number, senal: AbortSignal): Promise<void> {
  return new Promise((resolver, rechazar) => {
    if (senal.aborted) return rechazar(abortada());
    const temporizador = setTimeout(() => {
      senal.removeEventListener("abort", alAbortar);
      resolver();
    }, ms);
    const alAbortar = () => {
      clearTimeout(temporizador);
      rechazar(abortada());
    };
    senal.addEventListener("abort", alAbortar, { once: true });
  });
}

/** Lo mínimo del navegador que decide si se puede sondear. */
export interface EntornoSondeo {
  visible(): boolean;
  enLinea(): boolean;
  /** Se suscribe a los cambios de visibilidad y conexión; devuelve cómo soltar. */
  alCambiar(oyente: () => void): () => void;
}

export function entornoNavegador(): EntornoSondeo {
  return {
    visible: () => typeof document === "undefined" || document.visibilityState !== "hidden",
    enLinea: () => typeof navigator === "undefined" || navigator.onLine !== false,
    alCambiar(oyente) {
      if (typeof window === "undefined") return () => undefined;
      document.addEventListener("visibilitychange", oyente);
      window.addEventListener("online", oyente);
      window.addEventListener("offline", oyente);
      return () => {
        document.removeEventListener("visibilitychange", oyente);
        window.removeEventListener("online", oyente);
        window.removeEventListener("offline", oyente);
      };
    },
  };
}

/**
 * Resuelve cuando la pestaña está visible y hay conexión. `alPausar` avisa
 * (una vez) de que se quedó esperando, para mostrarlo en pantalla.
 */
export function esperarCondiciones(
  senal: AbortSignal,
  entorno: EntornoSondeo,
  alPausar?: (motivo: "oculta" | "sin_conexion") => void,
): Promise<void> {
  const listo = () => entorno.visible() && entorno.enLinea();
  if (listo()) return Promise.resolve();
  alPausar?.(entorno.enLinea() ? "oculta" : "sin_conexion");
  return new Promise((resolver, rechazar) => {
    if (senal.aborted) return rechazar(abortada());
    const soltar = entorno.alCambiar(() => {
      if (!listo()) {
        alPausar?.(entorno.enLinea() ? "oculta" : "sin_conexion");
        return;
      }
      soltar();
      senal.removeEventListener("abort", alAbortar);
      resolver();
    });
    const alAbortar = () => {
      soltar();
      rechazar(abortada());
    };
    senal.addEventListener("abort", alAbortar, { once: true });
  });
}

// ── Error de una preparación fallida ────────────────────────────────────────

const ESTADO_POR_CODIGO: Record<string, number> = {
  ERROR_API_EXTERNA: 502,
  RESPUESTA_KUENTA_INVALIDA: 502,
  INTEGRACION_ENTIDAD_NO_CONFIGURADA: 503,
  CONSULTAS_SIN_CAPACIDAD: 503,
  ENTRADA_INVALIDA: 422,
};

/**
 * Un sondeo 200 con `estado: "error"` es un fallo. El progreso público no
 * trae el estado HTTP original: se deduce del código para decidir igual que
 * con una respuesta de error.
 */
export function errorDePreparacion(error: ConsultaPreparada["error"]): ErrorAcceso {
  const codigo = error?.codigo ?? "ERROR_CONSULTA_COMERCIAL";
  return new ErrorAcceso({
    estado: ESTADO_POR_CODIGO[codigo] ?? 500,
    codigo,
    mensaje: error?.mensaje ?? "No fue posible preparar la consulta.",
    // El progreso dice si se puede repetir y cuándo; se respeta igual que una respuesta de error.
    reintentable: typeof error?.reintentable === "boolean" ? error.reintentable : null,
    reintentarEnSegundos:
      typeof error?.reintentar_en_segundos === "number" && error.reintentar_en_segundos > 0
        ? error.reintentar_en_segundos
        : null,
  });
}
