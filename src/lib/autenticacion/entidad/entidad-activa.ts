// Entidad sobre la que opera la sesión. Es la única fuente de la cabecera
// `X-Entidad` que el backend usa para elegir las credenciales de Kuenta.
//
// Reglas del contrato (docs/contrato-frontend-autenticacion-dashboard.md, §10):
//   - valores admitidos: one2credit | horizonte | coopreser (nunca "todas");
//   - sesión con entidad concreta: la cabecera debe coincidir con la del token;
//   - sesión "todas": la cabecera elige una entidad; sin ella la lectura se
//     agrega y la escritura se rechaza con 403;
//   - API Key heredada: el backend fuerza one2credit, así que no se envía nada.
//
// El valor vive en sessionStorage, no en memoria, para que sobreviva a una
// recarga y para que no haya dos verdades cuando el usuario cambia de entidad.
//
// Este módulo solo LEE. Elegir otra entidad vive en `cambio-entidad.ts`: es
// local y conserva el JWT, porque el backend toma la entidad de `X-Entidad`
// en cada petición y la autoriza contra las asignaciones vigentes.
import {
  CODIGOS_ENTIDAD,
  type CodigoEntidad,
  type SeleccionEntidad,
} from "../../../types/autenticacion";
import {
  almacenesNavegador,
  CLAVES_SESION,
  leerApiKey,
  leerSesion,
  type Almacen,
  type Almacenes,
} from "../sesion/almacenamiento-sesion";

export { CLAVES_CACHE_CONSULTAS, limpiarCacheConsultas } from "../sesion/almacenamiento-sesion";

function leerSeguro(almacen: Almacen, clave: string): string | null {
  try {
    return almacen.getItem(clave);
  } catch {
    return null;
  }
}

export function esCodigoEntidad(valor: unknown): valor is CodigoEntidad {
  return typeof valor === "string" && (CODIGOS_ENTIDAD as readonly string[]).includes(valor);
}

/** Lo que entregó el login: una entidad concreta o "todas". */
export function leerEntidadActiva(
  almacenes: Almacenes | null = almacenesNavegador(),
): SeleccionEntidad | null {
  if (!almacenes) return null;
  const guardada = leerSeguro(almacenes.sesion, CLAVES_SESION.entidadActiva);
  if (esCodigoEntidad(guardada) || guardada === "todas") return guardada;
  // Respaldo para sesiones abiertas antes de que existiera la clave.
  const activa = leerSesion(almacenes).usuario?.entidad_activa;
  return esCodigoEntidad(activa) || activa === "todas" ? activa : null;
}

/** Entidades que el backend autorizó para esta sesión. */
export function leerEntidadesDisponibles(
  almacenes: Almacenes | null = almacenesNavegador(),
): CodigoEntidad[] {
  if (!almacenes) return [];
  const disponibles = leerSesion(almacenes).usuario?.entidades_disponibles ?? [];
  return disponibles.filter(esCodigoEntidad);
}

/** Entidad concreta elegida para operar; null si todavía no hay ninguna. */
export function leerEntidadOperacion(
  almacenes: Almacenes | null = almacenesNavegador(),
): CodigoEntidad | null {
  if (!almacenes) return null;
  const elegida = leerSeguro(almacenes.sesion, CLAVES_SESION.entidadOperacion);
  return esCodigoEntidad(elegida) ? elegida : null;
}

/**
 * Valor de la cabecera `X-Entidad` para la próxima petición, o null si no debe
 * enviarse. Lo consulta `httpRequest` antes de cada llamada.
 */
export function entidadParaPeticion(
  almacenes: Almacenes | null = almacenesNavegador(),
): CodigoEntidad | null {
  if (!almacenes) return null;
  // Acceso heredado: el backend fija one2credit y rechaza cualquier otra.
  if (leerApiKey(almacenes)) return null;

  const elegida = leerEntidadOperacion(almacenes);
  if (elegida) return elegida;

  const activa = leerEntidadActiva(almacenes);
  // Una sesión "todas" sin elección deja que el backend agregue las entidades.
  return esCodigoEntidad(activa) ? activa : null;
}

// ────────────── Generación de contexto y peticiones en vuelo ──────────────
//
// Al cambiar de entidad puede quedar una consulta de la entidad anterior sin
// resolver. Se cancela, y por si la respuesta llega igual, la generación
// permite descartarla: quien consulta anota la generación antes de pedir y
// compara al volver.

let generacion = 0;
const enVuelo = new Set<AbortController>();

/** Identifica el contexto vigente. Cambia en cada cambio de entidad confirmado. */
export function obtenerGeneracion(): number {
  return generacion;
}

/** Apunta una petición empresarial para poder cancelarla. Devuelve cómo soltarla. */
export function registrarPeticionEmpresarial(controlador: AbortController): () => void {
  enVuelo.add(controlador);
  return () => {
    enVuelo.delete(controlador);
  };
}

/** Cancela lo que siga pidiendo datos de la entidad anterior. */
export function cancelarPeticionesEmpresariales(): void {
  const pendientes = [...enVuelo];
  enVuelo.clear();
  for (const controlador of pendientes) {
    try {
      controlador.abort();
    } catch {
      // La petición ya había terminado.
    }
  }
}

// ───────────────────────── Suscripción para React ─────────────────────────

const oyentes = new Set<() => void>();

export function suscribir(oyente: () => void): () => void {
  oyentes.add(oyente);
  return () => {
    oyentes.delete(oyente);
  };
}

/** Instantánea estable para useSyncExternalStore. */
export function obtenerInstantanea(): string {
  return `${leerEntidadActiva() ?? ""}|${leerEntidadOperacion() ?? ""}|${generacion}`;
}

export function instantaneaDelServidor(): string {
  return "||0";
}

/**
 * Entidad de operación contenida en una instantánea. Sirve para que quien ya
 * está suscrito no necesite otra suscripción sólo para saber de qué entidad
 * se trata.
 */
export function entidadDeInstantanea(valor: string): CodigoEntidad | null {
  const operacion = valor.split("|")[1];
  return esCodigoEntidad(operacion) ? operacion : null;
}

/**
 * Publica un cambio de entidad ya confirmado por el backend y persistido.
 * Lo llama únicamente `cambio-entidad.ts`, después de guardar la sesión nueva.
 */
export function publicarCambioDeEntidad(): void {
  generacion += 1;
  for (const oyente of oyentes) oyente();
}
