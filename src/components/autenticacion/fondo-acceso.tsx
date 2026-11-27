"use client";

// Fondo de la pantalla de acceso según las preferencias visuales.
//
// Aún no hay sesión, así que se usa el fondo de la última cuenta que entró en
// este navegador (`CLAVE_FONDO_ACCESO`, sin datos de la cuenta):
//  - video activo         → el mismo video del menú principal;
//  - tono neutro o estilo → ese color (claro u oscuro según el tema);
//  - nada guardado        → el de las preferencias por defecto (gris claro).
// Sin almacenamiento disponible (o sin JavaScript) queda el degradado del CSS.
//
// El color lo pinta CSS a partir de `data-fondo-acceso` y de las variables
// `--acceso-claro` / `--acceso-oscuro` en <html>. `public/tema-entidad.js` las
// pone antes del primer dibujo (sin parpadeo al recargar); este componente las
// mantiene al día si otra pestaña cambia las preferencias y las quita al salir.
import React from "react";
import { VideoDeFondo } from "@/src/components/tema/fondo-aplicacion";
import { CLAVE_FONDO_ACCESO, FONDO_ACCESO_POR_DEFECTO, normalizarFondoAcceso } from "@/src/lib/tema/preferencias/preferencias";

const ATRIBUTO = "data-fondo-acceso";
const VARIABLES = ["--acceso-claro", "--acceso-oscuro"] as const;
/** Servidor e hidratación: todavía no se ha leído el almacenamiento. */
const SIN_HIDRATAR = "__sin_hidratar__";

function suscribir(avisar: () => void): () => void {
  const alAlmacen = (evento: StorageEvent) => {
    if (evento.key === null || evento.key === CLAVE_FONDO_ACCESO) avisar();
  };
  window.addEventListener("storage", alAlmacen);
  return () => window.removeEventListener("storage", alAlmacen);
}

function instantanea(): string {
  try {
    return window.localStorage.getItem(CLAVE_FONDO_ACCESO) ?? "";
  } catch {
    return "";
  }
}

function quitarDeRaiz(raiz: HTMLElement) {
  raiz.removeAttribute(ATRIBUTO);
  for (const variable of VARIABLES) raiz.style.removeProperty(variable);
}

export function FondoAcceso({ className }: { className: string }) {
  const texto = React.useSyncExternalStore(suscribir, instantanea, () => SIN_HIDRATAR);
  const hidratado = texto !== SIN_HIDRATAR;
  const fondo = React.useMemo(() => {
    if (!hidratado) return null;
    if (!texto) return FONDO_ACCESO_POR_DEFECTO;
    try {
      return normalizarFondoAcceso(JSON.parse(texto)) ?? FONDO_ACCESO_POR_DEFECTO;
    } catch {
      return FONDO_ACCESO_POR_DEFECTO;
    }
  }, [hidratado, texto]);

  React.useEffect(() => {
    // Antes de leer el almacenamiento manda lo que dejó el script previo.
    if (!hidratado) return;
    const raiz = document.documentElement;
    if (!fondo) {
      quitarDeRaiz(raiz);
      return;
    }
    raiz.setAttribute(ATRIBUTO, fondo.tipo);
    if (fondo.tipo === "color") {
      raiz.style.setProperty("--acceso-claro", fondo.claro);
      raiz.style.setProperty("--acceso-oscuro", fondo.oscuro);
    } else {
      for (const variable of VARIABLES) raiz.style.removeProperty(variable);
    }
  }, [hidratado, fondo]);

  // Fuera del acceso (menú principal) el atributo no debe quedar.
  React.useEffect(() => () => quitarDeRaiz(document.documentElement), []);

  return (
    <div aria-hidden="true" className={className}>
      {fondo?.tipo === "video" && <VideoDeFondo />}
    </div>
  );
}
