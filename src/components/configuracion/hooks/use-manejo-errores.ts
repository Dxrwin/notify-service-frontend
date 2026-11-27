"use client";

// Un solo lugar para los efectos de un error de Configuración: volver al
// login, retirar el módulo o simplemente devolver qué mostrar.
import { useCallback } from "react";
import { useRouter } from "next/navigation";
import {
  limpiarSesion,
  marcarSesionVencida,
} from "@/src/lib/autenticacion/sesion/almacenamiento-sesion";
import {
  decidirErrorConfiguracion,
  type DecisionError,
  type OperacionConfiguracion,
} from "@/src/lib/configuracion/api/errores-configuracion";
import { notificaciones } from "@/src/lib/notificaciones/servicio-notificaciones";
import { esSolicitudAbortada } from "@/src/lib/api/autenticacion-api";

export type ManejarError = (error: unknown, operacion: OperacionConfiguracion) => DecisionError | null;

/**
 * Devuelve `null` para una petición cancelada (respuesta tardía descartada):
 * no hay nada que mostrar.
 */
export function useManejoErrores(alBloquear: () => void): ManejarError {
  const router = useRouter();

  return useCallback(
    (error, operacion) => {
      if (esSolicitudAbortada(error)) return null;
      const decision = decidirErrorConfiguracion(error, operacion);

      if (decision.accion === "cerrar_sesion") {
        limpiarSesion();
        marcarSesionVencida();
        notificaciones.advertencia(decision.titulo, decision.mensaje);
        router.replace("/auth");
      } else if (decision.accion === "bloquear_modulo") {
        notificaciones.advertencia(decision.titulo, decision.mensaje);
        alBloquear();
      }
      return decision;
    },
    [alBloquear, router],
  );
}
