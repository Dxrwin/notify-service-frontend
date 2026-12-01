// Del estado de los filtros a la query de /v1/comercial.
//
// Reglas del contrato:
//  - los parámetros vacíos se omiten;
//  - periodo de calendario (periodo + fecha_referencia) y rango exacto
//    (fecha_desde/fecha_hasta) son incompatibles: nunca viajan juntos;
//  - cada opción de catálogo viaja como pareja código + configuración, y el
//    código se conserva como texto («0000» no es 0);
//  - una consulta encadenada (punto de la gráfica, exportar, ver todo el rango)
//    usa las fechas EFECTIVAS que devolvió el backend, como rango manual;
//  - con una versión preparada (`consulta_id`) los informes llevan el ID, la
//    agrupación y las opciones; fechas, estados y criterio se heredan, y un
//    intervalo se pide como subrango con `fecha_desde`/`fecha_hasta`;
//  - «Cosechas» es una opción VISUAL del selector de periodo: viaja como rango
//    manual con las fechas recibidas del catálogo, sin `periodo` ni
//    `fecha_referencia`, y nunca como un valor nuevo de `periodo`.
import type {
  Agrupacion,
  Cosecha,
  CriterioFecha,
  FiltrosAplicados,
  FiltrosConsulta,
  FormatoExportacion,
  OpcionCatalogo,
} from "../../../types/comercial";
import {
  MAXIMO_INTERVALOS,
  agrupacionesPermitidas,
  contarIntervalos,
  esFechaCivil,
  inicioPeriodo,
  rangoDePeriodo,
} from "../calculos/calendario";

/** «cosecha» se elige dentro del selector Periodo; no es un periodo del contrato. */
export type ModoFecha = "calendario" | "rango" | "cosecha";

export interface ConsultaComercial {
  modo: ModoFecha;
  /** Calendario: ventana natural y un día cualquiera dentro de ella. */
  periodo: Agrupacion;
  referencia: string;
  /** Rango exacto, inclusivo. Vacío = se omite. */
  fechaDesde: string;
  fechaHasta: string;
  agrupacion: Agrupacion;
  criterio: CriterioFecha;
  /** Vacío = todos (el backend aplica su valor por defecto). */
  estados: number[];
  asesor: OpcionCatalogo | null;
  universidad: OpcionCatalogo | null;
  /** Modo cosecha: la cosecha elegida, con las fechas que entregó el catálogo. */
  cosecha: Cosecha | null;
}

export const TAMANO_PAGINA = 25;

/**
 * Lo que se ve al abrir: el trimestre en curso por meses, criterio desembolso y
 * todos los estados. El año sigue disponible, pero sólo a petición.
 */
export function consultaInicial(hoy: string): ConsultaComercial {
  return {
    modo: "calendario",
    periodo: "trimestre",
    referencia: hoy,
    fechaDesde: inicioPeriodo(hoy, "mes"),
    fechaHasta: hoy,
    agrupacion: "mes",
    criterio: "desembolso",
    estados: [],
    asesor: null,
    universidad: null,
    cosecha: null,
  };
}

/** Lo que identifica una opción en la consulta: la pareja de identificadores. */
export type SeleccionOpcion = Pick<OpcionCatalogo, "codigo" | "configuracion_id">;

function seleccionesEn(filtros: FiltrosConsulta, asesor: SeleccionOpcion | null, universidad: SeleccionOpcion | null) {
  if (asesor) {
    filtros.asesor_codigo = asesor.codigo;
    filtros.asesor_configuracion_id = asesor.configuracion_id;
  }
  if (universidad) {
    filtros.universidad_codigo = universidad.codigo;
    filtros.universidad_configuracion_id = universidad.configuracion_id;
  }
}

