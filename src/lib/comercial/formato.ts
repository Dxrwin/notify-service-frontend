// Formato de cifras del módulo Comercial (es-CO).
//
// Los importes llegan como cadenas decimales («2500000.00»). Para mostrarlos se
// convierten a número: un double representa exactamente hasta ~9·10¹⁵, de
// sobra para montos en pesos con centavos. Las sumas nunca se calculan aquí:
// vienen hechas del backend por moneda, que nunca mezcla divisas.

export const MONEDA_DESCONOCIDA = "DESCONOCIDA";
export const SIN_IMPORTE = "Sin importe disponible";

const ENTERO = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 0 });
const DECIMAL = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 2 });
const COMPACTO = new Intl.NumberFormat("es-CO", { notation: "compact", maximumFractionDigits: 1 });

const formatosMoneda = new Map<string, Intl.NumberFormat | null>();

function formatoMoneda(moneda: string, compacto: boolean): Intl.NumberFormat | null {
  const clave = `${moneda}|${compacto}`;
  if (!formatosMoneda.has(clave)) {
    try {
      formatosMoneda.set(
        clave,
        new Intl.NumberFormat("es-CO", {
          style: "currency",
          currency: moneda,
          currencyDisplay: "code",
          ...(compacto
            ? { notation: "compact", maximumFractionDigits: 1 }
            : { minimumFractionDigits: 0, maximumFractionDigits: 2 }),
        }),
      );
    } catch {
      // Código que Intl no reconoce (p. ej. DESCONOCIDA): se formatea sin divisa.
      formatosMoneda.set(clave, null);
    }
  }
  return formatosMoneda.get(clave) ?? null;
}

export function aNumero(valor: string | null | undefined): number | null {
  if (valor === null || valor === undefined || valor.trim() === "") return null;
  const numero = Number(valor);
  return Number.isFinite(numero) ? numero : null;
}

export function formatearEntero(valor: number): string {
  return ENTERO.format(valor);
}

export function formatearDecimal(valor: number): string {
  return DECIMAL.format(valor);
}

export function formatearCompacto(valor: number): string {
  return COMPACTO.format(valor);
}

export function nombreMoneda(moneda: string): string {
  return moneda === MONEDA_DESCONOCIDA ? "Moneda sin informar" : moneda;
}

/** «COP 2.500.000». Un importe `null` es «Sin importe disponible», nunca 0. */
export function formatearMonto(valor: string | null, moneda: string): string {
  const numero = aNumero(valor);
  if (numero === null) return SIN_IMPORTE;
  const formato = formatoMoneda(moneda, false);
  if (formato) return formato.format(numero).replace(/\s+/g, " ");
  return `${DECIMAL.format(numero)}${moneda === MONEDA_DESCONOCIDA ? "" : ` ${moneda}`}`;
}

/** Para ejes: «COP 2,5 M». */
export function formatearMontoCompacto(valor: number, moneda: string): string {
  const formato = formatoMoneda(moneda, true);
  if (formato) return formato.format(valor).replace(/\s+/g, " ");
  return COMPACTO.format(valor);
}

/** «1 crédito», «20 créditos». */
export function pluralCreditos(cantidad: number, singular = "crédito", plural = "créditos"): string {
  return `${formatearEntero(cantidad)} ${cantidad === 1 ? singular : plural}`;
}
