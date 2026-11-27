"use client";

// ¿La barra lateral está abierta (con nombres) o cerrada (sólo iconos)?
//
// Es una comodidad de cada navegador, así que se recuerda en localStorage. El
// atributo `data-barra-lateral` de <html> fija el ancho (`--ancho-barra` en
// globals.css) que usan la barra, la cabecera y el contenido; `public/tema-entidad.js`
// lo pone antes del primer dibujo para que una recarga no salte de ancho.
import { useSyncExternalStore } from "react";

export const CLAVE_BARRA_LATERAL = "one2notify.barra_lateral";
const ATRIBUTO = "data-barra-lateral";

const oyentes = new Set<() => void>();

export function leerBarraAbierta(): boolean {
  try {
    return window.localStorage.getItem(CLAVE_BARRA_LATERAL) === "abierta";
  } catch {
    // Sin almacenamiento se usa lo que haya en la página.
    return document.documentElement.getAttribute(ATRIBUTO) === "abierta";
  }
}

/** Refleja el estado en <html> para que el CSS ajuste los anchos. */
export function aplicarBarraLateral(abierta: boolean): void {
  document.documentElement.setAttribute(ATRIBUTO, abierta ? "abierta" : "cerrada");
}

export function quitarBarraLateral(): void {
  document.documentElement.removeAttribute(ATRIBUTO);
}

export function establecerBarraAbierta(abierta: boolean): void {
  try {
    window.localStorage.setItem(CLAVE_BARRA_LATERAL, abierta ? "abierta" : "cerrada");
  } catch {
    // Si no se puede recordar, al menos cambia en esta página.
  }
  aplicarBarraLateral(abierta);
  for (const oyente of oyentes) oyente();
}

function suscribir(oyente: () => void): () => void {
  oyentes.add(oyente);
  // Otra pestaña la abrió o cerró.
  const alAlmacenar = (evento: StorageEvent) => {
    if (evento.key === CLAVE_BARRA_LATERAL) {
      aplicarBarraLateral(leerBarraAbierta());
      oyente();
    }
  };
  window.addEventListener("storage", alAlmacenar);
  return () => {
    oyentes.delete(oyente);
    window.removeEventListener("storage", alAlmacenar);
  };
}

export function useBarraAbierta(): boolean {
  return useSyncExternalStore(suscribir, leerBarraAbierta, () => false);
}
