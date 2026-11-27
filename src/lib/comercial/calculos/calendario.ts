// Calendario comercial: fechas civiles `YYYY-MM-DD` en America/Bogota.
//
// Todo el cálculo se hace en UTC sobre fechas civiles, nunca con la hora local
// del navegador: así medianoche UTC no se convierte en «el día anterior» en
// Bogotá. Las reglas replican utils/calendario_comercial.py del backend:
// semanas ISO de lunes a domingo, trimestres desde enero/abril/julio/octubre y
// semestres desde enero/julio.
import type { Agrupacion } from "../../../types/comercial";

export const ZONA_BOGOTA = "America/Bogota";

/** Orden de las unidades, de la más fina a la más gruesa. */
export const UNIDADES: readonly Agrupacion[] = ["dia", "semana", "mes", "trimestre", "semestre", "anio"];

export const NOMBRES_UNIDAD: Record<Agrupacion, { singular: string; porUnidad: string }> = {
  dia: { singular: "Día", porUnidad: "Por día" },
  semana: { singular: "Semana", porUnidad: "Por semana" },
  mes: { singular: "Mes", porUnidad: "Por mes" },
  trimestre: { singular: "Trimestre", porUnidad: "Por trimestre" },
  semestre: { singular: "Semestre", porUnidad: "Por semestre" },
  anio: { singular: "Año", porUnidad: "Por año" },
};

/** Límite de intervalos que acepta el backend en una serie. */
export const MAXIMO_INTERVALOS = 1000;

const MS_DIA = 86_400_000;
const PATRON_CIVIL = /^(\d{4})-(\d{2})-(\d{2})$/;

export interface FechaCivil {
  anio: number;
  mes: number; // 1–12
  dia: number;
}

function dos(valor: number): string {
  return String(valor).padStart(2, "0");
}

export function esFechaCivil(valor: string): boolean {
  const partes = PATRON_CIVIL.exec(valor);
  if (!partes) return false;
  const [anio, mes, dia] = [Number(partes[1]), Number(partes[2]), Number(partes[3])];
  const fecha = new Date(Date.UTC(anio, mes - 1, dia));
  return fecha.getUTCFullYear() === anio && fecha.getUTCMonth() === mes - 1 && fecha.getUTCDate() === dia;
}

export function leerCivil(valor: string): FechaCivil {
  const partes = PATRON_CIVIL.exec(valor);
  if (!partes) throw new RangeError(`Fecha civil no válida: ${valor}`);
  return { anio: Number(partes[1]), mes: Number(partes[2]), dia: Number(partes[3]) };
}

export function civil(anio: number, mes: number, dia: number): string {
  const fecha = new Date(Date.UTC(anio, mes - 1, dia));
  return `${fecha.getUTCFullYear()}-${dos(fecha.getUTCMonth() + 1)}-${dos(fecha.getUTCDate())}`;
}

function aMs(valor: string): number {
  const { anio, mes, dia } = leerCivil(valor);
  return Date.UTC(anio, mes - 1, dia);
}

function desdeMs(ms: number): string {
  const fecha = new Date(ms);
  return civil(fecha.getUTCFullYear(), fecha.getUTCMonth() + 1, fecha.getUTCDate());
}

export function sumarDias(valor: string, dias: number): string {
  return desdeMs(aMs(valor) + dias * MS_DIA);
}

export function diasEntre(desde: string, hasta: string): number {
  return Math.round((aMs(hasta) - aMs(desde)) / MS_DIA);
}

/** Hoy en Bogotá, como fecha civil. */
export function hoyBogota(ahora: Date = new Date()): string {
  // en-CA formatea como YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: ZONA_BOGOTA,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(ahora);
}

// ── Semanas ISO ─────────────────────────────────────────────────────────────

/** 1 = lunes … 7 = domingo. */
function diaSemanaIso(valor: string): number {
  const dia = new Date(aMs(valor)).getUTCDay();
  return dia === 0 ? 7 : dia;
}