export function filtrosDeConsulta(consulta: ConsultaComercial): FiltrosConsulta {
  const filtros: FiltrosConsulta = {};
  if (consulta.modo === "calendario") {
    filtros.periodo = consulta.periodo;
    // Un año se identifica por su 1 de enero (requerimiento: AAAA-01-01).
    filtros.fecha_referencia =
      consulta.periodo === "anio" ? inicioPeriodo(consulta.referencia, "anio") : consulta.referencia;
  } else if (consulta.modo === "cosecha") {
    // Las fechas recibidas, sin construirlas del código. Un fin futuro lo
    // recorta el backend a hoy.
    if (consulta.cosecha) {
      filtros.fecha_desde = consulta.cosecha.fecha_desde;
      filtros.fecha_hasta = consulta.cosecha.fecha_hasta;
    }
  } else {
    if (consulta.fechaDesde) filtros.fecha_desde = consulta.fechaDesde;
    if (consulta.fechaHasta) filtros.fecha_hasta = consulta.fechaHasta;
  }
  filtros.agrupacion = consulta.agrupacion;
  filtros.criterio_fecha = consulta.criterio;
  if (consulta.estados.length > 0) filtros.estados = [...consulta.estados].sort((a, b) => a - b).join(",");
  seleccionesEn(filtros, consulta.asesor, consulta.universidad);
  return filtros;
}

/**
 * Consulta encadenada a partir de los filtros efectivos de una respuesta:
 * rango manual sin `periodo` ni `fecha_referencia`. `rango` acota a un
 * intervalo de la serie; si se omite, es el rango completo.
 */
export function filtrosEncadenados(
  aplicados: FiltrosAplicados,
  rango?: { desde: string; hasta: string },
): FiltrosConsulta {
  const filtros: FiltrosConsulta = {
    fecha_desde: rango?.desde ?? aplicados.fecha_desde,
    fecha_hasta: rango?.hasta ?? aplicados.fecha_hasta,
    agrupacion: aplicados.agrupacion,
    criterio_fecha: aplicados.criterio_fecha,
  };
  if (aplicados.estados.length > 0) filtros.estados = aplicados.estados.join(",");
  if (aplicados.asesor_codigo !== null && aplicados.asesor_configuracion_id !== null) {
    filtros.asesor_codigo = aplicados.asesor_codigo;
    filtros.asesor_configuracion_id = aplicados.asesor_configuracion_id;
  }
  if (aplicados.universidad_codigo !== null && aplicados.universidad_configuracion_id !== null) {
    filtros.universidad_codigo = aplicados.universidad_codigo;
    filtros.universidad_configuracion_id = aplicados.universidad_configuracion_id;
  }
  return filtros;
}

/**
 * Filtros de un informe sobre una versión preparada: el ID, la agrupación,
 * las fechas y las dos opciones; estados y criterio se heredan del conjunto.
 * `rango` son las fechas efectivas de lo pedido o de un intervalo de la serie
 * (subrango compatible). Sin `rango` se heredarían también las fechas del
 * conjunto, que puede ser más amplio que lo pedido.
 */
export function filtrosInforme(
  consultaId: string,
  consulta: { agrupacion: Agrupacion; asesor: SeleccionOpcion | null; universidad: SeleccionOpcion | null },
  rango?: { desde: string; hasta: string },
): FiltrosConsulta {
  const filtros: FiltrosConsulta = { consulta_id: consultaId, agrupacion: consulta.agrupacion };
  if (rango) {
    filtros.fecha_desde = rango.desde;
    filtros.fecha_hasta = rango.hasta;
  }
  seleccionesEn(filtros, consulta.asesor, consulta.universidad);
  return filtros;
}

const ORDEN: (keyof FiltrosConsulta)[] = [
  "consulta_id",
  "periodo",
  "fecha_referencia",
  "fecha_desde",
  "fecha_hasta",
  "agrupacion",
  "criterio_fecha",
  "estados",
  "asesor_codigo",
  "asesor_configuracion_id",
  "universidad_codigo",
  "universidad_configuracion_id",
];

export interface Extras {
  pagina?: number;
  tamano_pagina?: number;
  /** Sólo desglose: orden por la fecha del criterio, `desc` por defecto. */
  orden?: "asc" | "desc";
  /** Sólo desglose: false para la tabla inicial; el detalle se pide al expandir. */
  enriquecer?: boolean;
  formato?: FormatoExportacion;
}

/** Query en orden estable (sirve también como parte de la clave de caché). */
export function aQuery(filtros: FiltrosConsulta, extras: Extras = {}): string {
  const parametros = new URLSearchParams();
  for (const clave of ORDEN) {
    const valor = filtros[clave];
    if (valor !== undefined && valor !== "") parametros.set(clave, String(valor));
  }
  if (extras.pagina !== undefined) parametros.set("pagina", String(extras.pagina));
  if (extras.tamano_pagina !== undefined) parametros.set("tamano_pagina", String(extras.tamano_pagina));
  if (extras.orden !== undefined) parametros.set("orden", extras.orden);
  if (extras.enriquecer !== undefined) parametros.set("enriquecer", String(extras.enriquecer));
  if (extras.formato !== undefined) parametros.set("formato", extras.formato);
  return parametros.toString();
}

