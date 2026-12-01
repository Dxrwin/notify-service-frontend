// Cómo se presentan los roles y lo que permiten, según lo que aplica el backend:
//  - personal, admin y superAdmin comparten el «Acceso base» (capacidades
//    empresariales y cuenta propia). No se revoca desde la interfaz.
//  - admin suma la recuperación del login del personal de sus entidades.
//  - superAdmin suma la administración de usuarios, roles y entidades.
//  - Los permisos guardados en el rol (incluidas preferencias antiguas
//    `modulo:…`) son informativos: no niegan el acceso base.
// No existen permisos por usuario: todo sale del rol.
import {
  CAPACIDAD,
  CAPACIDADES_ADMINISTRACION,
  CAPACIDADES_BASE,
  type Capacidad,
} from "../../autenticacion/capacidades/capacidades";
import { MARCA_MODULOS_CONFIGURADOS, PREFIJO_MODULO } from "./modulos";
import type { CodigoRol, RolAdministrable, RolConfiguracion } from "../../../types/configuracion";

export const NOMBRES_ROL_POR_DEFECTO: Record<CodigoRol, string> = {
  superAdmin: "Superadministrador",
  admin: "Administrador",
  personal: "Personal",
};

export function esRolAdministrable(codigo: string): codigo is RolAdministrable {
  return codigo === "admin" || codigo === "personal";
}

/** Nombre del servidor si lo hay; si no, uno legible por defecto. */
export function nombreRol(codigo: string, roles: readonly RolConfiguracion[] | null): string {
  const delServidor = roles?.find((rol) => rol.codigo === codigo)?.nombre;
  if (delServidor) return delServidor;
  return NOMBRES_ROL_POR_DEFECTO[codigo as CodigoRol] ?? codigo;
}

/** Roles que se pueden asignar: activos y sólo admin o personal. */
export function rolesAsignables(roles: readonly RolConfiguracion[]): RolConfiguracion[] {
  return roles.filter((rol) => rol.activo === 1 && esRolAdministrable(rol.codigo));
}

export type ResumenAcceso =
  /** superAdmin: acceso base y administración. */
  | { tipo: "global"; capacidades: readonly Capacidad[] }
  /** admin y personal: acceso base. */
  | { tipo: "base"; capacidades: readonly Capacidad[] }
  /** Un código de rol que esta versión no conoce: no se inventa nada. */
  | { tipo: "desconocido" };

export function resumirAcceso(codigoRol: string): ResumenAcceso {
  if (codigoRol === "superAdmin") {
    return {
      tipo: "global",
      capacidades: [...CAPACIDADES_BASE, CAPACIDAD.restablecerLogin, ...CAPACIDADES_ADMINISTRACION],
    };
  }
  // El administrador comparte el acceso base y además recupera el login de su personal.
  if (codigoRol === "admin") return { tipo: "base", capacidades: [...CAPACIDADES_BASE, CAPACIDAD.restablecerLogin] };
  if (codigoRol === "personal") return { tipo: "base", capacidades: CAPACIDADES_BASE };
  return { tipo: "desconocido" };
}

/** Entradas antiguas de visibilidad de módulos: ya no ocultan nada. */
export function esPermisoDeModulos(permiso: string): boolean {
  return permiso === MARCA_MODULOS_CONFIGURADOS || permiso.startsWith(PREFIJO_MODULO);
}

/**
 * Permisos guardados del rol que vale la pena mostrar como información:
 * sin entradas de módulos ni las capacidades base, que ya se muestran aparte.
 */
export function permisosGuardadosInformativos(permisos: readonly string[]): string[] {
  const base = new Set<string>(CAPACIDADES_BASE);
  return [...new Set(permisos.filter((permiso) => !esPermisoDeModulos(permiso) && !base.has(permiso)))];
}
