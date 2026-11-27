"use client";

// Módulos del menú que ve esta sesión, según sus capacidades efectivas.
// Sólo decide la presentación; el backend autoriza cada operación.
// Mientras hidrata devuelve null para no hacer aparecer y desaparecer accesos.
import { useMemo } from "react";
import { leerCapacidades } from "@/src/lib/autenticacion/capacidades/capacidades";
import { modulosVisibles, type CodigoModulo } from "@/src/lib/configuracion/acceso/modulos";
import { useCapacidades } from "../sesion/use-capacidades";

/** Visibles para la sesión guardada en este navegador (fuera de React). */
export function modulosDeLaSesion(): CodigoModulo[] {
  return modulosVisibles(leerCapacidades());
}

export function useModulosVisibles(): CodigoModulo[] | null {
  const estado = useCapacidades();
  return useMemo(() => (estado ? modulosVisibles(estado) : null), [estado]);
}
