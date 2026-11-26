// Contexto obligatorio de una consulta empresarial.
//
// Antes de pedirle datos al backend hay que saber con qué sesión y sobre qué
// entidad se pregunta. Este módulo lo resuelve y lo valida en un solo sitio, y
// falla antes de salir a la red cuando algo no cuadra: así una sesión sin token,
// sin entidad o con una entidad que el backend no autorizó no termina en un 403
// ni, peor, en una consulta contra la entidad equivocada.
//
// Lo que se valida aquí es coherencia local, no permisos: la autorización la
// decide el backend con el JWT y la cabecera `X-Entidad`.
import type { CodigoEntidad, RolUsuario } from "../../types/autenticacion";
import {
  almacenesNavegador,
  leerApiKey,
  leerSesion,
  type Almacenes,
} from "./almacenamiento-sesion";
import {
  esCodigoEntidad,
  leerEntidadActiva,
  leerEntidadesDisponibles,
  leerEntidadOperacion,
} from "./entidad-activa";
import { obtenerTokenAccesoVigente } from "./renovador-sesion";

export const ROLES_CONOCIDOS: readonly RolUsuario[] = ["superAdmin", "admin", "personal"];

export const CODIGO_SIN_SESION = "SIN_SESION";
export const CODIGO_ROL_DESCONOCIDO = "ROL_DESCONOCIDO";
export const CODIGO_SIN_ENTIDAD = "SIN_ENTIDAD";
export const CODIGO_ENTIDAD_NO_AUTORIZADA = "ENTIDAD_NO_AUTORIZADA";
export const CODIGO_ENTIDAD_INCOHERENTE = "ENTIDAD_INCOHERENTE";
export const CODIGO_SESION_VENCIDA = "SESION_VENCIDA";

/** El mensaje ya viene redactado para el usuario: sin IDs ni credenciales. */
export class ErrorContextoConsulta extends Error {
  readonly codigo: string;

  constructor(codigo: string, mensaje: string) {
    super(mensaje);
    this.name = "ErrorContextoConsulta";
    this.codigo = codigo;
  }
}

export function esErrorContextoConsulta(valor: unknown): valor is ErrorContextoConsulta {
  return valor instanceof ErrorContextoConsulta;
}

export interface ContextoConsulta {
  /** Valor de `X-Entidad`. Es null sólo con API Key, que el backend fija. */
  entidad: CodigoEntidad | null;
  /** Acceso heredado por API Key, sin sesión por cuenta. */
  heredado: boolean;
  /** Rol de la sesión; null con acceso heredado. */
  rol: RolUsuario | null;
}

export interface DependenciasContexto {
  almacenes?: Almacenes | null;
  obtenerToken?: () => Promise<string | null>;
}

/**
 * Resuelve y valida el contexto de la próxima consulta empresarial.
 * Lanza `ErrorContextoConsulta` sin llegar a la red cuando no se puede
 * preguntar con garantías.
 */
export async function exigirContextoConsulta(
  dependencias: DependenciasContexto = {},
): Promise<ContextoConsulta> {
  const almacenes = dependencias.almacenes ?? almacenesNavegador();
  if (!almacenes) {
    throw new ErrorContextoConsulta(
      CODIGO_SIN_SESION,
      "Inicia sesión para consultar la información.",
    );
  }

  // Acceso heredado: el backend fuerza One2Credit y rechaza cualquier entidad.
  if (leerApiKey(almacenes)) return { entidad: null, heredado: true, rol: null };

  const usuario = leerSesion(almacenes).usuario;
  if (!usuario) {
    throw new ErrorContextoConsulta(
      CODIGO_SIN_SESION,
      "Inicia sesión para consultar la información.",
    );
  }
  if (!ROLES_CONOCIDOS.includes(usuario.rol)) {
    throw new ErrorContextoConsulta(
      CODIGO_ROL_DESCONOCIDO,
      "Tu cuenta no tiene un rol válido para consultar. Comunícate con el área de soporte.",
    );
  }

  const entidad = leerEntidadOperacion(almacenes);
  if (!entidad) {
    throw new ErrorContextoConsulta(
      CODIGO_SIN_ENTIDAD,
      "Tu sesión no tiene una entidad sobre la que consultar. Vuelve a iniciar sesión.",
    );
  }

  // El backend sólo acepta las entidades que autorizó para esta sesión.
  if (!leerEntidadesDisponibles(almacenes).includes(entidad)) {
    throw new ErrorContextoConsulta(
      CODIGO_ENTIDAD_NO_AUTORIZADA,
      "No tienes acceso a la entidad seleccionada. Cámbiala o vuelve a iniciar sesión.",
    );
  }

  // Con una entidad concreta en el token, `X-Entidad` debe ser la misma: otra
  // cosa significa que el almacenamiento quedó desincronizado.
  const activa = leerEntidadActiva(almacenes);
  if (esCodigoEntidad(activa) && activa !== entidad) {
    throw new ErrorContextoConsulta(
      CODIGO_ENTIDAD_INCOHERENTE,
      "La entidad de tu sesión cambió. Vuelve a iniciar sesión para continuar.",
    );
  }

  // El token se exige antes de salir: el cliente HTTP lo adjunta, pero sin él
  // la petición viajaría sin `Authorization` y el backend respondería 401.
  const obtenerToken = dependencias.obtenerToken ?? (() => obtenerTokenAccesoVigente());
  if (!(await obtenerToken())) {
    throw new ErrorContextoConsulta(
      CODIGO_SESION_VENCIDA,
      "Tu sesión venció. Inicia sesión nuevamente para consultar.",
    );
  }

  return { entidad, heredado: false, rol: usuario.rol };
}
