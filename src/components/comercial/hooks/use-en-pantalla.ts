"use client";

import React from "react";

/**
 * Avisa cuando un bloque entra o sale de pantalla (con un margen, para pedir
 * los datos un poco antes de que se vea). Sin IntersectionObserver se da por
 * visible: es preferible cargar a no mostrar nada.
 */
export function useEnPantalla<T extends Element>(alCambiar: (visible: boolean) => void, margen = "300px") {
  const ref = React.useRef<T | null>(null);
  const oyente = React.useRef(alCambiar);
  React.useEffect(() => {
    oyente.current = alCambiar;
  });

  React.useEffect(() => {
    const elemento = ref.current;
    if (!elemento) return;
    if (typeof IntersectionObserver === "undefined") {
      oyente.current(true);
      return;
    }
    const observador = new IntersectionObserver(
      (entradas) => {
        const entrada = entradas[entradas.length - 1];
        if (entrada) oyente.current(entrada.isIntersecting);
      },
      { rootMargin: `${margen} 0px` },
    );
    observador.observe(elemento);
    return () => observador.disconnect();
  }, [margen]);

  return ref;
}

/** true en pantallas medianas en adelante. En el servidor, false. */
export function useEsEscritorio(consulta = "(min-width: 768px)"): boolean {
  const suscribir = React.useCallback(
    (avisar: () => void) => {
      if (typeof window === "undefined" || !window.matchMedia) return () => undefined;
      const lista = window.matchMedia(consulta);
      lista.addEventListener("change", avisar);
      return () => lista.removeEventListener("change", avisar);
    },
    [consulta],
  );
  return React.useSyncExternalStore(
    suscribir,
    () => (typeof window !== "undefined" && window.matchMedia ? window.matchMedia(consulta).matches : false),
    () => false,
  );
}
