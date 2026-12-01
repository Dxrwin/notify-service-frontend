"use client";

// Estado de la pestaña «Colocación».
//
// Entrada progresiva:
//  1. Al abrir: catálogos de asesores y universidades, y POST /consultas con
//     el trimestre por meses (criterio desembolso, todos los estados).
//  2. Mientras la preparación no está lista se sondea su progreso (2 s, 5 s
//     pasados 30 s), esperando cada respuesta; se pausa con la pestaña oculta
//     o sin conexión. No se muestran indicadores hasta que está lista.
//  3. Lista: primero la evolución (tarjetas y gráfica); distribución y
//     desglose cuando entran en pantalla. Todos llevan `consulta_id` y las
//     fechas efectivas que devolvió la preparación: el servidor puede
//     reutilizar un conjunto más amplio (octubre dentro del trimestre) y, sin
//     fechas, el informe heredaría las de ese conjunto.
//  4. La tabla pide `enriquecer=false`; al expandir una fila se pide su detalle.
//
//  - Cada recurso tiene su ranura: una petición nueva cancela la anterior.
//  - Una respuesta sólo se publica si sigue siendo de la misma generación (un
//    cambio de entidad sube la generación y descarta lo que llegue tarde).
//  - Caché sólo en memoria, con clave sesión + entidad + recurso + query (que
//    incluye `consulta_id`, rango, agrupación, opciones y página), vigente
//    hasta `expira_en`. Peticiones equivalentes en vuelo comparten promesa.
//  - 410 (vencida) en un informe: se coordina UNA nueva preparación entre
//    todos los componentes. 409 (aún preparando): se sigue el mismo ID.
//  - Un componente sólo se reintenta solo si el servidor marcó el error
//    `reintentable: true` (como máximo 3 veces, respetando `Retry-After`).
//    Validaciones, errores de estructura e internos no se repiten solos:
//    quedan marcados con su botón de recarga. Los fallos se reúnen en `fallos`.
//  - La tabla tiene sus propios filtros (asesor, universidad y un estado
//    dentro de los preparados), orden del servidor (`orden=asc|desc`) y tamaño
//    de página. Los nombres se presentan según `resolucion`, sin pedirlos otra vez.
//  - Exportación por componentes: se congela el contexto al confirmar, se
//    capturan las gráficas y se cancela si cambia la entidad o la consulta.
import React from "react";
import { useRouter } from "next/navigation";
import {
  consultarAsesores,
  consultarDesglose,
  consultarDetalle,
  consultarDistribucion,
  consultarEvolucion,
  consultarProgreso,
  consultarUniversidades,
  descargarArchivo,
  esSolicitudAbortada,
  exportarComponentes,
  exportarSolicitudes,
  prepararConsulta,
  type Credencial,
} from "@/src/lib/comercial/api/api-comercial";
import { formatearRango, hoyBogota } from "@/src/lib/comercial/calculos/calendario";
import {
  TAMANO_PAGINA,
  aQuery,
  claveCache,
  consultaInicial,
  filtrosDeConsulta,
  filtrosInforme,
  validarConsulta,
  type CampoConsulta,
  type ConsultaComercial,
} from "@/src/lib/comercial/api/consulta";
import {
  CODIGO_SIN_CAPACIDAD,
  decidirErrorComercial,
  type DecisionComercial,
} from "@/src/lib/comercial/api/errores-comercial";
import { conteoPrincipal, monedasDe } from "@/src/lib/comercial/calculos/metricas";
import { etiquetaIntervalo } from "@/src/lib/comercial/calculos/calendario";
import {
  MAXIMO_BYTES_TOTAL,
  MAXIMO_SELECCION,
  construirManifiesto,
  requiereImagen,
  validarSeleccion,
  type ContextoExportacion,
  type IdComponente,
  type SeleccionExportacion,
} from "@/src/lib/comercial/exportacion/manifiesto";
import {
  MAXIMO_FALLOS_SONDEO,
  MAXIMO_REINTENTOS_CAPACIDAD,
  MAXIMO_REINTENTOS_COMPONENTE,
  esperaReintento,
  entornoNavegador,
  errorDePreparacion,
  esperar,
  esperarCondiciones,
  intervaloSondeo,
} from "@/src/lib/comercial/api/preparacion";
import { CODIGO_ERROR_RED, ErrorAcceso, esErrorAcceso } from "@/src/lib/api/normalizar-error";
import {
  leerApiKey,
  leerSesion,
  limpiarSesion,
  marcarSesionVencida,
} from "@/src/lib/autenticacion/sesion/almacenamiento-sesion";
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
import { notificaciones } from "@/src/lib/notificaciones/servicio-notificaciones";
import type {
  CatalogoAsesores,
  CatalogoUniversidades,
  ConsultaPreparada,
  DesgloseSolicitudes,
  DetalleConsulta,
  Distribucion,
  EvolucionSolicitudes,
  FormatoExportacion,
} from "@/src/types/comercial";

export type EstadoPanel = "inactivo" | "cargando" | "listo" | "error";

export interface Panel<T> {
  estado: EstadoPanel;
  datos: T | null;
  decision: DecisionComercial | null;
  /** Reintento automático en curso tras un fallo. */
  reintento?: { intento: number; de: number } | null;
}

export type ComponenteColocacion = "preparacion" | "catalogos" | "indicadores" | "evolucion" | "distribucion" | "desglose";

export const TITULOS_COMPONENTE: Record<ComponenteColocacion, string> = {
  preparacion: "Preparación de los datos",
  catalogos: "Catálogos de asesores y universidades",
  indicadores: "Indicadores",
  evolucion: "Evolución del periodo",
  distribucion: "Reparto de créditos",
  desglose: "Desglose de créditos",
};

/** error: agotó sus reintentos · reintentando · incompleto: datos perdidos · render: no se pudo pintar. */
export type TipoFallo = "error" | "reintentando" | "incompleto" | "render";

export interface FalloComponente {
  id: ComponenteColocacion;
  titulo: string;
  tipo: TipoFallo;
  mensaje: string;
}

/** Opción elegida para la tabla: la pareja de identificadores y su nombre. */
export interface SeleccionTabla {
  codigo: string;
  configuracion_id: string;
  nombre: string;
}

/** recientes = `orden=desc` (predeterminado); antiguos = `orden=asc`. Lo ordena el servidor. */
export type OrdenTabla = "recientes" | "antiguos";
export const TAMANOS_TABLA = [10, 25, 50] as const;
export type TamanoTabla = (typeof TAMANOS_TABLA)[number];

export interface FiltrosTabla {
  asesor: SeleccionTabla | null;
  universidad: SeleccionTabla | null;
  /**
   * Estado sólo para la tabla: un subconjunto de los estados preparados. No
   * cambia indicadores, gráficas ni reparto.
   */
  estado: number | null;
  orden: OrdenTabla;
  tamano: TamanoTabla;
}

/** Genera el PNG de una gráfica tal como se ve, para la selección confirmada. */
export type Capturador = (seleccion: SeleccionExportacion) => Promise<Blob>;

/** Etapas visibles de la exportación por componentes. Sin porcentajes. */
export type EtapaExportacion = "capturando" | "generando" | "descargando";

export type ResultadoExportacion =
  | { tipo: "ok"; nombre: string; zip: boolean }
  | { tipo: "cancelado"; mensaje: string }
  /** 410: los datos se están preparando de nuevo; hay que recapturar y confirmar otra vez. */
  | { tipo: "vencida"; mensaje: string }
  | { tipo: "error"; mensaje: string };