export function semanaIsoDe(valor: string): { anio: number; semana: number } {
  // El jueves de esa semana decide a qué año ISO pertenece.
  const jueves = sumarDias(valor, 4 - diaSemanaIso(valor));
  const anio = leerCivil(jueves).anio;
  const semana = Math.floor(diasEntre(civil(anio, 1, 1), jueves) / 7) + 1;
  return { anio, semana };
}

export function semanasEnAnio(anio: number): number {
  return semanaIsoDe(civil(anio, 12, 28)).semana;
}

/** Lunes de la semana ISO indicada. */
export function lunesDeSemanaIso(anio: number, semana: number): string {
  const cuatroEnero = civil(anio, 1, 4);
  const lunesSemana1 = sumarDias(cuatroEnero, 1 - diaSemanaIso(cuatroEnero));
  return sumarDias(lunesSemana1, (semana - 1) * 7);
}

// ── Periodos ────────────────────────────────────────────────────────────────

export function inicioPeriodo(valor: string, unidad: Agrupacion): string {
  const { anio, mes } = leerCivil(valor);
  switch (unidad) {
    case "dia":
      return valor;
    case "semana":
      return sumarDias(valor, 1 - diaSemanaIso(valor));
    case "mes":
      return civil(anio, mes, 1);
    case "trimestre":
      return civil(anio, Math.floor((mes - 1) / 3) * 3 + 1, 1);
    case "semestre":
      return civil(anio, mes <= 6 ? 1 : 7, 1);
    case "anio":
      return civil(anio, 1, 1);
  }
}

export function finPeriodo(valor: string, unidad: Agrupacion): string {
  const inicio = inicioPeriodo(valor, unidad);
  const { anio, mes } = leerCivil(inicio);
  switch (unidad) {
    case "dia":
      return inicio;
    case "semana":
      return sumarDias(inicio, 6);
    case "mes":
      return sumarDias(civil(anio, mes + 1, 1), -1);
    case "trimestre":
      return sumarDias(civil(anio, mes + 3, 1), -1);
    case "semestre":
      return sumarDias(civil(anio, mes + 6, 1), -1);
    case "anio":
      return civil(anio, 12, 31);
  }
}

/** Fechas efectivas de un periodo de calendario: un periodo abierto termina hoy. */
export function rangoDePeriodo(
  referencia: string,
  periodo: Agrupacion,
  hoy: string,
): { desde: string; hasta: string } {
  const desde = inicioPeriodo(referencia, periodo);
  const fin = finPeriodo(referencia, periodo);
  return { desde, hasta: fin < hoy ? fin : hoy };
}

/** Cuántos puntos tendrá la serie (para no pedir más de 1.000). */
export function contarIntervalos(desde: string, hasta: string, agrupacion: Agrupacion): number {
  if (hasta < desde) return 0;
  let cuenta = 0;
  let cursor = inicioPeriodo(desde, agrupacion);
  while (cursor <= hasta) {
    cuenta += 1;
    if (cuenta > MAXIMO_INTERVALOS) return cuenta;
    cursor = sumarDias(finPeriodo(cursor, agrupacion), 1);
  }
  return cuenta;
}

/** En calendario, la agrupación no puede ser más gruesa que el periodo. */
export function agrupacionesPermitidas(periodo: Agrupacion): Agrupacion[] {
  return UNIDADES.slice(0, UNIDADES.indexOf(periodo) + 1);
}

/** Agrupación razonable al cambiar de periodo. */
export function agrupacionSugerida(periodo: Agrupacion): Agrupacion {
  const sugerida: Record<Agrupacion, Agrupacion> = {
    dia: "dia",
    semana: "dia",
    mes: "dia",
    trimestre: "mes",
    semestre: "mes",
    anio: "mes",
  };
  return sugerida[periodo];
}

// ── Etiquetas ───────────────────────────────────────────────────────────────

const FORMATO_MES = new Intl.DateTimeFormat("es-CO", { month: "long", timeZone: "UTC" });
const FORMATO_MES_CORTO = new Intl.DateTimeFormat("es-CO", { month: "short", timeZone: "UTC" });

