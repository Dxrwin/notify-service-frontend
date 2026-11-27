// Colores de las MARCAS de las gráficas por entidad y tema.
//
// No son los colores de marca tal cual: el amarillo de Horizonte (#F5C002) es
// perfecto en un botón, pero como trazo sobre blanco tiene contraste 1,65:1 y
// se sale de la banda de luminosidad legible. Se usa el paso más oscuro del
// mismo tono que pasa la validación. Cada par se validó con el validador de
// paletas (luminosidad, croma, separación para daltonismo y contraste):
//
//   one2credit  claro  #006FEE + #EB6834   oscuro  #338EF7 + #E2683C
//   horizonte   claro  #B88E00 + #7828C8   oscuro  #B88E00 + #9353D3
//
// En Horizonte claro el amarillo queda en contraste 2,96:1 (aviso, no fallo):
// por eso toda gráfica tiene su tabla equivalente y etiquetas visibles.
import type { CodigoEntidad } from "../../../types/autenticacion";
import { estiloPorId, type IdEstilo } from "../../tema/preferencias/preferencias";

export interface ColoresGrafica {
  /** Serie principal (cantidades). */
  primaria: string;
  /** Serie secundaria (valores en dinero). */
  secundaria: string;
  rejilla: string;
  eje: string;
  /** Texto de ejes y etiquetas: nunca el color de la serie. */
  texto: string;
  superficie: string;
  /** Marcas no seleccionadas cuando hay una selección. */
  atenuada: string;
  /**
   * Paleta categórica para partes distintas (porciones de la circular), en
   * orden fijo. Validada (claro sobre #ffffff, oscuro sobre #18181b): pasa
   * luminosidad, croma y daltonismo; en claro tres tonos quedan por debajo de
   * 3:1 con la superficie, por eso la circular siempre lleva leyenda con
   * valores y la tabla equivalente.
   */
  categorias: readonly string[];
  /** «Otros»: gris, nunca un color de la paleta. */
  otros: string;
}

const CATEGORIAS: Record<"claro" | "oscuro", readonly string[]> = {
  claro: ["#2a78d6", "#eb6834", "#1baf7a", "#eda100", "#e87ba4", "#008300"],
  oscuro: ["#3987e5", "#d95926", "#199e70", "#c98500", "#d55181", "#0ca30c"],
};

type Tema = "claro" | "oscuro";

const SERIES: Record<"one2credit" | "horizonte", Record<Tema, [string, string]>> = {
  one2credit: { claro: ["#006FEE", "#EB6834"], oscuro: ["#338EF7", "#E2683C"] },
  horizonte: { claro: ["#B88E00", "#7828C8"], oscuro: ["#B88E00", "#9353D3"] },
};

const NEUTROS: Record<Tema, Omit<ColoresGrafica, "primaria" | "secundaria">> = {
  claro: { rejilla: "#E9E9EB", eje: "#D4D4D8", texto: "#71717A", superficie: "#FFFFFF", atenuada: "#D4D4D8", categorias: CATEGORIAS.claro, otros: "#A1A1AA" },
  oscuro: { rejilla: "#2A2A2E", eje: "#3F3F46", texto: "#A1A1AA", superficie: "#18181B", atenuada: "#3F3F46", categorias: CATEGORIAS.oscuro, otros: "#71717A" },
};

/**
 * Con un estilo visual aplicado, las series son las suyas (validadas en
 * `tema/preferencias.ts`) y la rejilla y la superficie, las de su paleta.
 */
export function coloresGrafica(entidad: CodigoEntidad | null, oscuro: boolean, estilo: IdEstilo | null = null): ColoresGrafica {
  const tema: Tema = oscuro ? "oscuro" : "claro";
  const visual = estiloPorId(estilo);
  if (visual) {
    const modo = oscuro ? visual.oscuro : visual.claro;
    const [primaria, secundaria] = modo.graficas;
    return { ...NEUTROS[tema], primaria, secundaria, rejilla: modo.borde, superficie: modo.superficie };
  }
  // Coopreser aún no tiene paleta propia: usa la predeterminada, igual que la interfaz.
  const [primaria, secundaria] = SERIES[entidad === "horizonte" ? "horizonte" : "one2credit"][tema];
  return { primaria, secundaria, ...NEUTROS[tema] };
}
