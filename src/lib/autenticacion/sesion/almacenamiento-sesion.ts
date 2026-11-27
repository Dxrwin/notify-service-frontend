// Persistencia de la sesión según el requisito vigente:
//   sessionStorage → token de acceso, su vencimiento y el usuario
//   localStorage   → token de renovación y su vencimiento absoluto
// Nunca se guardan contraseña, OTP ni cuerpos de error.
import type { RespuestaToken, UsuarioSesion } from "../../../types/autenticacion";

export const CLAVES_SESION = {
  tokenAcceso: "one2notify.token_acceso",
  expiraAccesoEn: "one2notify.expira_acceso_en",
  usuario: "one2notify.usuario",
  tokenRenovacion: "one2notify.token_renovacion",
  expiraRenovacionEn: "one2notify.expira_renovacion_en",
  /** Entidad que entregó el login: un código concreto o "todas". */
  entidadActiva: "one2notify.entidad_activa",
  /** Entidad concreta sobre la que se opera; viaja en la cabecera X-Entidad. */
  entidadOperacion: "one2notify.entidad_operacion",
  /** Marca de un solo uso para avisar en el login que la sesión venció. */
  sesionVencida: "one2notify.sesion_vencida",
  /**
   * Generación de la sesión compartida (localStorage): sube con cada
   * renovación, para que una pestaña sepa dentro del candado si otra ya renovó.
   */
  generacion: "one2notify.generacion_sesion",
  /**
   * Copia de las preferencias visuales para esta sesión. Las del usuario se
   * guardan aparte en localStorage y sobreviven al cierre de sesión.
   */
  preferencias: "one2notify.preferencias",
} as const;

/** Clave heredada que ya usa el cliente HTTP del dashboard. Se conserva. */
export const CLAVE_API_KEY = "api_key";

/**
 * Claves con datos empresariales que escribía el dashboard. Pertenecen a un
 * usuario y a una entidad concretos, así que no pueden sobrevivir ni a un
 * cierre de sesión ni a un cambio de usuario. Hoy ya no se escriben, pero se
 * siguen limpiando para vaciar lo que quedó en navegadores de versiones
 * anteriores.
 */
export const CLAVES_CACHE_CONSULTAS = ["one2credit_data", "lineas_productos"] as const;

export type Almacen = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export interface Almacenes {
  /** Equivalente a sessionStorage. */
  sesion: Almacen;
  /** Equivalente a localStorage. */
  local: Almacen;
}

export interface SesionLeida {
  tokenAcceso: string | null;
  expiraAccesoEn: number | null;
  usuario: UsuarioSesion | null;
  tokenRenovacion: string | null;
  expiraRenovacionEn: number | null;
}

export class ErrorAlmacenamiento extends Error {
  constructor() {
    super("No fue posible guardar la sesión en este navegador.");
    this.name = "ErrorAlmacenamiento";
  }
}

/** Solo en el navegador. Devuelve null durante el render del servidor. */
export function almacenesNavegador(): Almacenes | null {
  if (typeof window === "undefined") return null;
  try {
    return { sesion: window.sessionStorage, local: window.localStorage };
  } catch {
    return null;
  }
}

function leer(almacen: Almacen, clave: string): string | null {
  try {
    return almacen.getItem(clave);
  } catch {
    return null;
  }
}

function quitar(almacen: Almacen, clave: string): void {
  try {
    almacen.removeItem(clave);
  } catch {
    // Sin acceso al almacenamiento no queda nada por limpiar.
  }
}

function leerNumero(almacen: Almacen, clave: string): number | null {
  const valor = leer(almacen, clave);
  if (valor === null) return null;
  const numero = Number(valor);
  return Number.isFinite(numero) ? numero : null;
}

function leerUsuario(almacen: Almacen): UsuarioSesion | null {
  const valor = leer(almacen, CLAVES_SESION.usuario);
  if (!valor) return null;
  try {
    const usuario: unknown = JSON.parse(valor);
    return typeof usuario === "object" && usuario !== null ? (usuario as UsuarioSesion) : null;
  } catch {
    return null;
  }
}

/** Borra los datos empresariales consultados: son de una entidad y un usuario. */
export function limpiarCacheConsultas(
  almacenes: Almacenes | null = almacenesNavegador(),
): void {
  if (!almacenes) return;
  for (const clave of CLAVES_CACHE_CONSULTAS) quitar(almacenes.sesion, clave);
}

