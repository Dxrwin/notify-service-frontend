// Cliente de las APIs de Configuración (exclusivas de superAdmin).
//
// Va aparte de `httpRequest` porque estas rutas tienen reglas propias:
//  - sólo JWT: nunca API Key ni tokens de Kuenta;
//  - sin `X-Entidad`: las asignaciones viajan en `codigos_entidad`;
//  - sin `X-Request-ID` ni `id_seguimiento`;
//  - ante 401, una renovación compartida y un único reintento;
//  - las escrituras no se reintentan ante red caída o 5xx, porque pudieron
//    confirmarse antes de perderse la respuesta.
import { getBaseURL } from "../../../services/http.client";
import { leerApiKey, haySesionGuardada, leerSesion } from "../../autenticacion/sesion/almacenamiento-sesion";
import {
  obtenerTokenAccesoVigente,
  renovarTrasRechazo,
} from "../../autenticacion/sesion/renovador-sesion";
import {
  ErrorAcceso,
  campoDeFormulario,
  errorDeRed,
  errorRespuestaInesperada,
  normalizarErrorContrato,
} from "../../api/normalizar-error";
import { esSolicitudAbortada } from "../../api/autenticacion-api";
import { CODIGOS_ENTIDAD, type CodigoEntidad } from "../../../types/autenticacion";
import type {
  AccesoLogin,
  ActualizacionUsuario,
  CreacionUsuario,
  EstadoEntidad,
  FiltrosAccesosLogin,
  FiltrosUsuarios,
  ListaUsuarios,
  LoginRestablecido,
  PaginaAccesos,
  RestablecimientoContrasena,
  RolConfiguracion,
  UsuarioAdministrado,
} from "../../../types/configuracion";
import { construirParametrosUsuarios } from "../usuarios/filtros-usuarios";
import { construirParametrosAccesosLogin } from "../usuarios/filtros-accesos-login";

type Metodo = "GET" | "POST" | "PUT" | "PATCH";

export interface OpcionesConfiguracion {
  metodo?: Metodo;
  cuerpo?: unknown;
  /** Query ya serializada, sin `?`. */
  consulta?: string;
  senal?: AbortSignal;
}

/** Inyectables para las pruebas; en el navegador se usan los reales. */
export interface DependenciasConfiguracion {
  obtenerToken?: () => Promise<string | null>;
  renovar?: (tokenRechazado: string) => Promise<string | null>;
  hayApiKey?: () => boolean;
  sesionSigueGuardada?: () => boolean;
}

function esObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === "object" && valor !== null && !Array.isArray(valor);
}

// El contrato de error `{codigo, mensaje, detalles}` es el mismo en todos los
// módulos nuevos; el normalizador vive en `normalizar-error.ts`.
export { campoDeFormulario };
export const normalizarErrorConfiguracion = normalizarErrorContrato;

async function leerJson(respuesta: Response): Promise<unknown> {
  const tipo = respuesta.headers.get("content-type") ?? "";
  if (!tipo.includes("application/json")) return null;
  try {
    return await respuesta.json();
  } catch {
    return null;
  }
}

function errorSesion(): ErrorAcceso {
  return new ErrorAcceso({
    estado: 401,
    codigo: "ACCESO_NO_AUTORIZADO",
    mensaje: "Tu sesión venció. Inicia sesión nuevamente.",
  });
}

