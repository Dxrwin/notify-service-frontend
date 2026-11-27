"use client";

// Fondo del menú principal y atributos de las preferencias en <html>.
//
//  - Video: sólo se monta en el cliente y sólo si el usuario lo tiene activo.
//    Desactivado no queda ningún <video> en la página, así que el navegador no
//    vuelve a pedir el archivo. Con la pestaña oculta se pausa.
//  - Sin video: el color de `--fondo-pagina` (tono neutro o el del estilo).
//  - Sin preferencias guardadas (o con API Key) valen las predeterminadas:
//    fondo neutro gris claro, sin video.
//  - Al salir del menú (cierre de sesión) se quitan los atributos. El acceso
//    sólo toma el fondo, desde `CLAVE_FONDO_ACCESO` (ver fondo-acceso.tsx).
import React from "react";
import { almacenesNavegador } from "@/src/lib/autenticacion/sesion/almacenamiento-sesion";
import {
  ATRIBUTOS_PREFERENCIAS,
  PREFERENCIAS_POR_DEFECTO,
  atributosPreferencias,
  guardarFondoAcceso,
} from "@/src/lib/tema/preferencias/preferencias";
import { usePreferenciasVisuales } from "@/src/lib/tema/preferencias/usar-preferencias";

const VIDEO = "/assets/video/playa-atardecer.mp4";

/** Video a pantalla completa con su velo. También lo usa la pantalla de acceso. */
export function VideoDeFondo() {
  const ref = React.useRef<HTMLVideoElement | null>(null);

  React.useEffect(() => {
    const alCambiarVisibilidad = () => {
      const video = ref.current;
      if (!video) return;
      if (document.visibilityState === "hidden") video.pause();
      else void video.play().catch(() => undefined);
    };
    document.addEventListener("visibilitychange", alCambiarVisibilidad);
    return () => document.removeEventListener("visibilitychange", alCambiarVisibilidad);
  }, []);

  return (
    <>
      <video
        ref={ref}
        className="pointer-events-none h-full w-full object-cover"
        autoPlay
        muted
        loop
        playsInline
        preload="auto"
        aria-hidden
      >
        <source src={VIDEO} type="video/mp4" />
      </video>
      {/* Velo con desenfoque, como antes. */}
      <div className="absolute inset-0 bg-white/0 backdrop-blur-[1px] dark:bg-black/50" />
    </>
  );
}

export function FondoAplicacion() {
  const { preferencias, hidratado } = usePreferenciasVisuales();

  React.useEffect(() => {
    if (!hidratado) return;
    const raiz = document.documentElement;
    // Sin preferencias de una cuenta (API Key heredada) valen las predeterminadas.
    const atributos = atributosPreferencias(preferencias ?? PREFERENCIAS_POR_DEFECTO);
    for (const nombre of ATRIBUTOS_PREFERENCIAS) {
      const valor = atributos[nombre];
      if (valor === null) raiz.removeAttribute(nombre);
      else raiz.setAttribute(nombre, valor);
    }
    // La próxima pantalla de acceso se verá con este fondo. Sin preferencias
    // (API Key heredada) no se toca: esa sesión no es de ninguna cuenta.
    const almacenes = almacenesNavegador();
    if (preferencias && almacenes) guardarFondoAcceso(almacenes.local, preferencias);
  }, [hidratado, preferencias]);

  React.useEffect(
    () => () => {
      for (const nombre of ATRIBUTOS_PREFERENCIAS) document.documentElement.removeAttribute(nombre);
    },
    [],
  );

  // Hasta hidratar no se decide (ni se pide el video). Sin preferencias de una
  // cuenta (API Key heredada) valen las predeterminadas: gris claro, sin video.
  const efectivas = preferencias ?? PREFERENCIAS_POR_DEFECTO;
  const conVideo = hidratado && efectivas.video && efectivas.estilo === null;

  return (
    <div
      className="fixed inset-0 -z-20 h-screen w-full overflow-hidden transition-colors duration-300"
      style={{ backgroundColor: conVideo ? undefined : "var(--fondo-pagina)" }}
      data-fondo-aplicacion={!hidratado ? "pendiente" : conVideo ? "video" : "color"}
      aria-hidden
    >
      {conVideo && <VideoDeFondo />}
    </div>
  );
}
