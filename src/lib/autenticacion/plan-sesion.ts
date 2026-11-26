// Qué toca hacer con la sesión en un instante dado. Todo se calcula con los
// vencimientos absolutos guardados (acceso y sesión), así que al volver a una
// pestaña dormida se recalcula con el tiempo transcurrido y nada se reinicia.
//
//  - 5 min antes de que venza el acceso: aviso (una vez por token).
//  - 60 s antes: renovación automática, si la sesión dura más que el acceso.
//  - Últimos 5 min de la sesión absoluta: aviso persistente. Renovar el acceso
//    no lo oculta ni extiende la sesión.
//  - Sesión vencida: cerrar.
import type { SesionLeida } from "./almacenamiento-sesion";
import { MARGEN_RENOVACION_MS } from "./renovador-sesion";

export const AVISO_ACCESO_MS = 5 * 60_000;
export const AVISO_ABSOLUTO_MS = 5 * 60_000;

export interface PlanSesion {
  /** Hay una sesión por cuenta (no API Key ni vacía). */
  hayCuenta: boolean;
  accesoRestanteMs: number | null;
  absolutoRestanteMs: number | null;
  avisoAcceso: boolean;
  renovar: boolean;
  avisoAbsoluto: boolean;
  vencida: boolean;
  /** Cuándo volver a mirar (el próximo umbral); null si no hay ninguno. */
  proximaRevisionMs: number | null;
}

type Plazos = Pick<SesionLeida, "tokenAcceso" | "expiraAccesoEn" | "tokenRenovacion" | "expiraRenovacionEn">;

export function planificarSesion(sesion: Plazos, ahora: number): PlanSesion {
  const hayCuenta = sesion.tokenAcceso !== null || sesion.tokenRenovacion !== null;
  const acceso = sesion.tokenAcceso !== null && sesion.expiraAccesoEn !== null ? sesion.expiraAccesoEn - ahora : null;
  const absoluto =
    sesion.tokenRenovacion !== null && sesion.expiraRenovacionEn !== null ? sesion.expiraRenovacionEn - ahora : null;

  if (!hayCuenta) {
    return {
      hayCuenta,
      accesoRestanteMs: null,
      absolutoRestanteMs: null,
      avisoAcceso: false,
      renovar: false,
      avisoAbsoluto: false,
      vencida: false,
      proximaRevisionMs: null,
    };
  }

  const vencida = absoluto !== null ? absoluto <= 0 : acceso === null || acceso <= 0;
  // Renovar sólo sirve si la sesión dura más que el acceso actual.
  const puedeRenovar = !vencida && absoluto !== null && (acceso === null || absoluto > acceso);
  const renovar = puedeRenovar && (acceso === null || acceso <= MARGEN_RENOVACION_MS);
  const avisoAcceso =
    puedeRenovar && acceso !== null && acceso <= AVISO_ACCESO_MS && acceso > MARGEN_RENOVACION_MS;
  const avisoAbsoluto = !vencida && absoluto !== null && absoluto <= AVISO_ABSOLUTO_MS;

  const umbrales = [
    acceso !== null ? acceso - AVISO_ACCESO_MS : null,
    acceso !== null ? acceso - MARGEN_RENOVACION_MS : null,
    absoluto !== null ? absoluto - AVISO_ABSOLUTO_MS : null,
    absoluto,
    acceso,
  ].filter((ms): ms is number => ms !== null && ms > 0);

  return {
    hayCuenta,
    accesoRestanteMs: acceso,
    absolutoRestanteMs: absoluto,
    avisoAcceso,
    renovar,
    avisoAbsoluto,
    vencida,
    proximaRevisionMs: vencida || umbrales.length === 0 ? null : Math.min(...umbrales),
  };
}

/** «4:05» para la cuenta atrás del aviso de sesión. */
export function formatearCuentaAtras(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const minutos = Math.floor(total / 60);
  const segundos = total % 60;
  return `${minutos}:${String(segundos).padStart(2, "0")}`;
}

/** Espera antes de reintentar una renovación que falló por red: acotada. */
export const ESPERAS_REINTENTO_MS = [5_000, 15_000, 30_000] as const;
