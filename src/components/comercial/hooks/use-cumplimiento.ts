"use client";

// Meta y avance de una cosecha para «Información general».
//
//  1. GET /cosechas/{id}/meta en cuanto se elige: la meta se ve de inmediato.
//  2. Avance: POST /consultas con las fechas de la cosecha, criterio
//     desembolso, agrupación mes y SIN estados, asesor ni universidad (mide
//     toda la entidad); se sigue el progreso y luego
//     GET /cosechas/{id}/cumplimiento?consulta_id=…
//  3. Una cosecha futura no se consulta: «Aún no inicia».
//  4. Al cambiar de entidad o de cosecha se aborta todo, se vacían meta y
//     avance y una generación local descarta respuestas tardías.
//  5. Caché en memoria: usuario, entidad, cosecha, sus fechas y el día; vale
//     hasta `expira_en` de la consulta. Nada en el almacenamiento del navegador.
//  6. Guardar la meta vuelve a pedir el cumplimiento con el MISMO
//     `consulta_id`: la comparación cambia sin aparentar desembolsos nuevos.
//
// Errores: 401 gestor de sesión; 403 actualizar accesos; 404 recargar el
// catálogo; 409 seguir el mismo ID; 410 preparar UNA consulta nueva; 422
// futura; 500/502/503 mensaje y «Reintentar» (las lecturas).
import React from "react";
import {
  consultarCumplimiento,
  consultarMeta,
  consultarProgreso,
  esSolicitudAbortada,
  prepararConsulta,
  type Credencial,
} from "@/src/lib/comercial/api/api-comercial";
import { decidirErrorCosecha, type DecisionCosecha } from "@/src/lib/comercial/api/errores-comercial";
import {
  MAXIMO_FALLOS_SONDEO,
  MAXIMO_REINTENTOS_CAPACIDAD,
  entornoNavegador,
  errorDePreparacion,
  esperar,
  esperarCondiciones,
  intervaloSondeo,
} from "@/src/lib/comercial/api/preparacion";
import { claveAvance, estadoCosecha, filtrosCumplimiento } from "@/src/lib/comercial/cosechas/cosechas";
import { CODIGO_ERROR_RED, esErrorAcceso } from "@/src/lib/api/normalizar-error";
import { esErrorContextoConsulta } from "@/src/lib/autenticacion/entidad/contexto-consulta";
import type { CodigoEntidad } from "@/src/types/autenticacion";
import type { ConsultaPreparada, Cosecha, CumplimientoCosecha, MetaCosecha } from "@/src/types/comercial";
import { credencialComercial, useAtenderDecision } from "./use-cosechas";

export interface EstadoMeta {
  estado: "inactivo" | "cargando" | "listo" | "error";
  datos: MetaCosecha | null;
  decision: DecisionCosecha | null;
}

export interface EstadoAvance {
  estado: "inactivo" | "preparando" | "cargando" | "listo" | "futura" | "error";
  datos: CumplimientoCosecha | null;
  decision: DecisionCosecha | null;
  progreso: ConsultaPreparada | null;
  pausa: "oculta" | "sin_conexion" | null;
}

const META_VACIA: EstadoMeta = { estado: "inactivo", datos: null, decision: null };
const AVANCE_VACIO: EstadoAvance = { estado: "inactivo", datos: null, decision: null, progreso: null, pausa: null };
const VIGENCIA_RESPALDO_MS = 120_000;
const MAXIMO_ESPERAS_409 = 5;

/** Caché del módulo: avance ya calculado, con su versión preparada. */
const avances = new Map<string, { hasta: number; datos: CumplimientoCosecha; consultaId: string }>();

/** Al salir del módulo (incluido el cierre de sesión) no queda nada en memoria. */
export function vaciarAvances(): void {
  avances.clear();
}

function hastaMs(expira: string | null | undefined): number {
  const instante = expira ? Date.parse(expira) : Number.NaN;
  return Number.isNaN(instante) ? Date.now() + VIGENCIA_RESPALDO_MS : instante;
}

