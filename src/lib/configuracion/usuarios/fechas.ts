// Formato único para las fechas administrativas.
//
// El backend puede entregar ISO sin zona («2026-11-19T15:00:00»). No se sabe
// con certeza en qué zona se almacenó, así que en ese caso se muestra la hora
// tal cual llegó, sin convertir: añadir una `Z` a ciegas la desplazaría cinco
// horas en Colombia. Si la fecha sí trae zona, se convierte a la local.
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

const PATRON_ISO =
  /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/;

function dosDigitos(valor: number): string {
  return String(valor).padStart(2, "0");
}

/** «19 nov 2026, 15:00». Devuelve null si el texto no es una fecha ISO. */
export function formatearFecha(valor: string | null | undefined): string | null {
  if (!valor) return null;
  const partes = PATRON_ISO.exec(valor.trim());
  if (!partes) return null;
  const [, anio, mes, dia, hora, minuto, , zona] = partes;

  if (zona) {
    const fecha = new Date(valor);
    if (Number.isNaN(fecha.getTime())) return null;
    return `${fecha.getDate()} ${MESES[fecha.getMonth()]} ${fecha.getFullYear()}, ${dosDigitos(fecha.getHours())}:${dosDigitos(fecha.getMinutes())}`;
  }

  const indiceMes = Number(mes) - 1;
  if (indiceMes < 0 || indiceMes > 11) return null;
  const fecha = `${Number(dia)} ${MESES[indiceMes]} ${anio}`;
  return hora && minuto ? `${fecha}, ${hora}:${minuto}` : fecha;
}

/** Último acceso: `null` es «Sin accesos», no «desconectado». */
export function formatearUltimoAcceso(valor: string | null): string {
  if (valor === null) return "Sin accesos";
  return formatearFecha(valor) ?? "Fecha no disponible";
}
