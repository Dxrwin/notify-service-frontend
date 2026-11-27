// Qué decirle al usuario cuando falla una operación de Notificar.
//
// Mensajes en lenguaje natural, sin identificadores ni credenciales. Reglas:
//  - 401: la sesión ya intentó renovarse una vez; si sigue rechazada, se pide
//    volver a entrar. Con API Key, la clave no es válida.
//  - 403 de entidad: se ofrece elegir otra entidad disponible; nunca se
//    reintenta con la API Key.
//  - 422: se señalan los datos que hay que corregir.
//  - Envíos: un timeout o un resultado incierto NO se reintenta solo, porque
//    podría duplicar correos; la selección se conserva.
import { esErrorContextoConsulta } from "../autenticacion/entidad/contexto-consulta";

export type OperacionNotificar = "consulta" | "lineas" | "envio";

export interface DescripcionError {
  titulo: string;
  mensaje: string;
  /** La sesión quedó sin validez: hay que volver al login. */
  volverAlLogin: boolean;
}

/** Forma mínima de un error HTTP del cliente (`ApiError`). */
interface ErrorHttp {
  status: number;
  data?: unknown;
}

function esErrorHttp(valor: unknown): valor is ErrorHttp {
  return typeof valor === "object" && valor !== null && typeof (valor as ErrorHttp).status === "number";
}

function codigoDe(data: unknown): string | null {
  if (typeof data === "object" && data !== null && typeof (data as { codigo?: unknown }).codigo === "string") {
    return (data as { codigo: string }).codigo;
  }
  return null;
}

const NOMBRES_CAMPO: Record<string, string> = {
  parentId: "línea de destino",
  credits: "créditos seleccionados",
  q: "búsqueda",
  limit: "ítems por página",
  status: "estado del crédito",
  fecha_aprobado: "fecha de aprobación",
  total_financiado: "total financiado",
  estudiante: "documento del estudiante",
  acierta: "acierta",
};

/** Nombres legibles de los campos señalados en un 422, sin repetir. */
export function camposPorCorregir(data: unknown): string[] {
  const detalles = typeof data === "object" && data !== null ? (data as { detalles?: unknown }).detalles : null;
  if (!Array.isArray(detalles)) return [];
  const nombres = detalles
    .map((detalle) => (typeof detalle === "object" && detalle !== null ? (detalle as { campo?: unknown }).campo : null))
    .filter((campo): campo is string => typeof campo === "string" && campo !== "")
    .map((campo) => {
      const ultimo = campo.split(".").filter((parte) => !/^\d+$/.test(parte)).pop() ?? campo;
      return NOMBRES_CAMPO[ultimo] ?? ultimo;
    });
  return [...new Set(nombres)];
}

function esCancelacion(error: unknown): boolean {
  return (
    (error instanceof DOMException && error.name === "AbortError") ||
    (typeof error === "object" && error !== null && (error as { name?: unknown }).name === "AbortError")
  );
}

/**
 * Describe el fallo. Devuelve null para una cancelación (cambio de entidad o
 * pantalla cerrada): no hay nada que avisar.
 */
export function describirErrorNotificar(
  error: unknown,
  operacion: OperacionNotificar,
  conApiKey = false,
): DescripcionError | null {
  if (esCancelacion(error)) return null;

  if (esErrorContextoConsulta(error)) {
    return { titulo: "No se puede continuar", mensaje: error.message, volverAlLogin: error.codigo === "SESION_VENCIDA" || error.codigo === "SIN_SESION" };
  }

  if (!esErrorHttp(error)) {
    return operacion === "envio"
      ? {
          titulo: "Envío sin confirmar",
          mensaje:
            "No se pudo confirmar el envío. Tu selección se conserva: revisa el estado de notificación antes de volver a enviar, para no duplicar correos.",
          volverAlLogin: false,
        }
      : {
          titulo: "Sin conexión con el servidor",
          mensaje: "No se pudo consultar la información. Revisa tu conexión e inténtalo de nuevo.",
          volverAlLogin: false,
        };
  }

  const codigo = codigoDe(error.data);
  const { status } = error;

  if (status === 401) {
    return conApiKey
      ? { titulo: "Acceso denegado", mensaje: "La API Key no es válida o no tiene permisos.", volverAlLogin: false }
      : { titulo: "Sesión vencida", mensaje: "Tu sesión venció. Inicia sesión nuevamente para continuar.", volverAlLogin: true };
  }

  if (status === 403) {
    if (conApiKey) {
      return { titulo: "Acceso denegado", mensaje: "La API Key no es válida o no tiene permisos.", volverAlLogin: false };
    }
    if (codigo === "ENTIDAD_NO_AUTORIZADA" || codigo === "ENTIDAD_NO_ASIGNADA") {
      return {
        titulo: "Entidad no autorizada",
        mensaje: "No tienes acceso a la entidad seleccionada. Elige otra de tus entidades en la parte superior.",
        volverAlLogin: false,
      };
    }
    if (codigo === "USUARIO_INACTIVO" || codigo === "ROL_INACTIVO") {
      return {
        titulo: "Acceso no disponible",
        mensaje: "Tu cuenta no tiene acceso disponible en este momento. Comunícate con un administrador.",
        volverAlLogin: true,
      };
    }
    return { titulo: "Acción no permitida", mensaje: "Tu cuenta no tiene permiso para esta acción.", volverAlLogin: false };
  }

  if (status === 422) {
    const campos = camposPorCorregir(error.data);
    return {
      titulo: "Revisa los datos",
      mensaje: campos.length
        ? `Corrige estos datos antes de continuar: ${campos.join(", ")}.`
        : "Hay datos que deben corregirse antes de continuar.",
      volverAlLogin: false,
    };
  }

  if (codigo === "INTEGRACION_ENTIDAD_NO_CONFIGURADA") {
    return {
      titulo: "Entidad no disponible",
      mensaje: "La integración de la entidad seleccionada no está disponible. Elige otra entidad o inténtalo más tarde.",
      volverAlLogin: false,
    };
  }

  if (operacion === "envio") {
    return {
      titulo: "No se completó el envío",
      mensaje:
        "No fue posible confirmar el envío. Tu selección se conserva: revisa el estado de notificación antes de reintentar, para no duplicar correos.",
      volverAlLogin: false,
    };
  }
  return {
    titulo: operacion === "lineas" ? "No se cargaron las líneas" : "No se pudo consultar",
    mensaje: "El servicio no respondió como se esperaba. Inténtalo de nuevo en unos momentos.",
    volverAlLogin: false,
  };
}