/** Petición autenticada a una ruta de Configuración. Devuelve el cuerpo JSON. */
export async function solicitarConfiguracion(
  ruta: string,
  opciones: OpcionesConfiguracion = {},
  dependencias: DependenciasConfiguracion = {},
): Promise<unknown> {
  const hayApiKey = dependencias.hayApiKey ?? (() => leerApiKey() !== null);
  if (hayApiKey()) {
    // La API Key heredada no habilita Configuración; ni se intenta.
    throw new ErrorAcceso({
      estado: 403,
      codigo: "PERMISO_DENEGADO",
      mensaje: "La configuración sólo está disponible con una sesión de superadministrador.",
    });
  }

  const obtenerToken = dependencias.obtenerToken ?? (() => obtenerTokenAccesoVigente());
  const renovar = dependencias.renovar ?? ((token: string) => renovarTrasRechazo(token));
  const sesionSigueGuardada =
    dependencias.sesionSigueGuardada ?? (() => haySesionGuardada(leerSesion()));

  const token = await obtenerToken();
  if (!token) throw errorSesion();

  const metodo = opciones.metodo ?? "GET";
  const url = `${getBaseURL()}${ruta}${opciones.consulta ? `?${opciones.consulta}` : ""}`;

  const enviar = async (tokenAcceso: string): Promise<Response> => {
    const cabeceras: Record<string, string> = {
      Accept: "application/json",
      Authorization: `Bearer ${tokenAcceso}`,
    };
    if (opciones.cuerpo !== undefined) cabeceras["Content-Type"] = "application/json";
    try {
      return await fetch(url, {
        method: metodo,
        headers: cabeceras,
        body: opciones.cuerpo !== undefined ? JSON.stringify(opciones.cuerpo) : undefined,
        signal: opciones.senal,
        cache: "no-store",
      });
    } catch (error) {
      if (esSolicitudAbortada(error)) throw error;
      throw errorDeRed();
    }
  };

  let respuesta = await enviar(token);

  // Un 401 se rechaza antes de procesar nada, así que reintentar es seguro
  // incluso en escrituras. Una sola vez.
  if (respuesta.status === 401) {
    // Una respuesta ya descartada no justifica renovar la sesión.
    if (opciones.senal?.aborted) throw new DOMException("Solicitud cancelada", "AbortError");
    const nuevo = await renovar(token);
    if (!nuevo) {
      // Sesión limpiada: vuelta al login. Sesión intacta: falló la renovación
      // por red o 5xx y no hay por qué echar al usuario.
      if (sesionSigueGuardada()) throw errorDeRed();
      throw normalizarErrorConfiguracion(401, await leerJson(respuesta));
    }
    respuesta = await enviar(nuevo);
  }

  const cuerpo = await leerJson(respuesta);
  if (!respuesta.ok) throw normalizarErrorConfiguracion(respuesta.status, cuerpo);
  return cuerpo;
}

// ── Validación de las respuestas ────────────────────────────────────────────
// Lo que no cumple el contrato se trata como respuesta inesperada en lugar de
// pintarse a medias.

const esBinario = (valor: unknown): valor is 0 | 1 => valor === 0 || valor === 1;
const esTexto = (valor: unknown): valor is string => typeof valor === "string";
const esCodigoEntidad = (valor: unknown): valor is CodigoEntidad =>
  esTexto(valor) && (CODIGOS_ENTIDAD as readonly string[]).includes(valor);

export function esUsuarioAdministrado(valor: unknown): valor is UsuarioAdministrado {
  return (
    esObjeto(valor) &&
    esTexto(valor.id) &&
    esTexto(valor.correo) &&
    esTexto(valor.nombre) &&
    esTexto(valor.codigo_rol) &&
    Array.isArray(valor.entidades) &&
    valor.entidades.every(esCodigoEntidad) &&
    esBinario(valor.activo) &&
    (valor.ultimo_acceso === null || esTexto(valor.ultimo_acceso)) &&
    esBinario(valor.cambio_contrasena_obligatorio) &&
    esTexto(valor.fecha_creacion) &&
    esTexto(valor.fecha_actualizacion)
  );
}

export function esListaUsuarios(valor: unknown): valor is ListaUsuarios {
  return (
    esObjeto(valor) &&
    Array.isArray(valor.elementos) &&
    valor.elementos.every(esUsuarioAdministrado) &&
    Number.isInteger(valor.pagina) &&
    Number.isInteger(valor.tamano) &&
    Number.isInteger(valor.total)
  );
}

export function esRolConfiguracion(valor: unknown): valor is RolConfiguracion {
  return (
    esObjeto(valor) &&
    esTexto(valor.codigo) &&
    esTexto(valor.nombre) &&
    Array.isArray(valor.permisos) &&
    valor.permisos.every(esTexto) &&
    esBinario(valor.activo)
  );
}

