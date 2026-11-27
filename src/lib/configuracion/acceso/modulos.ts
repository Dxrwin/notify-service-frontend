// Qué módulos del menú ve la sesión.
//
// Depende sólo de las capacidades efectivas (lib/autenticacion/capacidades/capacidades.ts).
// Las preferencias antiguas `modulo:<modulo>:<entidad>` guardadas en el rol no
// ocultan nada: el backend ya no las aplica y personal, admin y superAdmin
// comparten las capacidades empresariales base.
//
// Es presentación: el backend autoriza cada operación.
import { CAPACIDAD, tieneCapacidad, type EstadoCapacidades } from "../../autenticacion/capacidades/capacidades";

export type CodigoModulo = "dashboard" | "comercial" | "notificar";

export interface Modulo {
  codigo: CodigoModulo;
  etiqueta: string;
  ruta: string;
}

/** En el orden del menú. */
export const MODULOS: readonly Modulo[] = [
  { codigo: "dashboard", etiqueta: "Dashboard", ruta: "/main-menu/dashboard" },
  { codigo: "comercial", etiqueta: "Comercial", ruta: "/main-menu/comercial" },
  { codigo: "notificar", etiqueta: "Notificar universidades", ruta: "/main-menu/notificar" },
];

/** Entradas antiguas de visibilidad guardadas en los permisos del rol. */
export const PREFIJO_MODULO = "modulo:";
export const MARCA_MODULOS_CONFIGURADOS = "modulos:configurados";

export function esCodigoModulo(valor: unknown): valor is CodigoModulo {
  return MODULOS.some((modulo) => modulo.codigo === valor);
}

/**
 * Módulos visibles para un estado de capacidades.
 *  - Dashboard y Comercial: consultar Kuenta.
 *  - Notificar universidades: consultar Kuenta (listado) o enviar notificaciones.
 * Capacidades desconocidas o sin sesión: ninguno (se pide actualizar la sesión).
 */
export function modulosVisibles(estado: EstadoCapacidades): CodigoModulo[] {
  const consulta = tieneCapacidad(estado, CAPACIDAD.consultarKuenta);
  const envia = tieneCapacidad(estado, CAPACIDAD.enviarNotificaciones);
  const visibles: CodigoModulo[] = [];
  if (consulta) visibles.push("dashboard", "comercial");
  if (consulta || envia) visibles.push("notificar");
  return visibles;
}

/** Módulo al que pertenece una ruta, o null si no es de ninguno. */
export function moduloDeRuta(ruta: string | null | undefined): CodigoModulo | null {
  if (!ruta) return null;
  const encontrado = MODULOS.find((modulo) => ruta === modulo.ruta || ruta.startsWith(`${modulo.ruta}/`));
  return encontrado?.codigo ?? null;
}

/** Primera pantalla tras el acceso: el primer módulo visible o, si no hay, el inicio. */
export function rutaInicial(visibles: readonly CodigoModulo[]): string {
  return MODULOS.find((modulo) => visibles.includes(modulo.codigo))?.ruta ?? "/main-menu";
}
