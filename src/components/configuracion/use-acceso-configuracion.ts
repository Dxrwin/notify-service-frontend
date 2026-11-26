"use client";

// ¿Puede esta sesión ver Configuración?
//
// Sólo una sesión por cuenta con rol superAdmin. La API Key heredada no la
// habilita nunca. Mientras hidrata devuelve «verificando»: el servidor no ve
// sessionStorage y decidir antes haría parpadear el botón o la pantalla.
//
// Esto sólo decide la presentación; la autorización real la hace el backend.
import { useSyncExternalStore } from "react";
import { leerApiKey, leerSesion } from "@/src/lib/autenticacion/almacenamiento-sesion";
import { suscribir } from "@/src/lib/autenticacion/entidad-activa";

export type EstadoAcceso = "verificando" | "permitido" | "denegado";

function instantanea(): EstadoAcceso {
  if (leerApiKey()) return "denegado";
  return leerSesion().usuario?.rol === "superAdmin" ? "permitido" : "denegado";
}

function instantaneaDelServidor(): EstadoAcceso {
  return "verificando";
}

export function useAccesoConfiguracion(): EstadoAcceso {
  return useSyncExternalStore(suscribir, instantanea, instantaneaDelServidor);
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
  return useSyncExternalStore(suscribir, instantaneaPreferencias, instantaneaDelServidor);
}
