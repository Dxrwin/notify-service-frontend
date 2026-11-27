// Decide cómo presenta la interfaz cada error del backend.
// Reglas:
//  - se decide por `codigo` (y estado HTTP como respaldo), nunca por el texto;
//  - un error usa un solo canal: campo, alerta en la tarjeta o notificación;
//  - un 401 jamás abre el desafío OTP (eso solo lo hace un HTTP 202).
import { CODIGO_ERROR_RED, type ErrorAcceso } from "../../api/normalizar-error";
import type { CampoCambioContrasena, CampoCuenta, ErroresCampo } from "./validaciones";

export type TonoAlerta = "error" | "advertencia" | "informacion";

export interface AlertaAcceso {
  tono: TonoAlerta;
  titulo: string;
  descripcion: string;
}

export interface NotificacionError {
  titulo: string;
  descripcion: string;
}

export const ESPERA_REENVIO_SEGUNDOS = 60;

const MENSAJES_CAMPO_CUENTA: Record<CampoCuenta, string> = {
  correo: "Ingresa un correo electrónico válido, por ejemplo usuario@entidad.com.",
  contrasena: "La contraseña no tiene un formato admitido (de 1 a 128 caracteres).",
  codigo_entidad: "Selecciona una entidad válida de la lista.",
};

function esErrorTecnico(error: ErrorAcceso): boolean {
  return error.estado === 0 || error.estado >= 500;
}

function alerta(tono: TonoAlerta, titulo: string, descripcion: string): AlertaAcceso {
  return { tono, titulo, descripcion };
}

export function notificacionTecnica(error: ErrorAcceso): NotificacionError {
  if (error.codigo === CODIGO_ERROR_RED) {
    return { titulo: "Sin conexión con el servidor", descripcion: error.message };
  }
  return { titulo: "No fue posible completar la operación", descripcion: error.message };
}

function textoEspera(segundos: number | null): string {
  if (segundos === null) return "Intenta de nuevo más tarde.";
  return `Intenta de nuevo en ${segundos} ${segundos === 1 ? "segundo" : "segundos"}.`;
}

// ───────────────────────── Credenciales ─────────────────────────

export interface DecisionCredenciales {
  alerta: AlertaAcceso | null;
  errores: ErroresCampo<CampoCuenta>;
  notificacion: NotificacionError | null;
  limpiarContrasena: boolean;
  /** USUARIO_INACTIVO: no se permiten más envíos para ese correo desde la vista. */
  bloquearCorreo: boolean;
  /** La entidad elegida dejó de tener integración disponible. */
  marcarEntidadNoDisponible: boolean;
}

function decisionCredencialesBase(): DecisionCredenciales {
  return {
    alerta: null,
    errores: {},
    notificacion: null,
    limpiarContrasena: false,
    bloquearCorreo: false,
    marcarEntidadNoDisponible: false,
  };
}

const ALERTA_DATOS_INVALIDOS = {
  titulo: "Revisa los datos ingresados",
  descripcion: "La solicitud contiene datos que el servidor no admite.",
};