export function esEstadoEntidad(valor: unknown): valor is EstadoEntidad {
  return (
    esObjeto(valor) &&
    esCodigoEntidad(valor.codigo) &&
    esTexto(valor.nombre) &&
    esBinario(valor.activo) &&
    typeof valor.integracion_configurada === "boolean" &&
    Number.isInteger(valor.usuarios_asignados)
  );
}

function exigir<T>(cuerpo: unknown, guarda: (valor: unknown) => valor is T, estado = 200): T {
  if (guarda(cuerpo)) return cuerpo;
  throw errorRespuestaInesperada(estado);
}

function exigirLista<T>(cuerpo: unknown, guarda: (valor: unknown) => valor is T): T[] {
  if (Array.isArray(cuerpo) && cuerpo.every(guarda)) return cuerpo;
  throw errorRespuestaInesperada(200);
}

function exigirMensaje(cuerpo: unknown): string {
  if (esObjeto(cuerpo) && esTexto(cuerpo.mensaje)) return cuerpo.mensaje;
  throw errorRespuestaInesperada(200);
}

const RUTA_USUARIOS = "/v1/configuracion/usuarios";

/** El UUID va en la ruta: se codifica para que nunca rompa la URL. */
const rutaUsuario = (id: string) => `${RUTA_USUARIOS}/${encodeURIComponent(id)}`;

// ── Usuarios ────────────────────────────────────────────────────────────────

export async function crearUsuario(
  datos: CreacionUsuario,
  dependencias?: DependenciasConfiguracion,
): Promise<UsuarioAdministrado> {
  const cuerpo = await solicitarConfiguracion(
    RUTA_USUARIOS,
    { metodo: "POST", cuerpo: datos },
    dependencias,
  );
  return exigir(cuerpo, esUsuarioAdministrado, 201);
}

export async function listarUsuarios(
  filtros: FiltrosUsuarios,
  senal?: AbortSignal,
  dependencias?: DependenciasConfiguracion,
): Promise<ListaUsuarios> {
  const cuerpo = await solicitarConfiguracion(
    RUTA_USUARIOS,
    { consulta: construirParametrosUsuarios(filtros), senal },
    dependencias,
  );
  return exigir(cuerpo, esListaUsuarios);
}

export async function consultarUsuario(
  id: string,
  senal?: AbortSignal,
  dependencias?: DependenciasConfiguracion,
): Promise<UsuarioAdministrado> {
  const cuerpo = await solicitarConfiguracion(rutaUsuario(id), { senal }, dependencias);
  return exigir(cuerpo, esUsuarioAdministrado);
}

export async function actualizarUsuario(
  id: string,
  cambios: ActualizacionUsuario,
  dependencias?: DependenciasConfiguracion,
): Promise<UsuarioAdministrado> {
  const cuerpo = await solicitarConfiguracion(
    rutaUsuario(id),
    { metodo: "PATCH", cuerpo: cambios },
    dependencias,
  );
  return exigir(cuerpo, esUsuarioAdministrado);
}

export async function reemplazarEntidadesUsuario(
  id: string,
  codigos: CodigoEntidad[],
  dependencias?: DependenciasConfiguracion,
): Promise<UsuarioAdministrado> {
  // El campo va siempre, también vacío: omitirlo equivale a vaciar.
  const cuerpo = await solicitarConfiguracion(
    `${rutaUsuario(id)}/entidades`,
    { metodo: "PUT", cuerpo: { codigos_entidad: codigos } },
    dependencias,
  );
  return exigir(cuerpo, esUsuarioAdministrado);
}

export async function restablecerContrasenaUsuario(
  id: string,
  datos: RestablecimientoContrasena,
  dependencias?: DependenciasConfiguracion,
): Promise<string> {
  const cuerpo = await solicitarConfiguracion(
    `${rutaUsuario(id)}/contrasena`,
    { metodo: "PUT", cuerpo: datos },
    dependencias,
  );
  return exigirMensaje(cuerpo);
}

