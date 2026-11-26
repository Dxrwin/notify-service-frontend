"use client";

// Datos de la pantalla: usuarios, roles y catálogo de entidades.
//
// Los tres se piden en paralelo al montar y cada uno tiene su propio estado:
// si falla uno, los demás se muestran igual (requerimiento §9.1).
// Las respuestas tardías se descartan cancelando la petición anterior.
import { useCallback, useEffect, useRef, useState } from "react";
import {
  listarEstadoEntidades,
  listarRoles,
  listarUsuarios,
} from "@/src/lib/configuracion/api-configuracion";
import type { DecisionError } from "@/src/lib/configuracion/errores-configuracion";
import {
  CONTROLES_INICIALES,
  ESPERA_BUSQUEDA_MS,
  TAMANO_POR_DEFECTO,
  filtrosDesdeControles,
  paginaAjustada,
  type ControlesFiltro,
} from "@/src/lib/configuracion/filtros-usuarios";
import type {
  EstadoEntidad,
  ListaUsuarios,
  RolConfiguracion,
} from "@/src/types/configuracion";
import type { ManejarError } from "./use-manejo-errores";

export type Recurso<T> =
  | { estado: "cargando"; datos: T | null }
  | { estado: "listo"; datos: T }
  | { estado: "error"; datos: T | null; decision: DecisionError };

/** Catálogo que se pide una vez y se puede recargar. */
function useCatalogo<T>(
  cargar: (senal: AbortSignal) => Promise<T>,
  manejar: ManejarError,
) {
  const [recurso, setRecurso] = useState<Recurso<T>>({ estado: "cargando", datos: null });
  const controlador = useRef<AbortController | null>(null);

  const recargar = useCallback(async () => {
    controlador.current?.abort();
    const actual = new AbortController();
    controlador.current = actual;
    setRecurso((previo) => ({ estado: "cargando", datos: previo.datos }));
    try {
      const datos = await cargar(actual.signal);
      if (actual.signal.aborted) return;
      setRecurso({ estado: "listo", datos });
    } catch (error) {
      if (actual.signal.aborted) return;
      const decision = manejar(error, "lectura");
      if (decision) setRecurso((previo) => ({ estado: "error", datos: previo.datos, decision }));
    }
  }, [cargar, manejar]);

  useEffect(() => {
    // Carga inicial: un efecto que sincroniza con el backend.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void recargar();
    return () => controlador.current?.abort();
  }, [recargar]);

  return { recurso, setRecurso, recargar };
}

const cargarRoles = (senal: AbortSignal) => listarRoles(senal);
const cargarEntidades = (senal: AbortSignal) => listarEstadoEntidades(senal);

export function useRoles(manejar: ManejarError) {
  const { recurso, setRecurso, recargar } = useCatalogo<RolConfiguracion[]>(cargarRoles, manejar);

  /** Tras guardar permisos, el rol devuelto reemplaza al anterior. */
  const reemplazarRol = useCallback(
    (rol: RolConfiguracion) => {
      setRecurso((previo) =>
        previo.datos
          ? {
              estado: "listo",
              datos: previo.datos.map((candidato) => (candidato.codigo === rol.codigo ? rol : candidato)),
            }
          : previo,
      );
    },
    [setRecurso],
  );

  return { roles: recurso, recargarRoles: recargar, reemplazarRol };
}

export function useEntidades(manejar: ManejarError) {
  const { recurso, recargar } = useCatalogo<EstadoEntidad[]>(cargarEntidades, manejar);
  return { entidades: recurso, recargarEntidades: recargar };
}

/** Listado con filtros, búsqueda diferida y paginación. */
export function useListadoUsuarios(manejar: ManejarError) {
  const [controles, setControles] = useState<ControlesFiltro>(CONTROLES_INICIALES);
  const [busquedaAplicada, setBusquedaAplicada] = useState("");
  const [pagina, setPagina] = useState(1);
  const [tamano, setTamano] = useState(TAMANO_POR_DEFECTO);
  const [listado, setListado] = useState<Recurso<ListaUsuarios>>({ estado: "cargando", datos: null });
  const controlador = useRef<AbortController | null>(null);

  // La búsqueda espera 350 ms a que se deje de escribir.
  useEffect(() => {
    const espera = setTimeout(() => {
      setBusquedaAplicada(controles.buscar);
      setPagina(1);
    }, ESPERA_BUSQUEDA_MS);
    return () => clearTimeout(espera);
  }, [controles.buscar]);

  const filtros = filtrosDesdeControles({ ...controles, buscar: busquedaAplicada }, pagina, tamano);
  const claveFiltros = JSON.stringify(filtros);

  const cargar = useCallback(async (): Promise<ListaUsuarios | null> => {
    controlador.current?.abort();
    const actual = new AbortController();
    controlador.current = actual;
    const pedidos = JSON.parse(claveFiltros) as typeof filtros;
    setListado((previo) => ({ estado: "cargando", datos: previo.datos }));
    try {
      const lista = await listarUsuarios(pedidos, actual.signal);
      if (actual.signal.aborted) return null;
      // Página fuera del total (p. ej. tras desactivar el último de ella).
      const ajustada = paginaAjustada(lista);
      if (ajustada !== null) {
        setPagina(ajustada);
        return lista;
      }
      setListado({ estado: "listo", datos: lista });
      return lista;
    } catch (error) {
      if (actual.signal.aborted) return null;
      const decision = manejar(error, "lectura");
      if (decision) setListado((previo) => ({ estado: "error", datos: previo.datos, decision }));
      return null;
    }
    // `claveFiltros` resume todos los filtros: cambia cuando cambia alguno.
  }, [claveFiltros, manejar]);

  useEffect(() => {
    // Sincroniza con el backend cada vez que cambian los filtros; el estado de
    // «cargando» que se fija dentro es parte de esa sincronización.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void cargar();
    return () => controlador.current?.abort();
  }, [cargar]);

  /** Cambiar cualquier filtro (salvo la búsqueda, que espera) vuelve a la página 1. */
  const cambiarControles = useCallback((cambios: Partial<ControlesFiltro>) => {
    setControles((previos) => ({ ...previos, ...cambios }));
    if (!("buscar" in cambios)) setPagina(1);
  }, []);

  const limpiarFiltros = useCallback(() => {
    setControles(CONTROLES_INICIALES);
    setBusquedaAplicada("");
    setPagina(1);
  }, []);

  const cambiarTamano = useCallback((nuevo: number) => {
    setTamano(nuevo);
    setPagina(1);
  }, []);

  return {
    controles,
    cambiarControles,
    limpiarFiltros,
    pagina,
    setPagina,
    tamano,
    cambiarTamano,
    listado,
    recargar: cargar,
  };
}