export function limpiarSesion(almacenes: Almacenes | null = almacenesNavegador()): void {
  if (!almacenes) return;
  limpiarCacheConsultas(almacenes);
  quitar(almacenes.sesion, CLAVES_SESION.tokenAcceso);
  quitar(almacenes.sesion, CLAVES_SESION.expiraAccesoEn);
  quitar(almacenes.sesion, CLAVES_SESION.usuario);
  quitar(almacenes.local, CLAVES_SESION.tokenRenovacion);
  quitar(almacenes.local, CLAVES_SESION.expiraRenovacionEn);
  quitar(almacenes.sesion, CLAVES_SESION.entidadActiva);
  quitar(almacenes.sesion, CLAVES_SESION.entidadOperacion);
  quitar(almacenes.local, CLAVES_SESION.generacion);
  quitar(almacenes.sesion, CLAVES_SESION.preferencias);
}

/**
 * Entidad concreta sobre la que operará la sesión (cabecera `X-Entidad`).
 * Con una entidad concreta es la del token. Con "todas" se respeta la elección
 * previa mientras siga autorizada, para que una renovación no la deshaga.
 */
function resolverEntidadOperacion(usuario: UsuarioSesion, almacenes: Almacenes): string | null {
  if (usuario.entidad_activa !== "todas") return usuario.entidad_activa;
  const disponibles = usuario.entidades_disponibles ?? [];
  const elegida = leer(almacenes.sesion, CLAVES_SESION.entidadOperacion);
  if (elegida && disponibles.includes(elegida as (typeof disponibles)[number])) return elegida;
  return disponibles[0] ?? null;
}

/**
 * Guarda la sesión completa o no guarda nada: si una escritura falla se limpian
 * los tokens incompletos. Los vencimientos usan los segundos devueltos por el
 * servidor (una renovación entrega el tiempo restante, no 3.600/7.200 fijos).
 */
export function guardarSesion(
  respuesta: RespuestaToken,
  opciones: { ahora?: number; almacenes?: Almacenes | null } = {},
): void {
  const almacenes = opciones.almacenes ?? almacenesNavegador();
  if (!almacenes) throw new ErrorAlmacenamiento();
  const ahora = opciones.ahora ?? Date.now();

  // Red de seguridad: si quien entra no es quien estaba, lo consultado antes no
  // le pertenece. Una renovación o un cambio de entidad del mismo usuario no
  // entran aquí (el cambio de entidad limpia la caché por su cuenta).
  const usuarioPrevio = leerUsuario(almacenes.sesion);
  if (usuarioPrevio?.id !== respuesta.usuario.id) limpiarCacheConsultas(almacenes);

  try {
    almacenes.sesion.setItem(CLAVES_SESION.tokenAcceso, respuesta.token_acceso);
    almacenes.sesion.setItem(
      CLAVES_SESION.expiraAccesoEn,
      String(ahora + respuesta.token_acceso_expira_en * 1000),
    );
    almacenes.sesion.setItem(CLAVES_SESION.usuario, JSON.stringify(respuesta.usuario));
    almacenes.sesion.setItem(CLAVES_SESION.entidadActiva, respuesta.usuario.entidad_activa);
    const entidadOperacion = resolverEntidadOperacion(respuesta.usuario, almacenes);
    if (entidadOperacion) {
      almacenes.sesion.setItem(CLAVES_SESION.entidadOperacion, entidadOperacion);
    } else {
      quitar(almacenes.sesion, CLAVES_SESION.entidadOperacion);
    }
    almacenes.local.setItem(CLAVES_SESION.tokenRenovacion, respuesta.token_renovacion);
    almacenes.local.setItem(
      CLAVES_SESION.expiraRenovacionEn,
      String(ahora + respuesta.token_renovacion_expira_en * 1000),
    );
  } catch {
    limpiarSesion(almacenes);
    throw new ErrorAlmacenamiento();
  }

  // Un acceso por cuenta no convive con la API Key heredada.
  quitar(almacenes.local, CLAVE_API_KEY);
  quitar(almacenes.sesion, CLAVES_SESION.sesionVencida);
}

