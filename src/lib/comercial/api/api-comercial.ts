// Cliente de /v1/comercial: catálogos, preparación con progreso (POST
// /consultas y sondeo), informes, detalle de fila y exportación.
//
//  - Sesión por cuenta: `Authorization: Bearer <JWT>` y `X-Entidad` con la
//    entidad concreta. Nunca «todas».
//  - API Key heredada: la clave en `Authorization` y SIN `X-Entidad`; el backend
//    la fija en One2Credit.
//  - Ante 401 (sólo JWT): una renovación compartida y un único reintento.
//  - Cada petición se registra como empresarial: un cambio de entidad la cancela.
//  - Errores `{codigo, mensaje, detalles}` sin identificador de seguimiento.
import { getBaseURL } from "../../../services/http.client";
import { esSolicitudAbortada } from "../../api/autenticacion-api";
import {
  ErrorAcceso,
  errorDeRed,
  errorRespuestaInesperada,
  normalizarErrorContrato,
} from "../../api/normalizar-error";
import { haySesionGuardada, leerSesion } from "../../autenticacion/sesion/almacenamiento-sesion";
import { registrarPeticionEmpresarial } from "../../autenticacion/entidad/entidad-activa";
import { obtenerTokenAccesoVigente, renovarTrasRechazo } from "../../autenticacion/sesion/renovador-sesion";
import type { CodigoEntidad } from "../../../types/autenticacion";
import type {
  ArchivoExportado,
  CatalogoAsesores,
  ConsultaPreparada,
  DetalleConsulta,
  CatalogoUniversidades,
  Cosecha,
  CumplimientoCosecha,
  DatosCosecha,
  DesgloseSolicitudes,
  Distribucion,
  EvolucionSolicitudes,
  FiltrosAplicados,
  FiltrosConsulta,
  ManifiestoComponentes,
  MetaCosecha,
} from "../../../types/comercial";

const BASE = "/v1/comercial";

/** Con quién se pregunta: lo resuelve `exigirContextoConsulta`. */
export interface Credencial {
  /** null sólo con API Key heredada. */
  entidad: CodigoEntidad | null;
  apiKey: string | null;
}

export interface DependenciasComercial {
  obtenerToken?: () => Promise<string | null>;
  renovar?: (tokenRechazado: string) => Promise<string | null>;
  sesionSigueGuardada?: () => boolean;
}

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

/** Método y cuerpo (JSON o multipart); sin esto la petición es un GET. */
interface Envio {
  metodo: "GET" | "POST" | "PUT";
  cuerpo?: unknown;
  /** Multipart: el navegador pone el `Content-Type` con su boundary. */
  formulario?: FormData;
}

