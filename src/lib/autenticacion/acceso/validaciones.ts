// Validaciones y transformaciones puras del flujo de acceso.
// Reflejan las reglas del backend; el servidor sigue siendo la autoridad final.
import type { SeleccionEntidad } from "../../../types/autenticacion";

export const LONGITUD_OTP = 5;
export const LONGITUD_MAXIMA_CONTRASENA_ACCESO = 128;
/** Símbolos admitidos por la política de contraseñas del backend. */
export const SIMBOLOS_PERMITIDOS = "!@#$%^&*()_+-={}[]:;,.?";

const PATRON_CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PATRON_OTP = /^\d{5}$/;

export type CampoCuenta = "correo" | "contrasena" | "codigo_entidad";
export type ErroresCampo<Campo extends string = string> = Partial<Record<Campo, string>>;

/** El backend recorta y pasa a minúsculas; se envía ya normalizado. */
export function normalizarCorreo(correo: string): string {
  return correo.trim().toLowerCase();
}

export function esCorreoValido(correo: string): boolean {
  return PATRON_CORREO.test(correo);
}

/** El OTP es siempre texto: se conservan los ceros iniciales. */
export function esCodigoOtpValido(codigo: string): boolean {
  return PATRON_OTP.test(codigo);
}

/** Deja solo dígitos y limita la longitud. Nunca convierte a número. */
export function limpiarCodigoOtp(valor: string): string {
  return valor.replace(/\D/g, "").slice(0, LONGITUD_OTP);
}

/** `maria.lopez@dominio.com` → `m•••@dominio.com`. */
export function enmascararCorreo(correo: string): string {
  const posicion = correo.lastIndexOf("@");
  if (posicion <= 0) return "•••";
  return `${correo[0]}•••${correo.slice(posicion)}`;
}

export interface ValoresCredenciales {
  /** Correo ya normalizado. */
  correo: string;
  /** Contraseña tal como la escribió el usuario: no se recorta. */
  contrasena: string;
  entidad: SeleccionEntidad | "";
}

/**
 * Validación previa al envío. No aplica la política 6–12 al login porque
 * pueden existir contraseñas heredadas (el backend acepta de 1 a 128).
 */
export function validarCredenciales(valores: ValoresCredenciales): ErroresCampo<CampoCuenta> {
  const errores: ErroresCampo<CampoCuenta> = {};
  if (valores.correo === "") {
    errores.correo = "Ingresa tu correo electrónico.";
  } else if (!esCorreoValido(valores.correo)) {
    errores.correo = "Ingresa un correo electrónico válido, por ejemplo usuario@entidad.com.";
  }
  if (valores.contrasena.length === 0) {
    errores.contrasena = "Ingresa tu contraseña.";
  } else if (valores.contrasena.length > LONGITUD_MAXIMA_CONTRASENA_ACCESO) {
    errores.contrasena = "La contraseña no puede superar los 128 caracteres.";
  }
  if (valores.entidad === "") {
    errores.codigo_entidad = "Selecciona la entidad con la que vas a trabajar.";
  }
  return errores;
}

export type CampoCambioContrasena = "contrasena_actual" | "nueva_contrasena" | "confirmacion";

export interface ValoresCambioContrasena {
  correo: string;
  contrasenaActual: string;
  nuevaContrasena: string;
  confirmacion: string;
}

/** Política del backend para contraseñas nuevas (servicio_contrasena.py). */
export function validarNuevaContrasena(contrasena: string, correo: string): string | null {
  if (contrasena.length < 6 || contrasena.length > 12) {
    return "La contraseña debe tener entre 6 y 12 caracteres.";
  }
  if (/\s/.test(contrasena)) return "La contraseña no puede contener espacios.";
  // El backend busca `[A-Z]`: una mayúscula acentuada (É, Ñ) no le cuenta.
  if (!/[A-Z]/.test(contrasena)) return "La contraseña debe contener al menos una mayúscula.";
  if (![...contrasena].some((caracter) => SIMBOLOS_PERMITIDOS.includes(caracter))) {
    return `La contraseña debe contener al menos un símbolo: ${SIMBOLOS_PERMITIDOS}`;
  }
  if (contrasena.toLowerCase() === correo.toLowerCase()) {
    return "La contraseña no puede ser igual al correo.";
  }
  return null;
}

export function validarCambioContrasena(
  valores: ValoresCambioContrasena,
): ErroresCampo<CampoCambioContrasena> {
  const errores: ErroresCampo<CampoCambioContrasena> = {};
  if (valores.contrasenaActual.length === 0) {
    errores.contrasena_actual = "Ingresa tu contraseña actual.";
  }
  const errorNueva = validarNuevaContrasena(valores.nuevaContrasena, valores.correo);
  if (errorNueva) {
    errores.nueva_contrasena = errorNueva;
  } else if (valores.nuevaContrasena === valores.contrasenaActual) {
    errores.nueva_contrasena = "La nueva contraseña debe ser diferente de la actual.";
  }
  if (valores.confirmacion !== valores.nuevaContrasena) {
    errores.confirmacion = "La confirmación no coincide con la nueva contraseña.";
  }
  return errores;
}

/** Primer campo con error respetando el orden visual del formulario. */
export function primerCampoConError<Campo extends string>(
  errores: ErroresCampo<Campo>,
  orden: readonly Campo[],
): Campo | null {
  for (const campo of orden) {
    if (errores[campo]) return campo;
  }
  return null;
}