export function leerSesion(almacenes: Almacenes | null = almacenesNavegador()): SesionLeida {
  if (!almacenes) {
    return {
      tokenAcceso: null,
      expiraAccesoEn: null,
      usuario: null,
      tokenRenovacion: null,
      expiraRenovacionEn: null,
    };
  }
  return {
    tokenAcceso: leer(almacenes.sesion, CLAVES_SESION.tokenAcceso),
    expiraAccesoEn: leerNumero(almacenes.sesion, CLAVES_SESION.expiraAccesoEn),
    usuario: leerUsuario(almacenes.sesion),
    tokenRenovacion: leer(almacenes.local, CLAVES_SESION.tokenRenovacion),
    expiraRenovacionEn: leerNumero(almacenes.local, CLAVES_SESION.expiraRenovacionEn),
  };
}

export function haySesionGuardada(sesion: SesionLeida): boolean {
  return sesion.tokenAcceso !== null || sesion.tokenRenovacion !== null;
}

/** Acceso heredado: conserva el almacenamiento actual y descarta la sesión por cuenta. */
export function guardarApiKey(
  apiKey: string,
  almacenes: Almacenes | null = almacenesNavegador(),
): void {
  if (!almacenes) throw new ErrorAlmacenamiento();
  limpiarSesion(almacenes);
  try {
    almacenes.local.setItem(CLAVE_API_KEY, apiKey);
  } catch {
    quitar(almacenes.local, CLAVE_API_KEY);
    throw new ErrorAlmacenamiento();
  }
}

export function leerApiKey(almacenes: Almacenes | null = almacenesNavegador()): string | null {
  return almacenes ? leer(almacenes.local, CLAVE_API_KEY) : null;
}

export function marcarSesionVencida(almacenes: Almacenes | null = almacenesNavegador()): void {
  if (!almacenes) return;
  try {
    almacenes.sesion.setItem(CLAVES_SESION.sesionVencida, "1");
  } catch {
    // El aviso es opcional; no debe impedir la limpieza.
  }
}

/** Lee y borra la marca: el aviso de sesión vencida se muestra una sola vez. */
export function consumirSesionVencida(
  almacenes: Almacenes | null = almacenesNavegador(),
): boolean {
  if (!almacenes) return false;
  const marcada = leer(almacenes.sesion, CLAVES_SESION.sesionVencida) === "1";
  if (marcada) quitar(almacenes.sesion, CLAVES_SESION.sesionVencida);
  return marcada;
}

// ── Sesión compartida entre pestañas ────────────────────────────────────────

export function leerGeneracion(almacenes: Almacenes | null = almacenesNavegador()): number {
  return almacenes ? (leerNumero(almacenes.local, CLAVES_SESION.generacion) ?? 0) : 0;
}

/** Sube la generación tras una renovación y devuelve la nueva. */
export function avanzarGeneracion(almacenes: Almacenes | null = almacenesNavegador()): number {
  if (!almacenes) return 0;
  const siguiente = leerGeneracion(almacenes) + 1;
  try {
    almacenes.local.setItem(CLAVES_SESION.generacion, String(siguiente));
  } catch {
    // Sin almacenamiento la coordinación se apoya sólo en el canal.
  }
  return siguiente;
}

/**
 * Otra pestaña renovó: esta adopta el token de acceso y su plazo, sin renovar.
 * Sólo si es el mismo usuario y esta pestaña conserva una sesión por cuenta;
 * el token de renovación ya está en localStorage, compartido.
 */
export function adoptarRenovacion(
  datos: { usuario: UsuarioSesion; tokenAcceso: string; expiraAccesoEn: number },
  almacenes: Almacenes | null = almacenesNavegador(),
): boolean {
  if (!almacenes) return false;
  const actual = leerSesion(almacenes);
  if (!haySesionGuardada(actual) || actual.usuario?.id !== datos.usuario.id) return false;
  // Nunca se retrocede a un token más viejo que el que ya se tiene.
  if (actual.expiraAccesoEn !== null && actual.expiraAccesoEn >= datos.expiraAccesoEn) return false;
  try {
    almacenes.sesion.setItem(CLAVES_SESION.tokenAcceso, datos.tokenAcceso);
    almacenes.sesion.setItem(CLAVES_SESION.expiraAccesoEn, String(datos.expiraAccesoEn));
    almacenes.sesion.setItem(CLAVES_SESION.usuario, JSON.stringify(datos.usuario));
    return true;
  } catch {
    return false;
  }
}