export function decidirErrorCredenciales(error: ErrorAcceso): DecisionCredenciales {
  const decision = decisionCredencialesBase();

  switch (error.codigo) {
    case "USUARIO_INACTIVO":
      decision.alerta = alerta(
        "error",
        "Cuenta inactiva",
        "Tu cuenta de usuario está inactiva. Comunícate con el área de soporte para reactivarla.",
      );
      decision.limpiarContrasena = true;
      decision.bloquearCorreo = true;
      return decision;

    case "ENTIDAD_NO_AUTORIZADA":
      decision.errores.codigo_entidad =
        "No tienes acceso a la entidad seleccionada. Elige otra entidad.";
      decision.limpiarContrasena = true;
      return decision;

    case "ENTIDAD_NO_ASIGNADA":
      decision.alerta = alerta(
        "advertencia",
        "Cuenta sin entidad asignada",
        "Tu cuenta todavía no tiene una entidad activa. Solicita la configuración a un administrador.",
      );
      decision.limpiarContrasena = true;
      return decision;

    case "INTEGRACION_ENTIDAD_NO_CONFIGURADA":
      decision.errores.codigo_entidad =
        "La integración de esta entidad no está disponible en este momento. Elige otra entidad.";
      decision.marcarEntidadNoDisponible = true;
      return decision;

    case "ERROR_ENVIO_CORREO_OTP":
      decision.alerta = alerta(
        "advertencia",
        "No pudimos enviar el código de verificación",
        "Tu cuenta quedó protegida y requiere un código de verificación, pero el correo no pudo enviarse. Inténtalo de nuevo más tarde.",
      );
      decision.limpiarContrasena = true;
      return decision;

    case "ENTRADA_INVALIDA": {
      for (const detalle of error.detalles) {
        if (detalle.campo in MENSAJES_CAMPO_CUENTA) {
          const campo = detalle.campo as CampoCuenta;
          decision.errores[campo] = MENSAJES_CAMPO_CUENTA[campo];
        }
      }
      if (Object.keys(decision.errores).length === 0) {
        decision.alerta = alerta(
          "error",
          ALERTA_DATOS_INVALIDOS.titulo,
          ALERTA_DATOS_INVALIDOS.descripcion,
        );
      }
      return decision;
    }

    default:
      break;
  }

  if (error.estado === 401) {
    // Mensaje genérico: no se indica si falló el correo o la contraseña.
    decision.alerta = alerta(
      "error",
      "No fue posible iniciar sesión",
      "El correo o la contraseña no son correctos. Verifica los datos e inténtalo de nuevo.",
    );
    decision.limpiarContrasena = true;
    return decision;
  }
  if (error.estado === 403) {
    decision.alerta = alerta("error", "Acceso no permitido", error.message);
    decision.limpiarContrasena = true;
    return decision;
  }
  if (error.estado === 422) {
    decision.alerta = alerta(
      "error",
      ALERTA_DATOS_INVALIDOS.titulo,
      ALERTA_DATOS_INVALIDOS.descripcion,
    );
    return decision;
  }
  if (error.estado === 429) {
    decision.alerta = alerta(
      "advertencia",
      "Demasiadas solicitudes",
      `Se alcanzó el límite de solicitudes. ${textoEspera(error.reintentarEnSegundos)}`,
    );
    return decision;
  }

  decision.notificacion = notificacionTecnica(error);
  return decision;
}

// ───────────────────────────── OTP ─────────────────────────────

export interface DecisionOtp {
  /** Si no es null, el flujo OTP termina y se vuelve al formulario con esta presentación. */
  volverConCredenciales: DecisionCredenciales | null;
  errorCodigo: string | null;
  /** Alerta dentro de la vista OTP. */
  alerta: AlertaAcceso | null;
  notificacion: NotificacionError | null;
  limpiarCodigo: boolean;
  /** El código venció: se deshabilita verificar hasta reenviar. */
  codigoExpirado: boolean;
  /** Segundos que debe esperar el reenvío (429). */
  esperaReenvioSegundos: number | null;
}

function decisionOtpBase(): DecisionOtp {
  return {
    volverConCredenciales: null,
    errorCodigo: null,
    alerta: null,
    notificacion: null,
    limpiarCodigo: false,
    codigoExpirado: false,
    esperaReenvioSegundos: null,
  };
}

function volverAlLogin(tono: TonoAlerta, titulo: string, descripcion: string): DecisionCredenciales {
  return { ...decisionCredencialesBase(), alerta: alerta(tono, titulo, descripcion) };
}

function decidirErrorComunOtp(error: ErrorAcceso, decision: DecisionOtp): DecisionOtp | null {
  switch (error.codigo) {
    case "USUARIO_INACTIVO":
    case "ENTIDAD_NO_AUTORIZADA":
    case "ENTIDAD_NO_ASIGNADA":
      decision.volverConCredenciales = decidirErrorCredenciales(error);
      return decision;

    case "DESAFIO_OTP_INVALIDO":
      decision.volverConCredenciales = volverAlLogin(
        "advertencia",
        "La verificación ya no es válida",
        "Inicia sesión nuevamente para generar un nuevo código.",
      );
      return decision;

    case "INTEGRACION_ENTIDAD_NO_CONFIGURADA":
      decision.volverConCredenciales = volverAlLogin(
        "advertencia",
        "Entidad no disponible",
        "La entidad asociada a esta verificación dejó de estar disponible. Inicia sesión con otra entidad.",
      );
      return decision;

    default:
      return null;
  }
}

