"use client";

// Listado de cuentas para «Restablecer login».
//
//  - Búsqueda diferida: se espera a que se deje de escribir.
//  - Cada consulta cancela la anterior, así que una respuesta tardía no pisa
//    a la nueva. Nunca se piden todas las páginas para buscar.
//  - Cambiar búsqueda o filtro vuelve a la página 1; si la página pedida queda
//    fuera del total, se salta a la última con datos.
//  - Un cambio de entidad o de usuario cancela lo pendiente y limpia la
//    selección, aunque esta API no dependa del selector de entidad.
import { useCallback, useEffect, useRef, useState } from "react";
import { listarAccesosLogin } from "@/src/lib/configuracion/api/api-configuracion";
import type { DecisionError } from "@/src/lib/configuracion/api/errores-configuracion";
import {
  CONTROLES_ACCESO_INICIALES,
  TAMANO_POR_DEFECTO,
  filtrosDesdeControlesAcceso,
  type ControlesAccesoLogin,
} from "@/src/lib/configuracion/usuarios/filtros-accesos-login";
import { ESPERA_BUSQUEDA_MS, paginaAjustada } from "@/src/lib/configuracion/usuarios/filtros-usuarios";
import { obtenerGeneracion, suscribir } from "@/src/lib/autenticacion/entidad/entidad-activa";
import type { PaginaAccesos } from "@/src/types/configuracion";
import type { Recurso } from "../hooks/use-datos-configuracion";
import type { ManejarError } from "../hooks/use-manejo-errores";

export interface ListadoAccesos {
  controles: ControlesAccesoLogin;
  cambiarControles: (cambios: Partial<ControlesAccesoLogin>) => void;
  limpiarFiltros: () => void;
  pagina: number;
  setPagina: (pagina: number) => void;
  tamano: number;
  cambiarTamano: (tamano: number) => void;
  recurso: Recurso<PaginaAccesos>;
  recargar: () => Promise<PaginaAccesos | null>;
  /** Cambia cuando cambia la entidad en uso: sirve para limpiar la selección. */
  generacion: number;
}

export function useAccesosLogin(manejar: ManejarError): ListadoAccesos {
  const [controles, setControles] = useState<ControlesAccesoLogin>(CONTROLES_ACCESO_INICIALES);
  const [busquedaAplicada, setBusquedaAplicada] = useState("");
  const [pagina, setPagina] = useState(1);
  const [tamano, setTamano] = useState(TAMANO_POR_DEFECTO);
  const [generacion, setGeneracion] = useState(() => obtenerGeneracion());
  const [recurso, setRecurso] = useState<Recurso<PaginaAccesos>>({ estado: "cargando", datos: null });
  const controlador = useRef<AbortController | null>(null);

  useEffect(() => {
    const espera = setTimeout(() => {
      setBusquedaAplicada(controles.buscar);
      setPagina(1);
    }, ESPERA_BUSQUEDA_MS);
    return () => clearTimeout(espera);
  }, [controles.buscar]);

  // Un cambio de entidad cancela lo pendiente y reinicia la vista.
  useEffect(() => {
    return suscribir(() => {
      controlador.current?.abort();
      setGeneracion(obtenerGeneracion());
    });
  }, []);

  const filtros = filtrosDesdeControlesAcceso({ ...controles, buscar: busquedaAplicada }, pagina, tamano);
  const claveFiltros = JSON.stringify(filtros);

  const cargar = useCallback(async (): Promise<PaginaAccesos | null> => {
    controlador.current?.abort();
    const actual = new AbortController();
    controlador.current = actual;
    const pedidos = JSON.parse(claveFiltros) as typeof filtros;
    setRecurso((previo) => ({ estado: "cargando", datos: previo.datos }));
    try {
      const pagina = await listarAccesosLogin(pedidos, actual.signal);
      if (actual.signal.aborted) return null;
      const ajustada = paginaAjustada(pagina);
      if (ajustada !== null) {
        setPagina(ajustada);
        return pagina;
      }
      setRecurso({ estado: "listo", datos: pagina });
      return pagina;
    } catch (error) {
      if (actual.signal.aborted) return null;
      const decision = manejar(error, "accesos_login");
      if (decision) setRecurso((previo) => ({ estado: "error", datos: previo.datos, decision }));
      return null;
    }
    // `claveFiltros` resume los filtros. `generacion` no se usa dentro, pero
    // cambia al cambiar de entidad y debe forzar una lectura nueva.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [claveFiltros, generacion, manejar]);

  useEffect(() => {
    // Sincroniza con el backend cuando cambian los filtros o la entidad.
    void cargar();
    return () => controlador.current?.abort();
  }, [cargar]);

  const cambiarControles = useCallback((cambios: Partial<ControlesAccesoLogin>) => {
    setControles((previos) => ({ ...previos, ...cambios }));
    if (!("buscar" in cambios)) setPagina(1);
  }, []);

  const limpiarFiltros = useCallback(() => {
    setControles(CONTROLES_ACCESO_INICIALES);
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
    recurso,
    recargar: cargar,
    generacion,
  };
}

export type { DecisionError };