export function useCumplimiento(
  cosecha: Cosecha | null,
  entidad: CodigoEntidad | null,
  hoy: string,
  alPerderCosecha: () => void,
) {
  const [meta, setMeta] = React.useState<EstadoMeta>(META_VACIA);
  const [avance, setAvance] = React.useState<EstadoAvance>(AVANCE_VACIO);
  const [recargas, setRecargas] = React.useState({ n: 0, actualizar: false });
  const atender = useAtenderDecision();
  const generacion = React.useRef(0);
  const controlador = React.useRef<AbortController | null>(null);
  /** Versión preparada que respalda el avance visible. */
  const consultaId = React.useRef<string | null>(null);
  const cosechaActual = React.useRef(cosecha);
  cosechaActual.current = cosecha;
  const perder = React.useRef(alPerderCosecha);
  perder.current = alPerderCosecha;

  const decidir = React.useCallback(
    (error: unknown, operacion: "meta" | "cumplimiento"): DecisionCosecha | null => {
      const decision = atender(esErrorContextoConsulta(error) ? null : decidirErrorCosecha(error, operacion), error);
      if (decision?.accion === "recargar_catalogo") perder.current();
      return decision;
    },
    [atender],
  );

  /** GET cumplimiento con una versión ya lista. 409: se espera al mismo ID. */
  const leerCumplimiento = React.useCallback(
    async (c: Cosecha, id: string, credencial: Credencial, senal: AbortSignal): Promise<CumplimientoCosecha> => {
      for (let espera = 0; ; espera += 1) {
        try {
          return await consultarCumplimiento(c.id, id, credencial, senal);
        } catch (error) {
          const preparando = esErrorAcceso(error) && error.estado === 409;
          if (!preparando || espera >= MAXIMO_ESPERAS_409) throw error;
          await esperar((esErrorAcceso(error) ? error.reintentarEnSegundos ?? 2 : 2) * 1000, senal);
        }
      }
    },
    [],
  );

  /** POST /consultas y sondeo hasta que la versión está lista. */
  const preparar = React.useCallback(
    async (
      c: Cosecha,
      credencial: Credencial,
      senal: AbortSignal,
      actualizar: boolean,
      publicar: (cambios: Partial<EstadoAvance>) => void,
    ): Promise<ConsultaPreparada> => {
      const entorno = entornoNavegador();
      let repeticiones = 0;
      // Sólo lo que el servidor declara repetible se repite (acotado).
      const repetir = async (error: unknown): Promise<boolean> => {
        if (!esErrorAcceso(error) || error.reintentable !== true || repeticiones >= MAXIMO_REINTENTOS_CAPACIDAD) return false;
        repeticiones += 1;
        await esperar((error.reintentarEnSegundos ?? 5) * 1000, senal);
        return true;
      };
      for (;;) {
        let progreso: ConsultaPreparada;
        try {
          progreso = await prepararConsulta(filtrosCumplimiento(c), actualizar, credencial, senal);
        } catch (error) {
          if (await repetir(error)) continue;
          throw error;
        }
        publicar({ progreso });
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
            throw error;
          }
          publicar({ progreso });
        }
        if (progreso.estado === "lista") return progreso;
        const fallo = errorDePreparacion(progreso.error);
        if (await repetir(fallo)) continue;
        throw fallo;
      }
    },
    [],
  );

  React.useEffect(() => {
    generacion.current += 1;
    const miGeneracion = generacion.current;
    controlador.current?.abort();
    const control = new AbortController();
    controlador.current = control;
    const senal = control.signal;
    const vigente = () => !senal.aborted && miGeneracion === generacion.current;
    consultaId.current = null;
    // Otra cosecha u otra entidad: nada de la anterior queda a la vista.
    setMeta(cosecha ? { ...META_VACIA, estado: "cargando" } : META_VACIA);
    setAvance(AVANCE_VACIO);
    if (!cosecha) return () => control.abort();
    const actualizar = recargas.actualizar;
    const publicar = (cambios: Partial<EstadoAvance>) => {
      if (vigente()) setAvance((previo) => ({ ...previo, ...cambios }));
    };

    void (async () => {
      let credencial: Credencial;
      let usuario: string;
      try {
        ({ credencial, usuario } = await credencialComercial());
      } catch (error) {
        if (vigente()) setMeta({ estado: "error", datos: null, decision: decidir(error, "meta") });
        return;
      }

      // 1. Meta, en paralelo con el avance.
      void consultarMeta(cosecha.id, credencial, senal).then(
        (datos) => vigente() && setMeta({ estado: "listo", datos, decision: null }),
        (error) => {
          if (!vigente() || esSolicitudAbortada(error)) return;
          setMeta({ estado: "error", datos: null, decision: decidir(error, "meta") });
        },
      );

      // 2. Avance. Una cosecha futura no se consulta.
      if (estadoCosecha(cosecha, hoy) === "futura") {
        publicar({ estado: "futura" });
        return;
      }
      const clave = claveAvance(usuario, credencial.entidad ?? "api-key", cosecha, hoy);
      const guardado = avances.get(clave);
      if (!actualizar && guardado && Date.now() < guardado.hasta) {
        consultaId.current = guardado.consultaId;
        publicar({ estado: "listo", datos: guardado.datos });
        return;
      }

      let preparaciones = 0;
      for (;;) {
        try {
          publicar({ estado: "preparando", decision: null });
          const lista = await preparar(cosecha, credencial, senal, actualizar && preparaciones === 0, publicar);
          if (!vigente()) return;
          publicar({ estado: "cargando" });
          const datos = await leerCumplimiento(cosecha, lista.consulta_id, credencial, senal);
          if (!vigente()) return;
          consultaId.current = lista.consulta_id;
          avances.set(clave, { hasta: hastaMs(lista.expira_en), datos, consultaId: lista.consulta_id });
          publicar({ estado: "listo", datos, progreso: lista, pausa: null });
          return;
        } catch (error) {
          if (!vigente() || esSolicitudAbortada(error)) return;
          // 410: una única preparación nueva.
          if (esErrorAcceso(error) && error.estado === 410 && preparaciones === 0) {
            preparaciones += 1;
            continue;
          }
          const decision = decidir(error, "cumplimiento");
          if (decision?.futura) publicar({ estado: "futura", decision: null, pausa: null });
          else publicar({ estado: "error", decision, pausa: null });
          return;
        }
      }
    })();

    return () => control.abort();
    // La cosecha se identifica por id y fechas; un objeto nuevo con lo mismo no recarga.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cosecha?.id, cosecha?.fecha_desde, cosecha?.fecha_hasta, entidad, hoy, recargas, decidir, preparar, leerCumplimiento]);

  /** «Actualizar»: vuelve a leer la meta y prepara otra versión del avance. */
  const actualizar = React.useCallback(() => setRecargas((r) => ({ n: r.n + 1, actualizar: true })), []);
  /** «Reintentar» tras un error: misma lectura, sin forzar una versión nueva. */
  const reintentar = React.useCallback(() => setRecargas((r) => ({ n: r.n + 1, actualizar: false })), []);

  /**
   * Meta guardada: se muestra y se vuelve a pedir el cumplimiento con la misma
   * versión preparada. Sin versión (o vencida) se prepara una.
   */
  const alGuardarMeta = React.useCallback(
    (nueva: MetaCosecha) => {
      const c = cosechaActual.current;
      if (!c || nueva.cosecha.id !== c.id) return;
      setMeta({ estado: "listo", datos: nueva, decision: null });
      for (const clave of [...avances.keys()]) if (clave.includes(`␟${c.id}␟`)) avances.delete(clave);
      const id = consultaId.current;
      if (!id || estadoCosecha(c, hoy) === "futura") {
        if (!id && estadoCosecha(c, hoy) !== "futura") reintentar();
        return;
      }
      const miGeneracion = generacion.current;
      const senal = controlador.current?.signal;
      setAvance((previo) => ({ ...previo, estado: "cargando" }));
      void (async () => {
        try {
          const { credencial } = await credencialComercial();
          const datos = await leerCumplimiento(c, id, credencial, senal ?? new AbortController().signal);
          if (miGeneracion !== generacion.current) return;
          setAvance((previo) => ({ ...previo, estado: "listo", datos, decision: null }));
        } catch (error) {
          if (miGeneracion !== generacion.current || esSolicitudAbortada(error)) return;
          if (esErrorAcceso(error) && error.estado === 410) return reintentar();
          setAvance((previo) => ({ ...previo, estado: "error", decision: decidir(error, "cumplimiento") }));
        }
      })();
    },
    [decidir, hoy, leerCumplimiento, reintentar],
  );

  React.useEffect(() => () => controlador.current?.abort(), []);

  return { meta, avance, actualizar, reintentar, alGuardarMeta };
}
