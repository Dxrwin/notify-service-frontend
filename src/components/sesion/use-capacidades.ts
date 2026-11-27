"use client";

// Capacidades de la sesión para la interfaz (ver lib/autenticacion/capacidades/capacidades.ts).
// Mientras hidrata devuelve null: el servidor no ve sessionStorage.
import React from "react";
import {
  CAPACIDAD,
  huellaCapacidades,
  leerCapacidades,
  suscribirCapacidades,
  tieneCapacidad,
  type Capacidad,
  type EstadoCapacidades,
} from "@/src/lib/autenticacion/capacidades/capacidades";
import { suscribir as suscribirEntidad } from "@/src/lib/autenticacion/entidad/entidad-activa";
import { sincronizarCapacidades } from "@/src/lib/autenticacion/capacidades/sincronizar-capacidades";

function suscribirTodo(avisar: () => void): () => void {
  const soltarCapacidades = suscribirCapacidades(avisar);
  const soltarEntidad = suscribirEntidad(avisar);
  return () => {
    soltarCapacidades();
    soltarEntidad();
  };
}

const SIN_HIDRATAR = "__sin_hidratar__";

export function useCapacidades(): EstadoCapacidades | null {
  const huella = React.useSyncExternalStore(
    suscribirTodo,
    () => huellaCapacidades(leerCapacidades()),
    () => SIN_HIDRATAR,
  );
  // La huella identifica el estado; se relee sólo cuando cambia.
  return React.useMemo(() => (huella === SIN_HIDRATAR ? null : leerCapacidades()), [huella]);
}

/** ¿La sesión tiene esa capacidad? null mientras hidrata. */
export function usePuede(capacidad: Capacidad): boolean | null {
  const estado = useCapacidades();
  return estado ? tieneCapacidad(estado, capacidad) : null;
}

const INTERVALO_MINIMO_MS = 60_000;

/**
 * Pide las capacidades vigentes al entrar al menú y al volver a la pestaña
 * (como mucho una vez por minuto). Se monta una sola vez, en el layout.
 */
export function useSincronizarCapacidades(): void {
  React.useEffect(() => {
    let ultima = 0;
    let control: AbortController | null = null;
    const sincronizar = () => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - ultima < INTERVALO_MINIMO_MS) return;
      ultima = Date.now();
      control?.abort();
      control = new AbortController();
      void sincronizarCapacidades(control.signal);
    };
    sincronizar();
    document.addEventListener("visibilitychange", sincronizar);
    return () => {
      document.removeEventListener("visibilitychange", sincronizar);
      control?.abort();
    };
  }, []);
}

export { CAPACIDAD };
