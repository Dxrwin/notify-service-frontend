// Filtros del listado de «Restablecer login»: del estado visual a la query.
//
// Reglas del contrato:
//  - una búsqueda vacía no se envía (nunca `buscar=`);
//  - `bloqueado` sólo viaja con un valor elegido; `bloqueado=0` sí se envía,
//    porque 0 es un valor, no «vacío»;
//  - cambiar la búsqueda o el filtro vuelve a la página 1 (lo hace el hook).
import type { Binario, FiltrosAccesosLogin } from "../../../types/configuracion";
import { LONGITUD_MAXIMA_BUSQUEDA, TAMANO_POR_DEFECTO } from "./filtros-usuarios";

export { LONGITUD_MAXIMA_BUSQUEDA, TAMANO_POR_DEFECTO };

/** Valores de los controles, tal como los ve la interfaz. */
export interface ControlesAccesoLogin {
  buscar: string;
  estado: "todos" | "bloqueados" | "disponibles";
}

export const CONTROLES_ACCESO_INICIALES: ControlesAccesoLogin = { buscar: "", estado: "todos" };

const ESTADO_A_BINARIO: Record<ControlesAccesoLogin["estado"], Binario | undefined> = {
  todos: undefined,
  bloqueados: 1,
  disponibles: 0,
};

export function filtrosDesdeControlesAcceso(
  controles: ControlesAccesoLogin,
  pagina: number,
  tamano: number,
): FiltrosAccesosLogin {
  const filtros: FiltrosAccesosLogin = { pagina: Math.max(1, Math.trunc(pagina)), tamano };
  const bloqueado = ESTADO_A_BINARIO[controles.estado];
  if (bloqueado !== undefined) filtros.bloqueado = bloqueado;
  const busqueda = controles.buscar.trim();
  if (busqueda) filtros.buscar = busqueda;
  return filtros;
}

export function construirParametrosAccesosLogin(filtros: FiltrosAccesosLogin): string {
  const parametros = new URLSearchParams({
    pagina: String(filtros.pagina),
    tamano: String(filtros.tamano),
  });
  if (filtros.bloqueado !== undefined) parametros.set("bloqueado", String(filtros.bloqueado));
  const busqueda = filtros.buscar?.trim();
  if (busqueda) parametros.set("buscar", busqueda.slice(0, LONGITUD_MAXIMA_BUSQUEDA));
  return parametros.toString();
}

export function hayFiltrosAccesoActivos(controles: ControlesAccesoLogin): boolean {
  return controles.buscar.trim() !== "" || controles.estado !== "todos";
}

/**
 * ¿Hay algo que restablecer? Con cero intentos y sin bloqueo, la acción no
 * tiene efecto: se deshabilita en lugar de prometer un cambio que no ocurre.
 */
export function necesitaRestablecimiento(acceso: {
  intentos_login: number;
  login_contrasena_bloqueado: Binario;
}): boolean {
  return acceso.login_contrasena_bloqueado === 1 || acceso.intentos_login > 0;
}
