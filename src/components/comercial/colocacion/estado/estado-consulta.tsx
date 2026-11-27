"use client";

// Estado de la consulta preparada, entre los filtros y los indicadores:
//  - mientras se prepara: progreso real («8 páginas · 800 registros
//    examinados · 16 s») con un indicador indeterminado, sin porcentaje;
//  - en espera, en pausa o esperando capacidad: lo dice;
//  - con error: el mensaje y «Reintentar»;
//  - lista: de cuándo son los datos, hasta cuándo se guardan y «Actualizar datos».
import React from "react";
import { Button, Progress } from "@heroui/react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { AlertTriangle, Clock3, Database, PauseCircle, RefreshCw } from "lucide-react";
import { etiquetaDatos, textoProgreso } from "@/src/lib/comercial/api/preparacion";
import { SUPERFICIE_TARJETA } from "../../compartidos/piezas";
import type { EstadoColocacion } from "../../hooks/use-colocacion";

function tituloPreparando(estado: EstadoColocacion): string {
  const { progreso, actualizando } = estado.preparacion;
  if (!progreso) return actualizando ? "Solicitando la actualización" : "Solicitando la consulta";
  if (progreso.estado === "pendiente") return "Consulta en espera";
  return actualizando ? "Actualizando los datos" : "Preparando los datos";
}

function Preparando({ estado }: { estado: EstadoColocacion }) {
  const { progreso, pausa, reintentoEn, decision, actualizando } = estado.preparacion;
  const reducir = useReducedMotion();
  const titulo = tituloPreparando(estado);

  let detalle: string | null = progreso && progreso.estado !== "pendiente" ? textoProgreso(progreso) : null;
  if (progreso?.estado === "pendiente") detalle = "Empezará en cuanto el servidor termine otras consultas.";
  if (pausa === "oculta") detalle = "En pausa mientras la pestaña está oculta; se reanuda al volver.";
  if (pausa === "sin_conexion") detalle = "Sin conexión: se reanuda en cuanto vuelva.";
  if (reintentoEn && decision) detalle = decision.mensaje;

  return (
    <div className="flex flex-col gap-3" role="status" aria-live="polite" aria-atomic="true">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-2 font-medium">
          {pausa ? (
            <PauseCircle className="h-4 w-4 text-default-500" aria-hidden />
          ) : (
            <Database className="h-4 w-4 text-primary" aria-hidden />
          )}
          {titulo}
        </span>
        {detalle && <span className="text-sm tabular-nums text-default-600">{detalle}</span>}
      </div>
      <Progress
        size="sm"
        radius="full"
        color="primary"
        isIndeterminate={!pausa && !reducir}
        value={pausa || reducir ? 100 : undefined}
        aria-label={titulo}
        classNames={{ indicator: pausa || reducir ? "opacity-40" : "" }}
      />
      <p className="text-xs text-default-500">
        Los registros examinados no son créditos incluidos: el total se conoce al terminar.
        {actualizando && " Mientras tanto se muestran los datos anteriores."}
      </p>
    </div>
  );
}

function ErrorPreparacion({ estado }: { estado: EstadoColocacion }) {
  const { decision } = estado.preparacion;
  if (!decision) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3" role="alert">
      <span className="flex min-w-0 items-start gap-2 text-sm">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-danger" aria-hidden />
        <span>
          <span className="font-medium">{decision.titulo}.</span> {decision.mensaje}
        </span>
      </span>
      {decision.reintentable && (
        <Button size="sm" radius="full" variant="flat" color="danger" onPress={() => estado.reintentar("preparacion")}>
          Reintentar
        </Button>
      )}
    </div>
  );
}

function FranjaVersion({ estado }: { estado: EstadoColocacion }) {
  const { version, preparacion } = estado;
  if (!version) return null;
  const { titulo, vence } = etiquetaDatos(version);
  const ocupado = preparacion.fase === "preparando";
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <span className="flex items-center gap-1.5">
          <Database className="h-4 w-4 text-default-500" aria-hidden />
          {titulo}
        </span>
        {vence && (
          <span className="flex items-center gap-1.5 text-default-500">
            <Clock3 className="h-3.5 w-3.5" aria-hidden />
            {vence}
          </span>
        )}
      </span>
      <Button
        size="sm"
        radius="full"
        variant="bordered"
        className="border-default-200"
        onPress={estado.actualizarDatos}
        isDisabled={ocupado}
        startContent={<RefreshCw className={`h-4 w-4 ${ocupado && preparacion.actualizando ? "animate-spin" : ""}`} aria-hidden />}
      >
        Actualizar datos
      </Button>
    </div>
  );
}

export function EstadoConsulta({ estado }: { estado: EstadoColocacion }) {
  const { preparacion, version } = estado;
  const reducir = useReducedMotion();
  const fase = preparacion.fase;
  const visible = fase === "preparando" || fase === "error" || fase === "cancelada" || version !== null;
  if (!visible) return null;

  const contenido =
    fase === "preparando" ? (
      <Preparando estado={estado} />
    ) : fase === "error" ? (
      <ErrorPreparacion estado={estado} />
    ) : fase === "cancelada" && !version ? (
      <p className="text-sm text-default-500" role="status">
        Dejaste de esperar la consulta. Pulsa Consultar cuando quieras intentarlo de nuevo.
      </p>
    ) : null;

  return (
    <section id="estado-datos" className={`${SUPERFICIE_TARJETA} flex flex-col gap-3 px-5 py-4 sm:px-6`} aria-label="Estado de los datos">
      <AnimatePresence initial={false} mode="popLayout">
        {contenido && (
          <motion.div
            key={fase}
            initial={reducir ? false : { opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reducir ? undefined : { opacity: 0 }}
            transition={{ duration: 0.2 }}
          >
            {contenido}
          </motion.div>
        )}
      </AnimatePresence>
      {version && contenido && <div className="border-t border-default-100" />}
      <FranjaVersion estado={estado} />
    </section>
  );
}