export function decidirErrorVerificacionOtp(error: ErrorAcceso): DecisionOtp {
  const decision = decisionOtpBase();
  const comun = decidirErrorComunOtp(error, decision);
  if (comun) return comun;

  switch (error.codigo) {
    case "CODIGO_OTP_INVALIDO":
      decision.errorCodigo = "El código no es válido. Revísalo e inténtalo de nuevo.";
      decision.limpiarCodigo = true;
      return decision;

    case "CODIGO_OTP_EXPIRADO":
      decision.errorCodigo = "El código expiró. Solicita uno nuevo con «Reenviar código».";
      decision.limpiarCodigo = true;
      decision.codigoExpirado = true;
      return decision;

    case "ENTRADA_INVALIDA": {
      const camposAjenos = error.detalles.some((detalle) => detalle.campo !== "codigo_otp");
      if (camposAjenos) {
        decision.volverConCredenciales = volverAlLogin(
          "advertencia",
          "No fue posible continuar la verificación",
          "Los datos de la verificación no son válidos. Inicia sesión nuevamente.",
        );
      } else {
        decision.errorCodigo = "El código debe tener exactamente 5 dígitos.";
      }
      return decision;
    }

    default:
      break;
  }

  if (error.estado === 401) {
    // Cualquier otro 401 invalida el desafío en curso.
    decision.volverConCredenciales = volverAlLogin(
      "advertencia",
      "La verificación ya no es válida",
      "Inicia sesión nuevamente para generar un nuevo código.",
    );
    return decision;
  }
  if (error.estado === 403) {
    decision.volverConCredenciales = decidirErrorCredenciales(error);
    return decision;
  }
  if (error.estado === 429) {
    decision.errorCodigo = `Se alcanzó el límite de intentos. ${textoEspera(error.reintentarEnSegundos)}`;
    decision.limpiarCodigo = true;
    return decision;
  }

  decision.notificacion = notificacionTecnica(error);
  return decision;
}

export function decidirErrorReenvioOtp(error: ErrorAcceso): DecisionOtp {
  const decision = decisionOtpBase();
  const comun = decidirErrorComunOtp(error, decision);
  if (comun) return comun;

  if (error.estado === 429) {
    // Retry-After es la fuente del contador; 60 s es el intervalo mínimo del
    // backend y sirve de respaldo cuando el navegador no puede leer la cabecera.
    decision.esperaReenvioSegundos = error.reintentarEnSegundos ?? ESPERA_REENVIO_SEGUNDOS;
    return decision;
  }
  if (error.codigo === "ERROR_ENVIO_CORREO_OTP") {
    decision.alerta = alerta(
      "advertencia",
      "No pudimos enviar el código",
      "El correo con el nuevo código no pudo enviarse. Inténtalo de nuevo en unos minutos.",
    );
    return decision;
  }
  if (error.estado === 422 || error.estado === 401 || error.estado === 403) {
    decision.volverConCredenciales = volverAlLogin(
      "advertencia",
      "No fue posible continuar la verificación",
      "Los datos de la verificación no son válidos. Inicia sesión nuevamente.",
    );
    return decision;
  }

  decision.notificacion = notificacionTecnica(error);
  return decision;
}

// ─────────────────────────── API Key ───────────────────────────

export interface DecisionApiKey {
  alerta: AlertaAcceso | null;
  errorCampo: string | null;
  notificacion: NotificacionError | null;
}

/** El endpoint heredado responde con `detail`; no se exige `codigo`. */
export function decidirErrorApiKey(error: ErrorAcceso): DecisionApiKey {
  if (error.estado === 401 || error.estado === 403) {
    return {
      alerta: alerta(
        "error",
        "Acceso denegado",
        "La API Key no es válida o no tiene permisos.",
      ),
      errorCampo: null,
      notificacion: null,
    };
  }
  if (error.estado === 422) {
    return { alerta: null, errorCampo: "Ingresa una API Key válida.", notificacion: null };
  }
  if (esErrorTecnico(error)) {
    return { alerta: null, errorCampo: null, notificacion: notificacionTecnica(error) };
  }
  return {
    alerta: alerta("error", "No fue posible validar la API Key", error.message),
    errorCampo: null,
    notificacion: null,
  };
}

// ───────────────────── Cambio de entidad ─────────────────────

export interface DecisionCambioEntidad {
  tono: TonoAlerta;
  titulo: string;
  descripcion: string;
  /** La sesión dejó de servir: hay que volver al login. */
  cerrarSesion: boolean;
  /** Esa entidad no se puede usar por ahora: conviene deshabilitarla en el menú. */
  deshabilitarEntidad: boolean;
}

function decisionCambioEntidad(
  tono: TonoAlerta,
  titulo: string,
  descripcion: string,
  extras: Partial<DecisionCambioEntidad> = {},
): DecisionCambioEntidad {
  return {
    tono,
    titulo,
    descripcion,
    cerrarSesion: false,
    deshabilitarEntidad: false,
    ...extras,
  };
}