async function pedir(
  recurso: string,
  query: string,
  credencial: Credencial,
  senal: AbortSignal | undefined,
  dependencias: DependenciasComercial,
  envio: Envio = { metodo: "GET" },
): Promise<Response> {
  const url = `${getBaseURL()}${BASE}${recurso}${query ? `?${query}` : ""}`;

  // Un cambio de entidad cancela todo lo empresarial en vuelo.
  const controlador = new AbortController();
  const soltar = registrarPeticionEmpresarial(controlador);
  const alAbortar = () => controlador.abort();
  if (senal?.aborted) controlador.abort();
  else senal?.addEventListener("abort", alAbortar, { once: true });

  const enviar = async (autorizacion: string): Promise<Response> => {
    const cabeceras: Record<string, string> = { Accept: "application/json", Authorization: autorizacion };
    if (credencial.entidad) cabeceras["X-Entidad"] = credencial.entidad;
    const cuerpo = envio.formulario ?? (envio.cuerpo === undefined ? undefined : JSON.stringify(envio.cuerpo));
    if (typeof cuerpo === "string") cabeceras["Content-Type"] = "application/json";
    try {
      return await fetch(url, {
        method: envio.metodo,
        headers: cabeceras,
        body: cuerpo,
        signal: controlador.signal,
        cache: "no-store",
      });
    } catch (error) {
      if (esSolicitudAbortada(error) || controlador.signal.aborted) {
        throw new DOMException("Solicitud cancelada", "AbortError");
      }
      throw errorDeRed();
    }
  };

  try {
    if (credencial.apiKey) return await enviar(`Bearer ${credencial.apiKey}`);

    if (!credencial.entidad) {
      throw new ErrorAcceso({
        estado: 422,
        codigo: "ENCABEZADO_ENTIDAD_INVALIDO",
        mensaje: "Elige una entidad concreta.",
      });
    }
    const obtenerToken = dependencias.obtenerToken ?? (() => obtenerTokenAccesoVigente());
    const token = await obtenerToken();
    if (!token) throw errorSesion();

    const respuesta = await enviar(`Bearer ${token}`);
    if (respuesta.status !== 401) return respuesta;

    // Un 401 se rechaza antes de procesar: reintentar una vez es seguro.
    if (controlador.signal.aborted) throw new DOMException("Solicitud cancelada", "AbortError");
    const renovar = dependencias.renovar ?? ((rechazado: string) => renovarTrasRechazo(rechazado));
    const nuevo = await renovar(token);
    if (!nuevo) {
      const sigue = dependencias.sesionSigueGuardada ?? (() => haySesionGuardada(leerSesion()));
      if (sigue()) throw errorDeRed();
      return respuesta;
    }
    return await enviar(`Bearer ${nuevo}`);
  } finally {
    soltar();
    senal?.removeEventListener("abort", alAbortar);
  }
}

interface OpcionesSolicitud {
  envio?: Envio;
  /** Estados que son éxito. Por defecto sólo 200 (un 202 de la preparación también lo es). */
  aceptados?: readonly number[];
}

async function solicitarRespuesta(
  recurso: string,
  query: string,
  credencial: Credencial,
  senal: AbortSignal | undefined,
  dependencias: DependenciasComercial = {},
  opciones: OpcionesSolicitud = {},
): Promise<Response> {
  const respuesta = await pedir(recurso, query, credencial, senal, dependencias, opciones.envio);
  // Sólo un estado aceptado es un resultado; cualquier otra cosa se lee como error JSON.
  if (!(opciones.aceptados ?? [200]).includes(respuesta.status)) {
    throw normalizarErrorContrato(respuesta.status, await leerJson(respuesta), respuesta.headers);
  }
  return respuesta;
}

async function solicitar(
  recurso: string,
  query: string,
  credencial: Credencial,
  senal: AbortSignal | undefined,
  dependencias: DependenciasComercial = {},
  opciones: OpcionesSolicitud = {},
): Promise<unknown> {
  const respuesta = await solicitarRespuesta(recurso, query, credencial, senal, dependencias, opciones);
  const cuerpo = await leerJson(respuesta);
  if (cuerpo === null) throw errorRespuestaInesperada(respuesta.status);
  return cuerpo;
}

// ── Validación mínima de forma ──────────────────────────────────────────────
// Lo que no cumple el contrato no se pinta a medias.

function esObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === "object" && valor !== null && !Array.isArray(valor);
}

function esTotales(valor: unknown): boolean {
  return (
    esObjeto(valor) &&
    typeof valor.cantidad_creditos_desembolsados === "number" &&
    typeof valor.total_solicitudes === "number" &&
    Array.isArray(valor.desembolsos) &&
    esObjeto(valor.estadisticas_cantidades)
  );
}

function esFiltros(valor: unknown): valor is FiltrosAplicados {
  return (
    esObjeto(valor) &&
    typeof valor.fecha_desde === "string" &&
    typeof valor.fecha_hasta === "string" &&
    Array.isArray(valor.estados) &&
    typeof valor.agrupacion === "string"
  );
}

