// Contratos del flujo de acceso de One2notify (notify-service API 1.2.0).
// Fuente: /openapi.json y docs/contrato-frontend-autenticacion-dashboard.md del backend.

export type CodigoEntidad = "one2credit" | "horizonte" | "coopreser";
export type SeleccionEntidad = CodigoEntidad | "todas";
export type RolUsuario = "superAdmin" | "admin" | "personal";

export const CODIGOS_ENTIDAD: readonly CodigoEntidad[] = [
  "one2credit",
  "horizonte",
  "coopreser",
];

export const ENTIDAD_TODAS = "todas" as const;

export interface EntidadPublica {
  codigo: CodigoEntidad;
  nombre: string;
  disponible: boolean;
}

export interface SolicitudInicioSesion {
  correo: string;
  contrasena: string;
  codigo_entidad: SeleccionEntidad;
}

export interface UsuarioSesion {
  id: string;
  correo: string;
  nombre: string;
  rol: RolUsuario;
  entidad_activa: SeleccionEntidad;
  entidades_disponibles: CodigoEntidad[];
  cambio_contrasena_obligatorio: 0 | 1;
  /**
   * Capacidades que el backend concede a la sesión. Deciden qué acciones se
   * ven (ver lib/autenticacion/capacidades/capacidades.ts). Una respuesta antigua no lo
   * trae: entonces se pide actualizar la sesión, sin inventar privilegios.
   */
  permisos_efectivos?: string[];
  /** Lo configurado en el rol. Informativo: nunca niega capacidades base. */
  permisos_rol?: string[];
}

/** GET /v1/cuenta/mi-cuenta. No requiere `X-Entidad`. */
export interface CuentaPropia {
  id: string;
  correo: string;
  nombre: string;
  rol: RolUsuario;
  activo: number;
  ultimo_acceso: string | null;
  cambio_contrasena_obligatorio: number;
  permisos_rol?: string[];
  permisos_efectivos?: string[];
}

export interface RespuestaToken {
  token_acceso: string;
  token_renovacion: string;
  tipo_token: "bearer";
  token_acceso_expira_en: number;
  token_renovacion_expira_en: number;
  usuario: UsuarioSesion;
}

export interface RespuestaRequiereOtp {
  requiere_otp: true;
  id_desafio_otp: string;
  mensaje: string;
}

export interface SolicitudVerificarOtp {
  correo: string;
  id_desafio_otp: string;
  codigo_otp: string;
}

export interface SolicitudReenviarOtp {
  correo: string;
  id_desafio_otp: string;
}

export interface SolicitudCambioContrasena {
  contrasena_actual: string;
  nueva_contrasena: string;
}

export interface RespuestaMensaje {
  mensaje: string;
}

/** Respuesta del endpoint heredado POST /v1/auth/verify. */
export interface RespuestaApiKey {
  ok: boolean;
  message: string;
}

export interface DetalleValidacion {
  campo: string;
  mensaje: string;
  tipo: string;
}

export interface RespuestaErrorApi {
  codigo: string;
  mensaje: string;
  id_seguimiento: string;
  detalles: DetalleValidacion[] | Record<string, unknown> | null;
}

/** El inicio de sesión se discrimina por estado HTTP: 200 = sesión, 202 = desafío OTP. */
export type ResultadoInicioSesion =
  | { tipo: "sesion"; sesion: RespuestaToken }
  | { tipo: "otp"; desafio: RespuestaRequiereOtp };
