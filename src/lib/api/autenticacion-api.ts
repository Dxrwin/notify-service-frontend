// Cliente de las APIs de acceso. Se mantiene separado del cliente del dashboard
// porque aquí hay que distinguir 200 de 202 y leer cabeceras como Retry-After.
// La URL base sale de la misma fuente que el resto de la aplicación.
import { getBaseURL } from "../../services/http.client";
import { normalizarCorreo } from "../autenticacion/validaciones";
import type {
  EntidadPublica,
  RespuestaApiKey,
  RespuestaMensaje,
  RespuestaRequiereOtp,
  RespuestaToken,
  ResultadoInicioSesion,
  SolicitudCambioContrasena,
  SolicitudCambioEntidad,
  SolicitudInicioSesion,
  SolicitudReenviarOtp,
  SolicitudVerificarOtp,
} from "../../types/autenticacion";
import { errorDeRed, errorRespuestaInesperada, normalizarError } from "./normalizar-error";

type MetodoHttp = "GET" | "POST" | "PUT";

interface OpcionesSolicitud {
  metodo?: MetodoHttp;
  cuerpo?: unknown;
  tokenAcceso?: string;
  senal?: AbortSignal;
}

interface RespuestaCruda {
  estado: number;
  cuerpo: unknown;
}

function esObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === "object" && valor !== null && !Array.isArray(valor);
}

function esTexto(valor: unknown): valor is string {
  return typeof valor === "string" && valor !== "";
}

function esSegundosValidos(valor: unknown): valor is number {
  return typeof valor === "number" && Number.isFinite(valor) && valor > 0;
}

export function esSolicitudAbortada(error: unknown): boolean {
  return esObjeto(error) && error.name === "AbortError";
}

/** UUID v4 para X-Request-ID. `randomUUID` no existe en contextos no seguros. */
export function generarIdSolicitud(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0"));
  return [
    hex.slice(0, 4).join(""),
    hex.slice(4, 6).join(""),
    hex.slice(6, 8).join(""),
    hex.slice(8, 10).join(""),
    hex.slice(10, 16).join(""),
  ].join("-");
}

async function leerCuerpo(respuesta: Response): Promise<unknown> {
  const tipo = respuesta.headers.get("content-type") ?? "";
  if (!tipo.includes("application/json")) return null;
  try {
    return await respuesta.json();
  } catch {
    return null;
  }
}

async function solicitar(ruta: string, opciones: OpcionesSolicitud = {}): Promise<RespuestaCruda> {
  const cabeceras: Record<string, string> = {
    Accept: "application/json",
    "X-Request-ID": generarIdSolicitud(),
  };
  if (opciones.cuerpo !== undefined) cabeceras["Content-Type"] = "application/json";
  if (opciones.tokenAcceso) cabeceras.Authorization = `Bearer ${opciones.tokenAcceso}`;

  let respuesta: Response;
  try {
    respuesta = await fetch(`${getBaseURL()}${ruta}`, {
      method: opciones.metodo ?? "GET",
      headers: cabeceras,
      body: opciones.cuerpo !== undefined ? JSON.stringify(opciones.cuerpo) : undefined,
      signal: opciones.senal,
      cache: "no-store",
    });
  } catch (error) {
    if (esSolicitudAbortada(error)) throw error;
    throw errorDeRed();
  }

  const cuerpo = await leerCuerpo(respuesta);
  if (!respuesta.ok) throw normalizarError(respuesta.status, cuerpo, respuesta.headers);
  return { estado: respuesta.status, cuerpo };
}

export function esRespuestaToken(valor: unknown): valor is RespuestaToken {
  if (!esObjeto(valor)) return false;
  const usuario = valor.usuario;
  return (
    esTexto(valor.token_acceso) &&
    esTexto(valor.token_renovacion) &&
    esSegundosValidos(valor.token_acceso_expira_en) &&
    esSegundosValidos(valor.token_renovacion_expira_en) &&
    esObjeto(usuario) &&
    esTexto(usuario.id) &&
    esTexto(usuario.correo) &&
    typeof usuario.nombre === "string" &&
    esTexto(usuario.rol) &&
    esTexto(usuario.entidad_activa) &&
    Array.isArray(usuario.entidades_disponibles) &&
    typeof usuario.cambio_contrasena_obligatorio === "number"
  );
}

export function esRespuestaRequiereOtp(valor: unknown): valor is RespuestaRequiereOtp {
  return esObjeto(valor) && valor.requiere_otp === true && esTexto(valor.id_desafio_otp);
}

function esEntidadPublica(valor: unknown): valor is EntidadPublica {
  return (
    esObjeto(valor) &&
    esTexto(valor.codigo) &&
    esTexto(valor.nombre) &&
    typeof valor.disponible === "boolean"
  );
}

function exigirMensaje(respuesta: RespuestaCruda): RespuestaMensaje {
  const cuerpo = respuesta.cuerpo;
  return { mensaje: esObjeto(cuerpo) && typeof cuerpo.mensaje === "string" ? cuerpo.mensaje : "" };
}

/** GET /v1/autenticacion/entidades — catálogo público del selector. */
export async function listarEntidades(senal?: AbortSignal): Promise<EntidadPublica[]> {
  const respuesta = await solicitar("/v1/autenticacion/entidades", { senal });
  const cuerpo = respuesta.cuerpo;
  if (!esObjeto(cuerpo) || !Array.isArray(cuerpo.entidades)) {
    throw errorRespuestaInesperada(respuesta.estado);
  }
  return cuerpo.entidades.filter(esEntidadPublica);
}

