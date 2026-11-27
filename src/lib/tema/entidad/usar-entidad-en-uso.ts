"use client";

// Entidad en uso, lista para pintar. Se lee de sessionStorage a través del
// mismo canal que usa el selector, así que cualquier cambio de entidad repinta
// el título y la paleta sin recargar.
//
// Durante la hidratación devuelve null a propósito: el servidor no ve
// sessionStorage, y afirmar una entidad allí provocaría un desajuste.
import { useSyncExternalStore } from "react";
import type { CodigoEntidad } from "../../../types/autenticacion";
import { esCodigoEntidad, leerEntidadOperacion, suscribir } from "../../autenticacion/entidad/entidad-activa";

const SIN_ENTIDAD = "";

function instantanea(): string {
  return leerEntidadOperacion() ?? SIN_ENTIDAD;
}

function instantaneaDelServidor(): string {
  return SIN_ENTIDAD;
}

export function useEntidadEnUso(): CodigoEntidad | null {
  const codigo = useSyncExternalStore(suscribir, instantanea, instantaneaDelServidor);
  return esCodigoEntidad(codigo) ? codigo : null;
}
