// Grupos del reparto (asesores, universidades, cruce) a partir de
// /solicitudes/distribucion: ordenados, con su parte del total y, cuando el
// asesor está resuelto, la pareja con la que se puede filtrar la tabla.
// Sólo un asesor resuelto es filtrable: el servidor rechaza (422) una opción
// que no está en su catálogo.
import type { CriterioFecha, Distribucion, Resolucion, TotalesSolicitudes } from "../../../types/comercial";
import { ETIQUETA_RESOLUCION, conteoPrincipal, esPendiente, nombreReferencia } from "./metricas";
import type { ReferenciaComercial } from "../../../types/comercial";

export type VistaReparto = "asesores" | "universidades" | "cruce";

export interface AsesorFiltrable {
  codigo: string;
  configuracion_id: string;
  nombre: string;
}

export interface GrupoReparto {
  clave: string;
  nombre: string;
  cantidad: number;
  /** Fracción del total del rango (0–1). */
  parte: number;
  aviso: string | null;
  resolucion: Resolucion | null;
  totales: TotalesSolicitudes;
  /** Pareja para filtrar la tabla; null si el asesor no está resuelto. */
  asesor: AsesorFiltrable | null;
}

export function asesorFiltrable(referencia: ReferenciaComercial): AsesorFiltrable | null {
  if (referencia.resolucion !== "resuelto" || !referencia.codigo || !referencia.configuracion_id) return null;
  return {
    codigo: referencia.codigo,
    configuracion_id: referencia.configuracion_id,
    nombre: nombreReferencia(referencia, "Asesor"),
  };
}

export function gruposReparto(datos: Distribucion, vista: VistaReparto, criterio: CriterioFecha): GrupoReparto[] {
  const base =
    vista === "cruce"
      ? datos.asesores_universidades.map((cruce, i) => ({
          clave: `cruce-${i}`,
          nombre: `${nombreReferencia(cruce.asesor, "Asesor")} · ${nombreReferencia(cruce.universidad, "Universidad")}`,
          aviso: esPendiente(cruce.asesor) || esPendiente(cruce.universidad) ? "Asignación pendiente" : null,
          resolucion: null,
          totales: cruce as TotalesSolicitudes,
          asesor: asesorFiltrable(cruce.asesor),
        }))
      : (vista === "asesores" ? datos.asesores : datos.universidades).map((grupo, i) => ({
          clave: `${vista}-${i}`,
          nombre: nombreReferencia(grupo.referencia, vista === "asesores" ? "Asesor" : "Universidad"),
          aviso: esPendiente(grupo.referencia) ? ETIQUETA_RESOLUCION[grupo.referencia.resolucion] : null,
          resolucion: grupo.referencia.resolucion,
          totales: grupo as TotalesSolicitudes,
          asesor: vista === "asesores" ? asesorFiltrable(grupo.referencia) : null,
        }));

  const conCantidad = base.map((grupo) => ({ ...grupo, cantidad: conteoPrincipal(grupo.totales, criterio) }));
  const total = conCantidad.reduce((suma, grupo) => suma + grupo.cantidad, 0);
  return conCantidad
    .map((grupo) => ({ ...grupo, parte: total ? grupo.cantidad / total : 0 }))
    .sort((a, b) => b.cantidad - a.cantidad || a.nombre.localeCompare(b.nombre, "es"));
}

/** ¿Es este asesor el que filtra la tabla? */
export function mismoAsesor(a: AsesorFiltrable | null, b: { codigo: string; configuracion_id: string } | null): boolean {
  return Boolean(a && b && a.codigo === b.codigo && a.configuracion_id === b.configuracion_id);
}
