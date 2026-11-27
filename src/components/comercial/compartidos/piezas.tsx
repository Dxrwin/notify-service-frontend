"use client";

// Piezas visuales del módulo Comercial, con el lenguaje de las referencias:
// tarjetas muy redondeadas, rótulo pequeño sobre un título firme, botón
// circular para ampliar, cifras grandes con una píldora de contexto.
import React from "react";
import { Button, Chip, Skeleton, Spinner, Tooltip } from "@heroui/react";
import { motion, useReducedMotion } from "framer-motion";
import { AlertTriangle, ArrowUpRight, RefreshCw, Table2 } from "lucide-react";
import type { DecisionComercial } from "@/src/lib/comercial/api/errores-comercial";
import type { FalloComponente } from "../hooks/use-colocacion";

export const SUPERFICIE_TARJETA =
  "rounded-[28px] border border-neutral-200/70 bg-white/90 shadow-[0_1px_2px_rgba(0,0,0,0.04),0_8px_24px_-12px_rgba(0,0,0,0.12)] backdrop-blur-xl dark:border-neutral-800/70 dark:bg-neutral-950/75";

interface TarjetaProps {
  rotulo?: string;
  titulo: string;
  /** id del encabezado, para `aria-labelledby` de contenidos internos. */
  idTitulo?: string;
  acciones?: React.ReactNode;
  /** Fallo del componente: se marca el borde y se rotula junto al título. */
  fallo?: FalloComponente | null;
  className?: string;
  children: React.ReactNode;
}

/** Borde que marca un componente con problemas, por tipo de fallo. */
export function anilloFallo(fallo: FalloComponente | null | undefined): string {
  if (!fallo) return "";
  if (fallo.tipo === "error" || fallo.tipo === "render") return "ring-2 ring-danger/45";
  return "ring-2 ring-warning/50";
}

const TEXTO_FALLO: Record<FalloComponente["tipo"], string> = {
  error: "Con error",
  render: "No se pudo mostrar",
  reintentando: "Reintentando",
  incompleto: "Datos incompletos",
};

/** Rótulo junto al título de un componente con problemas. */
export function MarcaFallo({ fallo }: { fallo: FalloComponente | null | undefined }) {
  if (!fallo) return null;
  const grave = fallo.tipo === "error" || fallo.tipo === "render";
  return (
    <Chip
      size="sm"
      variant="flat"
      color={grave ? "danger" : "warning"}
      className="h-5 shrink-0 text-[11px]"
      startContent={fallo.tipo === "reintentando" ? <Spinner size="sm" color="warning" className="ml-1 scale-75" /> : undefined}
    >
      {fallo.tipo === "reintentando" ? fallo.mensaje : TEXTO_FALLO[fallo.tipo]}
    </Chip>
  );
}

export function Tarjeta({ rotulo, titulo, idTitulo, acciones, fallo, className = "", children }: TarjetaProps) {
  return (
    <section
      className={`${SUPERFICIE_TARJETA} flex min-w-0 flex-col p-5 transition-shadow duration-300 sm:p-6 ${anilloFallo(fallo)} ${className}`}
      aria-labelledby={idTitulo}
      data-fallo={fallo?.tipo}
    >
      {/* Si no caben título y acciones en una línea, las acciones bajan: el título nunca se corta. */}
      <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-[11rem] flex-1">
          {rotulo && <p className="text-xs text-default-500">{rotulo}</p>}
          <div className="flex min-w-0 items-center gap-2">
            <h3 id={idTitulo} className="truncate text-lg font-semibold tracking-tight">
              {titulo}
            </h3>
            <MarcaFallo fallo={fallo} />
          </div>
        </div>
        {acciones && <div className="flex shrink-0 flex-wrap items-center gap-2">{acciones}</div>}
      </header>
      {children}
    </section>
  );
}

/** Botón pequeño de recarga: vuelve a pedir y a pintar sólo este componente. */
export function BotonRecarga({
  titulo,
  alPulsar,
  cargando = false,
}: {
  titulo: string;
  alPulsar: () => void;
  cargando?: boolean;
}) {
  return (
    <BotonRedondo
      etiqueta={`Recargar ${titulo.charAt(0).toLowerCase()}${titulo.slice(1)}`}
      alPulsar={alPulsar}
      icono={<RefreshCw className={`h-4 w-4 ${cargando ? "animate-spin" : ""}`} aria-hidden />}
    />
  );
}

