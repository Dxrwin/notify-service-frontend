// Contratos del módulo Comercial (notify-service, /v1/comercial).
// Fuente: requerimiento-frontend-modulo-comercial.md y los esquemas Pydantic de
// schemas/comercial del backend. Los importes llegan como cadenas decimales y
// las fechas civiles como `YYYY-MM-DD`; ninguna de las dos se convierte aquí.
import type { CodigoEntidad } from "./autenticacion";

export type Agrupacion = "dia" | "semana" | "mes" | "trimestre" | "semestre" | "anio";
export type CriterioFecha = "desembolso" | "creacion";
export type FormatoExportacion = "xlsx" | "csv" | "html";
export type Resolucion = "resuelto" | "sin_asignar" | "no_encontrado" | "ambiguo" | "catalogo_no_disponible";

export interface OpcionCatalogo {
  codigo: string;
  nombre: string;
  configuracion_id: string;
  campo_id: string;
}

export interface Aviso {
  codigo: string;
  mensaje: string;
  cantidad: number;
}

interface RespuestaCatalogo {
  status: "success";
  entidad: CodigoEntidad;
  advertencias: Aviso[];
  consultado_en: string;
}

export type CatalogoAsesores = RespuestaCatalogo & { asesores: OpcionCatalogo[] };
export type CatalogoUniversidades = RespuestaCatalogo & { universidades: OpcionCatalogo[] };

export interface EstadisticasCantidades {
  dias: number;
  sumatoria: number;
  promedio: number;
  mediana: number;
  modas: number[];
}

export interface EstadisticasDesembolsos {
  /** `DESCONOCIDA` identifica una moneda sin informar. */
  moneda: string;
  cantidad_con_monto: number;
  cantidad_sin_datos_suficientes: number;
  sumatoria: string | null;
  promedio: string | null;
  mediana: string | null;
  modas: string[];
  colocacion_promedio: string | null;
  ticket_promedio: string | null;
  ticket_mediana: string | null;
  ticket_modas: string[];
}

export interface IndicadoresCantidad {
  ritmo_diario_promedio: number;
  colocacion_promedio_cantidad: number;
  periodos_considerados: number;
  cantidad_creditos_desembolsados: number;
}

export interface TotalEstado extends IndicadoresCantidad {
  codigo: number;
  nombre: string;
  cantidad: number;
  estadisticas_cantidades: EstadisticasCantidades;
  desembolsos: EstadisticasDesembolsos[];
}

export interface TotalesSolicitudes extends IndicadoresCantidad {
  total_solicitudes: number;
  total_solicitudes_aprobados: number;
  total_solicitudes_desembolsando: number;
  total_solicitudes_desembolsados: number;
  totales_por_estado: TotalEstado[];
  estadisticas_cantidades: EstadisticasCantidades;
  desembolsos: EstadisticasDesembolsos[];
}

export interface FiltrosAplicados {
  fecha_desde: string;
  fecha_hasta: string;
  criterio_fecha: CriterioFecha;
  periodo: Agrupacion | null;
  fecha_referencia: string | null;
  asesor_codigo: string | null;
  asesor_configuracion_id: string | null;
  universidad_codigo: string | null;
  universidad_configuracion_id: string | null;
  estados: number[];
  agrupacion: Agrupacion;
  zona_horaria: "America/Bogota";
}

export interface IntervaloSolicitudes extends TotalesSolicitudes {
  inicio: string;
  fin: string;
  semana_iso: string | null;
  cantidad: number;
}

/**
 * Versión preparada que respaldó un informe. Un informe pedido sin
 * `consulta_id` puede no traerla (contrato anterior): por eso es parcial.
 */
export interface MetadatosConsulta {
  consulta_id?: string | null;
  desde_cache?: boolean;
  /** Timestamp ISO de vencimiento, no segundos restantes. */
  expira_en?: string | null;
}

