"use client";

// ¿Puede esta sesión ver Configuración?
//
// Administración: sólo una sesión por cuenta con rol superAdmin y la capacidad
// `usuarios:gestionar` en sus permisos efectivos. Ni un comodín ni una
// preferencia la habilitan, y la API Key heredada nunca. Mientras hidrata devuelve «verificando»: el servidor no ve
// sessionStorage y decidir antes haría parpadear el botón o la pantalla.
//
// Esto sólo decide la presentación; la autorización real la hace el backend.
import { useSyncExternalStore } from "react";
import { leerApiKey, leerSesion } from "@/src/lib/autenticacion/sesion/almacenamiento-sesion";
import { suscribir } from "@/src/lib/autenticacion/entidad/entidad-activa";
import { CAPACIDAD, leerCapacidades, suscribirCapacidades, tieneCapacidad } from "@/src/lib/autenticacion/capacidades/capacidades";

function suscribirTodo(avisar: () => void): () => void {
  const soltarEntidad = suscribir(avisar);
  const soltarCapacidades = suscribirCapacidades(avisar);
  return () => {
    soltarEntidad();
    soltarCapacidades();
  };
}

export type EstadoAcceso = "verificando" | "permitido" | "denegado";

function instantanea(): EstadoAcceso {
  if (leerApiKey()) return "denegado";
  return tieneCapacidad(leerCapacidades(), CAPACIDAD.gestionarUsuarios) ? "permitido" : "denegado";
}

function instantaneaDelServidor(): EstadoAcceso {
  return "verificando";
}

export function useAccesoConfiguracion(): EstadoAcceso {
  return useSyncExternalStore(suscribirTodo, instantanea, instantaneaDelServidor);
}

/**
 * ¿Puede esta sesión ver sus preferencias visuales? Toda sesión por cuenta:
 * se guardan por usuario. La API Key heredada no es un usuario.
 */
function instantaneaPreferencias(): EstadoAcceso {
  if (leerApiKey()) return "denegado";
  return leerSesion().usuario?.id ? "permitido" : "denegado";
}

export function useAccesoPreferencias(): EstadoAcceso {
  return useSyncExternalStore(suscribirTodo, instantaneaPreferencias, instantaneaDelServidor);
}
