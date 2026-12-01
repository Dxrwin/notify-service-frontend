// Normaliza los dos contratos de error del backend en un único error tipado:
//  - contrato uniforme nuevo: { codigo, mensaje, id_seguimiento, detalles }
//  - contrato heredado (API Key / FastAPI): { detail: string | [{ loc, msg, type }] }
import type { DetalleValidacion } from "../../types/autenticacion";

export const CODIGO_ERROR_RED = "ERROR_RED";
export const CODIGO_RESPUESTA_INESPERADA = "RESPUESTA_INESPERADA";
export const CODIGO_ERROR_HEREDADO = "ERROR_HEREDADO";

export interface DatosErrorAcceso {
  estado: number;
  codigo: string;
  mensaje: string;
  idSeguimiento?: string | null;
  detalles?: DetalleValidacion[];
  reintentarEnSegundos?: number | null;
  /** `reintentable` del cuerpo de error, cuando el backend lo envía. */
  reintentable?: boolean | null;
}

export class ErrorAcceso extends Error {
  /** Estado HTTP. 0 significa que no hubo respuesta (red, CORS, servidor caído). */
  readonly estado: number;
  /** Código estable del backend o uno sintético del cliente. */
  readonly codigo: string;
  readonly idSeguimiento: string | null;
  readonly detalles: DetalleValidacion[];
  /** Segundos indicados por `Retry-After`, cuando el navegador puede leerlo. */
  readonly reintentarEnSegundos: number | null;
  /**
   * Lo que dijo el servidor sobre repetir la petición: true, false, o null si
   * no lo dijo (errores de red, contrato heredado). Sólo true autoriza un
   * reintento automático.
   */
  readonly reintentable: boolean | null;

  constructor(datos: DatosErrorAcceso) {
    super(datos.mensaje);
    this.name = "ErrorAcceso";
    this.estado = datos.estado;
    this.codigo = datos.codigo;
    this.idSeguimiento = datos.idSeguimiento ?? null;
    this.detalles = datos.detalles ?? [];
    this.reintentarEnSegundos = datos.reintentarEnSegundos ?? null;
    this.reintentable = datos.reintentable ?? null;
  }
}

export function esErrorAcceso(valor: unknown): valor is ErrorAcceso {
  return valor instanceof ErrorAcceso;
}

type LectorCabeceras = { get(nombre: string): string | null };

function esObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === "object" && valor !== null && !Array.isArray(valor);
}

function textoNoVacio(valor: unknown): string | null {
  return typeof valor === "string" && valor.trim() !== "" ? valor : null;
}

export function mensajePorEstado(estado: number): string {
  if (estado === 0) {
    return "No se pudo conectar con el servidor. Verifica tu conexión e inténtalo de nuevo.";
  }
  if (estado === 401) return "No fue posible validar el acceso.";
  if (estado === 403) return "No tienes permisos para realizar esta operación.";
  if (estado === 422) return "La solicitud contiene datos inválidos.";
  if (estado === 429) return "Se alcanzó el límite de solicitudes. Intenta más tarde.";
  if (estado >= 500) {
    return "El servicio no está disponible en este momento. Inténtalo de nuevo más tarde.";
  }
  return "No fue posible completar la operación.";
}

/** `body.correo` o `["body", "api_key"]` → nombre simple del campo. */
export function normalizarCampo(campo: unknown): string {
  if (Array.isArray(campo)) {
    const utiles = campo.filter(
      (parte): parte is string => typeof parte === "string" && parte !== "body",
    );
    return utiles.length > 0 ? utiles[utiles.length - 1] : "";
  }
  if (typeof campo !== "string") return "";
  const partes = campo.split(".").filter((parte) => parte !== "" && parte !== "body");
  return partes.length > 0 ? partes[partes.length - 1] : "";
}

/** Interpreta `Retry-After` en segundos o como fecha HTTP. Devuelve null si no es legible. */
export function leerReintento(
  cabeceras: LectorCabeceras | null | undefined,
  ahora: number = Date.now(),
): number | null {
  const valor = cabeceras?.get("Retry-After");
  if (!valor) return null;
  const texto = valor.trim();
  if (/^\d+$/.test(texto)) return Math.max(1, Number(texto));
  const fecha = Date.parse(texto);
  if (Number.isNaN(fecha)) return null;
  return Math.max(1, Math.ceil((fecha - ahora) / 1000));
}

function detallesUniformes(valor: unknown): DetalleValidacion[] {
  if (!Array.isArray(valor)) return [];
  const detalles: DetalleValidacion[] = [];
  for (const elemento of valor) {
    if (!esObjeto(elemento)) continue;
    const campo = normalizarCampo(elemento.campo);
    if (!campo) continue;
    detalles.push({
      campo,
      mensaje: textoNoVacio(elemento.mensaje) ?? "",
      tipo: textoNoVacio(elemento.tipo) ?? "",
    });
  }
  return detalles;
}

