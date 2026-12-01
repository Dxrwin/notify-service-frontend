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
  | "permisos"
  /** Listado de cuentas para restablecer el login. */
  | "accesos_login"
  /** Restablecimiento del acceso por contraseña de otra cuenta. */
  | "restablecer_login";

/** Las dos operaciones de «Restablecer login»: tienen su propio 403 y 404. */
const RESTABLECER_LOGIN = new Set<OperacionConfiguracion>(["accesos_login", "restablecer_login"]);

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
  /**
   * El operador ya no puede ejecutar esta acción (403 en una ruta que no es
   * todo el módulo): se oculta la sección sin cerrar Configuración.
   */
  retirarAccion: boolean;
}

const ESCRITURAS = new Set<OperacionConfiguracion>([
  "crear",
  "editar",
  "entidades",
  "contrasena",
  "revocar",
  "permisos",
  "restablecer_login",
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
    retirarAccion: false,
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

  if (estado === 403 && RESTABLECER_LOGIN.has(operacion)) {
    // Puede haber perdido la capacidad, o la cuenta salió de sus entidades
    // entre la selección y la confirmación. No es un fallo de todo el módulo.
    return decision({
      tono: "advertencia",
      titulo: "Ya no puedes restablecer este acceso",
      mensaje:
        "Tus permisos o las entidades asignadas cambiaron. Vuelve a revisar la lista antes de intentarlo de nuevo.",
      accion: "refrescar",
      retirarAccion: true,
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

  if (estado === 404 && RESTABLECER_LOGIN.has(operacion)) {
    return decision({
      tono: "advertencia",
      titulo: "La cuenta no está disponible",
      mensaje: "Esa cuenta ya no existe o quedó inactiva. Volvimos a consultar la lista.",
      accion: "refrescar",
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
        operacion === "lectura" || operacion === "accesos_login"
          ? "Alguno de los filtros no es válido."
          : operacion === "restablecer_login"
            ? "La cuenta seleccionada no es válida. Vuelve a elegirla en la lista."
            : "Hay campos con valores no válidos.",
      campos,
      // Una selección inválida no se reenvía: se vuelve a leer la lista.
      accion: operacion === "restablecer_login" ? "refrescar" : "ninguna",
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
