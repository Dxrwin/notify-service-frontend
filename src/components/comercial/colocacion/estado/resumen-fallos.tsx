"use client";

// Resumen de los componentes que están fallando, bajo el estado de los datos:
// cuáles son, qué les pasa (con error, reintentando, datos incompletos, no se
// pudo mostrar) y «Reintentar todos». Cada nombre lleva al componente.
import React from "react";
import { Button } from "@heroui/react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { MarcaFallo, SUPERFICIE_TARJETA } from "../../compartidos/piezas";
import type { ComponenteColocacion, EstadoColocacion } from "../../hooks/use-colocacion";

/** Ancla de cada componente para llevar el foco desde el resumen. */
export const ANCLA_COMPONENTE: Record<ComponenteColocacion, string> = {
  preparacion: "estado-datos",
  catalogos: "filtros-colocacion",
  indicadores: "titulo-indicadores",
  evolucion: "titulo-evolucion",
  distribucion: "titulo-distribucion",
  desglose: "titulo-desglose",
};

export function ResumenFallos({ estado }: { estado: EstadoColocacion }) {
  const { fallos } = estado;
  const reducir = useReducedMotion();
  const graves = fallos.filter((f) => f.tipo !== "reintentando");

  const ir = (id: ComponenteColocacion) => {
    const destino = document.getElementById(ANCLA_COMPONENTE[id]);
    destino?.scrollIntoView({ behavior: reducir ? "auto" : "smooth", block: "center" });
  };

  return (
    <AnimatePresence initial={false}>
      {fallos.length > 0 && (
        <motion.section
          key="resumen-fallos"
          initial={reducir ? false : { opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reducir ? undefined : { opacity: 0, y: -6 }}
          transition={{ duration: 0.2 }}
          className={`${SUPERFICIE_TARJETA} flex flex-col gap-3 px-5 py-4 sm:px-6 ${graves.length ? "ring-2 ring-danger/30" : "ring-2 ring-warning/30"}`}
          role={graves.length ? "alert" : "status"}
          aria-label="Componentes con problemas"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="flex items-center gap-2 text-sm font-medium">
              <AlertTriangle className={`h-4 w-4 ${graves.length ? "text-danger" : "text-warning"}`} aria-hidden />
              {graves.length
                ? `${graves.length === 1 ? "Un componente no cargó bien" : `${graves.length} componentes no cargaron bien`}. El resto sigue disponible.`
                : "Reintentando la carga de algunos componentes…"}
            </p>
            {graves.length > 0 && (
              <Button
                size="sm"
                radius="full"
                variant="flat"
                color="danger"
                onPress={estado.reintentarFallidos}
                startContent={<RefreshCw className="h-4 w-4" aria-hidden />}
              >
                Reintentar todos
              </Button>
            )}
          </div>
          <ul className="flex flex-wrap gap-2">
            {fallos.map((fallo) => (
              <li key={`${fallo.id}-${fallo.tipo}`}>
                <button
                  type="button"
                  onClick={() => ir(fallo.id)}
                  className="flex items-center gap-2 rounded-full border border-default-200 bg-default-50 px-3 py-1 text-xs outline-none transition-colors hover:bg-default-100 focus-visible:ring-2 focus-visible:ring-focus dark:bg-default-100/40"
                >
                  <span className="font-medium">{fallo.titulo}</span>
                  <MarcaFallo fallo={fallo} />
                  {fallo.tipo !== "reintentando" && <span className="text-default-500">{fallo.mensaje}</span>}
                </button>
              </li>
            ))}
          </ul>
        </motion.section>
      )}
    </AnimatePresence>
  );
}
