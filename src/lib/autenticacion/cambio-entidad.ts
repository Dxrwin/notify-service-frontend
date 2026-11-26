// Cambio de entidad operativa contra el backend.
//
// El backend es la autoridad: la entidad vigente se cambia con
// POST /v1/autenticacion/cambiar-entidad, que rota ambos tokens e invalida los
// anteriores. El frontend nunca cambia solo `X-Entidad` ni el almacenamiento,
// porque eso dejaría la reclamación `entidad` del JWT apuntando a otra cosa y
// toda consulta posterior terminaría en 403 ENTIDAD_NO_AUTORIZADA.
//
// Orden obligatorio: bloquear, cancelar lo pendiente, pedir, y sólo con un 200
// reemplazar la sesión de forma atómica, limpiar cachés y publicar el cambio.
// Ante cualquier error no se toca nada y se conserva la entidad anterior.
import { cambiarEntidad } from "../api/autenticacion-api";
import { ErrorAcceso, esErrorAcceso } from "../api/normalizar-error";
import type { RespuestaToken, SeleccionEntidad } from "../../types/autenticacion";
import {
  almacenesNavegador,
  guardarSesion,
  leerApiKey,
  limpiarSesion,
  marcarSesionVencida,
  type Almacenes,
} from "./almacenamiento-sesion";
import {
  cancelarPeticionesEmpresariales,
  leerEntidadActiva,
  limpiarCacheConsultas,
  publicarCambioDeEntidad,
} from "./entidad-activa";
import { obtenerTokenAccesoVigente } from "./renovador-sesion";

/** Códigos sintéticos del cliente; no vienen del backend. */
export const CODIGO_SIN_ALMACENAMIENTO = "SIN_ALMACENAMIENTO";
export const CODIGO_CAMBIO_NO_DISPONIBLE = "CAMBIO_NO_DISPONIBLE";
export const CODIGO_ERROR_ALMACENAMIENTO = "ERROR_ALMACENAMIENTO";

export interface DependenciasCambioEntidad {
  almacenes?: Almacenes | null;
  ahora?: () => number;
  obtenerToken?: () => Promise<string | null>;
  cambiar?: (tokenAcceso: string, codigo: SeleccionEntidad) => Promise<RespuestaToken>;
}

function sesionNoUtilizable(almacenes: Almacenes): ErrorAcceso {
  limpiarSesion(almacenes);
  marcarSesionVencida(almacenes);
  return new ErrorAcceso({
    estado: 401,
    codigo: "ACCESO_NO_AUTORIZADO",
    mensaje: "La sesión venció.",
  });
}

/**
 * Cambia la entidad de la sesión. Devuelve la entidad que confirmó el backend,
 * que puede no ser exactamente la pedida si el servidor la normaliza.
 * Lanza `ErrorAcceso` sin haber modificado nada cuando falla.
 */
export async function cambiarEntidadDeSesion(
  codigo: SeleccionEntidad,
  dependencias: DependenciasCambioEntidad = {},
): Promise<SeleccionEntidad> {
  const almacenes = dependencias.almacenes ?? almacenesNavegador();
  if (!almacenes) {
    throw new ErrorAcceso({
      estado: 0,
      codigo: CODIGO_SIN_ALMACENAMIENTO,
      mensaje: "Este navegador no permite guardar la sesión.",
    });
  }

  // El acceso heredado por API Key queda fijado a One2Credit por el backend.
  if (leerApiKey(almacenes)) {
    throw new ErrorAcceso({
      estado: 403,
      codigo: CODIGO_CAMBIO_NO_DISPONIBLE,
      mensaje: "El acceso por API Key no permite cambiar de entidad.",
    });
  }

  // Ya se está operando sobre ella: no se gasta una rotación de tokens.
  if (leerEntidadActiva(almacenes) === codigo) return codigo;

  // Lo que siga pidiendo datos pertenece a la entidad anterior.
  cancelarPeticionesEmpresariales();

  const obtenerToken = dependencias.obtenerToken ?? (() => obtenerTokenAccesoVigente());
  const tokenAcceso = await obtenerToken();
  if (!tokenAcceso) throw sesionNoUtilizable(almacenes);

  const pedir =
    dependencias.cambiar ??
    ((token: string, destino: SeleccionEntidad) =>
      cambiarEntidad(token, { codigo_entidad: destino }));

  // Los plazos se cuentan desde que salió la petición (conservador ante latencia).
  const inicioPeticion = dependencias.ahora?.() ?? Date.now();
  let respuesta: RespuestaToken;
  try {
    respuesta = await pedir(tokenAcceso, codigo);
  } catch (error) {
    // Un 401 o una cuenta desactivada dejan la sesión inservible.
    if (esErrorAcceso(error) && (error.estado === 401 || error.codigo === "USUARIO_INACTIVO")) {
      limpiarSesion(almacenes);
      marcarSesionVencida(almacenes);
    }
    throw error;
  }

  // A partir de aquí ya hay un 200: se reemplaza todo o no queda nada.
  try {
    guardarSesion(respuesta, { ahora: inicioPeticion, almacenes });
  } catch {
    // `guardarSesion` ya limpió los restos incompletos.
    limpiarSesion(almacenes);
    marcarSesionVencida(almacenes);
    throw new ErrorAcceso({
      estado: 0,
      codigo: CODIGO_ERROR_ALMACENAMIENTO,
      mensaje: "No fue posible guardar la sesión en este navegador.",
    });
  }

  limpiarCacheConsultas(almacenes);
  publicarCambioDeEntidad();
  return respuesta.usuario.entidad_activa;
}