export interface EvolucionSolicitudes extends TotalesSolicitudes, MetadatosConsulta {
  status: "success";
  entidad: CodigoEntidad;
  filtros: FiltrosAplicados;
  serie: IntervaloSolicitudes[];
  cobertura_completa: true;
  consultado_en: string;
}

export interface ReferenciaComercial {
  codigo: string | null;
  nombre: string | null;
  configuracion_id: string | null;
  resolucion: Resolucion;
}

export interface CreditoComercial {
  id_credito: string;
  referencia: string | null;
  consecutivo: string | null;
  linea: { id: string | null; parent_id: string | null; nombre: string | null; moneda: string | null };
  fecha_creacion: string;
  fecha_desembolso: string | null;
  estado: { codigo: number; nombre: string };
  titular: { nombre: string | null; documento: string | null; telefono: string | null; correo: string | null };
  /** null = el crédito no trae datos de universidad. */
  universidad: {
    codigo: string;
    nombre: string | null;
    configuracion_id?: string | null;
    resolucion?: Resolucion;
  } | null;
  monto_solicitado: string | null;
  monto_desembolso_previsto: string | null;
  monto_desembolsado: string | null;
  asesor: ReferenciaComercial;
}

export interface AdvertenciaComercial {
  id_credito: string;
  codigo: string;
  mensaje: string;
}

export interface DesgloseSolicitudes extends TotalesSolicitudes, MetadatosConsulta {
  status: "success";
  entidad: CodigoEntidad;
  filtros: FiltrosAplicados;
  creditos: CreditoComercial[];
  total: number;
  pagina: number;
  tamano_pagina: number;
  total_paginas: number;
  consultado_en: string;
  advertencias: AdvertenciaComercial[];
}

export type GrupoComercial = TotalesSolicitudes & { referencia: ReferenciaComercial };
export type CruceComercial = TotalesSolicitudes & {
  asesor: ReferenciaComercial;
  universidad: ReferenciaComercial;
};

export interface Distribucion extends TotalesSolicitudes, MetadatosConsulta {
  status: "success";
  entidad: CodigoEntidad;
  filtros: FiltrosAplicados;
  consultado_en: string;
  asesores: GrupoComercial[];
  universidades: GrupoComercial[];
  asesores_universidades: CruceComercial[];
  advertencias: Aviso[];
}

/** Parámetros de consulta tal como viajan. Los vacíos se omiten. */
export interface FiltrosConsulta {
  /** Versión preparada; sin fechas, estados ni criterio, hereda los suyos. */
  consulta_id?: string;
  fecha_desde?: string;
  fecha_hasta?: string;
  periodo?: Agrupacion;
  fecha_referencia?: string;
  agrupacion?: Agrupacion;
  criterio_fecha?: CriterioFecha;
  estados?: string;
  asesor_codigo?: string;
  asesor_configuracion_id?: string;
  universidad_codigo?: string;
  universidad_configuracion_id?: string;
}

/** Archivo descargado de /solicitudes/exportar. */
export interface ArchivoExportado {
  blob: Blob;
  nombre: string;
  /** Filtros efectivos del archivo (cabecera X-Filtros-Comercial), si llegaron. */
  filtros: FiltrosAplicados | null;
}

// ── Preparación con progreso (POST /consultas y GET /consultas/{id}) ────────

export type EstadoPreparacion = "pendiente" | "cargando" | "lista" | "error";

/** Respuesta de la preparación y de cada sondeo. */
export interface ConsultaPreparada {
  consulta_id: string;
  entidad: string;
  estado: EstadoPreparacion;
  paginas_leidas: number;
  /** Registros recorridos, no créditos incluidos. */
  registros_examinados: number;
  segundos_transcurridos: number;
  filtros: FiltrosAplicados;
  desde_cache: boolean;
  cobertura_completa: boolean;
  /** Sólo una consulta lista tiene fecha de datos y vencimiento. */
  consultado_en: string | null;
  expira_en: string | null;
  error: {
    codigo: string;
    mensaje: string;
    detalles?: unknown;
    reintentable?: boolean;
    reintentar_en_segundos?: number | null;
  } | null;
}

