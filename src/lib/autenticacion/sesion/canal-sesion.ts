// Coordinación de la sesión entre pestañas del mismo origen.
//
//  - Candado (Web Locks): una sola renovación a la vez entre todas las
//    pestañas. Dentro del candado se relee el almacenamiento: si otra pestaña
//    ya renovó, no se renueva de nuevo y nunca se reutiliza un token rotado.
//  - Canal (BroadcastChannel): la pestaña que renueva publica la generación,
//    los plazos y el token de acceso nuevo, para que las demás lo adopten sin
//    renovar. Un cierre (salir, vencimiento, rechazo) se publica también.
//
// Los mensajes no salen del navegador y nunca se registran en consola.
import type { UsuarioSesion } from "../../../types/autenticacion";

export const NOMBRE_CANDADO_RENOVACION = "one2notify.renovacion-sesion";
export const NOMBRE_CANAL_SESION = "one2notify.sesion";

export type MensajeSesion =
  | {
      tipo: "renovada";
      generacion: number;
      usuario: UsuarioSesion;
      tokenAcceso: string;
      /** Instantes absolutos (ms desde epoch), ya calculados por quien renovó. */
      expiraAccesoEn: number;
      expiraRenovacionEn: number;
    }
  | { tipo: "cerrada" };

/** Ejecuta `tarea` con el candado exclusivo de renovación. */
export type Candado = <T>(tarea: () => Promise<T>) => Promise<T>;

/**
 * Candado del navegador. Sin Web Locks (navegadores anteriores a 2022) la
 * coordinación queda dentro de la pestaña: la promesa compartida evita
 * renovaciones paralelas en ella, pero no entre pestañas.
 */
export function candadoNavegador(): Candado {
  const locks = typeof navigator !== "undefined" && "locks" in navigator ? navigator.locks : undefined;
  if (!locks?.request) return (tarea) => tarea();
  return <T,>(tarea: () => Promise<T>) =>
    locks.request(NOMBRE_CANDADO_RENOVACION, { mode: "exclusive" }, tarea) as Promise<T>;
}

export interface CanalSesion {
  publicar(mensaje: MensajeSesion): void;
  escuchar(oyente: (mensaje: MensajeSesion) => void): () => void;
}

function esMensaje(valor: unknown): valor is MensajeSesion {
  if (typeof valor !== "object" || valor === null) return false;
  const tipo = (valor as { tipo?: unknown }).tipo;
  if (tipo === "cerrada") return true;
  if (tipo !== "renovada") return false;
  const m = valor as Record<string, unknown>;
  return (
    typeof m.tokenAcceso === "string" &&
    typeof m.expiraAccesoEn === "number" &&
    typeof m.expiraRenovacionEn === "number" &&
    typeof m.generacion === "number" &&
    typeof m.usuario === "object" &&
    m.usuario !== null
  );
}

let canalCompartido: BroadcastChannel | null = null;

function canal(): BroadcastChannel | null {
  // Sólo en el navegador: en Node un canal abierto mantiene vivo el proceso.
  if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") return null;
  canalCompartido ??= new BroadcastChannel(NOMBRE_CANAL_SESION);
  return canalCompartido;
}

export function canalNavegador(): CanalSesion {
  return {
    publicar(mensaje) {
      try {
        canal()?.postMessage(mensaje);
      } catch {
        // Sin canal, las demás pestañas se enteran por el evento `storage`.
      }
    },
    escuchar(oyente) {
      const actual = canal();
      if (!actual) return () => undefined;
      const alRecibir = (evento: MessageEvent) => {
        if (esMensaje(evento.data)) oyente(evento.data);
      };
      actual.addEventListener("message", alRecibir);
      return () => actual.removeEventListener("message", alRecibir);
    },
  };
}
