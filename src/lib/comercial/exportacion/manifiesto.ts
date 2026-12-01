// Exportación por componentes: de lo que eligió la persona al manifiesto de
// POST /v1/comercial/solicitudes/exportar-componentes.
//
// Reglas del contrato (y del esquema Pydantic del backend):
//  - 1 a 10 componentes, IDs únicos `[A-Za-z][A-Za-z0-9_-]*` (≤ 40), título 1–120.
//  - Los números salen de `consulta_id`: nunca se envían totales ni filas.
//  - Gráficas: `metricas` (nunca `columnas` ni fuente créditos); si hay una
//    métrica monetaria, `moneda`. PNG obligatorio en HTML/Excel, prohibido en CSV.
//  - Tabla de créditos: `columnas` sin duplicados, sin `moneda` ni `metricas`;
//    `alcance` página, selección (1–10 000 UUID) o todos; `orden` asc/desc.
//  - `estados` viaja como CSV («6,7»), nunca como lista.
//  - Un CSV con varios componentes llega como ZIP.
import type {
  Agrupacion,
  ComponenteExportable,
  CriterioFecha,
  FiltrosComponente,
  FormatoExportacion,
  ManifiestoComponentes,
  MetricaComponente,
} from "../../../types/comercial";
import type { SeleccionOpcion } from "../api/consulta";

export type IdComponente = "evolucion" | "reparto" | "desglose";
export type FuenteReparto = "asesores" | "universidades" | "asesores_universidades";
export type AlcanceTabla = "pagina" | "seleccion" | "todos";

export const MAXIMO_COMPONENTES = 10;
export const MAXIMO_SELECCION = 10_000;
/** Límites de captura del contrato. */
export const MAXIMO_BYTES_IMAGEN = 5 * 1024 * 1024;
export const MAXIMO_BYTES_TOTAL = 20 * 1024 * 1024;
export const MAXIMO_PIXELES = 16_000_000;

/** Columnas permitidas para la tabla de créditos, con su rótulo. */
export const COLUMNAS_CREDITOS = [
  { clave: "entidad", etiqueta: "Entidad" },
  { clave: "id_credito", etiqueta: "Identificador" },
  { clave: "referencia", etiqueta: "Referencia" },
  { clave: "consecutivo", etiqueta: "Consecutivo" },
  { clave: "fecha_creacion", etiqueta: "Fecha de creación" },
  { clave: "fecha_desembolso", etiqueta: "Fecha de desembolso" },
  { clave: "estado_codigo", etiqueta: "Código de estado" },
  { clave: "estado", etiqueta: "Estado" },
  { clave: "linea", etiqueta: "Línea" },
  { clave: "moneda", etiqueta: "Moneda" },
  { clave: "titular", etiqueta: "Titular" },
  { clave: "documento", etiqueta: "Documento" },
  { clave: "telefono", etiqueta: "Teléfono" },
  { clave: "correo", etiqueta: "Correo" },
  { clave: "asesor_codigo", etiqueta: "Código de asesor" },
  { clave: "asesor_configuracion_id", etiqueta: "Configuración de asesor" },
  { clave: "asesor", etiqueta: "Asesor" },
  { clave: "asesor_resolucion", etiqueta: "Resolución del asesor" },
  { clave: "universidad_codigo", etiqueta: "Código de universidad" },
  { clave: "universidad", etiqueta: "Universidad" },
  { clave: "monto_solicitado", etiqueta: "Monto solicitado" },
  { clave: "monto_desembolso_previsto", etiqueta: "Desembolso previsto" },
  { clave: "monto_desembolsado", etiqueta: "Monto desembolsado" },
] as const;

export type ColumnaCredito = (typeof COLUMNAS_CREDITOS)[number]["clave"];

/** Las que se ven en la tabla, en su orden. */
export const COLUMNAS_POR_DEFECTO: readonly ColumnaCredito[] = [
  "referencia",
  "titular",
  "asesor",
  "universidad",
  "estado",
  "fecha_desembolso",
  "moneda",
  "monto_desembolsado",
];

