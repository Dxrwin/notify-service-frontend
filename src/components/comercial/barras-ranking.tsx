"use client";

// Reparto ordenado (asesores, universidades). Barras finas en HTML: más
// ligeras que una gráfica SVG, legibles como lista por un lector de pantalla y
// animadas sólo con `transform`, que no recalcula el diseño.
// Una fila con `elegible` es un botón: al pulsarla se filtra la tabla.
import React from "react";
import { Chip } from "@heroui/react";
import { motion, useReducedMotion } from "framer-motion";

export interface FilaRanking {
  clave: string;
  nombre: string;
  cantidad: number;
  /** Fracción del total (0–1). */
  parte: number;
  detalle?: string;
  /** Etiqueta de asignación pendiente o ambigua. */
  aviso?: string;
  /** Se puede pulsar para filtrar la tabla. */
  elegible?: boolean;
  /** Es la que filtra la tabla ahora. */
  elegida?: boolean;
}

function Contenido({
  fila,
  maximo,
  indice,
  color,
  formatoCantidad,
}: {
  fila: FilaRanking;
  maximo: number;
  indice: number;
  color: string;
  formatoCantidad: (cantidad: number) => string;
}) {
  const reducir = useReducedMotion();
  const porcentaje = Math.round(fila.parte * 100);
  return (
    <>
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="flex min-w-0 items-center gap-2">
          <span className="truncate" title={fila.nombre}>
            {fila.nombre}
          </span>
          {fila.aviso && (
            <Chip size="sm" variant="flat" color="warning" className="h-5 shrink-0 text-[11px]">
              {fila.aviso}
            </Chip>
          )}
        </span>
        <span className="shrink-0 tabular-nums">
          <span className="font-semibold">{formatoCantidad(fila.cantidad)}</span>
          <span className="ml-1.5 text-xs text-default-500">{porcentaje}%</span>
        </span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-default-100" aria-hidden>
        <motion.div
          className="h-full origin-left rounded-full"
          style={{ background: color }}
          initial={reducir ? false : { scaleX: 0 }}
          animate={{ scaleX: fila.cantidad / maximo }}
          transition={{ duration: 0.5, delay: Math.min(indice, 8) * 0.04, ease: [0.22, 1, 0.36, 1] }}
        />
      </div>
      {fila.detalle && <span className="text-xs text-default-500">{fila.detalle}</span>}
    </>
  );
}

export function BarrasRanking({
  filas,
  color,
  etiqueta,
  formatoCantidad,
  alElegir,
}: {
  filas: readonly FilaRanking[];
  color: string;
  etiqueta: string;
  formatoCantidad: (cantidad: number) => string;
  alElegir?: (fila: FilaRanking) => void;
}) {
  const maximo = Math.max(1, ...filas.map((fila) => fila.cantidad));

  return (
    <ol className="flex flex-col gap-2" aria-label={etiqueta}>
      {filas.map((fila, indice) => {
        const contenido = (
          <Contenido fila={fila} maximo={maximo} indice={indice} color={color} formatoCantidad={formatoCantidad} />
        );
        return (
          <li key={fila.clave}>
            {fila.elegible && alElegir ? (
              <button
                type="button"
                onClick={() => alElegir(fila)}
                aria-pressed={Boolean(fila.elegida)}
                title={fila.elegida ? "Quitar el filtro de la tabla" : `Ver en la tabla sólo los créditos de ${fila.nombre}`}
                className={`-mx-2 flex w-[calc(100%+1rem)] flex-col gap-1.5 rounded-xl px-2 py-1.5 text-left outline-none transition-colors duration-200 hover:bg-default-100/70 focus-visible:ring-2 focus-visible:ring-focus ${
                  fila.elegida ? "bg-primary/10 ring-1 ring-primary/40" : ""
                }`}
              >
                {contenido}
              </button>
            ) : (
              <div className="flex flex-col gap-1.5 py-1.5">{contenido}</div>
            )}
          </li>
        );
      })}
    </ol>
  );
}