/**
 * Clave de caché: sesión, entidad, recurso y la query completa (que ya
 * incluye `consulta_id`, rango, agrupación, estados, ambas parejas de
 * opciones y paginación).
 */
export function claveCache(sesion: string, entidad: string, recurso: string, query: string): string {
  return [sesion, entidad, recurso, query].join("␟");
}

/** Identidad estable de una opción de catálogo: la pareja de identificadores. */
export function claveOpcion(opcion: Pick<OpcionCatalogo, "codigo" | "configuracion_id">): string {
  return `${opcion.configuracion_id}␟${opcion.codigo}`;
}

export type CampoConsulta = "referencia" | "fechaDesde" | "fechaHasta" | "agrupacion" | "cosecha";

/** Validación previa: lo que el backend rechazaría con 422 no sale. */
export function validarConsulta(
  consulta: ConsultaComercial,
  hoy: string,
): Partial<Record<CampoConsulta, string>> {
  const errores: Partial<Record<CampoConsulta, string>> = {};

  if (consulta.modo === "cosecha") {
    const cosecha = consulta.cosecha;
    if (!cosecha) {
      errores.cosecha = "Elige una cosecha.";
      return errores;
    }
    if (cosecha.fecha_desde > hoy) {
      errores.cosecha = "Esta cosecha aún no inicia.";
      return errores;
    }
    const fin = cosecha.fecha_hasta < hoy ? cosecha.fecha_hasta : hoy;
    if (contarIntervalos(cosecha.fecha_desde, fin, consulta.agrupacion) > MAXIMO_INTERVALOS) {
      errores.agrupacion = "Demasiados puntos: elige una agrupación más amplia.";
    }
    return errores;
  }

  if (consulta.modo === "calendario") {
    if (!esFechaCivil(consulta.referencia)) {
      errores.referencia = "Elige un periodo válido.";
      return errores;
    }
    if (inicioPeriodo(consulta.referencia, consulta.periodo) > hoy) {
      errores.referencia = "El periodo elegido todavía no ha empezado.";
    }
    if (!agrupacionesPermitidas(consulta.periodo).includes(consulta.agrupacion)) {
      errores.agrupacion = "La agrupación no puede ser mayor que el periodo.";
    }
    const { desde, hasta } = rangoDePeriodo(consulta.referencia, consulta.periodo, hoy);
    if (!errores.referencia && contarIntervalos(desde, hasta, consulta.agrupacion) > MAXIMO_INTERVALOS) {
      errores.agrupacion = "Demasiados puntos: elige una agrupación más amplia.";
    }
    return errores;
  }

  const { fechaDesde, fechaHasta } = consulta;
  if (!fechaDesde && !fechaHasta) {
    errores.fechaDesde = "Indica al menos una fecha.";
    return errores;
  }
  if (fechaDesde && !esFechaCivil(fechaDesde)) errores.fechaDesde = "Fecha no válida.";
  if (fechaHasta && !esFechaCivil(fechaHasta)) errores.fechaHasta = "Fecha no válida.";
  if (errores.fechaDesde || errores.fechaHasta) return errores;

  if (fechaDesde && fechaHasta && fechaDesde > fechaHasta) {
    errores.fechaHasta = "La fecha final debe ser igual o posterior a la inicial.";
  }
  if (fechaDesde && fechaDesde > hoy) errores.fechaDesde = "El rango no puede empezar en el futuro.";
  if (!fechaDesde && fechaHasta && fechaHasta > hoy && inicioPeriodo(fechaHasta, consulta.agrupacion) > hoy) {
    errores.fechaHasta = "El rango no puede estar enteramente en el futuro.";
  }
  if (Object.keys(errores).length === 0) {
    const fin = fechaHasta && fechaHasta < hoy ? fechaHasta : hoy;
    const inicio = fechaDesde || inicioPeriodo(fin, consulta.agrupacion);
    if (contarIntervalos(inicio, fin, consulta.agrupacion) > MAXIMO_INTERVALOS) {
      errores.agrupacion = "Demasiados puntos: elige una agrupación más amplia o un rango menor.";
    }
  }
  return errores;
}
