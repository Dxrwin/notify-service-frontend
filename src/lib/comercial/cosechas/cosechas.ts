// Cosechas, metas y cumplimiento: reglas sin interfaz.
//
//  - Una cosecha es un periodo común a todas las entidades, con fechas civiles
//    inclusivas. Las fechas se usan tal como llegan: nunca se calculan a partir
//    del código ni se convierten a UTC.
//  - La meta es COP por entidad. `null` es «Meta sin configurar» (nunca $0);
//    una meta cero se muestra como COP 0, sin porcentaje.
//  - El avance (monto desembolsado y porcentaje) lo calcula el backend sobre
//    una consulta preparada de toda la entidad. Aquí sólo se presenta: el
//    porcentaje textual conserva su valor real (120 %) y sólo la barra se
//    limita a 100 %.
//  - La meta viaja como cadena decimal con punto y sin separadores de miles.
import type { Cosecha, CumplimientoCosecha, FiltrosConsulta } from "../../../types/comercial";
import { esFechaCivil, formatearRango } from "../calculos/calendario";
import { SIN_IMPORTE, aNumero, formatearDecimal, formatearMonto } from "../presentacion/formato";

export type EstadoCosecha = "futura" | "en_curso" | "cerrada";

export function estadoCosecha(cosecha: Pick<Cosecha, "fecha_desde" | "fecha_hasta">, hoy: string): EstadoCosecha {
  if (cosecha.fecha_desde > hoy) return "futura";
  if (cosecha.fecha_hasta >= hoy) return "en_curso";
  return "cerrada";
}

export const ETIQUETA_ESTADO_COSECHA: Record<EstadoCosecha, string> = {
  futura: "Aún no inicia",
  en_curso: "En curso",
  cerrada: "Cerrada",
};

/**
 * Cosecha que se muestra al abrir: la que está en curso; si no hay, la más
 * reciente que ya empezó; si todas son futuras, la primera del catálogo.
 */
export function cosechaInicial(cosechas: readonly Cosecha[], hoy: string): Cosecha | null {
  if (cosechas.length === 0) return null;
  const enCurso = cosechas.find((c) => estadoCosecha(c, hoy) === "en_curso");
  if (enCurso) return enCurso;
  const iniciadas = cosechas.filter((c) => c.fecha_desde <= hoy);
  if (iniciadas.length > 0) {
    return iniciadas.reduce((elegida, c) => (c.fecha_desde > elegida.fecha_desde ? c : elegida));
  }
  return cosechas[0];
}

/** «2027-1 · 1 oct 2026 – 31 mar 2027». Las fechas son las programadas. */
export function etiquetaCosecha(cosecha: Pick<Cosecha, "codigo" | "fecha_desde" | "fecha_hasta">): string {
  return `${cosecha.codigo} · ${formatearRango(cosecha.fecha_desde, cosecha.fecha_hasta)}`;
}

/**
 * Preparación del avance: las fechas de la cosecha, criterio desembolso y
 * agrupación mensual, SIN estados, asesor ni universidad: mide toda la entidad.
 * Un fin futuro lo recorta el backend a hoy.
 */
export function filtrosCumplimiento(cosecha: Pick<Cosecha, "fecha_desde" | "fecha_hasta">): FiltrosConsulta {
  return {
    fecha_desde: cosecha.fecha_desde,
    fecha_hasta: cosecha.fecha_hasta,
    agrupacion: "mes",
    criterio_fecha: "desembolso",
  };
}

/** Un instante UTC sin sufijo de zona se interpreta como UTC (contrato). */
export function instanteUtc(valor: string | null): string | null {
  if (!valor) return null;
  return /(?:Z|[+-]\d{2}:?\d{2})$/i.test(valor.trim()) ? valor.trim() : `${valor.trim()}Z`;
}

// ── Meta ────────────────────────────────────────────────────────────────────

/** El backend admite hasta 20 dígitos con 2 decimales: 18 enteros. */
const MAXIMO_ENTEROS = 18;

export type LecturaMonto = { ok: true; monto: string } | { ok: false; error: string };

/**
 * Lee lo que escribió la persona («5.000.000», «5000000,50», «5000000.5»,
 * «$ 5.000.000») y devuelve la cadena que viaja («5000000.00»).
 *
 * En es-CO el punto separa miles y la coma los decimales. Sin coma, un punto
 * seguido de grupos de tres dígitos es separador de miles («5.000» = cinco
 * mil); un único punto con uno o dos dígitos detrás es el decimal.
 */