export const TITULOS_COMPONENTE_EXPORTABLE: Record<IdComponente, string> = {
  evolucion: "Evolución del periodo",
  reparto: "Reparto de créditos",
  desglose: "Desglose de créditos",
};

export const TITULOS_FUENTE_REPARTO: Record<FuenteReparto, string> = {
  asesores: "Reparto por asesor",
  universidades: "Reparto por universidad",
  asesores_universidades: "Reparto por asesor y universidad",
};

/** Lo que la persona eligió en el diálogo, en el orden en que lo dejó. */
export interface SeleccionExportacion {
  formato: FormatoExportacion;
  componentes: IdComponente[];
  fuenteReparto: FuenteReparto;
  alcanceTabla: AlcanceTabla;
  columnas: ColumnaCredito[];
  /** Moneda de las series monetarias; null = sólo conteos. */
  moneda: string | null;
}

/** Copia congelada de la pantalla al confirmar. */
export interface ContextoExportacion {
  consulta_id: string;
  criterio: CriterioFecha;
  agrupacion: Agrupacion;
  /** Fechas efectivas de lo consultado. */
  rango: { desde: string; hasta: string };
  asesor: SeleccionOpcion | null;
  universidad: SeleccionOpcion | null;
  tabla: {
    rango: { desde: string; hasta: string };
    titulo: string;
    asesor: SeleccionOpcion | null;
    universidad: SeleccionOpcion | null;
    estado: number | null;
    orden: "asc" | "desc";
    pagina: number;
    tamano: number;
    seleccion: readonly string[];
  };
}

export const NOMBRE_IMAGEN: Record<Exclude<IdComponente, "desglose">, string> = {
  evolucion: "captura_evolucion",
  reparto: "captura_reparto",
};

function parejas(filtros: FiltrosComponente, asesor: SeleccionOpcion | null, universidad: SeleccionOpcion | null) {
  if (asesor) {
    filtros.asesor_codigo = asesor.codigo;
    filtros.asesor_configuracion_id = asesor.configuracion_id;
  }
  if (universidad) {
    filtros.universidad_codigo = universidad.codigo;
    filtros.universidad_configuracion_id = universidad.configuracion_id;
  }
  return filtros;
}

function metricasGrafica(criterio: CriterioFecha, moneda: string | null): MetricaComponente[] {
  const conteo: MetricaComponente = criterio === "creacion" ? "total_solicitudes" : "cantidad_creditos_desembolsados";
  return moneda ? [conteo, "sumatoria"] : [conteo];
}

function recortar(titulo: string): string {
  const limpio = titulo.trim();
  return limpio.length > 120 ? `${limpio.slice(0, 119)}…` : limpio;
}

/** ¿Lleva captura PNG este componente con este formato? */
export function requiereImagen(id: IdComponente, formato: FormatoExportacion): boolean {
  return id !== "desglose" && formato !== "csv";
}

/** Un CSV con varios componentes llega como ZIP. */
export function seraZip(seleccion: Pick<SeleccionExportacion, "formato" | "componentes">): boolean {
  return seleccion.formato === "csv" && seleccion.componentes.length > 1;
}

