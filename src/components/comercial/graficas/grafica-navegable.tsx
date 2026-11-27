"use client";

// Teclado para una gráfica: el foco y el puntero muestran los mismos valores.
//   ← →        punto anterior / siguiente
//   Inicio Fin primer / último punto
//   Enter Esp. elegir el punto (si la gráfica lo permite)
//   Esc        quitar el foco del punto
// El valor del punto enfocado se anuncia en una región viva.
import React from "react";
import dynamic from "next/dynamic";
import { EsqueletoGrafica } from "../compartidos/piezas";

export const GraficaColumnas = dynamic(() => import("./graficas").then((m) => m.GraficaColumnas), {
  ssr: false,
  loading: () => <EsqueletoGrafica alto={200} />,
});

export const GraficaArea = dynamic(() => import("./graficas").then((m) => m.GraficaArea), {
  ssr: false,
  loading: () => <EsqueletoGrafica alto={180} />,
});

export const GraficaBarrasHorizontales = dynamic(() => import("./graficas").then((m) => m.GraficaBarrasHorizontales), {
  ssr: false,
  loading: () => <EsqueletoGrafica alto={220} />,
});

export const GraficaCircular = dynamic(() => import("./graficas").then((m) => m.GraficaCircular), {
  ssr: false,
  loading: () => <EsqueletoGrafica alto={200} />,
});

interface Props {
  cantidad: number;
  foco: number | null;
  alEnfocar: (indice: number | null) => void;
  alElegir?: (indice: number) => void;
  etiqueta: string;
  /** Texto que se anuncia para el punto enfocado. */
  describir: (indice: number) => string;
  className?: string;
  children: React.ReactNode;
}

export function GraficaNavegable({ cantidad, foco, alEnfocar, alElegir, etiqueta, describir, className = "", children }: Props) {
  const [teclado, setTeclado] = React.useState(false);

  const mover = (indice: number) => {
    if (cantidad === 0) return;
    alEnfocar(Math.max(0, Math.min(cantidad - 1, indice)));
  };

  const alTeclear = (evento: React.KeyboardEvent<HTMLDivElement>) => {
    const actual = foco ?? -1;
    switch (evento.key) {
      case "ArrowRight":
      case "ArrowDown":
        mover(actual + 1);
        break;
      case "ArrowLeft":
      case "ArrowUp":
        mover(actual < 0 ? cantidad - 1 : actual - 1);
        break;
      case "Home":
        mover(0);
        break;
      case "End":
        mover(cantidad - 1);
        break;
      case "Enter":
      case " ":
        if (foco !== null && alElegir) alElegir(foco);
        else if (foco === null) mover(0);
        break;
      case "Escape":
        alEnfocar(null);
        break;
      default:
        return;
    }
    evento.preventDefault();
    setTeclado(true);
  };

  return (
    <div
      role="group"
      aria-roledescription="gráfica"
      aria-label={`${etiqueta}. Usa las flechas para recorrer los valores${alElegir ? " y Enter para ver sus créditos" : ""}.`}
      tabIndex={0}
      onKeyDown={alTeclear}
      onBlur={() => {
        if (teclado) alEnfocar(null);
        setTeclado(false);
      }}
      className={`rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-background ${className}`}
    >
      {children}
      <p className="sr-only" aria-live="polite">
        {teclado && foco !== null ? describir(foco) : ""}
      </p>
    </div>
  );
}