function exigir<T>(cuerpo: unknown, valido: boolean): T {
  if (!valido) throw errorRespuestaInesperada(200);
  return cuerpo as T;
}

// ── Operaciones ─────────────────────────────────────────────────────────────

export async function consultarAsesores(
  credencial: Credencial,
  senal?: AbortSignal,
  dependencias?: DependenciasComercial,
): Promise<CatalogoAsesores> {
  const cuerpo = await solicitar("/asesores", "", credencial, senal, dependencias);
  return exigir(cuerpo, esObjeto(cuerpo) && Array.isArray(cuerpo.asesores));
}

export async function consultarUniversidades(
  credencial: Credencial,
  senal?: AbortSignal,
  dependencias?: DependenciasComercial,
): Promise<CatalogoUniversidades> {
  const cuerpo = await solicitar("/universidades", "", credencial, senal, dependencias);
  return exigir(cuerpo, esObjeto(cuerpo) && Array.isArray(cuerpo.universidades));
}

export async function consultarEvolucion(
  query: string,
  credencial: Credencial,
  senal?: AbortSignal,
  dependencias?: DependenciasComercial,
): Promise<EvolucionSolicitudes> {
  const cuerpo = await solicitar("/solicitudes/evolucion", query, credencial, senal, dependencias);
  return exigir(
    cuerpo,
    esTotales(cuerpo) &&
      esObjeto(cuerpo) &&
      esFiltros(cuerpo.filtros) &&
      Array.isArray(cuerpo.serie) &&
      cuerpo.serie.every((punto) => esTotales(punto) && esObjeto(punto) && typeof punto.inicio === "string"),
  );
}

export async function consultarDesglose(
  query: string,
  credencial: Credencial,
  senal?: AbortSignal,
  dependencias?: DependenciasComercial,
): Promise<DesgloseSolicitudes> {
  const cuerpo = await solicitar("/solicitudes", query, credencial, senal, dependencias);
  return exigir(
    cuerpo,
    esTotales(cuerpo) &&
      esObjeto(cuerpo) &&
      esFiltros(cuerpo.filtros) &&
      Array.isArray(cuerpo.creditos) &&
      typeof cuerpo.total === "number" &&
      typeof cuerpo.pagina === "number" &&
      Array.isArray(cuerpo.advertencias),
  );
}

export async function consultarDistribucion(
  query: string,
  credencial: Credencial,
  senal?: AbortSignal,
  dependencias?: DependenciasComercial,
): Promise<Distribucion> {
  const cuerpo = await solicitar("/solicitudes/distribucion", query, credencial, senal, dependencias);
  return exigir(
    cuerpo,
    esTotales(cuerpo) &&
      esObjeto(cuerpo) &&
      Array.isArray(cuerpo.asesores) &&
      Array.isArray(cuerpo.universidades) &&
      Array.isArray(cuerpo.asesores_universidades),
  );
}

// ── Preparación con progreso ────────────────────────────────────────────────

const ESTADOS_PREPARACION = new Set(["pendiente", "cargando", "lista", "error"]);

function esPreparada(valor: unknown): valor is ConsultaPreparada {
  return (
    esObjeto(valor) &&
    typeof valor.consulta_id === "string" &&
    valor.consulta_id !== "" &&
    typeof valor.estado === "string" &&
    ESTADOS_PREPARACION.has(valor.estado) &&
    typeof valor.paginas_leidas === "number" &&
    typeof valor.registros_examinados === "number" &&
    typeof valor.segundos_transcurridos === "number" &&
    esFiltros(valor.filtros)
  );
}

/**
 * POST /consultas. Prepara (o reutiliza) el conjunto de créditos de los
 * filtros temporales. 200 = lista; 202 = pendiente o en curso. Nunca lleva
 * `consulta_id` en el cuerpo. `actualizar` crea una versión nueva sin
 * invalidar la anterior.
 */