export function leerMontoMeta(texto: string): LecturaMonto {
  const limpio = texto.replace(/\s+/g, "").replace(/^(?:COP|\$)+/i, "").replace(/COP$/i, "");
  if (limpio === "") return { ok: false, error: "Escribe el monto de la meta." };
  if (limpio.startsWith("-")) return { ok: false, error: "La meta no puede ser negativa." };

  let entero: string;
  let decimales = "";
  if (limpio.includes(",")) {
    const partes = limpio.split(",");
    if (partes.length !== 2) return { ok: false, error: "Usa una sola coma para los decimales." };
    const [miles, resto] = partes;
    if (!/^\d{1,3}(?:\.\d{3})*$/.test(miles) && !/^\d+$/.test(miles)) {
      return { ok: false, error: "Escribe sólo números, con puntos para los miles." };
    }
    entero = miles.replace(/\./g, "");
    decimales = resto;
  } else if (/^\d{1,3}(?:\.\d{3})+$/.test(limpio)) {
    entero = limpio.replace(/\./g, "");
  } else if (/^\d+(?:\.\d+)?$/.test(limpio)) {
    [entero, decimales = ""] = limpio.split(".");
  } else {
    return { ok: false, error: "Escribe sólo números." };
  }

  if (!/^\d*$/.test(decimales)) return { ok: false, error: "Escribe sólo números." };
  if (decimales.length > 2) return { ok: false, error: "La meta admite como máximo dos decimales." };
  const sinCeros = entero.replace(/^0+(?=\d)/, "");
  if (sinCeros.length > MAXIMO_ENTEROS) return { ok: false, error: "El monto es demasiado grande." };
  return { ok: true, monto: `${sinCeros || "0"}.${decimales.padEnd(2, "0")}` };
}

export interface PresentacionMeta {
  configurada: boolean;
  /** «COP 5.000.000», «COP 0» o «Meta sin configurar». */
  texto: string;
  cero: boolean;
}

export function presentarMeta(monto: string | null): PresentacionMeta {
  if (monto === null) return { configurada: false, texto: "Meta sin configurar", cero: false };
  const numero = aNumero(monto);
  return { configurada: true, texto: formatearMonto(monto, "COP"), cero: numero === 0 };
}

export interface PresentacionAvance {
  /** «COP 6.000.000» o «Sin importe disponible». */
  desembolsado: string;
  sinImporte: boolean;
  /** «120 %», con el valor real; null si no hay porcentaje. */
  porcentaje: string | null;
  /** Ancho de la barra (0–100): sólo la barra se limita. */
  barra: number | null;
}

export function presentarAvance(
  cumplimiento: Pick<CumplimientoCosecha, "monto" | "monto_desembolsado_cop" | "porcentaje_cumplimiento">,
): PresentacionAvance {
  const sinImporte = cumplimiento.monto_desembolsado_cop === null;
  const desembolsado = sinImporte ? SIN_IMPORTE : formatearMonto(cumplimiento.monto_desembolsado_cop, "COP");
  // Una meta cero se presenta sin porcentaje aunque llegara uno.
  const metaCero = aNumero(cumplimiento.monto) === 0;
  const valor = metaCero ? null : aNumero(cumplimiento.porcentaje_cumplimiento);
  if (valor === null) return { desembolsado, sinImporte, porcentaje: null, barra: null };
  return {
    desembolsado,
    sinImporte,
    porcentaje: `${formatearDecimal(valor)} %`,
    barra: Math.min(100, Math.max(0, valor)),
  };
}

// ── Formulario de cosecha ───────────────────────────────────────────────────

export interface FormularioCosecha {
  codigo: string;
  fecha_desde: string;
  fecha_hasta: string;
}

export type CampoCosecha = keyof FormularioCosecha;

/** Lo que el backend rechazaría con 422 no sale. */
export function validarCosecha(datos: FormularioCosecha): Partial<Record<CampoCosecha, string>> {
  const errores: Partial<Record<CampoCosecha, string>> = {};
  const codigo = datos.codigo.trim();
  if (codigo === "") errores.codigo = "Escribe el código de la cosecha.";
  else if (codigo.length > 30) errores.codigo = "Usa como máximo 30 caracteres.";
  else if (!/^[A-Za-z0-9_-]+$/.test(codigo)) errores.codigo = "Usa letras, números, guion o guion bajo, sin espacios.";
  if (!esFechaCivil(datos.fecha_desde)) errores.fecha_desde = "Elige la fecha inicial.";
  if (!esFechaCivil(datos.fecha_hasta)) errores.fecha_hasta = "Elige la fecha final.";
  if (!errores.fecha_desde && !errores.fecha_hasta && datos.fecha_hasta < datos.fecha_desde) {
    errores.fecha_hasta = "La fecha final debe ser igual o posterior a la inicial.";
  }
  return errores;
}

/** Texto obligatorio antes de guardar cambios de una cosecha existente. */
export const AVISO_EDITAR_COSECHA = "Cambiar estas fechas afectará las próximas consultas de todas las entidades";

/** Clave de caché del avance: usuario, entidad, cosecha, sus fechas y el día de corte. */
export function claveAvance(
  usuario: string,
  entidad: string,
  cosecha: Pick<Cosecha, "id" | "fecha_desde" | "fecha_hasta">,
  hoy: string,
): string {
  return [usuario, entidad, cosecha.id, cosecha.fecha_desde, cosecha.fecha_hasta, hoy].join("␟");
}