export type BaseDesglose =
  | { tipo: "rango" }
  | { tipo: "intervalo"; indice: number; inicio: string; fin: string };

export type AlcanceExportacion = "rango" | "intervalo";

export interface EstadoExportacion {
  estado: "inactivo" | "descargando" | "listo" | "error";
  mensaje: string | null;
}

/** Paneles que se cargan al entrar en pantalla. */
export type PanelDiferido = "distribucion" | "desglose";

export type FasePreparacion = "inactiva" | "preparando" | "lista" | "error" | "cancelada";

export interface EstadoPreparacion {
  fase: FasePreparacion;
  /** Último progreso recibido (POST o sondeo). */
  progreso: ConsultaPreparada | null;
  /** Sondeo en pausa y por qué. */
  pausa: "oculta" | "sin_conexion" | null;
  decision: DecisionComercial | null;
  /** «Actualizar datos»: la versión anterior sigue visible mientras tanto. */
  actualizando: boolean;
  /** Reintento automático programado (servidor sin capacidad). */
  reintentoEn: number | null;
}

/** Versión preparada que respalda lo que se ve. */
export interface VersionDatos {
  consulta_id: string;
  desde_cache: boolean;
  consultado_en: string | null;
  expira_en: string | null;
  /** Filtros con los que se preparó y se pidieron sus informes. */
  consulta: ConsultaComercial;
  /** Fechas efectivas de lo pedido (respuesta del POST), no las del conjunto. */
  rango: { desde: string; hasta: string };
  /** Estados preparados: la tabla sólo puede filtrar dentro de ellos. */
  estados: number[];
}

const PANEL_VACIO = { estado: "inactivo", datos: null, decision: null } as const;
const EXPORTACION_VACIA: EstadoExportacion = { estado: "inactivo", mensaje: null };
const PREPARACION_INACTIVA: EstadoPreparacion = {
  fase: "inactiva",
  progreso: null,
  pausa: null,
  decision: null,
  actualizando: false,
  reintentoEn: null,
};
/** Sin `expira_en` (no debería ocurrir con una versión lista), vigencia corta. */
const VIGENCIA_RESPALDO_MS = 120_000;
const MAXIMO_CACHE = 60;
/** Vueltas automáticas a preparar por 410/409 dentro de una misma consulta. */
const MAXIMO_REPREPARACIONES = 1;
const TABLA_INICIAL: FiltrosTabla = {
  asesor: null,
  universidad: null,
  estado: null,
  orden: "recientes",
  tamano: TAMANO_PAGINA as TamanoTabla,
};
const SIN_SELECCION: ReadonlySet<string> = new Set();
const VISTAS_INICIALES: Record<ComponenteColocacion, number> = {
  preparacion: 0,
  catalogos: 0,
  indicadores: 0,
  evolucion: 0,
  distribucion: 0,
  desglose: 0,
};

type Resultado<T> = { tipo: "ok"; datos: T } | { tipo: "error"; error: unknown } | { tipo: "cancelado" };

function hastaMs(expiraEn: string | null | undefined): number {
  const instante = expiraEn ? Date.parse(expiraEn) : Number.NaN;
  return Number.isNaN(instante) ? Date.now() + VIGENCIA_RESPALDO_MS : instante;
}

/** 410: la versión venció; se coordina una única preparación nueva. */
function esVencida(error: unknown): boolean {
  return esErrorAcceso(error) && error.estado === 410;
}

/** ¿El servidor permite repetir esta petición sola? */
function repetible(error: unknown): error is ErrorAcceso {
  return esErrorAcceso(error) && (error.reintentable === true || error.codigo === CODIGO_SIN_CAPACIDAD);
}

