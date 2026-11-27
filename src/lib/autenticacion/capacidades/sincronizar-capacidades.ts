// Actualiza las capacidades de la sesión con GET /v1/cuenta/mi-cuenta.
//
// El login y cada renovación ya las traen; esto cubre cambios hechos mientras
// la sesión sigue abierta. Sólo se tocan `permisos_efectivos` y `permisos_rol`
// del usuario guardado, y sólo si la cuenta es la misma. Cuenta no lleva
// `X-Entidad`. Si falla, se conserva lo que había: no se quitan acciones por
// un error de red.
import { consultarMiCuenta } from "../../api/autenticacion-api";
import { almacenesNavegador, CLAVES_SESION, leerApiKey, leerSesion, type Almacenes } from "../sesion/almacenamiento-sesion";
import { avisarCambioCapacidades } from "./capacidades";
import { obtenerTokenAccesoVigente } from "../sesion/renovador-sesion";
import type { CuentaPropia } from "../../../types/autenticacion";

export interface DependenciasSincronizacion {
  almacenes?: Almacenes | null;
  obtenerToken?: () => Promise<string | null>;
  consultar?: (token: string, senal?: AbortSignal) => Promise<CuentaPropia>;
}

/** Devuelve true si guardó capacidades nuevas. */
export async function sincronizarCapacidades(
  senal?: AbortSignal,
  dependencias: DependenciasSincronizacion = {},
): Promise<boolean> {
  const almacenes = dependencias.almacenes ?? almacenesNavegador();
  if (!almacenes || leerApiKey(almacenes)) return false;
  const usuario = leerSesion(almacenes).usuario;
  if (!usuario) return false;

  const token = await (dependencias.obtenerToken ?? (() => obtenerTokenAccesoVigente()))();
  if (!token) return false;

  let cuenta: CuentaPropia;
  try {
    cuenta = await (dependencias.consultar ?? consultarMiCuenta)(token, senal);
  } catch {
    return false;
  }

  // Pudo cerrarse la sesión o entrar otra cuenta mientras tanto.
  const actual = leerSesion(almacenes).usuario;
  if (!actual || actual.id !== cuenta.id) return false;

  const siguiente = {
    ...actual,
    ...(Array.isArray(cuenta.permisos_efectivos) ? { permisos_efectivos: cuenta.permisos_efectivos } : {}),
    ...(Array.isArray(cuenta.permisos_rol) ? { permisos_rol: cuenta.permisos_rol } : {}),
  };
  if (JSON.stringify(siguiente) === JSON.stringify(actual)) return false;
  try {
    almacenes.sesion.setItem(CLAVES_SESION.usuario, JSON.stringify(siguiente));
  } catch {
    return false;
  }
  avisarCambioCapacidades();
  return true;
}