// ── Restablecer login ───────────────────────────────────────────────────────
// Ruta propia: un `admin` puede usarla sin administrar usuarios. Como las demás
// de Configuración, va sólo con JWT y sin `X-Entidad`, aunque la entidad activa
// esté seleccionada en la cabecera.

const ROLES_ACCESO_LOGIN: readonly string[] = ["admin", "personal"];

export function esAccesoLogin(valor: unknown): valor is AccesoLogin {
  return (
    esObjeto(valor) &&
    esTexto(valor.id) &&
    esTexto(valor.nombre) &&
    esTexto(valor.correo) &&
    esTexto(valor.codigo_rol) &&
    ROLES_ACCESO_LOGIN.includes(valor.codigo_rol) &&
    Number.isInteger(valor.intentos_login) &&
    (valor.intentos_login as number) >= 0 &&
    esBinario(valor.login_contrasena_bloqueado)
  );
}

export function esPaginaAccesos(valor: unknown): valor is PaginaAccesos {
  return (
    esObjeto(valor) &&
    Array.isArray(valor.elementos) &&
    valor.elementos.every(esAccesoLogin) &&
    Number.isInteger(valor.pagina) &&
    Number.isInteger(valor.tamano) &&
    Number.isInteger(valor.total)
  );
}

/** El estado final lo dice el backend; no se asume que quedó en cero. */
export function esLoginRestablecido(valor: unknown): valor is LoginRestablecido {
  return (
    esObjeto(valor) &&
    esTexto(valor.mensaje) &&
    esTexto(valor.usuario_id) &&
    valor.intentos_login === 0 &&
    valor.login_contrasena_bloqueado === 0
  );
}

export async function listarAccesosLogin(
  filtros: FiltrosAccesosLogin,
  senal?: AbortSignal,
  dependencias?: DependenciasConfiguracion,
): Promise<PaginaAccesos> {
  const cuerpo = await solicitarConfiguracion(
    `${RUTA_USUARIOS}/acceso-login`,
    { consulta: construirParametrosAccesosLogin(filtros), senal },
    dependencias,
  );
  return exigir(cuerpo, esPaginaAccesos);
}

export async function restablecerLoginUsuario(
  id: string,
  dependencias?: DependenciasConfiguracion,
): Promise<LoginRestablecido> {
  const cuerpo = await solicitarConfiguracion(
    `${rutaUsuario(id)}/restablecer-login`,
    { metodo: "POST" },
    dependencias,
  );
  return exigir(cuerpo, esLoginRestablecido);
}

export async function revocarSesionUsuario(
  id: string,
  dependencias?: DependenciasConfiguracion,
): Promise<string> {
  const cuerpo = await solicitarConfiguracion(
    `${rutaUsuario(id)}/revocar-sesion`,
    { metodo: "POST" },
    dependencias,
  );
  return exigirMensaje(cuerpo);
}

// ── Roles y entidades ───────────────────────────────────────────────────────

export async function listarRoles(
  senal?: AbortSignal,
  dependencias?: DependenciasConfiguracion,
): Promise<RolConfiguracion[]> {
  const cuerpo = await solicitarConfiguracion("/v1/configuracion/roles", { senal }, dependencias);
  return exigirLista(cuerpo, esRolConfiguracion);
}

export async function actualizarPermisosPersonal(
  permisos: string[],
  dependencias?: DependenciasConfiguracion,
): Promise<RolConfiguracion> {
  // Reemplaza la lista completa; el campo va siempre, también vacío.
  const cuerpo = await solicitarConfiguracion(
    "/v1/configuracion/roles/personal/permisos",
    { metodo: "PUT", cuerpo: { permisos } },
    dependencias,
  );
  return exigir(cuerpo, esRolConfiguracion);
}

export async function listarEstadoEntidades(
  senal?: AbortSignal,
  dependencias?: DependenciasConfiguracion,
): Promise<EstadoEntidad[]> {
  const cuerpo = await solicitarConfiguracion("/v1/configuracion/entidades", { senal }, dependencias);
  return exigirLista(cuerpo, esEstadoEntidad);
}
