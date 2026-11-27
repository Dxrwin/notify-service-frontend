// Qué hacer con cada error de Configuración (requerimiento §8).
//
// Se decide por estado HTTP, `codigo`, `campo` y `tipo`; nunca comparando
// textos. Los mensajes al usuario son texto natural, sin identificadores.
import {
  CODIGO_ERROR_RED,
  CODIGO_RESPUESTA_INESPERADA,
  esErrorAcceso,
} from "../../api/normalizar-error";

/** Qué estaba haciendo la pantalla cuando falló. */
export type OperacionConfiguracion =
  | "lectura"
  | "crear"
  | "editar"
  | "entidades"
  | "contrasena"
  | "revocar"
  | "permisos";

export type AccionError =
  /** Mostrar y seguir: el formulario conserva sus valores. */
  | "ninguna"
  /** Sesión inválida o cuenta inactiva: limpiar y volver al login. */
  | "cerrar_sesion"
  /** La cuenta no es superAdmin: retirar el módulo. */
  | "bloquear_modulo"
  /** El dato cambió o pudo cambiar: volver a consultar. */
  | "refrescar";

export interface DecisionError {
  accion: AccionError;
  tono: "advertencia" | "error";
  titulo: string;
  mensaje: string;
  /** Errores por campo del formulario (nombre del campo del contrato). */
  campos: Record<string, string>;
  /**
   * Una escritura sin respuesta clara: pudo haberse guardado. Se refresca y
   * se pide revisar antes de volver a enviar; nunca se reintenta sola.
   */
  verificarAntesDeReintentar: boolean;
}

const ESCRITURAS = new Set<OperacionConfiguracion>([
  "crear",
  "editar",
  "entidades",
  "contrasena",
  "revocar",
  "permisos",
]);

/** Pydantic puede responder en inglés: se traduce por `tipo`, no por texto. */
export function mensajeValidacion(tipo: string): string {
  if (tipo === "missing") return "Este campo es obligatorio.";
  if (tipo === "string_too_short") return "Es demasiado corto.";
  if (tipo === "string_too_long") return "Es demasiado largo.";
  if (tipo === "too_short") return "Faltan elementos.";
  if (tipo === "too_long") return "Tiene demasiados elementos.";
  if (tipo === "literal_error" || tipo === "enum") return "Selecciona una opción válida.";
  if (tipo === "uuid_parsing" || tipo === "uuid_type") return "El identificador no es válido.";
  if (tipo.startsWith("int_") || tipo === "greater_than_equal" || tipo === "less_than_equal") {
    return "El número no es válido.";
  }
  return "El valor no es válido.";
}

function decision(parcial: Partial<DecisionError> & Pick<DecisionError, "titulo" | "mensaje">): DecisionError {
  return {
    accion: "ninguna",
    tono: "error",
    campos: {},
    verificarAntesDeReintentar: false,
    ...parcial,
  };
}

export function decidirErrorConfiguracion(
  error: unknown,
  operacion: OperacionConfiguracion,
): DecisionError {
  const escritura = ESCRITURAS.has(operacion);

  if (!esErrorAcceso(error)) {
    return decision({
      titulo: "Algo salió mal",
      mensaje: escritura
        ? "No pudimos confirmar el resultado. Revisa los datos antes de intentarlo de nuevo."
        : "No fue posible cargar la información. Inténtalo de nuevo.",
      accion: escritura ? "refrescar" : "ninguna",
      verificarAntesDeReintentar: escritura,
    });
  }

  const { estado, codigo } = error;

  if (estado === 401) {
    return decision({
      tono: "advertencia",
      titulo: "Tu sesión venció",
      mensaje: "Inicia sesión nuevamente para continuar.",
      accion: "cerrar_sesion",
    });
  }

  if (estado === 403 && codigo === "USUARIO_INACTIVO") {
    return decision({
      titulo: "Tu cuenta está inactiva",
      mensaje: "Tu cuenta o tu rol fueron desactivados. Comunícate con el área de soporte.",
      accion: "cerrar_sesion",
    });
  }

  if (estado === 403) {
    return decision({
      tono: "advertencia",
      titulo: "Sin acceso a Configuración",
      mensaje: "Sólo un superadministrador puede administrar usuarios, roles y permisos.",
      accion: "bloquear_modulo",
    });
  }

  if (estado === 404) {
    return decision({
      tono: "advertencia",
      titulo: "El registro ya no existe",
      mensaje: error.message || "El elemento solicitado ya no existe.",
      accion: "refrescar",
    });
  }

  if (estado === 409) {
    // Al crear o editar, el conflicto es el correo; al reemplazar entidades,
    // las asignaciones cambiaron por debajo y hay que volver a leerlas.
    const enEntidades = operacion === "entidades";
    return decision({
      titulo: "No se pudo guardar",
      mensaje: error.message,
      campos: enEntidades ? {} : { correo: error.message },
      accion: enEntidades ? "refrescar" : "ninguna",
    });
  }

  if (estado === 422) {
    const campos: Record<string, string> = {};
    for (const detalle of error.detalles) {
      campos[detalle.campo] ??= mensajeValidacion(detalle.tipo);
    }
    return decision({
      titulo: "Revisa los datos",
      mensaje:
        operacion === "lectura"
          ? "Alguno de los filtros no es válido."
          : "Hay campos con valores no válidos.",
      campos,
    });
  }

  if (estado === 400) {
    // Regla de negocio: el mensaje del backend ya es texto para el usuario.
    return decision({ titulo: "No se pudo completar", mensaje: error.message });
  }

  if (codigo === CODIGO_ERROR_RED || estado === 0) {
    return decision({
      titulo: escritura ? "No pudimos confirmar el resultado" : "Sin conexión",
      mensaje: escritura
        ? "Se perdió la conexión antes de recibir la respuesta. Volvimos a consultar los datos: revisa si el cambio se aplicó antes de intentarlo de nuevo."
        : "No se pudo conectar con el servidor. Verifica tu conexión e inténtalo de nuevo.",
      accion: escritura ? "refrescar" : "ninguna",
      verificarAntesDeReintentar: escritura,
    });
  }

  // 5xx, cuerpos no JSON de un proxy o respuestas fuera de contrato.
  const persistencia = codigo === "ERROR_PERSISTENCIA";
  return decision({
    titulo: escritura ? "No pudimos confirmar el resultado" : "Servicio no disponible",
    mensaje: escritura
      ? persistencia
        ? "No fue posible guardar la operación. Volvimos a consultar los datos: revisa si el cambio se aplicó antes de intentarlo de nuevo."
        : "Ocurrió un problema al procesar la solicitud. Volvimos a consultar los datos: revisa si el cambio se aplicó antes de intentarlo de nuevo."
      : codigo === CODIGO_RESPUESTA_INESPERADA
        ? "La respuesta del servidor no se pudo interpretar. Inténtalo de nuevo."
        : "El servicio no está disponible en este momento. Inténtalo de nuevo más tarde.",
    accion: escritura ? "refrescar" : "ninguna",
    verificarAntesDeReintentar: escritura,
  });
}