/**
 * Presentación del fallo al cambiar de entidad. Se decide por `codigo`.
 * No se muestra ningún identificador de seguimiento: el usuario final ve un
 * mensaje en lenguaje natural.
 */
export function decidirErrorCambioEntidad(error: ErrorAcceso): DecisionCambioEntidad {
  switch (error.codigo) {
    case "ENTIDAD_NO_AUTORIZADA":
      return decisionCambioEntidad(
        "error",
        "Entidad no autorizada",
        "Tu cuenta no tiene acceso a esa entidad. Se mantiene la entidad actual.",
      );

    case "ENTIDAD_NO_ASIGNADA":
      return decisionCambioEntidad(
        "advertencia",
        "Entidad sin asignar",
        "Pide a un administrador que te asigne esa entidad. Se mantiene la entidad actual.",
      );

    case "USUARIO_INACTIVO":
      return decisionCambioEntidad(
        "error",
        "Cuenta inactiva",
        "Tu cuenta de usuario está inactiva. Comunícate con el área de soporte.",
        { cerrarSesion: true },
      );

    case "INTEGRACION_ENTIDAD_NO_CONFIGURADA":
      return decisionCambioEntidad(
        "advertencia",
        "Entidad no disponible",
        "La integración de esa entidad no está disponible en este momento. Se mantiene la entidad actual.",
        { deshabilitarEntidad: true },
      );

    case "ENTRADA_INVALIDA":
      return decisionCambioEntidad(
        "error",
        "No fue posible cambiar de entidad",
        "La entidad solicitada no es válida. Se mantiene la entidad actual.",
      );

    default:
      break;
  }

  if (error.estado === 401) {
    return decisionCambioEntidad(
      "advertencia",
      "La sesión venció",
      "Inicia sesión nuevamente para continuar.",
      { cerrarSesion: true },
    );
  }
  if (error.estado === 403) {
    return decisionCambioEntidad("error", "Cambio no permitido", error.message);
  }

  const tecnica = notificacionTecnica(error);
  return decisionCambioEntidad("error", tecnica.titulo, tecnica.descripcion);
}

// ──────────────────── Cambio de contraseña ────────────────────

export interface DecisionCambioContrasena {
  volverConCredenciales: DecisionCredenciales | null;
  errores: ErroresCampo<CampoCambioContrasena>;
  alerta: AlertaAcceso | null;
  notificacion: NotificacionError | null;
}

export function decidirErrorCambioContrasena(error: ErrorAcceso): DecisionCambioContrasena {
  const decision: DecisionCambioContrasena = {
    volverConCredenciales: null,
    errores: {},
    alerta: null,
    notificacion: null,
  };

  if (error.codigo === "CREDENCIALES_INVALIDAS") {
    decision.errores.contrasena_actual = "La contraseña actual no es correcta.";
    return decision;
  }
  if (error.codigo === "VALIDACION_NEGOCIO") {
    // El backend redacta este mensaje en español según la regla incumplida.
    decision.errores.nueva_contrasena = error.message;
    return decision;
  }
  if (error.codigo === "ENTRADA_INVALIDA") {
    for (const detalle of error.detalles) {
      if (detalle.campo === "contrasena_actual") {
        decision.errores.contrasena_actual = "Ingresa tu contraseña actual.";
      } else if (detalle.campo === "nueva_contrasena") {
        decision.errores.nueva_contrasena = "La contraseña debe tener entre 6 y 12 caracteres.";
      }
    }
    if (Object.keys(decision.errores).length === 0) {
      decision.alerta = alerta(
        "error",
        ALERTA_DATOS_INVALIDOS.titulo,
        ALERTA_DATOS_INVALIDOS.descripcion,
      );
    }
    return decision;
  }
  if (error.estado === 401) {
    decision.volverConCredenciales = volverAlLogin(
      "advertencia",
      "La sesión venció",
      "Inicia sesión nuevamente para cambiar tu contraseña.",
    );
    return decision;
  }
  if (error.estado === 403) {
    decision.volverConCredenciales = decidirErrorCredenciales(error);
    return decision;
  }
  if (esErrorTecnico(error)) {
    decision.notificacion = notificacionTecnica(error);
    return decision;
  }
  decision.alerta = alerta("error", "No fue posible cambiar la contraseña", error.message);
  return decision;
}
