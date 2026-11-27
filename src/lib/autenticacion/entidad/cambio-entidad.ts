// Cambio de la entidad sobre la que se opera.
//
// Con sesión por cuenta el backend lee la entidad de `X-Entidad` en cada
// petición y la autoriza contra las asignaciones vigentes del usuario; no la
// toma del JWT. Por eso cambiar de entidad es local y conserva los tokens:
//   1. se comprueba que sea una de `entidades_disponibles`;
//   2. se cancela lo que siga pidiendo datos de la entidad anterior;
//   3. se guarda la elección, se limpian los resultados guardados y se publica
//      el cambio para que cada pantalla vacíe lo que muestra.
// Si el backend la rechaza después (403), la pantalla lo informa y el selector
// permite volver a otra entidad disponible.
import { ErrorAcceso } from "../../api/normalizar-error";
import type { CodigoEntidad } from "../../../types/autenticacion";
import { almacenesNavegador, CLAVES_SESION, leerApiKey, type Almacenes } from "../sesion/almacenamiento-sesion";
import {
  cancelarPeticionesEmpresariales,
  leerEntidadesDisponibles,
  leerEntidadOperacion,
  limpiarCacheConsultas,
  publicarCambioDeEntidad,
} from "./entidad-activa";

/** Códigos sintéticos del cliente; no vienen del backend. */
export const CODIGO_SIN_ALMACENAMIENTO = "SIN_ALMACENAMIENTO";
export const CODIGO_CAMBIO_NO_DISPONIBLE = "CAMBIO_NO_DISPONIBLE";
export const CODIGO_ERROR_ALMACENAMIENTO = "ERROR_ALMACENAMIENTO";

export interface DependenciasCambioEntidad {
  almacenes?: Almacenes | null;
}

/**
 * Elige la entidad de operación. Devuelve la entidad en uso tras el cambio.
 * Lanza `ErrorAcceso` sin modificar nada cuando no se puede elegir.
 */
export async function cambiarEntidadDeSesion(
  codigo: CodigoEntidad,
  dependencias: DependenciasCambioEntidad = {},
): Promise<CodigoEntidad> {
  const almacenes = dependencias.almacenes ?? almacenesNavegador();
  if (!almacenes) {
    throw new ErrorAcceso({
      estado: 0,
      codigo: CODIGO_SIN_ALMACENAMIENTO,
      mensaje: "Este navegador no permite guardar la sesión.",
    });
  }

  // El acceso heredado por API Key queda fijado a One2Credit por el backend.
  if (leerApiKey(almacenes)) {
    throw new ErrorAcceso({
      estado: 403,
      codigo: CODIGO_CAMBIO_NO_DISPONIBLE,
      mensaje: "El acceso por API Key no permite cambiar de entidad.",
    });
  }

  if (!leerEntidadesDisponibles(almacenes).includes(codigo)) {
    throw new ErrorAcceso({
      estado: 403,
      codigo: "ENTIDAD_NO_AUTORIZADA",
      mensaje: "La entidad no está entre las asignadas.",
    });
  }

  if (leerEntidadOperacion(almacenes) === codigo) return codigo;

  // Lo que siga pidiendo datos pertenece a la entidad anterior.
  cancelarPeticionesEmpresariales();

  try {
    almacenes.sesion.setItem(CLAVES_SESION.entidadOperacion, codigo);
  } catch {
    throw new ErrorAcceso({
      estado: 0,
      codigo: CODIGO_ERROR_ALMACENAMIENTO,
      mensaje: "No fue posible guardar la entidad en este navegador.",
    });
  }

  limpiarCacheConsultas(almacenes);
  publicarCambioDeEntidad();
  return codigo;
}