export async function prepararConsulta(
  filtros: FiltrosConsulta,
  actualizar: boolean,
  credencial: Credencial,
  senal?: AbortSignal,
  dependencias?: DependenciasComercial,
): Promise<ConsultaPreparada> {
  const cuerpo: Record<string, unknown> = { ...filtros };
  delete cuerpo.consulta_id;
  if (actualizar) cuerpo.actualizar = true;
  const respuesta = await solicitar("/consultas", "", credencial, senal, dependencias, {
    envio: { metodo: "POST", cuerpo },
    aceptados: [200, 202],
  });
  return exigir(respuesta, esPreparada(respuesta));
}

/** GET /consultas/{id}: progreso real; un 200 con `estado: "error"` también es un fallo. */
export async function consultarProgreso(
  consultaId: string,
  credencial: Credencial,
  senal?: AbortSignal,
  dependencias?: DependenciasComercial,
): Promise<ConsultaPreparada> {
  const cuerpo = await solicitar(`/consultas/${encodeURIComponent(consultaId)}`, "", credencial, senal, dependencias);
  return exigir(cuerpo, esPreparada(cuerpo));
}

/** GET /consultas/{id}/creditos/{credito}: detalle de una fila al expandirla. */
export async function consultarDetalle(
  consultaId: string,
  creditoId: string,
  credencial: Credencial,
  senal?: AbortSignal,
  dependencias?: DependenciasComercial,
): Promise<DetalleConsulta> {
  const ruta = `/consultas/${encodeURIComponent(consultaId)}/creditos/${encodeURIComponent(creditoId)}`;
  const cuerpo = await solicitar(ruta, "", credencial, senal, dependencias);
  return exigir(
    cuerpo,
    esObjeto(cuerpo) &&
      esObjeto(cuerpo.credito) &&
      typeof cuerpo.credito.id_credito === "string" &&
      Array.isArray(cuerpo.advertencias),
  );
}

// ── Exportación ─────────────────────────────────────────────────────────────

/**
 * Nombre del archivo desde `Content-Disposition` (`filename*` o `filename`).
 * Se limpia de rutas y caracteres de control.
 */
export function nombreDeDisposicion(cabecera: string | null, porDefecto: string): string {
  if (!cabecera) return porDefecto;
  let nombre: string | null = null;
  const extendido = /filename\*\s*=\s*(?:UTF-8|utf-8)''([^;]+)/.exec(cabecera);
  if (extendido) {
    try {
      nombre = decodeURIComponent(extendido[1].trim());
    } catch {
      nombre = null;
    }
  }
  if (!nombre) {
    const simple = /filename\s*=\s*("([^"]*)"|[^;]+)/.exec(cabecera);
    nombre = simple ? (simple[2] ?? simple[1]).trim() : null;
  }
  const limpio = (nombre ?? "").replace(/[\\/\u0000-\u001f]/g, "").trim();
  return limpio || porDefecto;
}

function filtrosDeCabecera(valor: string | null): FiltrosAplicados | null {
  if (!valor) return null;
  try {
    const leido: unknown = JSON.parse(valor);
    return esFiltros(leido) ? leido : null;
  } catch {
    return null;
  }
}

export async function exportarSolicitudes(
  query: string,
  credencial: Credencial,
  senal?: AbortSignal,
  dependencias?: DependenciasComercial,
): Promise<ArchivoExportado> {
  const respuesta = await solicitarRespuesta("/solicitudes/exportar", query, credencial, senal, dependencias);
  const formato = new URLSearchParams(query).get("formato") ?? "xlsx";
  return {
    blob: await respuesta.blob(),
    nombre: nombreDeDisposicion(respuesta.headers.get("Content-Disposition"), `colocacion.${formato}`),
    filtros: filtrosDeCabecera(respuesta.headers.get("X-Filtros-Comercial")),
  };
}

