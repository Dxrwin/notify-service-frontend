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
  /** Se ofrece «Reintentar» (manual) con los filtros actuales. */
  reintentable: boolean;
  /**
   * El servidor marcó el error `reintentable: true`: se puede repetir solo, con
   * intentos limitados y respetando `Retry-After`. Validaciones, errores de
   * estructura e internos nunca se repiten solos.
   */
  automatico: boolean;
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
  return { alcance: "panel", reintentable: false, automatico: false, campos: [], descartarDatos: false, ...parcial };
}

export function decidirErrorComercial(error: unknown): DecisionComercial {
  const base = decidirSinBandera(error);
  // Sólo lo que el servidor declara repetible se repite solo.
  return { ...base, automatico: base.alcance === "panel" && esErrorAcceso(error) && error.reintentable === true };
}

function decidirSinBandera(error: unknown): DecisionComercial {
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

// ── Cosechas, metas y cumplimiento ──────────────────────────────────────────

export type OperacionCosecha = "catalogo" | "meta" | "cumplimiento" | "guardar_cosecha" | "guardar_meta";

export type AccionCosecha =
  /** Sesión inválida: gestor global (volver al acceso). */
  | "sesion"
  /** 403: detener y actualizar los accesos de la sesión. */
  | "accesos"
  /** 404: la cosecha ya no existe; volver a leer el catálogo. */
  | "recargar_catalogo"
  /** 410: preparar una única consulta nueva. */
  | "preparar"
  /** 409 de preparación: seguir el mismo ID. */
  | "esperar"
  /** 422: corregir campos o avisar que la cosecha no inicia. */
  | "corregir"
  /** Mostrar el mensaje (con «Reintentar» si es una lectura). */
  | "informar";

export interface DecisionCosecha {
  accion: AccionCosecha;
  titulo: string;
  mensaje: string;
  /** Reintento manual: sólo lecturas. Una escritura nunca se repite sola. */
  reintentable: boolean;
  /** Errores por campo del formulario (codigo, fecha_desde, fecha_hasta, monto). */
  campos: Record<string, string>;
  /** 422 `COSECHA_FUTURA`: la cosecha aún no inicia. */
  futura: boolean;
}

const ESCRITURAS = new Set<OperacionCosecha>(["guardar_cosecha", "guardar_meta"]);
const CAMPOS_COSECHA: Record<string, string> = {
  codigo: "Revisa el código: letras, números, guion o guion bajo.",
  fecha_desde: "Revisa la fecha inicial.",
  fecha_hasta: "Revisa la fecha final.",
  monto: "Revisa el monto: no negativo y con dos decimales como máximo.",
};

export function decidirErrorCosecha(error: unknown, operacion: OperacionCosecha): DecisionCosecha {
  const escritura = ESCRITURAS.has(operacion);
  const d = (parcial: Partial<DecisionCosecha> & Pick<DecisionCosecha, "accion" | "titulo" | "mensaje">): DecisionCosecha => ({
    reintentable: false,
    campos: {},
    futura: false,
    ...parcial,
  });

  if (!esErrorAcceso(error)) {
    return d({
      accion: "informar",
      titulo: "Algo salió mal",
      mensaje: escritura ? "No fue posible guardar. Tus datos siguen en el formulario." : "No fue posible cargar la información.",
      reintentable: !escritura,
    });
  }
  const { estado, codigo } = error;
  if (estado === 401) {
    return d({ accion: "sesion", titulo: "Tu sesión venció", mensaje: "Inicia sesión nuevamente para continuar." });
  }
  if (estado === 403) {
    return d({
      accion: "accesos",
      titulo: codigo === "ENTIDAD_NO_AUTORIZADA" ? "Sin acceso a esta entidad" : "Acceso restringido",
      mensaje:
        codigo === "ENTIDAD_NO_AUTORIZADA"
          ? "La entidad seleccionada no está autorizada para tu cuenta o está inactiva."
          : escritura
            ? "Tu cuenta ya no tiene permiso para esta acción. Se actualizaron tus accesos."
            : "Tu cuenta no tiene permiso para consultar esta información.",
    });
  }
  if (estado === 404) {
    return d({
      accion: "recargar_catalogo",
      titulo: "La cosecha ya no está disponible",
      mensaje: "Se actualizó la lista de cosechas. Elige otra para continuar.",
    });
  }
  if (estado === 409 && codigo === CODIGO_CONSULTA_EN_PREPARACION) {
    return d({ accion: "esperar", titulo: "Datos en preparación", mensaje: "Los datos todavía se están preparando." });
  }
  if (estado === 409) {
    return d({
      accion: "informar",
      titulo: "La configuración entra en conflicto",
      mensaje: "Ya existe una cosecha con ese código o la meta cambió al mismo tiempo. Revisa los datos y vuelve a guardar.",
      campos: operacion === "guardar_cosecha" ? { codigo: "Ya existe una cosecha con este código." } : {},
    });
  }
  if (estado === 410) {
    return d({
      accion: "preparar",
      titulo: "Los datos guardados vencieron",
      mensaje: "Se preparan de nuevo para medir el avance.",
    });
  }
  if (estado === 422 && codigo === "COSECHA_FUTURA") {
    return d({
      accion: "corregir",
      titulo: "Aún no inicia",
      mensaje: "Esta cosecha todavía no tiene días transcurridos para consultar.",
      futura: true,
    });
  }
  if (estado === 422) {
    const campos: Record<string, string> = {};
    for (const detalle of error.detalles) {
      const campo = detalle.campo.replace(/^(?:body|query)\./, "");
      if (CAMPOS_COSECHA[campo]) campos[campo] = CAMPOS_COSECHA[campo];
    }
    return d({
      accion: "corregir",
      titulo: "Revisa los datos",
      mensaje: escritura ? "Algún campo no es válido. Corrígelo y vuelve a guardar." : "La consulta de la cosecha no es válida.",
      campos,
    });
  }
  if (codigo === CODIGO_ERROR_RED || estado === 0) {
    return d({
      accion: "informar",
      titulo: "Sin conexión",
      mensaje: escritura
        ? "No se pudo conectar con el servidor. Tus datos siguen en el formulario."
        : "No se pudo conectar con el servidor. Verifica tu conexión.",
      reintentable: !escritura,
    });
  }
  // 500, 502, 503: error y reintento explícito sólo para lecturas.
  return d({
    accion: "informar",
    titulo: escritura ? "No se pudo guardar" : "No se pudo cargar",
    mensaje: escritura
      ? "Ocurrió un problema en el servidor. Tus datos siguen en el formulario; puedes intentarlo de nuevo."
      : "Ocurrió un problema en el servidor. Puedes reintentar.",
    reintentable: !escritura,
  });
}
