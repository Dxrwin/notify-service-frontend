// Identidad visual por entidad.
//
// Cada entidad tiene su nombre y su paleta. El nombre se usa en el título del
// dashboard; la paleta se aplica poniendo `data-entidad` en <html>, y las
// variables de HeroUI se redefinen para ese atributo en `globals.css`.
//
// Aquí no se decide sobre qué entidad se opera: eso lo dice
// `entidad-activa.ts`, que lee lo que el backend autorizó. Este módulo sólo
// traduce ese código a cómo se ve la aplicación.
import type { CodigoEntidad } from "../../../types/autenticacion";

/** Atributo que lleva <html> y del que cuelga la paleta en `globals.css`. */
export const ATRIBUTO_ENTIDAD = "data-entidad";

/** Sin entidad resuelta (arranque, hidratación) se ve la marca de siempre. */
export const ENTIDAD_POR_DEFECTO: CodigoEntidad = "one2credit";

/**
 * Nombres de marca. Son fijos porque los códigos lo son: el catálogo público
 * del backend sirve para el selector, pero el título no debe esperar a una
 * petición de red ni quedarse en blanco si falla.
 */
export const NOMBRES_ENTIDAD: Record<CodigoEntidad, string> = {
  one2credit: "One2Credit",
  horizonte: "Horizonte",
  coopreser: "Coopreser",
};

export function nombreVisibleEntidad(codigo: CodigoEntidad | null): string {
  return NOMBRES_ENTIDAD[codigo ?? ENTIDAD_POR_DEFECTO];
}

/** Título del dashboard: «Dashboard Horizonte», «Dashboard One2Credit»… */
export function tituloDashboard(codigo: CodigoEntidad | null): string {
  return `Dashboard ${nombreVisibleEntidad(codigo)}`;
}

/**
 * Marca el documento con la entidad en uso. Es lo único que hace falta para
 * que cambie la paleta: el CSS hace el resto.
 */
export function aplicarTemaEntidad(
  codigo: CodigoEntidad | null,
  raiz: HTMLElement | null = typeof document === "undefined" ? null : document.documentElement,
): void {
  if (!raiz) return;
  raiz.setAttribute(ATRIBUTO_ENTIDAD, codigo ?? ENTIDAD_POR_DEFECTO);
}