/**
 * Entrega el archivo al navegador y libera la URL de objeto. Sólo se llama
 * con un 200: un error nunca llega aquí.
 */
export function descargarArchivo(archivo: ArchivoExportado): void {
  const url = URL.createObjectURL(archivo.blob);
  const enlace = document.createElement("a");
  enlace.href = url;
  enlace.download = archivo.nombre;
  enlace.rel = "noopener";
  document.body.appendChild(enlace);
  enlace.click();
  enlace.remove();
  // Se libera con holgura: algunos navegadores leen la URL de objeto después del clic.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

// ── Exportación por componentes ─────────────────────────────────────────────

/** Tipos que se aceptan como archivo. Cualquier otro no se guarda. */
export const TIPOS_DESCARGA = [
  "text/csv",
  "text/html",
  "application/zip",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
] as const;

/** Error local: el servidor respondió 200 con un tipo que no es un archivo esperado. */
export function errorFormatoDescarga(): ErrorAcceso {
  return new ErrorAcceso({
    estado: 200,
    codigo: "FORMATO_DESCARGA_INESPERADO",
    mensaje: "El servidor devolvió un formato de archivo inesperado.",
    reintentable: false,
  });
}

/**
 * POST /solicitudes/exportar-componentes (multipart). `manifiesto` viaja como
 * texto JSON y cada PNG como parte con el nombre declarado en `imagen`. Un
 * JSON, aun con 200, es un error: nunca se guarda como archivo.
 */
export async function exportarComponentes(
  manifiesto: ManifiestoComponentes,
  capturas: ReadonlyMap<string, Blob>,
  credencial: Credencial,
  senal?: AbortSignal,
  dependencias?: DependenciasComercial,
): Promise<ArchivoExportado> {
  const formulario = new FormData();
  formulario.append("manifiesto", JSON.stringify(manifiesto));
  for (const [nombre, png] of capturas) formulario.append(nombre, png, `${nombre}.png`);
  const respuesta = await pedir("/solicitudes/exportar-componentes", "", credencial, senal, dependencias ?? {}, {
    metodo: "POST",
    formulario,
  });
  const tipo = respuesta.headers.get("Content-Type") ?? "";
  if (respuesta.status !== 200 || tipo.includes("application/json")) {
    throw normalizarErrorContrato(respuesta.status, await leerJson(respuesta), respuesta.headers);
  }
  const mime = tipo.split(";")[0].trim().toLowerCase();
  if (!(TIPOS_DESCARGA as readonly string[]).includes(mime)) throw errorFormatoDescarga();
  const blob = await respuesta.blob();
  if (senal?.aborted) throw new DOMException("Solicitud cancelada", "AbortError");
  const extension =
    mime === "application/zip" ? "zip" : mime === "text/csv" ? "csv" : mime === "text/html" ? "html" : "xlsx";
  return {
    blob,
    nombre: nombreDeDisposicion(respuesta.headers.get("Content-Disposition"), `comercial.${extension}`),
    filtros: filtrosDeCabecera(respuesta.headers.get("X-Filtros-Comercial")),
  };
}

// ── Cosechas, metas y cumplimiento ──────────────────────────────────────────

function esCosecha(valor: unknown): valor is Cosecha {
  return (
    esObjeto(valor) &&
    typeof valor.id === "number" &&
    typeof valor.codigo === "string" &&
    typeof valor.fecha_desde === "string" &&
    typeof valor.fecha_hasta === "string"
  );
}

function esMeta(valor: unknown): valor is MetaCosecha {
  return (
    esObjeto(valor) &&
    esCosecha(valor.cosecha) &&
    typeof valor.entidad === "string" &&
    (valor.monto === null || typeof valor.monto === "string")
  );
}

function esCumplimiento(valor: unknown): valor is CumplimientoCosecha {
  return (
    esMeta(valor) &&
    esObjeto(valor) &&
    (valor.monto_desembolsado_cop === null || typeof valor.monto_desembolsado_cop === "string") &&
    (valor.porcentaje_cumplimiento === null || typeof valor.porcentaje_cumplimiento === "string") &&
    typeof valor.cantidad_creditos_cop === "number" &&
    typeof valor.cantidad_sin_importe_cop === "number" &&
    typeof valor.cantidad_otras_monedas === "number" &&
    esObjeto(valor.evolucion) &&
    esTotales(valor.evolucion) &&
    esFiltros(valor.evolucion.filtros) &&
    Array.isArray(valor.evolucion.serie)
  );
}

/** GET /cosechas: catálogo común, de la fecha más reciente a la más antigua. */
export async function listarCosechas(
  credencial: Credencial,
  senal?: AbortSignal,
  dependencias?: DependenciasComercial,
): Promise<Cosecha[]> {
  const cuerpo = await solicitar("/cosechas", "", credencial, senal, dependencias);
  return exigir(cuerpo, Array.isArray(cuerpo) && cuerpo.every(esCosecha));
}

/** POST /cosechas (201). Una escritura nunca se reintenta sola. */
export async function crearCosecha(
  datos: DatosCosecha,
  credencial: Credencial,
  senal?: AbortSignal,
  dependencias?: DependenciasComercial,
): Promise<Cosecha> {
  const cuerpo = await solicitar("/cosechas", "", credencial, senal, dependencias, {
    envio: { metodo: "POST", cuerpo: datos },
    aceptados: [201],
  });
  return exigir(cuerpo, esCosecha(cuerpo));
}

/** PUT /cosechas/{id} con el cuerpo completo (200). */
export async function editarCosecha(
  id: number,
  datos: DatosCosecha,
  credencial: Credencial,
  senal?: AbortSignal,
  dependencias?: DependenciasComercial,
): Promise<Cosecha> {
  const cuerpo = await solicitar(`/cosechas/${encodeURIComponent(String(id))}`, "", credencial, senal, dependencias, {
    envio: { metodo: "PUT", cuerpo: datos },
  });
  return exigir(cuerpo, esCosecha(cuerpo));
}

/** GET /cosechas/{id}/meta de la entidad de `X-Entidad`. */
export async function consultarMeta(
  id: number,
  credencial: Credencial,
  senal?: AbortSignal,
  dependencias?: DependenciasComercial,
): Promise<MetaCosecha> {
  const cuerpo = await solicitar(`/cosechas/${encodeURIComponent(String(id))}/meta`, "", credencial, senal, dependencias);
  return exigir(cuerpo, esMeta(cuerpo));
}

/** PUT /cosechas/{id}/meta: `monto` como cadena decimal con punto y sin miles. */
export async function guardarMeta(
  id: number,
  monto: string,
  credencial: Credencial,
  senal?: AbortSignal,
  dependencias?: DependenciasComercial,
): Promise<MetaCosecha> {
  const cuerpo = await solicitar(`/cosechas/${encodeURIComponent(String(id))}/meta`, "", credencial, senal, dependencias, {
    envio: { metodo: "PUT", cuerpo: { monto } },
  });
  return exigir(cuerpo, esMeta(cuerpo));
}

/** GET /cosechas/{id}/cumplimiento?consulta_id=…: compara la meta con la consulta preparada. */
export async function consultarCumplimiento(
  id: number,
  consultaId: string,
  credencial: Credencial,
  senal?: AbortSignal,
  dependencias?: DependenciasComercial,
): Promise<CumplimientoCosecha> {
  const query = new URLSearchParams({ consulta_id: consultaId }).toString();
  const cuerpo = await solicitar(
    `/cosechas/${encodeURIComponent(String(id))}/cumplimiento`,
    query,
    credencial,
    senal,
    dependencias,
  );
  return exigir(cuerpo, esCumplimiento(cuerpo));
}

export { esSolicitudAbortada };

