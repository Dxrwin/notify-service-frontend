// Contratos del módulo de Configuración (notify-service API 1.2.0).
// Fuente: /openapi.json y requerimiento-frontend-configuracion-usuarios.md.
//
// Ojo con los nombres: el usuario del login trae `rol`, el administrado trae
// `codigo_rol`; las asignaciones se reciben como `entidades` y se envían como
// `codigos_entidad`. Los binarios viajan como 0/1, nunca como booleanos.
import type { CodigoEntidad, RolUsuario } from "./autenticacion";

export type Binario = 0 | 1;
export type CodigoRol = RolUsuario;
/** Los únicos roles que esta pantalla puede asignar. */
export type RolAdministrable = "admin" | "personal";
export type PermisoPersonal = "kuenta:consultar" | "catalogos:consultar";

export interface UsuarioAdministrado {
  id: string;
  correo: string;
  nombre: string;
  codigo_rol: CodigoRol;
  entidades: CodigoEntidad[];
  activo: Binario;
  ultimo_acceso: string | null;
  cambio_contrasena_obligatorio: Binario;
  fecha_creacion: string;
  fecha_actualizacion: string;
}

export interface ListaUsuarios {
  elementos: UsuarioAdministrado[];
  pagina: number;
  tamano: number;
  total: number;
}

export interface RolConfiguracion {
  codigo: CodigoRol;
  nombre: string;
  permisos: string[];
  activo: Binario;
}

export interface EstadoEntidad {
  codigo: CodigoEntidad;
  nombre: string;
  activo: Binario;
  integracion_configurada: boolean;
  /** Asignaciones activas. No es un contador de usuarios conectados. */
  usuarios_asignados: number;
}

export interface CreacionUsuario {
  correo: string;
  nombre: string;
  contrasena: string;
  codigo_rol: RolAdministrable;
  codigos_entidad: CodigoEntidad[];
  activo?: Binario;
}

/** Sólo los campos que cambian. Nunca null: el backend no lo trata igual. */
export interface ActualizacionUsuario {
  correo?: string;
  nombre?: string;
  codigo_rol?: RolAdministrable;
  activo?: Binario;
}

export interface ActualizacionEntidadesUsuario {
  codigos_entidad: CodigoEntidad[];
}

export interface RestablecimientoContrasena {
  nueva_contrasena: string;
  cambio_contrasena_obligatorio: Binario;
}

export interface ActualizacionPermisosPersonal {
  permisos: string[];
}

export interface FiltrosUsuarios {
  pagina: number;
  tamano: number;
  rol?: CodigoRol;
  activo?: Binario;
  entidad?: CodigoEntidad;
  buscar?: string;
}

// ── Restablecer login ───────────────────────────────────────────────────────
// Ruta propia (`/acceso-login`), no el listado administrativo general: un
// `admin` sólo puede ver aquí al personal de sus entidades activas y no
// recibe los demás campos de la cuenta.

/** Estado del acceso por contraseña de una cuenta sobre la que se puede actuar. */
export interface AccesoLogin {
  id: string;
  nombre: string;
  correo: string;
  codigo_rol: RolAdministrable;
  intentos_login: number;
  login_contrasena_bloqueado: Binario;
}

export interface PaginaAccesos {
  elementos: AccesoLogin[];
  pagina: number;
  tamano: number;
  total: number;
}

/** Confirmación del restablecimiento: el backend devuelve el estado final. */
export interface LoginRestablecido {
  mensaje: string;
  usuario_id: string;
  intentos_login: 0;
  login_contrasena_bloqueado: 0;
}

export interface FiltrosAccesosLogin {
  pagina: number;
  tamano: number;
  buscar?: string;
  bloqueado?: Binario;
}
