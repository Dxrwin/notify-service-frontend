// Lectura de las métricas del contrato (requerimiento, «Lectura de las métricas»).
//
//  - Créditos desembolsados = `cantidad_creditos_desembolsados` (rango,
//    intervalo, estado o grupo). En criterio creación, lo que se cuenta son
//    solicitudes creadas: `total_solicitudes`.
//  - Valor = `desembolsos[].sumatoria` POR MONEDA; nunca se suman divisas.
//    `null` significa que faltan todos los importes de esa moneda.
import type {
  Agrupacion,
  CriterioFecha,
  EstadisticasDesembolsos,
  IntervaloSolicitudes,
  ReferenciaComercial,
  Resolucion,
  TotalesSolicitudes,
} from "../../../types/comercial";
import { esIntervaloParcial, etiquetaIntervalo } from "./calendario";
import { MONEDA_DESCONOCIDA, aNumero } from "../presentacion/formato";

export function conteoPrincipal(totales: TotalesSolicitudes, criterio: CriterioFecha): number {
  return criterio === "creacion" ? totales.total_solicitudes : totales.cantidad_creditos_desembolsados;
}

export function etiquetaConteo(criterio: CriterioFecha): string {
  return criterio === "creacion" ? "Solicitudes creadas" : "Créditos desembolsados";
}

/** Monedas presentes, COP primero y la desconocida al final. */
export function monedasDe(...conjuntos: TotalesSolicitudes[]): string[] {
  const todas = new Set<string>();
  for (const totales of conjuntos) for (const d of totales.desembolsos) todas.add(d.moneda);
  return [...todas].sort((a, b) => {
    const peso = (m: string) => (m === "COP" ? 0 : m === MONEDA_DESCONOCIDA ? 2 : 1);
    return peso(a) - peso(b) || a.localeCompare(b);
  });
}

export function desembolsoEn(totales: TotalesSolicitudes, moneda: string | null): EstadisticasDesembolsos | null {
  if (!moneda) return null;
  return totales.desembolsos.find((d) => d.moneda === moneda) ?? null;
}

export interface FilaEvolucion {
  indice: number;
  inicio: string;
  fin: string;
  etiqueta: string;
  etiquetaCorta: string;
  creditos: number;
  /** Suma en la moneda elegida; null = sin importe disponible. */
  valor: number | null;
  valorTexto: string | null;
  conMonto: number;
  parcial: boolean;
}

export function filasEvolucion(
  serie: readonly IntervaloSolicitudes[],
  agrupacion: Agrupacion,
  criterio: CriterioFecha,
  moneda: string | null,
): FilaEvolucion[] {
  return serie.map((punto, indice) => {
    const desembolso = desembolsoEn(punto, moneda);
    const creditos = conteoPrincipal(punto, criterio);
    // Un intervalo sin créditos llega con `desembolsos: []`: su valor es 0, no «sin importe».
    const sinCreditos = creditos === 0 && punto.desembolsos.length === 0;
    return {
      indice,
      inicio: punto.inicio,
      fin: punto.fin,
      etiqueta: etiquetaIntervalo(punto, agrupacion),
      etiquetaCorta: etiquetaIntervalo(punto, agrupacion, { corta: true }),
      creditos,
      valor: sinCreditos ? 0 : aNumero(desembolso?.sumatoria),
      valorTexto: sinCreditos ? "0" : (desembolso?.sumatoria ?? null),
      conMonto: desembolso?.cantidad_con_monto ?? 0,
      parcial: esIntervaloParcial(punto, agrupacion),
    };
  });
}

// ── Atribución ──────────────────────────────────────────────────────────────

//
// La presentación sale sólo de `resolucion` (contrato del 25/11/2026). Ya no
// se piden nombres por fila ni se completan con los catálogos: el servidor
// dice qué pasó con cada referencia y aquí se muestra tal cual.

export const ETIQUETA_RESOLUCION: Record<Resolucion, string> = {
  resuelto: "Asignado",
  sin_asignar: "Sin asignar",
  no_encontrado: "Sin nombre disponible",
  ambiguo: "Opción ambigua",
  catalogo_no_disponible: "Nombre temporalmente no disponible",
};