/** Detalle de una fila, pedido al expandirla. */
export interface DetalleConsulta {
  consulta_id: string;
  entidad: string;
  credito: CreditoComercial;
  advertencias: AdvertenciaComercial[];
  consultado_en: string;
  expira_en: string;
}

// ── Cosechas, metas y cumplimiento (/v1/comercial/cosechas) ────────────────

/** Periodo compartido por todas las entidades. Fechas civiles inclusivas. */
export interface Cosecha {
  id: number;
  codigo: string;
  /** YYYY-MM-DD, día civil: nunca se convierte a UTC. */
  fecha_desde: string;
  fecha_hasta: string;
  /** UTC; si llega sin sufijo de zona se interpreta como UTC. */
  fecha_actualizacion: string;
}

/** Cuerpo de POST y PUT /cosechas: siempre completo. */
export interface DatosCosecha {
  codigo: string;
  fecha_desde: string;
  fecha_hasta: string;
}

/** Meta COP de una entidad para una cosecha. Sin meta: monto y fecha en null. */
export interface MetaCosecha {
  cosecha: Cosecha;
  entidad: CodigoEntidad;
  moneda: "COP";
  /** Cadena decimal («5000000.00»); null = meta sin configurar, nunca 0. */
  monto: string | null;
  fecha_actualizacion: string | null;
}

export interface CumplimientoCosecha extends MetaCosecha {
  /** Suma COP de desembolsos; null = no hay importes utilizables. */
  monto_desembolsado_cop: string | null;
  /** Porcentaje real («120.00»), sin tope; null sin meta positiva o sin importe. */
  porcentaje_cumplimiento: string | null;
  /** Créditos COP, incluidos los que no tienen importe. */
  cantidad_creditos_cop: number;
  cantidad_sin_importe_cop: number;
  /** Créditos en otras monedas: excluidos de la suma COP. */
  cantidad_otras_monedas: number;
  evolucion: EvolucionSolicitudes;
}

// ── Exportación por componentes (POST /solicitudes/exportar-componentes) ───

export type FuenteComponente = "creditos" | "evolucion" | "asesores" | "universidades" | "asesores_universidades";
export type MetricaComponente =
  | "total_solicitudes"
  | "cantidad_creditos_desembolsados"
  | "ritmo_diario_promedio"
  | "sumatoria"
  | "cantidad_con_monto"
  | "cantidad_sin_datos_suficientes"
  | "ticket_promedio"
  | "ticket_mediana"
  | "colocacion_promedio";

/** Omitir un filtro hereda el del conjunto preparado. `estados` va como CSV. */
export interface FiltrosComponente {
  fecha_desde?: string;
  fecha_hasta?: string;
  agrupacion?: Agrupacion;
  criterio_fecha?: CriterioFecha;
  estados?: string;
  asesor_codigo?: string;
  asesor_configuracion_id?: string;
  universidad_codigo?: string;
  universidad_configuracion_id?: string;
}

export interface ComponenteExportable {
  id: string;
  tipo: "tabla" | "grafica";
  fuente: FuenteComponente;
  titulo: string;
  filtros?: FiltrosComponente;
  columnas?: string[];
  alcance?: "pagina" | "seleccion" | "todos";
  pagina?: number;
  tamano_pagina?: number;
  orden?: "asc" | "desc";
  ids_creditos?: string[];
  metricas?: MetricaComponente[];
  moneda?: string;
  /** Nombre de la parte PNG adjunta. */
  imagen?: string;
}

export interface ManifiestoComponentes {
  consulta_id: string;
  formato: FormatoExportacion;
  componentes: ComponenteExportable[];
}
