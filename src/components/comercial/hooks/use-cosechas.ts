"use client";

// Catálogo de cosechas compartido por «Información general» y «Colocación».
//
//  - GET /v1/comercial/cosechas con el JWT vigente y `X-Entidad`.
//  - Caché SÓLO en memoria, con clave usuario + entidad; las peticiones
//    equivalentes en vuelo comparten promesa. Nada se guarda en el navegador.
//  - Al guardar una cosecha se invalida y las dos pestañas lo vuelven a leer.
//  - Un cambio de entidad o de sesión aborta la lectura y descarta respuestas tardías.
import React from "react";
import { useRouter } from "next/navigation";
import { listarCosechas, esSolicitudAbortada, type Credencial } from "@/src/lib/comercial/api/api-comercial";
import { decidirErrorCosecha, type DecisionCosecha } from "@/src/lib/comercial/api/errores-comercial";
import {
  CODIGO_SESION_VENCIDA,
  CODIGO_SIN_SESION,
  esErrorContextoConsulta,
  exigirContextoConsulta,
} from "@/src/lib/autenticacion/entidad/contexto-consulta";
import {
  entidadDeInstantanea,
  instantaneaDelServidor,
  obtenerInstantanea,
  suscribir,
} from "@/src/lib/autenticacion/entidad/entidad-activa";
import {
  leerApiKey,
  leerSesion,
  limpiarSesion,
  marcarSesionVencida,
} from "@/src/lib/autenticacion/sesion/almacenamiento-sesion";
import { sincronizarCapacidades } from "@/src/lib/autenticacion/capacidades/sincronizar-capacidades";
import { notificaciones } from "@/src/lib/notificaciones/servicio-notificaciones";
import type { Cosecha } from "@/src/types/comercial";

// ── Almacén del módulo ──────────────────────────────────────────────────────

let version = 0;
const oyentes = new Set<() => void>();
const guardados = new Map<string, Cosecha[]>();
const enVuelo = new Map<string, Promise<Cosecha[]>>();

function suscribirCosechas(oyente: () => void): () => void {
  oyentes.add(oyente);
  return () => oyentes.delete(oyente);
}

/** Tras crear o editar una cosecha: las dos pestañas vuelven a leer el catálogo. */
export function invalidarCosechas(): void {
  guardados.clear();
  enVuelo.clear();
  version += 1;
  for (const oyente of oyentes) oyente();
}

/** Al salir del módulo (incluido el cierre de sesión) no queda nada en memoria. */
export function vaciarCosechas(): void {
  guardados.clear();
  enVuelo.clear();
}

/** Credencial de la consulta: JWT + entidad, o la API Key heredada. */
export async function credencialComercial(): Promise<{ credencial: Credencial; usuario: string }> {
  const contexto = await exigirContextoConsulta();
  return {
    credencial: { entidad: contexto.entidad, apiKey: contexto.heredado ? leerApiKey() : null },
    usuario: leerSesion().usuario?.id ?? "api-key",
  };
}

// ── Efectos de una decisión (sesión y accesos) ──────────────────────────────

/**
 * Aplica lo que una decisión exige fuera del componente: 401 → gestor global
 * de sesión (volver al acceso); 403 → actualizar las capacidades de la sesión.
 */
export function useAtenderDecision() {
  const router = useRouter();
  return React.useCallback(
    (decision: DecisionCosecha | null, error?: unknown): DecisionCosecha | null => {
      if (esErrorContextoConsulta(error)) {
        if (error.codigo === CODIGO_SESION_VENCIDA || error.codigo === CODIGO_SIN_SESION) {
          notificaciones.advertencia("Tu sesión venció", "Inicia sesión nuevamente para continuar.");
          router.replace("/auth");
          return null;
        }
        return { accion: "informar", titulo: "No se puede consultar", mensaje: error.message, reintentable: false, campos: {}, futura: false };
      }
      if (!decision) return null;
      if (decision.accion === "sesion") {
        limpiarSesion();
        marcarSesionVencida();
        notificaciones.advertencia(decision.titulo, decision.mensaje);
        router.replace("/auth");
        return null;
      }
      if (decision.accion === "accesos") void sincronizarCapacidades();
      return decision;
    },
    [router],
  );
}

// ── Hook ────────────────────────────────────────────────────────────────────

export interface CatalogoCosechas {
  estado: "inactivo" | "cargando" | "listo" | "error";
  cosechas: Cosecha[] | null;
  decision: DecisionCosecha | null;
}

const INACTIVO: CatalogoCosechas = { estado: "inactivo", cosechas: null, decision: null };

/** Lee el catálogo mientras `activo`; se relee al invalidarlo o al cambiar de entidad. */
export function useCosechas(activo: boolean) {
  const instantanea = React.useSyncExternalStore(suscribir, obtenerInstantanea, instantaneaDelServidor);
  const entidad = entidadDeInstantanea(instantanea);
  const versionCatalogo = React.useSyncExternalStore(suscribirCosechas, () => version, () => 0);
  const [catalogo, setCatalogo] = React.useState<CatalogoCosechas>(INACTIVO);
  const [recargas, setRecargas] = React.useState(0);
  const atender = useAtenderDecision();
  const entidadMostrada = React.useRef(entidad);

  React.useEffect(() => {
    if (!activo) return;
    const controlador = new AbortController();
    let vigente = true;
    // Otra entidad: nada del catálogo anterior queda a la vista mientras carga.
    const otraEntidad = entidadMostrada.current !== entidad;
    entidadMostrada.current = entidad;
    setCatalogo((previo) => ({ estado: "cargando", cosechas: otraEntidad ? null : previo.cosechas, decision: null }));
    void (async () => {
      try {
        const { credencial, usuario } = await credencialComercial();
        const clave = `${usuario}␟${credencial.entidad ?? "api-key"}`;
        // La petición compartida NO lleva la señal de quien la empezó: si ese
        // componente se desmonta (StrictMode monta, desmonta y vuelve a montar en
        // desarrollo), los demás seguirían esperando una petición cancelada para
        // siempre. Un cambio de entidad la cancela igual: toda petición de
        // Comercial se registra como empresarial.
        const pedir = (): Promise<Cosecha[]> => {
          let promesa = enVuelo.get(clave);
          if (!promesa) {
            const nueva = listarCosechas(credencial);
            promesa = nueva;
            enVuelo.set(clave, nueva);
            void nueva.finally(() => enVuelo.get(clave) === nueva && enVuelo.delete(clave)).catch(() => undefined);
          }
          return promesa;
        };
        let cosechas = guardados.get(clave);
        if (!cosechas) {
          try {
            cosechas = await pedir();
          } catch (error) {
            // La compartida se canceló pero esta pantalla aún la necesita: se pide otra vez.
            if (!esSolicitudAbortada(error) || !vigente) throw error;
            enVuelo.delete(clave);
            cosechas = await pedir();
          }
          guardados.set(clave, cosechas);
        }
        if (vigente) setCatalogo({ estado: "listo", cosechas, decision: null });
      } catch (error) {
        if (!vigente || esSolicitudAbortada(error)) return;
        const decision = atender(esErrorContextoConsulta(error) ? null : decidirErrorCosecha(error, "catalogo"), error);
        setCatalogo((previo) => ({ estado: "error", cosechas: previo.cosechas, decision }));
      }
    })();
    return () => {
      vigente = false;
      controlador.abort();
    };
  }, [activo, entidad, versionCatalogo, recargas, atender]);

  const recargar = React.useCallback(() => {
    invalidarCosechas();
    setRecargas((n) => n + 1);
  }, []);

  return { ...catalogo, entidad, recargar };
}