export function useColocacion(activa: boolean) {
  const router = useRouter();
  const instantanea = React.useSyncExternalStore(suscribir, obtenerInstantanea, instantaneaDelServidor);
  const entidad = entidadDeInstantanea(instantanea);
  const hoy = React.useMemo(() => hoyBogota(), []);

  const [borrador, setBorrador] = React.useState<ConsultaComercial>(() => consultaInicial(hoy));
  const [aplicada, setAplicada] = React.useState<ConsultaComercial | null>(null);
  const [erroresCampos, setErroresCampos] = React.useState<Partial<Record<CampoConsulta, string>>>({});
  const [camposServidor, setCamposServidor] = React.useState<string[]>([]);

  const [asesores, setAsesores] = React.useState<Panel<CatalogoAsesores>>(PANEL_VACIO);
  const [universidades, setUniversidades] = React.useState<Panel<CatalogoUniversidades>>(PANEL_VACIO);
  const [evolucion, setEvolucion] = React.useState<Panel<EvolucionSolicitudes>>(PANEL_VACIO);
  const [distribucion, setDistribucion] = React.useState<Panel<Distribucion>>(PANEL_VACIO);
  const [desglose, setDesglose] = React.useState<Panel<DesgloseSolicitudes>>(PANEL_VACIO);
  const [detalles, setDetalles] = React.useState<Record<string, Panel<DetalleConsulta>>>({});
  const [preparacion, setPreparacion] = React.useState<EstadoPreparacion>(PREPARACION_INACTIVA);
  const [version, setVersion] = React.useState<VersionDatos | null>(null);

  const [base, setBase] = React.useState<BaseDesglose>({ tipo: "rango" });
  const [pagina, setPagina] = React.useState(1);
  const [moneda, setMoneda] = React.useState<string | null>(null);
  const [bloqueo, setBloqueo] = React.useState<DecisionComercial | null>(null);
  const [exportaciones, setExportaciones] = React.useState<Record<AlcanceExportacion, EstadoExportacion>>({
    rango: EXPORTACION_VACIA,
    intervalo: EXPORTACION_VACIA,
  });
  const [tabla, setTabla] = React.useState<FiltrosTabla>(TABLA_INICIAL);
  /** UUID de filas elegidas para exportar; se vacía al cambiar los filtros de la tabla. */
  const [seleccionFilas, setSeleccionFilas] = React.useState<ReadonlySet<string>>(SIN_SELECCION);
  const [fallosRender, setFallosRender] = React.useState<Partial<Record<ComponenteColocacion, string>>>({});
  /** Sube al recargar un componente: lo vuelve a montar (y reinicia su límite de errores). */
  const [vistas, setVistas] = React.useState<Record<ComponenteColocacion, number>>(VISTAS_INICIALES);

  const ranuras = React.useRef(new Map<string, AbortController>());
  const cache = React.useRef(new Map<string, { hasta: number; datos: unknown }>());
  const enVuelo = React.useRef(new Map<string, { promesa: Promise<unknown>; senal: AbortSignal }>());
  const generacion = React.useRef(0);
  const repreparaciones = React.useRef(0);
  const visibles = React.useRef(new Set<PanelDiferido>());
  const pendientes = React.useRef(new Set<PanelDiferido>());
  // Copias para leer el valor vigente desde funciones asíncronas.
  const versionActual = React.useRef<VersionDatos | null>(null);
  const evolucionActual = React.useRef(evolucion.datos);
  evolucionActual.current = evolucion.datos;
  const aplicadaActual = React.useRef(aplicada);
  aplicadaActual.current = aplicada;
  const baseActual = React.useRef(base);
  baseActual.current = base;
  const paginaActual = React.useRef(pagina);
  paginaActual.current = pagina;
  const detallesActuales = React.useRef(detalles);
  detallesActuales.current = detalles;
  const tablaActual = React.useRef(tabla);
  tablaActual.current = tabla;
  const catalogosActuales = React.useRef({ asesores: asesores.datos, universidades: universidades.datos });
  catalogosActuales.current = { asesores: asesores.datos, universidades: universidades.datos };
  /** Turno de cada ranura: un reintento pendiente se abandona si llegó otra petición. */
  const turnos = React.useRef(new Map<string, number>());
  const seleccionActual = React.useRef(seleccionFilas);
  seleccionActual.current = seleccionFilas;
  /** Quien sabe capturar cada gráfica (lo registran sus componentes). */
  const capturadores = React.useRef(new Map<IdComponente, Capturador>());

  const cancelarRanura = React.useCallback((ranura: string) => {
    ranuras.current.get(ranura)?.abort();
    ranuras.current.delete(ranura);
  }, []);

  const cancelarTodo = React.useCallback(() => {
    for (const controlador of ranuras.current.values()) controlador.abort();
    ranuras.current.clear();
  }, []);

  const cancelarInformes = React.useCallback(() => {
    for (const [ranura, controlador] of ranuras.current) {
      if (ranura === "asesores" || ranura === "universidades" || ranura === "preparacion") continue;
      controlador.abort();
      ranuras.current.delete(ranura);
    }
  }, []);

  /** Los paneles que esperaban una preparación vuelven a su estado anterior. */
  const restaurarPaneles = React.useCallback(() => {
    const restaurar = <T,>(previo: Panel<T>): Panel<T> =>
      previo.estado === "cargando" ? { ...previo, estado: previo.datos ? "listo" : "inactivo" } : previo;
    setEvolucion(restaurar);
    setDistribucion(restaurar);
    setDesglose(restaurar);
  }, []);

  // ── Errores ───────────────────────────────────────────────────────────────

  const manejarError = React.useCallback(
    (error: unknown): DecisionComercial | null => {
      if (esSolicitudAbortada(error)) return null;

      if (esErrorContextoConsulta(error)) {
        if (error.codigo === CODIGO_SESION_VENCIDA || error.codigo === CODIGO_SIN_SESION) {
          notificaciones.advertencia("Tu sesión venció", "Inicia sesión nuevamente para continuar.");
          router.replace("/auth");
          return null;
        }
        const decision: DecisionComercial = {
          alcance: "modulo",
          titulo: "No se puede consultar",
          mensaje: error.message,
          reintentable: false,
          automatico: false,
          campos: [],
          descartarDatos: true,
        };
        setBloqueo(decision);
        return decision;
      }

      const decision = decidirErrorComercial(error);
      if (decision.alcance === "sesion") {
        cancelarTodo();
        limpiarSesion();
        marcarSesionVencida();
        notificaciones.advertencia(decision.titulo, decision.mensaje);
        router.replace("/auth");
      } else if (decision.alcance === "modulo") {
        cancelarTodo();
        setBloqueo(decision);
      }
      if (decision.descartarDatos) {
        cache.current.clear();
        versionActual.current = null;
        setVersion(null);
        setEvolucion(PANEL_VACIO);
        setDistribucion(PANEL_VACIO);
        setDesglose(PANEL_VACIO);
        setDetalles({});
      }
      if (decision.campos.length > 0) setCamposServidor(decision.campos);
      return decision;
    },
    [cancelarTodo, router],
  );

  // ── Ejecución con cancelación, identidad, caché y promesas compartidas ────

  const ejecutar = React.useCallback(
    async <T,>(
      ranura: string,
      recurso: string,
      query: string,
      llamada: (credencial: Credencial, senal: AbortSignal) => Promise<T>,
      { cachear = true, hasta, forzar = false }: { cachear?: boolean; hasta?: number; forzar?: boolean } = {},
    ): Promise<Resultado<T>> => {
      cancelarRanura(ranura);
      const controlador = new AbortController();
      ranuras.current.set(ranura, controlador);
      const miGeneracion = generacion.current;
      const vigente = () => !controlador.signal.aborted && miGeneracion === generacion.current;

      try {
        const contexto = await exigirContextoConsulta();
        const credencial: Credencial = { entidad: contexto.entidad, apiKey: contexto.heredado ? leerApiKey() : null };
        const sesion = leerSesion().usuario?.id ?? "api-key";
        const clave = claveCache(sesion, credencial.entidad ?? "api-key", recurso, query);

        const guardado = cache.current.get(clave);
        if (cachear && !forzar && guardado && Date.now() < guardado.hasta) {
          return vigente() ? { tipo: "ok", datos: guardado.datos as T } : { tipo: "cancelado" };
        }

        const pedir = async (): Promise<T> => {
          const compartida = cachear && !forzar ? enVuelo.current.get(clave) : undefined;
          if (compartida && !compartida.senal.aborted) return (await compartida.promesa) as T;
          const promesa = llamada(credencial, controlador.signal);
          if (cachear) {
            const entrada = { promesa, senal: controlador.signal };
            enVuelo.current.set(clave, entrada);
            void promesa
              .finally(() => {
                if (enVuelo.current.get(clave) === entrada) enVuelo.current.delete(clave);
              })
              .catch(() => undefined);
          }
          return promesa;
        };

        let datos: T;
        try {
          datos = await pedir();
        } catch (error) {
          // La promesa compartida era de otra ranura y la cancelaron: se pide de nuevo.
          if (esSolicitudAbortada(error) && vigente()) datos = await pedir();
          else throw error;
        }
        if (!vigente()) return { tipo: "cancelado" };
        if (cachear) {
          cache.current.set(clave, { hasta: hasta ?? Date.now() + VIGENCIA_RESPALDO_MS, datos });
          if (cache.current.size > MAXIMO_CACHE) cache.current.delete(cache.current.keys().next().value as string);
        }
        return { tipo: "ok", datos };
      } catch (error) {
        if (!vigente() || esSolicitudAbortada(error)) return { tipo: "cancelado" };
        return { tipo: "error", error };
      } finally {
        if (ranuras.current.get(ranura) === controlador) ranuras.current.delete(ranura);
      }
    },
    [cancelarRanura],
  );

  // `preparar` y `cargarPanel` se llaman entre sí (410 → preparar de nuevo).
  const prepararRef = React.useRef<(consulta: ConsultaComercial, actualizar: boolean) => Promise<void>>(
    async () => undefined,
  );

  /** 410 en un informe: se prepara otra vez, una sola vez por consulta y para todos los componentes. */
  const recuperarPreparacion = React.useCallback((): boolean => {
    if (ranuras.current.has("preparacion")) return true; // ya se está preparando
    const consulta = versionActual.current?.consulta ?? aplicadaActual.current;
    if (!consulta || repreparaciones.current >= MAXIMO_REPREPARACIONES) return false;
    repreparaciones.current += 1;
    void prepararRef.current(consulta, false);
    return true;
  }, []);

  /**
   * Carga un panel conservando lo ya pintado mientras llega lo nuevo. Sólo un
   * error que el servidor marcó `reintentable` se repite solo, como máximo 3
   * veces, con esperas crecientes (o las de `Retry-After`); un 409 de una
   * preparación en curso sigue así el mismo ID. Si entretanto llega otra
   * petición para el mismo panel, el reintento pendiente se abandona.
   */
  const cargarPanel = React.useCallback(
    async <T,>(
      ranura: string,
      fijar: React.Dispatch<React.SetStateAction<Panel<T>>>,
      query: string,
      llamada: (credencial: Credencial, senal: AbortSignal) => Promise<T>,
      opciones?: { hasta?: number; cachear?: boolean; forzar?: boolean },
    ): Promise<T | null> => {
      const turno = (turnos.current.get(ranura) ?? 0) + 1;
      turnos.current.set(ranura, turno);
      const miGeneracion = generacion.current;
      const sigue = () => turnos.current.get(ranura) === turno && miGeneracion === generacion.current;
      const devolver = <P,>(previo: Panel<P>): Panel<P> =>
        previo.estado === "cargando" ? { ...previo, estado: previo.datos ? "listo" : "inactivo", reintento: null } : previo;

      fijar((previo) => ({ estado: "cargando", datos: previo.datos, decision: null, reintento: null }));
      for (let intento = 0; ; intento += 1) {
        const resultado = await ejecutar(ranura, ranura, query, llamada, {
          ...opciones,
          forzar: Boolean(opciones?.forzar) || intento > 0,
        });
        if (resultado.tipo === "ok") {
          fijar({ estado: "listo", datos: resultado.datos, decision: null, reintento: null });
          return resultado.datos;
        }
        if (resultado.tipo === "cancelado") {
          if (sigue()) fijar(devolver);
          return null;
        }
        // La versión venció: una única preparación nueva; el panel espera.
        if (esVencida(resultado.error) && recuperarPreparacion()) return null;

        const previa = decidirErrorComercial(resultado.error);
        if (previa.alcance === "panel" && previa.automatico && intento < MAXIMO_REINTENTOS_COMPONENTE) {
          fijar((previo) => ({
            ...previo,
            estado: "cargando",
            decision: previa,
            reintento: { intento: intento + 1, de: MAXIMO_REINTENTOS_COMPONENTE },
          }));
          const errorAcceso = esErrorAcceso(resultado.error) ? resultado.error : null;
          await new Promise((resolver) => setTimeout(resolver, esperaReintento(intento, errorAcceso?.reintentarEnSegundos)));
          if (!sigue()) return null;
          continue;
        }

        const decision = manejarError(resultado.error);
        if (decision && decision.alcance === "panel") {
          fijar((previo) => ({ estado: "error", datos: previo.datos, decision, reintento: null }));
        } else {
          fijar(devolver);
        }
        return null;
      }
    },
    [ejecutar, manejarError, recuperarPreparacion],
  );

  // ── Catálogos ─────────────────────────────────────────────────────────────

  const cargarCatalogos = React.useCallback(
    (forzar = false) =>
      Promise.all([
        cargarPanel("asesores", setAsesores, "", (c, s) => consultarAsesores(c, s), { forzar }),
        cargarPanel("universidades", setUniversidades, "", (c, s) => consultarUniversidades(c, s), { forzar }),
      ]),
    [cargarPanel],
  );

  // ── Informes sobre la versión preparada ───────────────────────────────────

  const cargarEvolucion = React.useCallback((forzar = false) => {
    const v = versionActual.current;
    if (!v) return;
    const query = aQuery(filtrosInforme(v.consulta_id, v.consulta, v.rango));
    void cargarPanel("evolucion", setEvolucion, query, (c, s) => consultarEvolucion(query, c, s), {
      hasta: hastaMs(v.expira_en),
      forzar,
    }).then((evol) => {
      if (!evol) return;
      const monedas = monedasDe(evol);
      setMoneda((actual) => (actual && monedas.includes(actual) ? actual : (monedas[0] ?? null)));
    });
  }, [cargarPanel]);

  const cargarDistribucion = React.useCallback((forzar = false) => {
    const v = versionActual.current;
    if (!v) return;
    const query = aQuery(filtrosInforme(v.consulta_id, v.consulta, v.rango));
    void cargarPanel("distribucion", setDistribucion, query, (c, s) => consultarDistribucion(query, c, s), {
      hasta: hastaMs(v.expira_en),
      forzar,
    });
  }, [cargarPanel]);

  /** Filtros del desglose: los de la consulta, con los de la tabla encima. */
  const filtrosTabla = React.useCallback((v: VersionDatos, rango: { desde: string; hasta: string }) => {
    const t = tablaActual.current;
    const filtros = filtrosInforme(
      v.consulta_id,
      {
        agrupacion: v.consulta.agrupacion,
        asesor: t.asesor ?? v.consulta.asesor,
        universidad: t.universidad ?? v.consulta.universidad,
      },
      rango,
    );
    // Un subconjunto de los estados preparados reutiliza la misma consulta.
    if (t.estado !== null) filtros.estados = String(t.estado);
    return filtros;
  }, []);

  const cargarDesglose = React.useCallback(
    function cargarDesglose(nuevaBase: BaseDesglose, nuevaPagina: number, forzar = false): void {
      const v = versionActual.current;
      if (!v) return;
      const t = tablaActual.current;
      const rango = nuevaBase.tipo === "intervalo" ? { desde: nuevaBase.inicio, hasta: nuevaBase.fin } : v.rango;
      // El servidor ordena y pagina: una sola petición por página, en el orden elegido.
      const query = aQuery(filtrosTabla(v, rango), {
        pagina: nuevaPagina,
        tamano_pagina: t.tamano,
        enriquecer: false,
        orden: t.orden === "antiguos" ? "asc" : "desc",
      });
      void cargarPanel("desglose", setDesglose, query, (c, s) => consultarDesglose(query, c, s), {
        hasta: hastaMs(v.expira_en),
        forzar,
      });
    },
    [cargarPanel, filtrosTabla],
  );

  const cargarDiferido = React.useCallback(
    (panel: PanelDiferido) => {
      if (panel === "distribucion") cargarDistribucion();
      else cargarDesglose(baseActual.current, paginaActual.current);
    },
    [cargarDesglose, cargarDistribucion],
  );

  /**
   * Lo que ve el usuario entra o sale de pantalla. Distribución y desglose se
   * piden al entrar; si la versión cambió mientras estaban fuera, se piden ahora.
   */
  const marcarVisible = React.useCallback(
    (panel: PanelDiferido, visible: boolean) => {
      if (!visible) {
        visibles.current.delete(panel);
        return;
      }
      visibles.current.add(panel);
      if (pendientes.current.has(panel) && versionActual.current) {
        pendientes.current.delete(panel);
        cargarDiferido(panel);
      }
    },
    [cargarDiferido],
  );

  /** La preparación terminó: se fija la versión y se piden los informes. */
  const alQuedarLista = React.useCallback(
    (progreso: ConsultaPreparada, consulta: ConsultaComercial, rango: VersionDatos["rango"], desdeCache: boolean) => {
      const anterior = versionActual.current;
      const nueva: VersionDatos = {
        consulta_id: progreso.consulta_id,
        desde_cache: desdeCache,
        consultado_en: progreso.consultado_en,
        expira_en: progreso.expira_en,
        consulta,
        rango,
        estados: progreso.filtros.estados,
      };
      versionActual.current = nueva;
      setVersion(nueva);
      setAplicada(consulta);
      if (anterior?.consulta_id !== nueva.consulta_id) {
        setDetalles({});
        // Las filas elegidas eran de otra versión.
        setSeleccionFilas(SIN_SELECCION);
        // Un estado de la tabla que la nueva versión no cubre deja de aplicarse.
        const t = tablaActual.current;
        if (t.estado !== null && !nueva.estados.includes(t.estado)) {
          const sinEstado = { ...t, estado: null };
          tablaActual.current = sinEstado;
          setTabla(sinEstado);
        }
      }
      setPreparacion({ ...PREPARACION_INACTIVA, fase: "lista", progreso });

      cancelarInformes();
      cargarEvolucion();
      const enEspera = <T,>(previo: Panel<T>): Panel<T> =>
        previo.estado === "cargando" ? { ...previo, estado: previo.datos ? "listo" : "inactivo" } : previo;
      for (const panel of ["distribucion", "desglose"] as const) {
        if (visibles.current.has(panel)) {
          pendientes.current.delete(panel);
          cargarDiferido(panel);
        } else {
          // Fuera de pantalla no se pide nada: se pedirá al entrar.
          pendientes.current.add(panel);
          if (panel === "distribucion") setDistribucion(enEspera);
          else setDesglose(enEspera);
        }
      }
      // El desglose usa la base y la página vigentes: una actualización las
      // conserva y una consulta nueva ya las reinició.
    },
    [cancelarInformes, cargarDiferido, cargarEvolucion],
  );

  // ── Preparación y sondeo ──────────────────────────────────────────────────

  const preparar = React.useCallback(
    async (consulta: ConsultaComercial, actualizar: boolean) => {
      cancelarRanura("preparacion");
      const controlador = new AbortController();
      ranuras.current.set("preparacion", controlador);
      const senal = controlador.signal;
      const miGeneracion = generacion.current;
      const vigente = () => !senal.aborted && miGeneracion === generacion.current;
      const entorno = entornoNavegador();
      const publicar = (cambios: Partial<EstadoPreparacion>) => {
        if (vigente()) setPreparacion((previa) => ({ ...previa, ...cambios }));
      };
      setPreparacion({ ...PREPARACION_INACTIVA, fase: "preparando", actualizando: actualizar });

      /**
       * Un error que el servidor declara repetible (503 sin capacidad, 409
       * preparando, o un progreso `error` con `reintentable`): espera lo que
       * pide `Retry-After` / `reintentar_en_segundos` y vuelve a intentar, con
       * un máximo de intentos. Lo demás no se repite solo.
       */
      let esperasCapacidad = 0;
      const esperarCapacidad = async (error: unknown): Promise<boolean> => {
        if (!repetible(error) || esperasCapacidad >= MAXIMO_REINTENTOS_CAPACIDAD) return false;
        esperasCapacidad += 1;
        const espera = (error.reintentarEnSegundos ?? 5) * 1000;
        publicar({ reintentoEn: Date.now() + espera, decision: decidirErrorComercial(error) });
        await esperar(espera, senal);
        publicar({ reintentoEn: null, decision: null });
        return true;
      };

      try {
        const contexto = await exigirContextoConsulta();
        const credencial: Credencial = { entidad: contexto.entidad, apiKey: contexto.heredado ? leerApiKey() : null };
        const filtros = filtrosDeConsulta(consulta);

        let progreso!: ConsultaPreparada;
        let respuestaPost!: ConsultaPreparada;
        // Un progreso que termina en error repetible vuelve a preparar (acotado).
        for (;;) {
        for (;;) {
          try {
            progreso = await prepararConsulta(filtros, actualizar, credencial, senal);
            break;
          } catch (error) {
            if (!(await esperarCapacidad(error))) throw error;
          }
        }
        if (!vigente()) return;
        publicar({ progreso });
        respuestaPost = progreso;

        const inicio = Date.now();
        let fallos = 0;
        while (progreso.estado === "pendiente" || progreso.estado === "cargando") {
          const pausar = (motivo: "oculta" | "sin_conexion") => publicar({ pausa: motivo });
          await esperarCondiciones(senal, entorno, pausar);
          publicar({ pausa: null });
          await esperar(intervaloSondeo(Date.now() - inicio), senal);
          await esperarCondiciones(senal, entorno, pausar);
          publicar({ pausa: null });
          try {
            progreso = await consultarProgreso(progreso.consulta_id, credencial, senal);
            fallos = 0;
          } catch (error) {
            const deRed = esErrorAcceso(error) && (error.estado === 0 || error.codigo === CODIGO_ERROR_RED);
            if (deRed && fallos < MAXIMO_FALLOS_SONDEO) {
              fallos += 1;
              continue;
            }
            if (await esperarCapacidad(error)) continue;
            throw error;
          }
          if (!vigente()) return;
          publicar({ progreso });
        }
        if (progreso.estado !== "error") break;
        const fallo = errorDePreparacion(progreso.error);
        if (!(await esperarCapacidad(fallo))) throw fallo;
        }
        if (!vigente()) return;
        // Lo pedido: el sondeo describe el conjunto, que puede ser más amplio.
        const rango = { desde: respuestaPost.filtros.fecha_desde, hasta: respuestaPost.filtros.fecha_hasta };
        alQuedarLista({ ...progreso, filtros: { ...progreso.filtros, estados: respuestaPost.filtros.estados } }, consulta, rango, respuestaPost.desde_cache);
      } catch (error) {
        if (!vigente() || esSolicitudAbortada(error)) return;
        // Vencida durante el sondeo: se prepara de nuevo, una vez.
        if (esErrorAcceso(error) && error.estado === 410 && repreparaciones.current < MAXIMO_REPREPARACIONES) {
          repreparaciones.current += 1;
          if (ranuras.current.get("preparacion") === controlador) ranuras.current.delete("preparacion");
          void prepararRef.current(consulta, false);
          return;
        }
        const decision = manejarError(error);
        restaurarPaneles();
        if (decision?.alcance === "panel") {
          setPreparacion((previa) => ({ ...previa, fase: "error", decision, pausa: null, reintentoEn: null }));
        } else {
          setPreparacion(PREPARACION_INACTIVA);
        }
      } finally {
        if (ranuras.current.get("preparacion") === controlador) ranuras.current.delete("preparacion");
      }
    },
    [alQuedarLista, cancelarRanura, manejarError, restaurarPaneles],
  );
  prepararRef.current = preparar;

  // ── Consultar ─────────────────────────────────────────────────────────────

  const consultar = React.useCallback(
    (consulta: ConsultaComercial = borrador) => {
      const errores = validarConsulta(consulta, hoyBogota());
      setErroresCampos(errores);
      if (Object.keys(errores).length > 0) return;

      repreparaciones.current = 0;
      setCamposServidor([]);
      setBloqueo(null);
      setSeleccionFilas(SIN_SELECCION);
      // Asesor, universidad y estado de la tabla se reinician; orden y tamaño se conservan.
      const tablaNueva = { ...tablaActual.current, asesor: null, universidad: null, estado: null };
      tablaActual.current = tablaNueva;
      setTabla(tablaNueva);
      setAplicada(consulta);
      aplicadaActual.current = consulta;
      setBase({ tipo: "rango" });
      baseActual.current = { tipo: "rango" };
      setPagina(1);
      paginaActual.current = 1;
      setExportaciones({ rango: EXPORTACION_VACIA, intervalo: EXPORTACION_VACIA });

      // Lo pintado se conserva atenuado mientras se prepara la consulta nueva.
      cancelarInformes();
      const esperando = <T,>(previo: Panel<T>): Panel<T> => ({ ...previo, estado: "cargando", decision: null });
      setEvolucion(esperando);
      if (visibles.current.has("distribucion")) setDistribucion(esperando);
      if (visibles.current.has("desglose")) setDesglose(esperando);
      void preparar(consulta, false);
    },
    [borrador, cancelarInformes, preparar],
  );

  /** «Actualizar datos»: otra versión; la anterior sigue visible hasta que termine. */
  const actualizarDatos = React.useCallback(() => {
    const consulta = versionActual.current?.consulta;
    if (!consulta) return;
    repreparaciones.current = 0;
    void preparar(consulta, true);
  }, [preparar]);

  /** Cancelar deja de esperar; la preparación compartida puede seguir en el servidor. */
  const cancelar = React.useCallback(() => {
    cancelarRanura("preparacion");
    cancelarInformes();
    restaurarPaneles();
    const v = versionActual.current;
    if (v) setAplicada(v.consulta);
    setPreparacion(v ? { ...PREPARACION_INACTIVA, fase: "lista" } : { ...PREPARACION_INACTIVA, fase: "cancelada" });
    notificaciones.informacion(
      "Dejaste de esperar la consulta",
      v ? "Se conservan los últimos datos cargados." : "Pulsa Consultar cuando quieras intentarlo de nuevo.",
    );
  }, [cancelarInformes, cancelarRanura, restaurarPaneles]);

  /** Quitar una selección aplica en el acto (asesor, universidad, estados). */
  const quitarYConsultar = React.useCallback(
    (cambios: Partial<ConsultaComercial>) => {
      const nueva = { ...borrador, ...cambios };
      setBorrador(nueva);
      consultar(nueva);
    },
    [borrador, consultar],
  );

  // ── Intervalo, página, detalle ────────────────────────────────────────────

  const seleccionarIntervalo = React.useCallback(
    (indice: number) => {
      const punto = evolucionActual.current?.serie[indice];
      if (!punto) return;
      const nuevaBase: BaseDesglose =
        base.tipo === "intervalo" && base.indice === indice
          ? { tipo: "rango" }
          : { tipo: "intervalo", indice, inicio: punto.inicio, fin: punto.fin };
      setBase(nuevaBase);
      baseActual.current = nuevaBase;
      setPagina(1);
      paginaActual.current = 1;
      setSeleccionFilas(SIN_SELECCION);
      setExportaciones((previas) => ({ ...previas, intervalo: EXPORTACION_VACIA }));
      pendientes.current.delete("desglose");
      cargarDesglose(nuevaBase, 1);
    },
    [base, cargarDesglose],
  );

  const verTodoElRango = React.useCallback(() => {
    setSeleccionFilas(SIN_SELECCION);
    setBase({ tipo: "rango" });
    baseActual.current = { tipo: "rango" };
    setPagina(1);
    paginaActual.current = 1;
    cargarDesglose({ tipo: "rango" }, 1);
  }, [cargarDesglose]);

  const cambiarPagina = React.useCallback(
    (nueva: number) => {
      setPagina(nueva);
      paginaActual.current = nueva;
      cargarDesglose(base, nueva);
    },
    [base, cargarDesglose],
  );

  /** Al expandir una fila: su detalle, de la misma versión que los indicadores. */
  const cargarDetalle = React.useCallback(
    async (creditoId: string, reintentar = false) => {
      const v = versionActual.current;
      if (!v) return;
      const previo = detallesActuales.current[creditoId];
      if (!reintentar && previo && (previo.estado === "listo" || previo.estado === "cargando")) return;
      const fijar = (panel: Panel<DetalleConsulta>) => setDetalles((todos) => ({ ...todos, [creditoId]: panel }));
      fijar({ estado: "cargando", datos: previo?.datos ?? null, decision: null });
      const resultado = await ejecutar(
        `detalle-${creditoId}`,
        "detalle",
        `${v.consulta_id}␟${creditoId}`,
        (c, s) => consultarDetalle(v.consulta_id, creditoId, c, s),
        { hasta: hastaMs(v.expira_en) },
      );
      if (versionActual.current?.consulta_id !== v.consulta_id) return;
      if (resultado.tipo === "ok") return fijar({ estado: "listo", datos: resultado.datos, decision: null });
      if (resultado.tipo === "cancelado") return fijar({ estado: "inactivo", datos: previo?.datos ?? null, decision: null });
      if (esVencida(resultado.error) && recuperarPreparacion()) return;
      const decision = manejarError(resultado.error);
      if (decision?.alcance === "panel") fijar({ estado: "error", datos: previo?.datos ?? null, decision });
    },
    [ejecutar, manejarError, recuperarPreparacion],
  );

  const reintentar = React.useCallback(
    (panel: "evolucion" | "distribucion" | "desglose" | "catalogos" | "preparacion") => {
      if (panel === "catalogos") return void cargarCatalogos(true);
      if (panel === "preparacion") {
        const consulta = aplicadaActual.current ?? versionActual.current?.consulta;
        return consulta ? consultar(consulta) : undefined;
      }
      // El reintento manual siempre va al backend.
      if (panel === "evolucion") return cargarEvolucion(true);
      if (panel === "distribucion") return cargarDistribucion(true);
      return cargarDesglose(base, pagina, true);
    },
    [base, cargarCatalogos, cargarDesglose, cargarDistribucion, cargarEvolucion, consultar, pagina],
  );

  // ── Exportar ──────────────────────────────────────────────────────────────

  const exportar = React.useCallback(
    async (alcance: AlcanceExportacion, formato: FormatoExportacion) => {
      const evol = evolucionActual.current;
      const v = versionActual.current;
      if (!evol || !v) return;
      const intervalo = alcance === "intervalo" && base.tipo === "intervalo" ? base : null;
      if (alcance === "intervalo" && !intervalo) return;
      const rango = intervalo ? { desde: intervalo.inicio, hasta: intervalo.fin } : v.rango;
      // El archivo corresponde a lo que muestra la tabla (incluidos sus filtros).
      const query = aQuery(filtrosTabla(v, rango), { formato });
      const criterio = evol.filtros.criterio_fecha;
      const cantidad = intervalo ? conteoPrincipal(evol.serie[intervalo.indice], criterio) : conteoPrincipal(evol, criterio);

      setExportaciones((previas) => ({ ...previas, [alcance]: { estado: "descargando", mensaje: null } }));
      const resultado = await ejecutar(`exportar-${alcance}`, "exportar", query, (c, s) => exportarSolicitudes(query, c, s), {
        cachear: false,
      });

      if (resultado.tipo === "cancelado") {
        setExportaciones((previas) => ({ ...previas, [alcance]: EXPORTACION_VACIA }));
        return;
      }
      if (resultado.tipo === "error") {
        // Una versión vencida se prepara de nuevo; la descarga la repite el usuario.
        const vencida = esErrorAcceso(resultado.error) && resultado.error.estado === 410 && recuperarPreparacion();
        const decision = vencida ? null : manejarError(resultado.error);
        setExportaciones((previas) => ({
          ...previas,
          [alcance]: {
            estado: "error",
            mensaje: vencida
              ? "Los datos guardados vencieron y se están preparando de nuevo. Vuelve a exportar cuando terminen."
              : (decision?.mensaje ?? "No fue posible exportar."),
          },
        }));
        return;
      }
      const archivo = resultado.datos;
      descargarArchivo(archivo);
      const fechas = archivo.filtros ? formatearRango(archivo.filtros.fecha_desde, archivo.filtros.fecha_hasta) : null;
      const sinFilas = cantidad === 0 ? " El archivo no tiene filas para estos filtros." : "";
      setExportaciones((previas) => ({
        ...previas,
        [alcance]: { estado: "listo", mensaje: `Descargado: ${archivo.nombre}.${sinFilas}` },
      }));
      notificaciones.exito("Archivo descargado", `${archivo.nombre}${fechas ? ` · ${fechas}` : ""}`);
    },
    [base, ejecutar, filtrosTabla, manejarError, recuperarPreparacion],
  );

  // ── Tabla: filtros propios, orden y tamaño ────────────────────────────────

  const cambiarTabla = React.useCallback(
    (cambios: Partial<FiltrosTabla>) => {
      const nueva = { ...tablaActual.current, ...cambios };
      tablaActual.current = nueva;
      setTabla(nueva);
      setPagina(1);
      paginaActual.current = 1;
      // Otros filtros, otras filas: la selección anterior ya no corresponde.
      setSeleccionFilas(SIN_SELECCION);
      setExportaciones((previas) => ({ rango: { ...previas.rango, mensaje: null }, intervalo: { ...previas.intervalo, mensaje: null } }));
      // Un filtro de la tabla la carga aunque todavía no haya entrado en pantalla.
      pendientes.current.delete("desglose");
      cargarDesglose(baseActual.current, 1);
    },
    [cargarDesglose],
  );

  /** Clic en un asesor del reparto (o en un cruce): sólo cambia la tabla. */
  const filtrarTablaPorAsesor = React.useCallback(
    (asesor: SeleccionTabla) => {
      const actual = tablaActual.current.asesor;
      const mismo = actual && actual.codigo === asesor.codigo && actual.configuracion_id === asesor.configuracion_id;
      cambiarTabla({ asesor: mismo ? null : asesor });
    },
    [cambiarTabla],
  );

  /**
   * Estado sólo para la tabla: un subconjunto de los estados preparados
   * reutiliza la misma consulta y no cambia indicadores, gráficas ni reparto.
   * Un estado no preparado no se ofrece (el servidor respondería 422).
   */
  const cambiarEstadoTabla = React.useCallback(
    (codigo: number | null) => {
      const v = versionActual.current;
      if (codigo !== null && v && !v.estados.includes(codigo)) return;
      cambiarTabla({ estado: codigo });
    },
    [cambiarTabla],
  );

  // ── Selección de filas (para «filas seleccionadas» al exportar) ──────────

  const alternarFila = React.useCallback((id: string) => {
    setSeleccionFilas((previa) => {
      const nueva = new Set(previa);
      if (nueva.has(id)) nueva.delete(id);
      else if (nueva.size < MAXIMO_SELECCION) nueva.add(id);
      return nueva;
    });
  }, []);

  const marcarPagina = React.useCallback((ids: readonly string[], marcar: boolean) => {
    setSeleccionFilas((previa) => {
      const nueva = new Set(previa);
      for (const id of ids) {
        if (!marcar) nueva.delete(id);
        else if (nueva.size < MAXIMO_SELECCION) nueva.add(id);
      }
      return nueva;
    });
  }, []);

  const limpiarSeleccion = React.useCallback(() => setSeleccionFilas(SIN_SELECCION), []);

  // ── Exportación por componentes ───────────────────────────────────────────

  const registrarCapturador = React.useCallback((id: IdComponente, capturar: Capturador) => {
    capturadores.current.set(id, capturar);
    return () => {
      if (capturadores.current.get(id) === capturar) capturadores.current.delete(id);
    };
  }, []);

  /** Lo que se exportaría ahora mismo; null sin datos consultados. */
  const contextoExportacion = React.useCallback((): ContextoExportacion | null => {
    const v = versionActual.current;
    const evol = evolucionActual.current;
    if (!v || !evol) return null;
    const t = tablaActual.current;
    const b = baseActual.current;
    const rangoTabla = b.tipo === "intervalo" ? { desde: b.inicio, hasta: b.fin } : v.rango;
    const punto = b.tipo === "intervalo" ? evol.serie[b.indice] : null;
    return {
      consulta_id: v.consulta_id,
      criterio: evol.filtros.criterio_fecha,
      agrupacion: v.consulta.agrupacion,
      rango: v.rango,
      asesor: v.consulta.asesor,
      universidad: v.consulta.universidad,
      tabla: {
        rango: rangoTabla,
        titulo: `Créditos de ${punto ? etiquetaIntervalo(punto, evol.filtros.agrupacion) : "todo el rango"}`,
        asesor: t.asesor,
        universidad: t.universidad,
        estado: t.estado,
        orden: t.orden === "antiguos" ? "asc" : "desc",
        pagina: paginaActual.current,
        tamano: t.tamano,
        seleccion: [...seleccionActual.current],
      },
    };
  }, []);

  /** Huella de lo que no puede cambiar entre confirmar y descargar. */
  const huellaExportacion = React.useCallback((): string => {
    const contexto = contextoExportacion();
    return JSON.stringify([generacion.current, entidad, contexto]);
  }, [contextoExportacion, entidad]);

  /**
   * Confirma una exportación: congela el contexto, captura las gráficas, envía
   * el multipart y descarga. Se cancela si cambian la entidad, la consulta o la
   * selección durante la captura. Nunca se envía una imagen de otra versión.
   */
  const exportarSeleccion = React.useCallback(
    async (seleccion: SeleccionExportacion, alEtapa: (etapa: EtapaExportacion) => void): Promise<ResultadoExportacion> => {
      const contexto = contextoExportacion();
      const errores = validarSeleccion(seleccion, contexto);
      if (!contexto || errores.length > 0) return { tipo: "error", mensaje: errores[0] ?? "No hay datos para exportar." };
      const huella = huellaExportacion();
      const cambio = () => huellaExportacion() !== huella;
      const manifiesto = construirManifiesto(seleccion, contexto);

      // 1. Imágenes de las gráficas (HTML y Excel). CSV no lleva imágenes.
      alEtapa("capturando");
      const capturas = new Map<string, Blob>();
      for (const componente of manifiesto.componentes) {
        const id = componente.id as IdComponente;
        if (!componente.imagen || !requiereImagen(id, seleccion.formato)) continue;
        const capturar = capturadores.current.get(id);
        if (!capturar) return { tipo: "error", mensaje: "Una de las gráficas no está visible para capturarla. Desplázate hasta ella e inténtalo de nuevo." };
        try {
          capturas.set(componente.imagen, await capturar(seleccion));
        } catch (error) {
          return { tipo: "error", mensaje: error instanceof Error ? error.message : "No se pudo capturar la gráfica." };
        }
        if (cambio()) {
          return { tipo: "cancelado", mensaje: "La entidad, la consulta o la tabla cambiaron durante la captura. Revisa el resumen y confirma de nuevo." };
        }
      }
      const total = [...capturas.values()].reduce((suma, b) => suma + b.size, 0);
      if (total > MAXIMO_BYTES_TOTAL) return { tipo: "error", mensaje: "Las imágenes superan el tamaño permitido. Exporta menos gráficas o usa CSV." };

      // 2. Archivo.
      alEtapa("generando");
      const resultado = await ejecutar(
        "exportar-componentes",
        "exportar-componentes",
        "",
        (c, s) => exportarComponentes(manifiesto, capturas, c, s),
        { cachear: false },
      );
      if (resultado.tipo === "cancelado") {
        return { tipo: "cancelado", mensaje: "La exportación se canceló porque cambió la entidad o la consulta." };
      }
      if (resultado.tipo === "error") {
        if (esVencida(resultado.error)) {
          recuperarPreparacion();
          return {
            tipo: "vencida",
            mensaje: "Los datos guardados vencieron y se están actualizando. Cuando terminen, revisa el resumen y confirma de nuevo para capturar las gráficas otra vez.",
          };
        }
        const decision = manejarError(resultado.error);
        if (!decision) return { tipo: "cancelado", mensaje: "La exportación se canceló." };
        const estado = esErrorAcceso(resultado.error) ? resultado.error.estado : 0;
        const mensaje =
          estado === 409
            ? "Los datos todavía se están preparando. Espera a que terminen y confirma de nuevo."
            : estado === 413
              ? "El archivo o las imágenes superan el tamaño permitido. Exporta menos componentes, menos filas o usa CSV."
              : estado === 422
                ? "El servidor no aceptó la selección. Revisa componentes, columnas y filas y vuelve a intentarlo."
                : estado === 200
                  ? "El servidor devolvió un formato de archivo inesperado. No se descargó nada."
                  : decision.mensaje;
        return { tipo: "error", mensaje };
      }
      if (cambio()) return { tipo: "cancelado", mensaje: "La entidad o la consulta cambiaron. No se descargó el archivo anterior." };

      // 3. Descarga. El navegador no confirma que se guardó: sólo que empezó.
      alEtapa("descargando");
      descargarArchivo(resultado.datos);
      return { tipo: "ok", nombre: resultado.datos.nombre, zip: resultado.datos.nombre.toLowerCase().endsWith(".zip") };
    },
    [contextoExportacion, ejecutar, huellaExportacion, manejarError, recuperarPreparacion],
  );

  // ── Fallos, recarga por componente ────────────────────────────────────────

  const reportarFalloRender = React.useCallback((id: ComponenteColocacion, mensaje: string | null) => {
    setFallosRender((previos) => {
      if (mensaje === null) {
        if (!(id in previos)) return previos;
        const resto = { ...previos };
        delete resto[id];
        return resto;
      }
      return previos[id] === mensaje ? previos : { ...previos, [id]: mensaje };
    });
  }, []);

  /**
   * Vuelve a pedir y a pintar sólo ese componente, sin caché. `remontar: false`
   * lo usa el límite de errores en sus reintentos: pide los datos sin volver a
   * montarse (si se remontara, reiniciaría su cuenta de intentos).
   */
  const recargar = React.useCallback(
    (id: ComponenteColocacion, { remontar = true }: { remontar?: boolean } = {}) => {
      if (remontar) {
        reportarFalloRender(id, null);
        setVistas((previas) => ({ ...previas, [id]: previas[id] + 1 }));
      }
      if (id === "preparacion") {
        const consulta = aplicadaActual.current ?? versionActual.current?.consulta;
        if (consulta) consultar(consulta);
        return;
      }
      if (id === "catalogos") return void cargarCatalogos(true);
      if (id === "indicadores" || id === "evolucion") return cargarEvolucion(true);
      if (id === "distribucion") return cargarDistribucion(true);
      cargarDesglose(baseActual.current, paginaActual.current, true);
    },
    [cargarCatalogos, cargarDesglose, cargarDistribucion, cargarEvolucion, consultar, reportarFalloRender],
  );

  /** Lo que está fallando, para marcarlo y resumirlo. */
  const fallos = React.useMemo(() => {
    const lista: FalloComponente[] = [];
    const agregar = (id: ComponenteColocacion, tipo: TipoFallo, mensaje: string) =>
      lista.push({ id, titulo: TITULOS_COMPONENTE[id], tipo, mensaje });
    const delPanel = (id: ComponenteColocacion, panel: Panel<unknown>) => {
      if (panel.reintento) {
        agregar(id, "reintentando", `Reintentando (${panel.reintento.intento} de ${panel.reintento.de})`);
      } else if (panel.estado === "error" && panel.decision) {
        agregar(id, "error", panel.decision.titulo);
      }
    };
    if (preparacion.fase === "error" && preparacion.decision) agregar("preparacion", "error", preparacion.decision.titulo);
    delPanel("catalogos", asesores.estado === "error" || asesores.reintento ? asesores : universidades);
    delPanel("indicadores", evolucion);
    delPanel("evolucion", evolucion);
    delPanel("distribucion", distribucion);
    delPanel("desglose", desglose);
    for (const [id, mensaje] of Object.entries(fallosRender) as [ComponenteColocacion, string][]) {
      if (!lista.some((f) => f.id === id && f.tipo !== "incompleto")) agregar(id, "render", mensaje);
    }
    return lista;
  }, [asesores, desglose, distribucion, evolucion, fallosRender, preparacion, universidades]);

  const falloDe = React.useCallback(
    (id: ComponenteColocacion): FalloComponente | null => fallos.find((f) => f.id === id) ?? null,
    [fallos],
  );

  /** «Reintentar todos»: recarga cada componente que agotó sus reintentos. */
  const reintentarFallidos = React.useCallback(() => {
    const ids = new Set(fallos.filter((f) => f.tipo !== "reintentando").map((f) => f.id));
    if (ids.has("preparacion")) return recargar("preparacion");
    if (ids.has("indicadores") || ids.has("evolucion")) {
      ids.delete("indicadores");
      ids.add("evolucion");
    }
    for (const id of ids) recargar(id);
  }, [fallos, recargar]);

  // ── Apertura y cambio de entidad ──────────────────────────────────────────

  const entidadCargada = React.useRef<string | null | undefined>(undefined);

  React.useEffect(() => {
    if (!activa) return;
    const clave = entidad ?? "api-key";
    if (entidadCargada.current === clave) return;
    const esCambio = entidadCargada.current !== undefined;
    entidadCargada.current = clave;

    let consulta = borrador;
    if (esCambio) {
      // Nada de la entidad anterior puede quedar visible ni llegar tarde:
      // se abortan peticiones y sondeos y se vacían caché, versión y selecciones.
      generacion.current += 1;
      cancelarTodo();
      cache.current.clear();
      enVuelo.current.clear();
      pendientes.current.clear();
      versionActual.current = null;
      setVersion(null);
      setPreparacion(PREPARACION_INACTIVA);
      consulta = { ...borrador, asesor: null, universidad: null };
      setBorrador(consulta);
      setAsesores(PANEL_VACIO);
      setUniversidades(PANEL_VACIO);
      setEvolucion(PANEL_VACIO);
      setDistribucion(PANEL_VACIO);
      setDesglose(PANEL_VACIO);
      setDetalles({});
      setBase({ tipo: "rango" });
      setPagina(1);
      setMoneda(null);
      tablaActual.current = TABLA_INICIAL;
      setTabla(TABLA_INICIAL);
      setSeleccionFilas(SIN_SELECCION);
      setFallosRender({});
    }
    // Sincroniza con el backend al abrir la pestaña o al cambiar de entidad.
    void cargarCatalogos();
    consultar(consulta);
    // Sólo la apertura y la entidad disparan esta carga; los filtros esperan a «Consultar».
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activa, entidad]);

  React.useEffect(() => {
    const cache_ = cache.current;
    const enVuelo_ = enVuelo.current;
    return () => {
      // Al salir (o al cerrar sesión) se abortan peticiones y sondeos y se vacía la caché.
      generacion.current += 1;
      cancelarTodo();
      cache_.clear();
      enVuelo_.clear();
    };
  }, [cancelarTodo]);

  const cargando =
    preparacion.fase === "preparando" ||
    evolucion.estado === "cargando" ||
    distribucion.estado === "cargando" ||
    desglose.estado === "cargando";

  return {
    entidad,
    hoy,
    borrador,
    setBorrador,
    aplicada,
    erroresCampos,
    camposServidor,
    asesores,
    universidades,
    evolucion,
    distribucion,
    desglose,
    detalles,
    preparacion,
    version,
    base,
    pagina,
    moneda,
    setMoneda,
    bloqueo,
    exportaciones,
    cargando,
    consultar,
    actualizarDatos,
    cancelar,
    quitarYConsultar,
    seleccionarIntervalo,
    verTodoElRango,
    cambiarPagina,
    cargarDetalle,
    marcarVisible,
    reintentar,
    exportar,
    tabla,
    cambiarTabla,
    filtrarTablaPorAsesor,
    cambiarEstadoTabla,
    seleccionFilas,
    alternarFila,
    marcarPagina,
    limpiarSeleccion,
    registrarCapturador,
    contextoExportacion,
    exportarSeleccion,
    fallos,
    falloDe,
    vistas,
    recargar,
    reintentarFallidos,
    reportarFalloRender,
  };
}

export type EstadoColocacion = ReturnType<typeof useColocacion>;