/** Mientras un componente se reintenta solo tras un fallo. */
export function AvisoReintento({ reintento, decision }: { reintento: { intento: number; de: number }; decision: DecisionComercial | null }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="mb-3 flex items-start gap-2 rounded-2xl border border-warning-200 bg-warning-50 px-3 py-2 text-sm dark:border-warning-500/30 dark:bg-warning-500/10"
    >
      <Spinner size="sm" color="warning" className="mt-0.5 shrink-0" />
      <span>
        <span className="font-medium">
          {decision?.titulo ?? "No se pudo cargar"}. Reintentando ({reintento.intento} de {reintento.de})…
        </span>{" "}
        <span className="text-default-600">Si no se recupera, podrás reintentarlo con el botón de recarga.</span>
      </span>
    </div>
  );
}

/** Botón circular de las referencias («↗»). */
export function BotonRedondo({
  etiqueta,
  alPulsar,
  icono = <ArrowUpRight className="h-4 w-4" aria-hidden />,
  activo = false,
  deshabilitado = false,
}: {
  etiqueta: string;
  alPulsar: () => void;
  icono?: React.ReactNode;
  activo?: boolean;
  deshabilitado?: boolean;
}) {
  return (
    <Tooltip content={etiqueta} placement="top" delay={300}>
      <Button
        isIconOnly
        radius="full"
        size="sm"
        variant={activo ? "solid" : "bordered"}
        color={activo ? "primary" : "default"}
        aria-label={etiqueta}
        aria-pressed={activo || undefined}
        isDisabled={deshabilitado}
        onPress={alPulsar}
        className="h-9 w-9 min-w-9 border-default-200 transition-colors"
      >
        {icono}
      </Button>
    </Tooltip>
  );
}

export function BotonTabla({ activo, alPulsar }: { activo: boolean; alPulsar: () => void }) {
  return (
    <BotonRedondo
      etiqueta={activo ? "Ocultar tabla de valores" : "Ver valores en tabla"}
      alPulsar={alPulsar}
      activo={activo}
      icono={<Table2 className="h-4 w-4" aria-hidden />}
    />
  );
}

/** Píldora de contexto junto a una cifra («20 Closed» en la referencia). */
export function Pildora({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-default-200 bg-default-50 px-2.5 py-0.5 text-xs text-default-600 dark:bg-default-100/50">
      {children}
    </span>
  );
}

/** Cifra con rótulo, como «Earnings /day  $12,368  20 Closed». */
export function Cifra({
  rotulo,
  valor,
  pildoras,
  grande = false,
  alinear = "inicio",
}: {
  rotulo: string;
  valor: React.ReactNode;
  pildoras?: React.ReactNode;
  grande?: boolean;
  /** «fin»: pegada al borde derecho desde pantallas medianas. */
  alinear?: "inicio" | "fin";
}) {
  const fin = alinear === "fin";
  return (
    <div className={`flex min-w-0 flex-col gap-1 ${fin ? "sm:items-end sm:text-right" : ""}`}>
      <span className="text-sm text-default-500">{rotulo}</span>
      <div className={`flex flex-wrap items-center gap-2 ${fin ? "sm:justify-end" : ""}`}>
        <span className={`${grande ? "text-4xl sm:text-5xl" : "text-3xl"} font-semibold leading-none tracking-tight`}>
          {valor}
        </span>
        {pildoras}
      </div>
    </div>
  );
}

