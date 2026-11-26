// Cómo se leen los permisos de cada rol, según lo que el backend aplica de
// verdad (requerimiento §4.1):
//  - superAdmin: administración global; no depende de asignaciones;
//  - admin: el backend lo autoriza por código de rol; sus permisos almacenados
//    no actúan como interruptor, así que se muestran como informativos;
//  - personal: sólo cuentan `kuenta:consultar` y `catalogos:consultar` de su
//    lista; cualquier otro nombre no tiene efecto.
// No existen permisos por usuario: todo sale del rol.
import type {
  CodigoRol,
  PermisoPersonal,
  RolAdministrable,
  RolConfiguracion,
} from "../../types/configuracion";

export const PERMISOS_PERSONAL: readonly { codigo: PermisoPersonal; etiqueta: string; descripcion: string }[] = [
  {
    codigo: "kuenta:consultar",
    etiqueta: "Consultar Kuenta",
    descripcion: "Ver créditos y cartera de sus entidades.",
  },
  {
    codigo: "catalogos:consultar",
    etiqueta: "Consultar catálogos",
    descripcion: "Ver líneas de crédito y demás catálogos.",
  },
];

const CODIGOS_EFECTIVOS = new Set<string>(PERMISOS_PERSONAL.map((permiso) => permiso.codigo));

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

export type ResumenPermisos =
  | { tipo: "global" }
  | { tipo: "por_rol"; almacenados: string[] }
  | { tipo: "efectivos"; efectivos: PermisoPersonal[]; sinEfecto: string[] }
  | { tipo: "desconocido" };

/**
 * Permisos de un rol tal como se aplican. `roles` null significa que el
 * catálogo no se pudo cargar: no se inventa nada.
 */
export function resumirPermisos(
  codigoRol: string,
  roles: readonly RolConfiguracion[] | null,
): ResumenPermisos {
  if (codigoRol === "superAdmin") return { tipo: "global" };
  if (!roles) return { tipo: "desconocido" };
  const rol = roles.find((candidato) => candidato.codigo === codigoRol);
  if (!rol) return { tipo: "desconocido" };
  if (codigoRol === "admin") return { tipo: "por_rol", almacenados: [...rol.permisos] };
  if (codigoRol === "personal") return separarPermisosPersonal(rol.permisos);
  return { tipo: "desconocido" };
}

export function separarPermisosPersonal(permisos: readonly string[]): {
  tipo: "efectivos";
  efectivos: PermisoPersonal[];
  sinEfecto: string[];
} {
  const efectivos = PERMISOS_PERSONAL.map((permiso) => permiso.codigo).filter((codigo) =>
    permisos.includes(codigo),
  );
  const sinEfecto = [...new Set(permisos.filter((permiso) => !CODIGOS_EFECTIVOS.has(permiso)))];
  return { tipo: "efectivos", efectivos, sinEfecto };
}

export function etiquetaPermiso(codigo: string): string {
  return PERMISOS_PERSONAL.find((permiso) => permiso.codigo === codigo)?.etiqueta ?? codigo;
}

/**
 * Lista a enviar al guardar los permisos de personal. Los nombres sin efecto
 * que ya estaban guardados se conservan: el usuario no los tocó y la pantalla
 * no debe borrar datos a escondidas.
 */
export function permisosAEnviar(
  marcados: readonly PermisoPersonal[],
  almacenados: readonly string[],
): string[] {
  const efectivos = PERMISOS_PERSONAL.map((permiso) => permiso.codigo).filter((codigo) =>
    marcados.includes(codigo),
  );
  const conservados = almacenados.filter((permiso) => !CODIGOS_EFECTIVOS.has(permiso));
  return [...new Set([...efectivos, ...conservados])];
}

export function mismosPermisosEfectivos(
  marcados: readonly PermisoPersonal[],
  almacenados: readonly string[],
): boolean {
  const actuales = separarPermisosPersonal(almacenados).efectivos;
  return (
    actuales.length === new Set(marcados).size &&
    actuales.every((codigo) => marcados.includes(codigo))
  );
}
