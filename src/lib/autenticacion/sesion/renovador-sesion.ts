// Entrega un token de acceso vigente y renueva la sesión cuando hace falta.
//  - renueva 60 s antes del vencimiento calculado;
//  - una sola renovación simultánea en la pestaña (promesa compartida) y entre
//    pestañas (candado de Web Locks); dentro del candado se relee el
//    almacenamiento y sólo se renueva si sigue haciendo falta;
//  - los plazos se cuentan desde que salió la petición, no desde la respuesta;
//  - reemplaza access y refresh token juntos y nunca reutiliza el anterior;
//  - publica la renovación (o el cierre) a las demás pestañas;
//  - ante 401/403/503 limpia la sesión.
//
// En consola sólo se escribe la hora y los dos vencimientos: nunca tokens,
// cuerpos, cabeceras ni el objeto de sesión.
import { renovarSesion } from "../../api/autenticacion-api";
import { esErrorAcceso } from "../../api/normalizar-error";
import type { RespuestaToken } from "../../../types/autenticacion";
import {
  almacenesNavegador,
  avanzarGeneracion,
  guardarSesion,
  haySesionGuardada,
  leerSesion,
  limpiarSesion,
  marcarSesionVencida,
  type Almacenes,
} from "./almacenamiento-sesion";
import { avisarCambioCapacidades } from "../capacidades/capacidades";
import { canalNavegador, candadoNavegador, type CanalSesion, type Candado } from "./canal-sesion";

export const MARGEN_RENOVACION_MS = 60_000;

const ESTADOS_QUE_CIERRAN_SESION = new Set([401, 403, 503]);

export interface DependenciasRenovacion {
  ahora?: () => number;
  renovar?: (tokenRenovacion: string) => Promise<RespuestaToken>;
  almacenes?: Almacenes | null;
  candado?: Candado;
  canal?: CanalSesion;
  /** Registro seguro de una renovación correcta. */
  registrar?: (datos: { hora: string; accesoExpiraEn: string; sesionExpiraEn: string }) => void;
}

/** Qué pasó con una renovación pedida por el supervisor de sesión. */
export type ResultadoRenovacion =
  /** Se renovó aquí. */
  | "renovada"
  /** Ya había un acceso vigente (otra pestaña renovó): no hizo falta. */
  | "vigente"
  /** Falló la red o el servidor: la sesión se conserva para reintentar. */
  | "transitorio"
  /** La sesión ya no sirve: se limpió y hay que volver al acceso. */
  | "cerrada";

interface Resolucion {
  token: string | null;
  resultado: ResultadoRenovacion;
}

let renovacionEnCurso: Promise<Resolucion> | null = null;

function registroSeguro(datos: { hora: string; accesoExpiraEn: string; sesionExpiraEn: string }): void {
  console.info("[sesion] Renovación correcta", datos);
}

function cerrar(almacenes: Almacenes, canal: CanalSesion): void {
  const habia = haySesionGuardada(leerSesion(almacenes));
  limpiarSesion(almacenes);
  marcarSesionVencida(almacenes);
  if (habia) canal.publicar({ tipo: "cerrada" });
}

interface Pedido {
  almacenes: Almacenes;
  ahora: () => number;
  renovar: (tokenRenovacion: string) => Promise<RespuestaToken>;
  canal: CanalSesion;
  registrar: NonNullable<DependenciasRenovacion["registrar"]>;
  /**
   * Cuándo un acceso guardado ya no hace falta renovarlo: con margen si se
   * renueva por vencimiento; cualquier otro token vigente si fue un rechazo.
   */
  sirve: (token: string, expiraEn: number, instante: number) => boolean;
  /** Token a devolver si la renovación falla de forma transitoria. */
  respaldo: (instante: number) => string | null;
}

/** Se ejecuta con el candado tomado: relee, decide y, si hace falta, renueva. */
async function renovarBajoCandado(pedido: Pedido): Promise<Resolucion> {
  const { almacenes, ahora, canal } = pedido;
  const instante = ahora();
  const sesion = leerSesion(almacenes);

  // Otra pestaña pudo renovar mientras se esperaba el candado.
  if (sesion.tokenAcceso && sesion.expiraAccesoEn !== null && pedido.sirve(sesion.tokenAcceso, sesion.expiraAccesoEn, instante)) {
    return { token: sesion.tokenAcceso, resultado: "vigente" };
  }

  const renovable =
    sesion.tokenRenovacion !== null && sesion.expiraRenovacionEn !== null && sesion.expiraRenovacionEn > instante;
  if (!renovable) {
    if (haySesionGuardada(sesion)) cerrar(almacenes, canal);
    return { token: null, resultado: "cerrada" };
  }

  // El token de renovación se lee aquí, dentro del candado: si otra pestaña lo
  // rotó, este es el nuevo y nunca el ya usado.
  const inicioPeticion = ahora();
  try {
    const respuesta = await pedido.renovar(sesion.tokenRenovacion as string);
    guardarSesion(respuesta, { ahora: inicioPeticion, almacenes });
    // La respuesta trae también las capacidades vigentes: los botones se recalculan.
    avisarCambioCapacidades();
    const expiraAccesoEn = inicioPeticion + respuesta.token_acceso_expira_en * 1000;
    const expiraRenovacionEn = inicioPeticion + respuesta.token_renovacion_expira_en * 1000;
    canal.publicar({
      tipo: "renovada",
      generacion: avanzarGeneracion(almacenes),
      usuario: respuesta.usuario,
      tokenAcceso: respuesta.token_acceso,
      expiraAccesoEn,
      expiraRenovacionEn,
    });
    pedido.registrar({
      hora: new Date(ahora()).toISOString(),
      accesoExpiraEn: new Date(expiraAccesoEn).toISOString(),
      sesionExpiraEn: new Date(expiraRenovacionEn).toISOString(),
    });
    return { token: respuesta.token_acceso, resultado: "renovada" };
  } catch (error) {
    if (esErrorAcceso(error) && !ESTADOS_QUE_CIERRAN_SESION.has(error.estado)) {
      // Fallo transitorio (red o 5xx): se conserva la sesión para reintentar después.
      return { token: pedido.respaldo(ahora()), resultado: "transitorio" };
    }
    cerrar(almacenes, canal);
    return { token: null, resultado: "cerrada" };
  }
}

