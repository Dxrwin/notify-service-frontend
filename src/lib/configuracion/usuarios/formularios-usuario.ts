// Validación y armado de los cuerpos de los formularios de usuario.
// Reflejan el contrato; el backend sigue siendo la autoridad final.
import {
  esCorreoValido,
  normalizarCorreo,
  validarNuevaContrasena,
  type ErroresCampo,
} from "../../autenticacion/acceso/validaciones";
import type { CodigoEntidad } from "../../../types/autenticacion";
import type {
  ActualizacionUsuario,
  Binario,
  CreacionUsuario,
  EstadoEntidad,
  RolAdministrable,
  UsuarioAdministrado,
} from "../../../types/configuracion";

export const NOMBRE_MINIMO = 2;
export const NOMBRE_MAXIMO = 255;
export const MAXIMO_ENTIDADES = 3;

export type CampoUsuario = "nombre" | "correo" | "contrasena" | "codigo_rol" | "codigos_entidad";

export function validarNombre(nombre: string): string | null {
  const recortado = nombre.trim();
  if (recortado.length === 0) return "Ingresa el nombre.";
  if (recortado.length < NOMBRE_MINIMO) return "El nombre debe tener al menos 2 caracteres.";
  if (recortado.length > NOMBRE_MAXIMO) return "El nombre no puede superar los 255 caracteres.";
  return null;
}

export function validarCorreo(correo: string): string | null {
  const normalizado = normalizarCorreo(correo);
  if (normalizado === "") return "Ingresa el correo electrónico.";
  if (!esCorreoValido(normalizado)) return "Ingresa un correo válido, por ejemplo persona@entidad.com.";
  return null;
}

/**
 * Lista de entidades a asignar.
 * `minimo` es 1 al crear y 0 al reemplazar (vaciar está permitido).
 */
export function validarEntidades(
  codigos: readonly CodigoEntidad[],
  catalogo: readonly EstadoEntidad[],
  minimo: 0 | 1,
): string | null {
  if (new Set(codigos).size !== codigos.length) return "No se puede repetir una entidad.";
  if (codigos.length < minimo) return "Asigna al menos una entidad.";
  if (codigos.length > MAXIMO_ENTIDADES) return "Se pueden asignar como máximo 3 entidades.";
  const inactiva = codigos.find(
    (codigo) => catalogo.find((entidad) => entidad.codigo === codigo)?.activo !== 1,
  );
  if (inactiva) return "Una de las entidades elegidas no está activa.";
  return null;
}

export interface ValoresCreacion {
  nombre: string;
  correo: string;
  contrasena: string;
  codigoRol: RolAdministrable | "";
  entidades: CodigoEntidad[];
  activo: boolean;
}

export function validarCreacion(
  valores: ValoresCreacion,
  catalogo: readonly EstadoEntidad[],
): ErroresCampo<CampoUsuario> {
  const errores: ErroresCampo<CampoUsuario> = {};
  const nombre = validarNombre(valores.nombre);
  if (nombre) errores.nombre = nombre;
  const correo = validarCorreo(valores.correo);
  if (correo) errores.correo = correo;
  // La contraseña no se recorta ni se transforma.
  const contrasena = validarNuevaContrasena(valores.contrasena, normalizarCorreo(valores.correo));
  if (contrasena) errores.contrasena = contrasena;
  if (valores.codigoRol === "") errores.codigo_rol = "Selecciona el rol.";
  const entidades = validarEntidades(valores.entidades, catalogo, 1);
  if (entidades) errores.codigos_entidad = entidades;
  return errores;
}

export function cuerpoCreacion(valores: ValoresCreacion): CreacionUsuario {
  return {
    correo: normalizarCorreo(valores.correo),
    nombre: valores.nombre.trim(),
    contrasena: valores.contrasena,
    codigo_rol: valores.codigoRol as RolAdministrable,
    codigos_entidad: [...valores.entidades],
    activo: valores.activo ? 1 : 0,
  };
}

export interface ValoresEdicion {
  nombre: string;
  correo: string;
  codigoRol: RolAdministrable;
  activo: boolean;
}

export function valoresEdicionDesde(usuario: UsuarioAdministrado): ValoresEdicion {
  return {
    nombre: usuario.nombre,
    correo: usuario.correo,
    codigoRol: usuario.codigo_rol === "admin" ? "admin" : "personal",
    activo: usuario.activo === 1,
  };
}

export function validarEdicion(valores: ValoresEdicion): ErroresCampo<CampoUsuario> {
  const errores: ErroresCampo<CampoUsuario> = {};
  const nombre = validarNombre(valores.nombre);
  if (nombre) errores.nombre = nombre;
  const correo = validarCorreo(valores.correo);
  if (correo) errores.correo = correo;
  return errores;
}

/**
 * Sólo lo que cambió. Importa: reenviar `correo`, `codigo_rol` o `activo`,
 * aunque sea con el mismo valor, revoca la sesión del usuario.
 */
export function calcularCambios(
  original: UsuarioAdministrado,
  valores: ValoresEdicion,
): ActualizacionUsuario {
  const cambios: ActualizacionUsuario = {};
  const nombre = valores.nombre.trim();
  if (nombre !== original.nombre) cambios.nombre = nombre;
  const correo = normalizarCorreo(valores.correo);
  if (correo !== original.correo) cambios.correo = correo;
  if (valores.codigoRol !== original.codigo_rol) cambios.codigo_rol = valores.codigoRol;
  const activo: Binario = valores.activo ? 1 : 0;
  if (activo !== original.activo) cambios.activo = activo;
  return cambios;
}

export function hayCambios(cambios: ActualizacionUsuario): boolean {
  return Object.keys(cambios).length > 0;
}

/** El backend revoca la sesión si el PATCH lleva alguno de estos campos. */
export function revocaSesion(cambios: ActualizacionUsuario): boolean {
  return "correo" in cambios || "codigo_rol" in cambios || "activo" in cambios;
}

export function mismasEntidades(
  actuales: readonly CodigoEntidad[],
  nuevas: readonly CodigoEntidad[],
): boolean {
  return actuales.length === nuevas.length && actuales.every((codigo) => nuevas.includes(codigo));
}

export type CampoRestablecimiento = "nueva_contrasena" | "confirmacion";

export function validarRestablecimiento(
  nueva: string,
  confirmacion: string,
  correoUsuario: string,
): ErroresCampo<CampoRestablecimiento> {
  const errores: ErroresCampo<CampoRestablecimiento> = {};
  const politica = validarNuevaContrasena(nueva, correoUsuario);
  if (politica) errores.nueva_contrasena = politica;
  // La confirmación es local: no viaja al backend.
  if (confirmacion !== nueva) errores.confirmacion = "La confirmación no coincide.";
  return errores;
}
