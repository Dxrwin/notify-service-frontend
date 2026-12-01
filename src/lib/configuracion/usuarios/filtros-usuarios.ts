// Filtros del listado de usuarios: del estado visual a la query del backend.
//
// «Todos» no se envía: se omite el parámetro. Nunca `rol=todos`, `activo=` ni
// `entidad=todas`. `activo=0` sí se envía, porque 0 es un valor, no «vacío».
import type { CodigoEntidad } from "../../../types/autenticacion";
import type { Binario, CodigoRol, FiltrosUsuarios } from "../../../types/configuracion";

/** Forma común de las respuestas paginadas de Configuración. */
export interface PaginaListada {
  elementos: readonly unknown[];
  pagina: number;
  tamano: number;
  total: number;
}

export const TAMANO_POR_DEFECTO = 20;
export const TAMANOS_PAGINA = [10, 20, 50] as const;
export const LONGITUD_MAXIMA_BUSQUEDA = 100;
export const ESPERA_BUSQUEDA_MS = 350;

export function construirParametrosUsuarios(filtros: FiltrosUsuarios): string {
  const parametros = new URLSearchParams({
    pagina: String(filtros.pagina),
    tamano: String(filtros.tamano),
  });
  if (filtros.rol) parametros.set("rol", filtros.rol);
  if (filtros.activo !== undefined) parametros.set("activo", String(filtros.activo));
  if (filtros.entidad) parametros.set("entidad", filtros.entidad);
  const busqueda = filtros.buscar?.trim();
  if (busqueda) parametros.set("buscar", busqueda.slice(0, LONGITUD_MAXIMA_BUSQUEDA));
  return parametros.toString();
}

/** Valores de los controles de filtro, tal como los ve la interfaz. */
export interface ControlesFiltro {
  buscar: string;
  estado: "todos" | "activos" | "inactivos";
  rol: CodigoRol | "todos";
  entidad: CodigoEntidad | "todas";
}

export const CONTROLES_INICIALES: ControlesFiltro = {
  buscar: "",
  estado: "todos",
  rol: "todos",
  entidad: "todas",
};

const ESTADO_A_BINARIO: Record<ControlesFiltro["estado"], Binario | undefined> = {
  todos: undefined,
  activos: 1,
  inactivos: 0,
};

export function filtrosDesdeControles(
  controles: ControlesFiltro,
  pagina: number,
  tamano: number,
): FiltrosUsuarios {
  const filtros: FiltrosUsuarios = { pagina: Math.max(1, Math.trunc(pagina)), tamano };
  if (controles.rol !== "todos") filtros.rol = controles.rol;
  const activo = ESTADO_A_BINARIO[controles.estado];
  if (activo !== undefined) filtros.activo = activo;
  if (controles.entidad !== "todas") filtros.entidad = controles.entidad;
  const busqueda = controles.buscar.trim();
  if (busqueda) filtros.buscar = busqueda;
  return filtros;
}

export function hayFiltrosActivos(controles: ControlesFiltro): boolean {
  return (
    controles.buscar.trim() !== "" ||
    controles.estado !== "todos" ||
    controles.rol !== "todos" ||
    controles.entidad !== "todas"
  );
}

export function totalPaginas(total: number, tamano: number): number {
  if (total <= 0 || tamano <= 0) return 1;
  return Math.ceil(total / tamano);
}

/**
 * Tras borrar o filtrar, la página pedida puede quedar fuera del total: el
 * backend responde `elementos: []` con `total > 0`. Devuelve la última página
 * con datos, o null si no hay que moverse.
 */
export function paginaAjustada(lista: PaginaListada): number | null {
  if (lista.elementos.length > 0 || lista.total === 0) return null;
  const ultima = totalPaginas(lista.total, lista.tamano);
  return lista.pagina > ultima ? ultima : null;
}

/** «Mostrando 21–40 de 56». */
export function rangoMostrado(lista: PaginaListada): { desde: number; hasta: number } {
  if (lista.elementos.length === 0) return { desde: 0, hasta: 0 };
  const desde = (lista.pagina - 1) * lista.tamano + 1;
  return { desde, hasta: desde + lista.elementos.length - 1 };
}