function capitalizar(texto: string): string {
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

export function nombreMes(mes: number): string {
  return capitalizar(FORMATO_MES.format(new Date(Date.UTC(2026, mes - 1, 1))));
}

/** «oct», sin el punto que añade es-CO. */
export function nombreMesCorto(mes: number): string {
  return FORMATO_MES_CORTO.format(new Date(Date.UTC(2026, mes - 1, 1))).replace(".", "");
}

const ORDINALES = ["Primer", "Segundo", "Tercer", "Cuarto"];

/** «24 nov 2026». */
export function formatearCivil(valor: string, { conAnio = true }: { conAnio?: boolean } = {}): string {
  const { anio, mes, dia } = leerCivil(valor);
  return `${dia} ${nombreMesCorto(mes)}${conAnio ? ` ${anio}` : ""}`;
}

/** «1 ene – 24 nov 2026», «1 – 31 oct 2026», o con ambos años si difieren. */
export function formatearRango(desde: string, hasta: string): string {
  if (desde === hasta) return formatearCivil(desde);
  const a = leerCivil(desde);
  const b = leerCivil(hasta);
  // Mismo mes: «1 – 31 oct 2026».
  if (a.anio === b.anio && a.mes === b.mes) return `${a.dia} – ${formatearCivil(hasta)}`;
  const mismoAnio = a.anio === b.anio;
  return `${formatearCivil(desde, { conAnio: !mismoAnio })} – ${formatearCivil(hasta)}`;
}

export interface IntervaloEtiquetable {
  inicio: string;
  fin: string;
  semana_iso?: string | null;
}

/**
 * Etiqueta del eje y de la tabla: «Octubre 2026», «Semana 48 de 2026»,
 * «Cuarto trimestre de 2026»… `corta` da la versión para ejes estrechos.
 */
export function etiquetaIntervalo(
  intervalo: IntervaloEtiquetable,
  agrupacion: Agrupacion,
  { corta = false }: { corta?: boolean } = {},
): string {
  const { anio, mes } = leerCivil(intervalo.inicio);
  switch (agrupacion) {
    case "dia":
      return corta ? formatearCivil(intervalo.inicio, { conAnio: false }) : formatearCivil(intervalo.inicio);
    case "semana": {
      const iso = /^(\d{4})-W(\d{2})$/.exec(intervalo.semana_iso ?? "");
      const { anio: anioIso, semana } = iso
        ? { anio: Number(iso[1]), semana: Number(iso[2]) }
        : semanaIsoDe(intervalo.inicio);
      return corta ? `S${semana} ${anioIso}` : `Semana ${semana} de ${anioIso}`;
    }
    case "mes":
      return corta ? `${nombreMesCorto(mes)} ${anio}` : `${nombreMes(mes)} ${anio}`;
    case "trimestre": {
      const numero = Math.floor((mes - 1) / 3) + 1;
      return corta ? `T${numero} ${anio}` : `${ORDINALES[numero - 1]} trimestre de ${anio}`;
    }
    case "semestre": {
      const numero = mes <= 6 ? 1 : 2;
      return corta ? `S${numero} ${anio}` : `${ORDINALES[numero - 1]} semestre de ${anio}`;
    }
    case "anio":
      return String(anio);
  }
}

/** ¿El intervalo quedó recortado por el rango (primer o último)? */
export function esIntervaloParcial(intervalo: IntervaloEtiquetable, agrupacion: Agrupacion): boolean {
  return (
    intervalo.inicio !== inicioPeriodo(intervalo.inicio, agrupacion) ||
    intervalo.fin !== finPeriodo(intervalo.inicio, agrupacion)
  );
}

const FORMATO_INSTANTE = new Intl.DateTimeFormat("es-CO", {
  timeZone: ZONA_BOGOTA,
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

/**
 * Instante con zona («2026-10-31T17:00:00Z») mostrado en hora de Bogotá:
 * «31 oct 2026, 12:00». `null` si no es una fecha.
 */
export function formatearInstante(valor: string | null): string | null {
  if (!valor) return null;
  const fecha = new Date(valor);
  if (Number.isNaN(fecha.getTime())) return null;
  const partes = Object.fromEntries(FORMATO_INSTANTE.formatToParts(fecha).map((p) => [p.type, p.value]));
  return `${partes.day} ${String(partes.month).replace(".", "")} ${partes.year}, ${partes.hour}:${partes.minute}`;
}
