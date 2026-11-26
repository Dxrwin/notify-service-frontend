// Porciones de la gráfica circular de «Evolución del periodo».
//
// Una circular sólo se lee bien con pocas partes: como máximo 6 porciones; el
// resto de los periodos se agrupa en «Otros» (gris). Las porciones son los
// periodos con más créditos, y el mismo reparto se usa para el valor, así las
// dos circulares comparten colores y leyenda.
//
// El color sigue al periodo, nunca a su tamaño: se asigna en orden
// cronológico entre los periodos mostrados, con la paleta categórica
// validada (luminosidad, croma, daltonismo y contraste).
export const MAXIMO_PORCIONES = 6;

export interface PeriodoCircular {
  clave: string;
  etiqueta: string;
  creditos: number;
  /** Valor en la moneda elegida; null si no hay importe. */
  valor: number | null;
}

export interface Porcion {
  clave: string;
  etiqueta: string;
  creditos: number;
  valor: number;
  /** Índice del periodo en la serie; null para «Otros». */
  indice: number | null;
  /** Periodos que agrupa (1 salvo en «Otros»). */
  periodos: number;
  color: string;
}

export function porcionesCirculares(
  periodos: readonly PeriodoCircular[],
  paleta: readonly string[],
  colorOtros: string,
  maximo = MAXIMO_PORCIONES,
): Porcion[] {
  const conDatos = periodos
    .map((periodo, indice) => ({ ...periodo, indice }))
    .filter((periodo) => periodo.creditos > 0 || (periodo.valor ?? 0) > 0);
  const caben = conDatos.length <= maximo ? conDatos.length : maximo - 1;
  const elegidos = [...conDatos]
    .sort((a, b) => b.creditos - a.creditos || (b.valor ?? 0) - (a.valor ?? 0) || a.indice - b.indice)
    .slice(0, caben)
    .sort((a, b) => a.indice - b.indice);
  const enPorcion = new Set(elegidos.map((periodo) => periodo.indice));
  const porciones: Porcion[] = elegidos.map((periodo, orden) => ({
    clave: periodo.clave,
    etiqueta: periodo.etiqueta,
    creditos: periodo.creditos,
    valor: periodo.valor ?? 0,
    indice: periodo.indice,
    periodos: 1,
    color: paleta[orden % paleta.length],
  }));
  const resto = conDatos.filter((periodo) => !enPorcion.has(periodo.indice));
  if (resto.length > 0) {
    porciones.push({
      clave: "__otros",
      etiqueta: `Otros (${resto.length})`,
      creditos: resto.reduce((suma, periodo) => suma + periodo.creditos, 0),
      valor: resto.reduce((suma, periodo) => suma + (periodo.valor ?? 0), 0),
      indice: null,
      periodos: resto.length,
      color: colorOtros,
    });
  }
  return porciones;
}

/** Porción que representa al periodo `indice` (la de «Otros» si está agrupado). */
export function porcionDe(porciones: readonly Porcion[], indice: number | null): number | null {
  if (indice === null) return null;
  const propia = porciones.findIndex((porcion) => porcion.indice === indice);
  if (propia >= 0) return propia;
  const otros = porciones.findIndex((porcion) => porcion.indice === null);
  return otros >= 0 ? otros : null;
}