/**
 * POST /v1/autenticacion/iniciar-sesion.
 * Primero se discrimina por estado HTTP y después se valida la forma del cuerpo:
 * solo un 202 produce un desafío OTP.
 */
export async function iniciarSesion(
  solicitud: SolicitudInicioSesion,
  senal?: AbortSignal,
): Promise<ResultadoInicioSesion> {
  const respuesta = await solicitar("/v1/autenticacion/iniciar-sesion", {
    metodo: "POST",
    cuerpo: {
      correo: normalizarCorreo(solicitud.correo),
      contrasena: solicitud.contrasena,
      codigo_entidad: solicitud.codigo_entidad,
    },
    senal,
  });

  if (respuesta.estado === 200 && esRespuestaToken(respuesta.cuerpo)) {
    return { tipo: "sesion", sesion: respuesta.cuerpo };
  }
  if (respuesta.estado === 202 && esRespuestaRequiereOtp(respuesta.cuerpo)) {
    return { tipo: "otp", desafio: respuesta.cuerpo };
  }
  throw errorRespuestaInesperada(respuesta.estado);
}

/** POST /v1/autenticacion/otp/verificar — `codigo_otp` viaja siempre como texto. */
export async function verificarOtp(
  solicitud: SolicitudVerificarOtp,
  senal?: AbortSignal,
): Promise<RespuestaToken> {
  const respuesta = await solicitar("/v1/autenticacion/otp/verificar", {
    metodo: "POST",
    cuerpo: {
      correo: normalizarCorreo(solicitud.correo),
      id_desafio_otp: solicitud.id_desafio_otp,
      codigo_otp: String(solicitud.codigo_otp),
    },
    senal,
  });
  if (respuesta.estado === 200 && esRespuestaToken(respuesta.cuerpo)) return respuesta.cuerpo;
  throw errorRespuestaInesperada(respuesta.estado);
}

/** POST /v1/autenticacion/otp/reenviar — respuesta neutral 202. */
export async function reenviarOtp(
  solicitud: SolicitudReenviarOtp,
  senal?: AbortSignal,
): Promise<RespuestaMensaje> {
  const respuesta = await solicitar("/v1/autenticacion/otp/reenviar", {
    metodo: "POST",
    cuerpo: {
      correo: normalizarCorreo(solicitud.correo),
      id_desafio_otp: solicitud.id_desafio_otp,
    },
    senal,
  });
  return exigirMensaje(respuesta);
}

/** POST /v1/autenticacion/renovar-sesion — rota el refresh token. */
export async function renovarSesion(
  tokenRenovacion: string,
  senal?: AbortSignal,
): Promise<RespuestaToken> {
  const respuesta = await solicitar("/v1/autenticacion/renovar-sesion", {
    metodo: "POST",
    cuerpo: { token_renovacion: tokenRenovacion },
    senal,
  });
  if (respuesta.estado === 200 && esRespuestaToken(respuesta.cuerpo)) return respuesta.cuerpo;
  throw errorRespuestaInesperada(respuesta.estado);
}

/**
 * POST /v1/autenticacion/cambiar-entidad — reemplaza el contexto operativo de
 * la sesión y rota ambos tokens sin ampliar el vencimiento absoluto.
 * No lleva `X-Entidad`: la entidad solicitada viaja en el cuerpo.
 */
export async function cambiarEntidad(
  tokenAcceso: string,
  solicitud: SolicitudCambioEntidad,
  senal?: AbortSignal,
): Promise<RespuestaToken> {
  const respuesta = await solicitar("/v1/autenticacion/cambiar-entidad", {
    metodo: "POST",
    cuerpo: { codigo_entidad: solicitud.codigo_entidad },
    tokenAcceso,
    senal,
  });
  if (respuesta.estado === 200 && esRespuestaToken(respuesta.cuerpo)) return respuesta.cuerpo;
  throw errorRespuestaInesperada(respuesta.estado);
}

/** POST /v1/autenticacion/cerrar-sesion. */
export async function cerrarSesion(tokenAcceso: string, senal?: AbortSignal): Promise<void> {
  await solicitar("/v1/autenticacion/cerrar-sesion", { metodo: "POST", tokenAcceso, senal });
}

/** PUT /v1/cuenta/mi-cuenta/contrasena — el servidor revoca la sesión al terminar. */
export async function cambiarContrasena(
  tokenAcceso: string,
  solicitud: SolicitudCambioContrasena,
  senal?: AbortSignal,
): Promise<RespuestaMensaje> {
  const respuesta = await solicitar("/v1/cuenta/mi-cuenta/contrasena", {
    metodo: "PUT",
    cuerpo: {
      contrasena_actual: solicitud.contrasena_actual,
      nueva_contrasena: solicitud.nueva_contrasena,
    },
    tokenAcceso,
    senal,
  });
  return exigirMensaje(respuesta);
}

/** POST /v1/auth/verify — acceso heredado; sus errores usan `detail`. */
export async function verificarApiKey(
  apiKey: string,
  senal?: AbortSignal,
): Promise<RespuestaApiKey> {
  const respuesta = await solicitar("/v1/auth/verify", {
    metodo: "POST",
    cuerpo: { api_key: apiKey },
    senal,
  });
  const cuerpo = respuesta.cuerpo;
  if (!esObjeto(cuerpo) || typeof cuerpo.ok !== "boolean") {
    throw errorRespuestaInesperada(respuesta.estado);
  }
  return { ok: cuerpo.ok, message: typeof cuerpo.message === "string" ? cuerpo.message : "" };
}