function coordinar(pedido: Pedido, candado: Candado): Promise<Resolucion> {
  if (!renovacionEnCurso) {
    renovacionEnCurso = candado(() => renovarBajoCandado(pedido)).finally(() => {
      renovacionEnCurso = null;
    });
  }
  return renovacionEnCurso;
}

function prepararPedido(
  dependencias: DependenciasRenovacion,
  almacenes: Almacenes,
  sirve: Pedido["sirve"],
  respaldo: Pedido["respaldo"],
): Pedido {
  return {
    almacenes,
    ahora: dependencias.ahora ?? Date.now,
    renovar: dependencias.renovar ?? ((token) => renovarSesion(token)),
    canal: dependencias.canal ?? canalNavegador(),
    registrar: dependencias.registrar ?? registroSeguro,
    sirve,
    respaldo,
  };
}

/**
 * Devuelve el token de acceso a usar en `Authorization: Bearer`, o null si no
 * hay una sesión por cuenta utilizable.
 */
export async function obtenerTokenAccesoVigente(
  dependencias: DependenciasRenovacion = {},
): Promise<string | null> {
  const almacenes = dependencias.almacenes ?? almacenesNavegador();
  if (!almacenes) return null;

  const ahora = dependencias.ahora ?? Date.now;
  const instante = ahora();
  const sesion = leerSesion(almacenes);

  const accesoVigente =
    sesion.tokenAcceso !== null && sesion.expiraAccesoEn !== null && sesion.expiraAccesoEn > instante;
  if (accesoVigente && (sesion.expiraAccesoEn as number) - instante > MARGEN_RENOVACION_MS) {
    return sesion.tokenAcceso;
  }

  const renovable =
    sesion.tokenRenovacion !== null &&
    sesion.expiraRenovacionEn !== null &&
    sesion.expiraRenovacionEn > instante;

  if (!renovable) {
    if (accesoVigente) return sesion.tokenAcceso;
    if (haySesionGuardada(sesion)) cerrar(almacenes, dependencias.canal ?? canalNavegador());
    return null;
  }

  const pedido = prepararPedido(
    dependencias,
    almacenes,
    (_token, expiraEn, ahoraMismo) => expiraEn - ahoraMismo > MARGEN_RENOVACION_MS,
    (ahoraMismo) => {
      const actual = leerSesion(almacenes);
      return actual.tokenAcceso && actual.expiraAccesoEn !== null && actual.expiraAccesoEn > ahoraMismo
        ? actual.tokenAcceso
        : null;
    },
  );
  return (await coordinar(pedido, dependencias.candado ?? candadoNavegador())).token;
}

/**
 * Renovación tras un 401 de una petición protegida.
 *
 * `obtenerTokenAccesoVigente` sólo renueva por vencimiento; esto cubre el caso
 * en que el backend rechaza un token que el cliente creía vigente (revocado,
 * versión de cuenta cambiada). Reglas:
 *  - una sola renovación aunque varias peticiones reciban 401 a la vez;
 *  - si otra petición (u otra pestaña) ya renovó, se devuelve el token nuevo
 *    sin renovar otra vez;
 *  - devuelve null cuando no hay con qué reintentar. Si además se limpió la
 *    sesión, hay que volver al login; si sigue guardada, el fallo fue
 *    transitorio (red o 5xx al renovar).
 *
 * Quien la llama reintenta como mucho una vez: nunca en bucle.
 */
export async function renovarTrasRechazo(
  tokenRechazado: string,
  dependencias: DependenciasRenovacion = {},
): Promise<string | null> {
  const almacenes = dependencias.almacenes ?? almacenesNavegador();
  if (!almacenes) return null;
  if (renovacionEnCurso) return (await renovacionEnCurso).token;

  const pedido = prepararPedido(
    dependencias,
    almacenes,
    (token, expiraEn, ahoraMismo) => token !== tokenRechazado && expiraEn > ahoraMismo,
    // El token actual ya fue rechazado: no sirve de respaldo.
    () => null,
  );
  return (await coordinar(pedido, dependencias.candado ?? candadoNavegador())).token;
}

/**
 * Renovación anticipada que pide el supervisor de sesión (60 s antes del
 * vencimiento, o al volver a la pestaña con menos de 60 s).
 */
export async function renovarAnticipadamente(
  dependencias: DependenciasRenovacion = {},
): Promise<ResultadoRenovacion> {
  const almacenes = dependencias.almacenes ?? almacenesNavegador();
  if (!almacenes) return "cerrada";
  const pedido = prepararPedido(
    dependencias,
    almacenes,
    (_token, expiraEn, ahoraMismo) => expiraEn - ahoraMismo > MARGEN_RENOVACION_MS,
    (ahoraMismo) => {
      const actual = leerSesion(almacenes);
      return actual.tokenAcceso && actual.expiraAccesoEn !== null && actual.expiraAccesoEn > ahoraMismo
        ? actual.tokenAcceso
        : null;
    },
  );
  return (await coordinar(pedido, dependencias.candado ?? candadoNavegador())).resultado;
}
