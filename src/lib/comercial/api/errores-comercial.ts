// Qué hacer con cada error de /v1/comercial (requerimiento, «Errores controlados»).
//
// Se decide por estado HTTP, `codigo` y `detalles[].campo`; nunca comparando el
// texto del mensaje, que Pydantic puede cambiar. Los mensajes al usuario son
// texto natural, sin identificadores de seguimiento.
import { CODIGO_ERROR_RED, esErrorAcceso } from "../../api/normalizar-error";

export type AlcanceError =
  /** Afecta sólo al panel que lo pidió: el resto sigue visible. */
  | "panel"
  /** Sesión inválida: volver al login. */
  | "sesion"
  /** El módulo no se puede usar con esta cuenta o entidad: retirar los datos. */
  | "modulo";

export interface DecisionComercial {
  alcance: AlcanceError;
  titulo: string;
  mensaje: string;
  /** Se ofrece «Reintentar» con los filtros actuales. */
  reintentable: boolean;
  /** Filtros a señalar (nombre del parámetro de la query). */
  campos: string[];
  /** Ya no se puede mostrar lo de la entidad anterior. */
  descartarDatos: boolean;
  /** `Retry-After` en segundos, cuando el servidor pide esperar. */
  esperaSegundos?: number | null;
}

/** Códigos de la preparación que el estado de Colocación resuelve por sí mismo. */
export const CODIGO_CONSULTA_EXPIRADA = "CONSULTA_EXPIRADA";
export const CODIGO_CONSULTA_EN_PREPARACION = "CONSULTA_EN_PREPARACION";
export const CODIGO_SIN_CAPACIDAD = "CONSULTAS_SIN_CAPACIDAD";

function decision(parcial: Partial<DecisionComercial> & Pick<DecisionComercial, "titulo" | "mensaje">): DecisionComercial {
  return { alcance: "panel", reintentable: false, campos: [], descartarDatos: false, ...parcial };
}

export function decidirErrorComercial(error: unknown): DecisionComercial {
  if (!esErrorAcceso(error)) {
    return decision({
      titulo: "Algo salió mal",
      mensaje: "No fue posible completar la consulta. Inténtalo de nuevo.",
      reintentable: true,
    });
  }
  const { estado, codigo } = error;

  if (estado === 401) {
    return decision({
      alcance: "sesion",
      titulo: "Tu sesión venció",
      mensaje: "Inicia sesión nuevamente para continuar.",
      descartarDatos: true,
    });
  }
  if (estado === 403 && codigo === "USUARIO_INACTIVO") {
    return decision({
      alcance: "modulo",
      titulo: "Tu cuenta está inactiva",
      mensaje: "Tu cuenta fue deshabilitada, así que no se pueden hacer más consultas. Comunícate con el área de soporte.",
      descartarDatos: true,
    });
  }
  if (estado === 403 && codigo === "CONSULTA_NO_AUTORIZADA") {
    // Un ID de otra entidad: acceso denegado, sin reintento automático.
    return decision({
      titulo: "Consulta no disponible",
      mensaje: "Estos datos no corresponden a la entidad seleccionada. Pulsa Consultar para prepararlos de nuevo.",
    });
  }
  if (estado === 403 && codigo === "ENTIDAD_NO_AUTORIZADA") {
    return decision({
      alcance: "modulo",
      titulo: "Sin acceso a esta entidad",
      mensaje: "La entidad seleccionada no está autorizada o está inactiva. Elige otra en el selector de entidad.",
      descartarDatos: true,
    });
  }
  if (estado === 403) {
    return decision({
      alcance: "modulo",
      titulo: "Acceso restringido",
      mensaje: "Tu rol no tiene permiso para consultar la información comercial.",
      descartarDatos: true,
    });
  }
  if (estado === 404) {
    return decision({
      titulo: "Detalle no disponible",
      mensaje: "Este crédito ya no forma parte de la consulta preparada. Vuelve a consultar para ver los datos actuales.",
    });
  }
  if (estado === 409) {
    return decision({
      titulo: "Datos en preparación",
      mensaje: "Los datos todavía se están preparando. Espera a que termine la carga.",
      reintentable: true,
      esperaSegundos: error.reintentarEnSegundos,
    });
  }
  if (estado === 410) {
    return decision({
      titulo: "Los datos guardados vencieron",
      mensaje: "La consulta preparada ya no está disponible. Vuelve a consultar para prepararla de nuevo.",
      reintentable: true,
    });
  }
  if (estado === 413) {
    return decision({
      titulo: "Archivo demasiado grande",
      mensaje: "El rango supera la capacidad de Excel. Elige un rango menor o descarga en CSV.",
    });
  }
  if (estado === 422 && codigo === "ENCABEZADO_ENTIDAD_INVALIDO") {
    return decision({
      alcance: "modulo",
      titulo: "Elige una entidad",
      mensaje: "La consulta necesita una entidad concreta. Elige una en el selector de entidad.",
      descartarDatos: true,
    });
  }
  if (estado === 422) {
    // `query.fecha_desde` → `fecha_desde`. Se señala el filtro, sin el texto de Pydantic.
    const campos = [
      ...new Set(
        error.detalles
          .map((detalle) => detalle.campo.replace(/^query\./, ""))
          .filter((campo) => campo !== ""),
      ),
    ];
    return decision({
      titulo: "Revisa los filtros",
      mensaje: "Algún filtro no es válido: puede que las fechas estén invertidas o en el futuro, o que una opción ya no exista.",
      campos,
    });
  }
  if (estado === 503 && codigo === CODIGO_SIN_CAPACIDAD) {
    const espera = error.reintentarEnSegundos;
    return decision({
      titulo: "Servidor ocupado",
      mensaje: espera
        ? `El servidor está atendiendo otras consultas. Podrás reintentar en ${espera} s.`
        : "El servidor está atendiendo otras consultas. Inténtalo de nuevo en unos segundos.",
      reintentable: true,
      esperaSegundos: espera,
    });
  }
  if (estado === 503 && codigo === "INTEGRACION_ENTIDAD_NO_CONFIGURADA") {
    return decision({
      alcance: "modulo",
      titulo: "No disponible para esta entidad",
      mensaje: "Colocación no está disponible para esta entidad. Puedes elegir otra en el selector de entidad.",
      descartarDatos: true,
    });
  }
  if (estado === 502 && codigo === "RESPUESTA_KUENTA_INVALIDA") {
    return decision({
      titulo: "Datos incompletos",
      mensaje: "Los datos recibidos están incompletos. Los filtros siguen aquí para reintentar.",
      reintentable: true,
    });
  }
  if (estado === 502) {
    return decision({
      titulo: "No se pudo completar la consulta",
      mensaje: "El servicio externo no respondió como se esperaba. Puedes reintentar con los mismos filtros.",
      reintentable: true,
    });
  }
  if (codigo === CODIGO_ERROR_RED || estado === 0) {
    return decision({
      titulo: "Sin conexión",
      mensaje: "No se pudo conectar con el servidor. Verifica tu conexión e inténtalo de nuevo.",
      reintentable: true,
    });
  }
  return decision({
    titulo: "Algo salió mal",
    mensaje: "Ocurrió un problema inesperado. Puedes reintentar la consulta.",
    reintentable: true,
  });
}