function detallesHeredados(valor: unknown): DetalleValidacion[] {
  if (!Array.isArray(valor)) return [];
  const detalles: DetalleValidacion[] = [];
  for (const elemento of valor) {
    if (!esObjeto(elemento)) continue;
    const campo = normalizarCampo(elemento.loc);
    if (!campo) continue;
    detalles.push({
      campo,
      mensaje: textoNoVacio(elemento.msg) ?? "",
      tipo: textoNoVacio(elemento.type) ?? "",
    });
  }
  return detalles;
}

/**
 * Convierte cualquier respuesta no exitosa en `ErrorAcceso`.
 * Nunca conserva el cuerpo completo: solo los campos del contrato.
 */
export function normalizarError(
  estado: number,
  cuerpo: unknown,
  cabeceras?: LectorCabeceras | null,
): ErrorAcceso {
  const reintentarEnSegundos = leerReintento(cabeceras);
  const seguimientoCabecera = textoNoVacio(cabeceras?.get("X-Request-ID"));

  if (esObjeto(cuerpo) && textoNoVacio(cuerpo.codigo)) {
    return new ErrorAcceso({
      estado,
      codigo: String(cuerpo.codigo),
      mensaje: textoNoVacio(cuerpo.mensaje) ?? mensajePorEstado(estado),
      idSeguimiento: textoNoVacio(cuerpo.id_seguimiento) ?? seguimientoCabecera,
      detalles: detallesUniformes(cuerpo.detalles),
      reintentarEnSegundos,
    });
  }

  if (esObjeto(cuerpo) && "detail" in cuerpo) {
    const detalle = cuerpo.detail;
    return new ErrorAcceso({
      estado,
      codigo: estado === 422 ? "ENTRADA_INVALIDA" : CODIGO_ERROR_HEREDADO,
      mensaje: textoNoVacio(detalle) ?? mensajePorEstado(estado),
      idSeguimiento: seguimientoCabecera,
      detalles: detallesHeredados(detalle),
      reintentarEnSegundos,
    });
  }

  return new ErrorAcceso({
    estado,
    codigo: CODIGO_RESPUESTA_INESPERADA,
    mensaje: mensajePorEstado(estado),
    idSeguimiento: seguimientoCabecera,
    reintentarEnSegundos,
  });
}

export function errorDeRed(): ErrorAcceso {
  return new ErrorAcceso({
    estado: 0,
    codigo: CODIGO_ERROR_RED,
    mensaje: mensajePorEstado(0),
  });
}

export function errorRespuestaInesperada(estado: number): ErrorAcceso {
  return new ErrorAcceso({
    estado,
    codigo: CODIGO_RESPUESTA_INESPERADA,
    mensaje: "El servidor devolvió una respuesta que no coincide con el contrato esperado.",
  });
}

const PREFIJOS_UBICACION = new Set(["body", "query", "path", "header"]);

/**
 * `codigos_entidad.0` → `codigos_entidad`; `query.activo` → `activo`.
 * A diferencia de `normalizarCampo`, se queda con el primer tramo útil: en una
 * lista el último es el índice y no sirve para señalar el campo.
 */
export function campoDeFormulario(campo: unknown): string {
  const partes = Array.isArray(campo)
    ? campo.map(String)
    : typeof campo === "string"
      ? campo.split(".")
      : [];
  const util = partes.find((parte) => parte !== "" && !PREFIJOS_UBICACION.has(parte) && !/^\d+$/.test(parte));
  return util ?? "";
}

/**
 * Error del contrato `{codigo, mensaje, detalles}` de los módulos nuevos
 * (Configuración, Comercial). Nunca conserva un identificador de seguimiento:
 * no se lee `X-Request-ID` ni `id_seguimiento`.
 */
export function normalizarErrorContrato(
  estado: number,
  cuerpo: unknown,
  cabeceras?: LectorCabeceras | null,
): ErrorAcceso {
  const base = normalizarError(estado, cuerpo, null);
  const crudos = esObjeto(cuerpo) && Array.isArray(cuerpo.detalles) ? cuerpo.detalles : [];
  const detalles: DetalleValidacion[] = [];
  for (const elemento of crudos) {
    if (!esObjeto(elemento)) continue;
    const campo = campoDeFormulario(elemento.campo);
    if (!campo) continue;
    detalles.push({
      campo,
      mensaje: textoNoVacio(elemento.mensaje) ?? "",
      tipo: textoNoVacio(elemento.tipo) ?? "",
    });
  }
  return new ErrorAcceso({
    estado: base.estado,
    codigo: base.codigo,
    mensaje: base.message,
    idSeguimiento: null,
    detalles,
    // De las cabeceras sólo se lee `Retry-After` (409 en preparación, 503 sin capacidad).
    reintentarEnSegundos: leerReintento(cabeceras),
    reintentable: esObjeto(cuerpo) && typeof cuerpo.reintentable === "boolean" ? cuerpo.reintentable : null,
  });
}