/** Una asignación pendiente o ambigua se etiqueta, nunca se descarta. */
export function esPendiente(referencia: ReferenciaComercial): boolean {
  return referencia.resolucion !== "resuelto";
}

/**
 * Nombre visible de un asesor o universidad («Asesor» / «Universidad»):
 *  - resuelto: el nombre;
 *  - sin_asignar: «Sin asesor» / «Sin universidad»;
 *  - no_encontrado, ambiguo, catalogo_no_disponible: el código, que se
 *    conserva; el aviso lo da `avisoReferencia`.
 */
export function nombreReferencia(referencia: ReferenciaComercial, sinNombre: string): string {
  if (referencia.resolucion === "sin_asignar") return `Sin ${sinNombre.toLowerCase()}`;
  if (referencia.resolucion === "resuelto" && referencia.nombre) return referencia.nombre;
  if (referencia.codigo) return `${sinNombre} ${referencia.codigo}`;
  return referencia.nombre ?? ETIQUETA_RESOLUCION[referencia.resolucion];
}

/** Aviso que acompaña al nombre; null si está resuelto o sin asignar. */
export function avisoReferencia(referencia: ReferenciaComercial): string | null {
  if (referencia.resolucion === "resuelto" || referencia.resolucion === "sin_asignar") return null;
  return ETIQUETA_RESOLUCION[referencia.resolucion];
}

type UniversidadCredito = {
  codigo: string;
  nombre: string | null;
  configuracion_id?: string | null;
  resolucion?: Resolucion;
} | null;

/**
 * Universidad de una fila. `null` es ausencia de datos. Sin `resolucion`
 * (contrato anterior) se toma como resuelta si trae nombre.
 */
export function presentarUniversidad(universidad: UniversidadCredito): { nombre: string; aviso: string | null } {
  if (universidad === null) return { nombre: "Sin datos de universidad", aviso: null };
  const referencia: ReferenciaComercial = {
    codigo: universidad.codigo,
    nombre: universidad.nombre,
    configuracion_id: universidad.configuracion_id ?? null,
    resolucion: universidad.resolucion ?? (universidad.nombre ? "resuelto" : "no_encontrado"),
  };
  return { nombre: nombreReferencia(referencia, "Universidad"), aviso: avisoReferencia(referencia) };
}

export interface GrupoRanqueado {
  clave: string;
  nombre: string;
  cantidad: number;
  pendiente: boolean;
  resolucion: Resolucion | null;
  /** Fracción sobre el total del rango (0–1). */
  parte: number;
}

/**
 * Grupos de mayor a menor. Pasado `maximo`, el resto se pliega en «Otros»:
 * más categorías que eso no se distinguen en una gráfica.
 */
export function ranquear<T extends TotalesSolicitudes>(
  grupos: readonly T[],
  criterio: CriterioFecha,
  describir: (grupo: T) => { clave: string; nombre: string; pendiente: boolean; resolucion: Resolucion | null },
  maximo: number,
): GrupoRanqueado[] {
  const total = grupos.reduce((suma, grupo) => suma + conteoPrincipal(grupo, criterio), 0);
  const ordenados = grupos
    .map((grupo) => ({ ...describir(grupo), cantidad: conteoPrincipal(grupo, criterio) }))
    .sort((a, b) => b.cantidad - a.cantidad || a.nombre.localeCompare(b.nombre, "es"));
  const visibles = ordenados.slice(0, maximo);
  const resto = ordenados.slice(maximo);
  const filas: GrupoRanqueado[] = visibles.map((fila) => ({ ...fila, parte: total ? fila.cantidad / total : 0 }));
  if (resto.length > 0) {
    const cantidad = resto.reduce((suma, fila) => suma + fila.cantidad, 0);
    filas.push({
      clave: "__otros",
      nombre: `Otros (${resto.length})`,
      cantidad,
      pendiente: false,
      resolucion: null,
      parte: total ? cantidad / total : 0,
    });
  }
  return filas;
}