/** Entrada suave de un bloque; nada si el sistema pide reducir movimiento. */
export function Aparecer({ children, retraso = 0, className }: { children: React.ReactNode; retraso?: number; className?: string }) {
  const reducir = useReducedMotion();
  return (
    <motion.div
      className={className}
      initial={reducir ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, delay: retraso, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.div>
  );
}

// ── Carga ───────────────────────────────────────────────────────────────────

export function EsqueletoCifra() {
  return (
    <div className="flex flex-col gap-2" aria-hidden>
      <Skeleton className="h-4 w-32 rounded-md" />
      <Skeleton className="h-10 w-44 rounded-lg" />
    </div>
  );
}

/** Columnas de alturas variadas: anticipa la forma de la gráfica. */
export function EsqueletoGrafica({ alto = 220, barras = 11 }: { alto?: number; barras?: number }) {
  const alturas = React.useMemo(
    () => Array.from({ length: barras }, (_, i) => 30 + ((i * 37) % 60)),
    [barras],
  );
  return (
    <div className="flex items-end gap-2 px-1" style={{ height: alto }} role="status" aria-label="Cargando gráfica">
      {alturas.map((altura, indice) => (
        <Skeleton key={indice} className="flex-1 rounded-t-md rounded-b-none" style={{ height: `${altura}%` }} />
      ))}
    </div>
  );
}

export function EsqueletoFilas({ filas = 6 }: { filas?: number }) {
  return (
    <div className="flex flex-col gap-3" role="status" aria-label="Cargando datos">
      {Array.from({ length: filas }, (_, indice) => (
        <div key={indice} className="flex items-center gap-3">
          <Skeleton className="h-4 w-1/4 rounded-md" />
          <Skeleton className="h-4 flex-1 rounded-md" />
          <Skeleton className="h-4 w-16 rounded-md" />
        </div>
      ))}
    </div>
  );
}

/**
 * Recarga con datos ya pintados: el marco se conserva atenuado (sin salto de
 * diseño) y un barrido indica que llegan datos nuevos.
 */
/** `llenar`: ocupa el alto que le sobre a la tarjeta (contenido en columna). */
export function CapaRecarga({ activa, llenar = false, children }: { activa: boolean; llenar?: boolean; children: React.ReactNode }) {
  return (
    <div className={`relative ${llenar ? "flex min-h-0 flex-1 flex-col" : ""}`} aria-busy={activa || undefined}>
      <div className={`transition-opacity duration-300 ${activa ? "opacity-50" : "opacity-100"} ${llenar ? "flex min-h-0 flex-1 flex-col" : ""}`}>
        {children}
      </div>
      {activa && (
        <div className="pointer-events-none absolute inset-x-0 top-0 h-0.5 overflow-hidden rounded-full" aria-hidden>
          <div className="barrido-carga h-full w-1/3 bg-primary" />
        </div>
      )}
    </div>
  );
}

export function AvisoPanel({ decision, alReintentar }: { decision: DecisionComercial; alReintentar?: () => void }) {
  return (
    <div className="flex flex-col items-center gap-2 px-4 py-8 text-center" role="alert">
      <span className="flex h-10 w-10 items-center justify-center rounded-full bg-danger-50 text-danger dark:bg-danger-500/15">
        <AlertTriangle className="h-5 w-5" aria-hidden />
      </span>
      <p className="font-medium">{decision.titulo}</p>
      <p className="max-w-md text-sm text-default-500">{decision.mensaje}</p>
      {decision.reintentable && alReintentar && (
        <Button size="sm" variant="flat" radius="full" onPress={alReintentar} startContent={<RefreshCw className="h-4 w-4" aria-hidden />}>
          Reintentar
        </Button>
      )}
    </div>
  );
}

/** Tabla equivalente de una gráfica: los mismos valores sin depender del color. */
export function TablaValores({
  titulo,
  columnas,
  filas,
}: {
  titulo: string;
  columnas: { clave: string; etiqueta: string; numerica?: boolean }[];
  filas: Record<string, React.ReactNode>[];
}) {
  return (
    <div className="mt-4 max-h-80 overflow-auto rounded-2xl border border-default-100">
      <table className="w-full text-sm">
        <caption className="sr-only">{titulo}</caption>
        <thead className="sticky top-0 bg-default-50 dark:bg-default-100">
          <tr>
            {columnas.map((columna) => (
              <th
                key={columna.clave}
                scope="col"
                className={`px-3 py-2 text-xs font-medium text-default-500 ${columna.numerica ? "text-right" : "text-left"}`}
              >
                {columna.etiqueta}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {filas.map((fila, indice) => (
            <tr key={indice} className="border-t border-default-100">
              {columnas.map((columna, posicion) =>
                posicion === 0 ? (
                  <th key={columna.clave} scope="row" className="px-3 py-2 text-left font-normal">
                    {fila[columna.clave]}
                  </th>
                ) : (
                  <td key={columna.clave} className={`px-3 py-2 ${columna.numerica ? "text-right tabular-nums" : ""}`}>
                    {fila[columna.clave]}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Error de un panel que ya tenía datos: se avisa sin borrar lo anterior. */
export function AvisoEnLinea({ decision, alReintentar }: { decision: DecisionComercial; alReintentar?: () => void }) {
  return (
    <div
      role="alert"
      className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-danger-200 bg-danger-50 px-3 py-2 text-sm dark:border-danger-500/30 dark:bg-danger-500/10"
    >
      <span className="flex min-w-0 items-start gap-2">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-danger" aria-hidden />
        <span>
          <span className="font-medium">{decision.titulo}.</span> {decision.mensaje} Se muestran los últimos datos cargados.
        </span>
      </span>
      {decision.reintentable && alReintentar && (
        <Button size="sm" radius="full" variant="flat" color="danger" onPress={alReintentar}>
          Reintentar
        </Button>
      )}
    </div>
  );
}