export function construirManifiesto(seleccion: SeleccionExportacion, contexto: ContextoExportacion): ManifiestoComponentes {
  const componentes: ComponenteExportable[] = seleccion.componentes.map((id) => {
    if (id === "evolucion") {
      const metricas = metricasGrafica(contexto.criterio, seleccion.moneda);
      return {
        id,
        tipo: "grafica",
        fuente: "evolucion",
        titulo: recortar(`${TITULOS_COMPONENTE_EXPORTABLE.evolucion}${seleccion.moneda ? ` · ${seleccion.moneda}` : ""}`),
        filtros: parejas(
          { fecha_desde: contexto.rango.desde, fecha_hasta: contexto.rango.hasta, agrupacion: contexto.agrupacion },
          contexto.asesor,
          contexto.universidad,
        ),
        metricas,
        ...(metricas.includes("sumatoria") && seleccion.moneda ? { moneda: seleccion.moneda } : {}),
        ...(requiereImagen(id, seleccion.formato) ? { imagen: NOMBRE_IMAGEN.evolucion } : {}),
      };
    }
    if (id === "reparto") {
      const metricas = metricasGrafica(contexto.criterio, seleccion.moneda);
      return {
        id,
        tipo: "grafica",
        fuente: seleccion.fuenteReparto,
        titulo: recortar(TITULOS_FUENTE_REPARTO[seleccion.fuenteReparto]),
        filtros: parejas(
          { fecha_desde: contexto.rango.desde, fecha_hasta: contexto.rango.hasta },
          contexto.asesor,
          contexto.universidad,
        ),
        metricas,
        ...(metricas.includes("sumatoria") && seleccion.moneda ? { moneda: seleccion.moneda } : {}),
        ...(requiereImagen(id, seleccion.formato) ? { imagen: NOMBRE_IMAGEN.reparto } : {}),
      };
    }
    const t = contexto.tabla;
    const filtros = parejas(
      { fecha_desde: t.rango.desde, fecha_hasta: t.rango.hasta },
      t.asesor ?? contexto.asesor,
      t.universidad ?? contexto.universidad,
    );
    if (t.estado !== null) filtros.estados = String(t.estado);
    const tabla: ComponenteExportable = {
      id,
      tipo: "tabla",
      fuente: "creditos",
      titulo: recortar(t.titulo),
      filtros,
      columnas: [...new Set(seleccion.columnas)],
      alcance: seleccion.alcanceTabla,
      orden: t.orden,
    };
    if (seleccion.alcanceTabla === "pagina") {
      tabla.pagina = t.pagina;
      tabla.tamano_pagina = t.tamano;
    }
    if (seleccion.alcanceTabla === "seleccion") tabla.ids_creditos = [...new Set(t.seleccion)];
    return tabla;
  });
  return { consulta_id: contexto.consulta_id, formato: seleccion.formato, componentes };
}

/** Lo que el backend rechazaría con 422 se dice antes de confirmar. */
export function validarSeleccion(seleccion: SeleccionExportacion, contexto: ContextoExportacion | null): string[] {
  const errores: string[] = [];
  if (!contexto) errores.push("Todavía no hay datos consultados para exportar.");
  if (seleccion.componentes.length === 0) errores.push("Elige al menos un componente.");
  if (seleccion.componentes.length > MAXIMO_COMPONENTES) errores.push(`Elige como máximo ${MAXIMO_COMPONENTES} componentes.`);
  if (seleccion.componentes.includes("desglose")) {
    if (seleccion.columnas.length === 0) errores.push("Elige al menos una columna para la tabla.");
    if (seleccion.alcanceTabla === "seleccion") {
      const filas = contexto?.tabla.seleccion.length ?? 0;
      if (filas === 0) errores.push("No hay filas seleccionadas en la tabla.");
      if (filas > MAXIMO_SELECCION) errores.push(`Puedes exportar como máximo ${MAXIMO_SELECCION.toLocaleString("es-CO")} filas seleccionadas.`);
    }
  }
  return errores;
}

/** Mueve un elemento una posición (reordenación accesible, sin arrastrar). */
export function mover<T>(lista: readonly T[], indice: number, direccion: -1 | 1): T[] {
  const destino = indice + direccion;
  if (indice < 0 || indice >= lista.length || destino < 0 || destino >= lista.length) return [...lista];
  const copia = [...lista];
  [copia[indice], copia[destino]] = [copia[destino], copia[indice]];
  return copia;
}

/**
 * Escala de la captura: la deseada (nitidez), reducida para no pasar de los
 * megapíxeles permitidos.
 */
export function escalaCaptura(ancho: number, alto: number, deseada = 2): number {
  if (ancho <= 0 || alto <= 0) return 1;
  const maxima = Math.sqrt(MAXIMO_PIXELES / (ancho * alto));
  return Math.max(0.25, Math.min(deseada, maxima));
}
