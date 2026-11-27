// Máquina de estados del acceso. Una sola etapa activa a la vez: evita
// combinaciones imposibles de booleanos (cargando + otp + error, etc.).
import type { SeleccionEntidad } from "../../../types/autenticacion";

export interface ContextoOtp {
  correo: string;
  idDesafio: string;
  entidad: SeleccionEntidad;
}

export type EstadoLogin =
  | { tipo: "cargando_entidades" }
  | { tipo: "credenciales" }
  | { tipo: "enviando_credenciales" }
  | ({ tipo: "otp" } & ContextoOtp)
  | ({ tipo: "verificando_otp" } & ContextoOtp)
  | ({ tipo: "reenviando_otp" } & ContextoOtp)
  | { tipo: "cambio_contrasena"; correo: string }
  | { tipo: "actualizando_contrasena"; correo: string }
  | { tipo: "autenticado" }
  | { tipo: "error_catalogo"; mensaje: string };

export type AccionLogin =
  | { tipo: "catalogo_solicitado" }
  | { tipo: "catalogo_cargado" }
  | { tipo: "catalogo_fallido"; mensaje: string }
  | { tipo: "credenciales_enviadas" }
  | { tipo: "credenciales_rechazadas" }
  | ({ tipo: "otp_requerido" } & ContextoOtp)
  | { tipo: "verificacion_enviada" }
  | { tipo: "verificacion_rechazada" }
  | { tipo: "reenvio_solicitado" }
  | { tipo: "reenvio_finalizado" }
  | { tipo: "cambio_contrasena_requerido"; correo: string }
  | { tipo: "contrasena_enviada" }
  | { tipo: "contrasena_rechazada" }
  | { tipo: "sesion_iniciada" }
  | { tipo: "volver_a_credenciales" };

export const ESTADO_INICIAL: EstadoLogin = { tipo: "cargando_entidades" };

function contextoOtp(estado: ContextoOtp): ContextoOtp {
  return { correo: estado.correo, idDesafio: estado.idDesafio, entidad: estado.entidad };
}

/**
 * Las acciones que no corresponden a la etapa actual se ignoran. Por eso un
 * segundo envío mientras hay una petición en curso no produce transición, y un
 * desafío OTP solo puede abrirse como respuesta a un envío de credenciales.
 */
export function reducirEstadoLogin(estado: EstadoLogin, accion: AccionLogin): EstadoLogin {
  switch (accion.tipo) {
    case "catalogo_solicitado":
      return estado.tipo === "error_catalogo" ? { tipo: "cargando_entidades" } : estado;

    case "catalogo_cargado":
      return estado.tipo === "cargando_entidades" ? { tipo: "credenciales" } : estado;

    case "catalogo_fallido":
      return estado.tipo === "cargando_entidades"
        ? { tipo: "error_catalogo", mensaje: accion.mensaje }
        : estado;

    case "credenciales_enviadas":
      return estado.tipo === "credenciales" ? { tipo: "enviando_credenciales" } : estado;

    case "credenciales_rechazadas":
      return estado.tipo === "enviando_credenciales" ? { tipo: "credenciales" } : estado;

    case "otp_requerido":
      return estado.tipo === "enviando_credenciales"
        ? { tipo: "otp", correo: accion.correo, idDesafio: accion.idDesafio, entidad: accion.entidad }
        : estado;

    case "verificacion_enviada":
      return estado.tipo === "otp" ? { tipo: "verificando_otp", ...contextoOtp(estado) } : estado;

    case "verificacion_rechazada":
      return estado.tipo === "verificando_otp" ? { tipo: "otp", ...contextoOtp(estado) } : estado;

    case "reenvio_solicitado":
      return estado.tipo === "otp" ? { tipo: "reenviando_otp", ...contextoOtp(estado) } : estado;

    case "reenvio_finalizado":
      return estado.tipo === "reenviando_otp" ? { tipo: "otp", ...contextoOtp(estado) } : estado;

    case "cambio_contrasena_requerido":
      return estado.tipo === "enviando_credenciales" || estado.tipo === "verificando_otp"
        ? { tipo: "cambio_contrasena", correo: accion.correo }
        : estado;

    case "contrasena_enviada":
      return estado.tipo === "cambio_contrasena"
        ? { tipo: "actualizando_contrasena", correo: estado.correo }
        : estado;

    case "contrasena_rechazada":
      return estado.tipo === "actualizando_contrasena"
        ? { tipo: "cambio_contrasena", correo: estado.correo }
        : estado;

    case "sesion_iniciada":
      return estado.tipo === "enviando_credenciales" || estado.tipo === "verificando_otp"
        ? { tipo: "autenticado" }
        : estado;

    case "volver_a_credenciales":
      switch (estado.tipo) {
        case "enviando_credenciales":
        case "otp":
        case "verificando_otp":
        case "reenviando_otp":
        case "cambio_contrasena":
        case "actualizando_contrasena":
          return { tipo: "credenciales" };
        default:
          return estado;
      }

    default:
      return estado;
  }
}

export type VistaAcceso = "credenciales" | "otp" | "cambio_contrasena" | "autenticado";

/** Vista que debe mostrar la tarjeta para cada etapa. */
export function vistaDeEstado(estado: EstadoLogin): VistaAcceso {
  switch (estado.tipo) {
    case "otp":
    case "verificando_otp":
    case "reenviando_otp":
      return "otp";
    case "cambio_contrasena":
    case "actualizando_contrasena":
      return "cambio_contrasena";
    case "autenticado":
      return "autenticado";
    default:
      return "credenciales";
  }
}

export function esEtapaOtp(
  estado: EstadoLogin,
): estado is Extract<EstadoLogin, { tipo: "otp" | "verificando_otp" | "reenviando_otp" }> {
  return vistaDeEstado(estado) === "otp";
}

/** Hay una petición del flujo por cuenta en curso. */
export function estaOcupado(estado: EstadoLogin): boolean {
  return (
    estado.tipo === "enviando_credenciales" ||
    estado.tipo === "verificando_otp" ||
    estado.tipo === "reenviando_otp" ||
    estado.tipo === "actualizando_contrasena" ||
    estado.tipo === "autenticado"
  );
}
