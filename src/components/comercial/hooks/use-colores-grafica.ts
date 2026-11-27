"use client";

// Colores de las gráficas según la entidad (atributo `data-entidad` de <html>),
// el estilo visual elegido (`data-estilo`) y el tema (clase `dark`). Se observa <html> en vez de leer el store de
// entidad porque así sigue también al cambio de tema, que no pasa por él.
import { useMemo, useSyncExternalStore } from "react";
import { coloresGrafica, type ColoresGrafica } from "@/src/lib/comercial/presentacion/colores";
import { esCodigoEntidad } from "@/src/lib/autenticacion/entidad/entidad-activa";
import { estiloPorId, type IdEstilo } from "@/src/lib/tema/preferencias/preferencias";

function suscribir(avisar: () => void): () => void {
  const observador = new MutationObserver(avisar);
  observador.observe(document.documentElement, { attributes: true, attributeFilter: ["data-entidad", "data-estilo", "class"] });
  return () => observador.disconnect();
}

function instantanea(): string {
  const raiz = document.documentElement;
  return `${raiz.getAttribute("data-entidad") ?? ""}|${raiz.classList.contains("dark") ? 1 : 0}|${raiz.getAttribute("data-estilo") ?? ""}`;
}

const delServidor = () => "|0|";

export function useColoresGrafica(): ColoresGrafica {
  const clave = useSyncExternalStore(suscribir, instantanea, delServidor);
  return useMemo(() => {
    const [entidad, oscuro, estilo] = clave.split("|");
    const visual = estiloPorId((estilo || null) as IdEstilo | null);
    return coloresGrafica(esCodigoEntidad(entidad) ? entidad : null, oscuro === "1", visual?.id ?? null);
  }, [clave]);
}
