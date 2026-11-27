"use client";

// Gráficas del módulo Comercial (Recharts). Se cargan bajo demanda con
// next/dynamic para no inflar la carga inicial.
//
// Especificación de marcas (guía de visualización):
//  - columnas ≤ 24 px, extremo redondeado de 4 px y base recta;
//  - líneas de 2 px; marcadores ≥ 8 px con anillo del color de la superficie;
//  - rejilla y ejes en trazo fino y sólido, recesivos;
//  - el texto nunca lleva el color de la serie;
//  - una sola escala por gráfica: cantidades y dinero van en gráficas distintas.
import React from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ReferenceDot,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useReducedMotion } from "framer-motion";
import type { ColoresGrafica } from "@/src/lib/comercial/presentacion/colores";
import type { Porcion } from "@/src/lib/comercial/calculos/circular";

export interface PuntoGrafica {
  clave: string;
  etiqueta: string;
  etiquetaCorta: string;
  valor: number | null;
}

interface PropsComunes {
  datos: readonly PuntoGrafica[];
  colores: ColoresGrafica;
  color: string;
  /** Altura fija o «100%» para llenar el contenedor (que debe tener altura). */
  alto: number | `${number}%`;
  nombreSerie: string;
  formatoValor: (valor: number) => string;
  formatoEje: (valor: number) => string;
  /** Punto elegido (clic o Enter): se resalta y atenúa el resto. */
  seleccion?: number | null;
  /** Punto con foco de teclado o puntero: se marca. */
  foco?: number | null;
  alPasar?: (indice: number | null) => void;
  alElegir?: (indice: number) => void;
  mostrarEjeX?: boolean;
  syncId?: string;
  /** Ancho del eje Y: igual en gráficas apiladas para que los puntos se alineen. */
  anchoEjeY?: number;
  /** Texto para un valor `null` en el tooltip. */
  textoNulo?: string;
}

/** Recharts entrega el índice activo como número o texto según la versión. */
function indiceDe(estado: unknown): number | null {
  if (typeof estado !== "object" || estado === null) return null;
  const crudo = (estado as { activeTooltipIndex?: unknown; activeIndex?: unknown }).activeTooltipIndex ??
    (estado as { activeIndex?: unknown }).activeIndex;
  const numero = typeof crudo === "string" ? Number(crudo) : crudo;
  return typeof numero === "number" && Number.isInteger(numero) && numero >= 0 ? numero : null;
}

/** Cabe la etiqueta larga («Octubre 2026») si hay ~90 px por punto. */
function useEtiquetasLargas(cantidad: number) {
  const [ancho, setAncho] = React.useState(0);
  return { largas: ancho > 0 && cantidad > 0 && ancho / cantidad >= 92, setAncho };
}

function TooltipValor({
  active,
  payload,
  nombreSerie,
  color,
  formatoValor,
  textoNulo,
}: {
  active?: boolean;
  payload?: readonly { payload?: PuntoGrafica }[];
  nombreSerie: string;
  color: string;
  formatoValor: (valor: number) => string;
  textoNulo: string;
}) {
  const punto = payload?.[0]?.payload;
  if (!active || !punto) return null;
  return (
    <div className="rounded-2xl border border-default-200 bg-content1 px-3 py-2 text-xs shadow-lg">
      <p className="mb-1 text-default-500">{punto.etiqueta}</p>
      <p className="flex items-center gap-2">
        {/* Clave de línea, no caja: la identidad va en el trazo. */}
        <span className="h-0.5 w-3 rounded-full" style={{ background: color }} aria-hidden />
        {/* El valor manda; la serie acompaña. */}
        <span className="text-sm font-semibold text-foreground">
          {punto.valor === null ? textoNulo : formatoValor(punto.valor)}
        </span>
        <span className="text-default-500">{nombreSerie}</span>
      </p>
    </div>
  );
}


/** Contenido del tooltip con identidad estable entre renders. */
function useContenidoTooltip(nombreSerie: string, color: string, formatoValor: (v: number) => string, textoNulo: string) {
  return React.useCallback(
    (props: { active?: boolean; payload?: unknown }) => (
      <TooltipValor
        active={props.active}
        payload={props.payload as readonly { payload?: PuntoGrafica }[] | undefined}
        nombreSerie={nombreSerie}
        color={color}
        formatoValor={formatoValor}
        textoNulo={textoNulo}
      />
    ),
    [nombreSerie, color, formatoValor, textoNulo],
  );
}

/** Eje horizontal común. La etiqueta (larga o corta) ya viene en `etiquetaEje`. */
interface PropsMarca {
  x?: number;
  y?: number;
  width?: number;
  payload?: { value?: unknown; offset?: number };
}

/**
 * Etiqueta del eje en el centro de su banda. Con `scale="band"` explícito,
 * Recharts 3 desplaza la marca 2 px en lugar de media banda (su propio código
 * lo señala como un caso sin resolver): las etiquetas quedaban al inicio de
 * cada columna. Se corrige con el ancho del eje; si Recharts lo arregla,
 * `offset` ya valdrá media banda y el ajuste será cero.
 */
function marcaCentrada(colores: ColoresGrafica, puntos: number) {
  return function MarcaCentrada({ x = 0, y = 0, width = 0, payload }: PropsMarca) {
    const ajuste = puntos > 0 ? width / puntos / 2 - (payload?.offset ?? 0) : 0;
    return (
      <text x={x + ajuste} y={y} dy="0.71em" textAnchor="middle" fill={colores.texto} fontSize={12}>
        {String(payload?.value ?? "")}
      </text>
    );
  };
}

function ejeXProps(colores: ColoresGrafica, mostrar: boolean, bandas = 0) {
  return {
    dataKey: "etiquetaEje",
    // En bandas, cada punto cae en el centro de su columna: así el área se
    // alinea con la gráfica de columnas de encima.
    ...(bandas > 0 ? { scale: "band" as const } : {}),
    hide: !mostrar,
    tick: (bandas > 0
      ? marcaCentrada(colores, bandas)
      : { fill: colores.texto, fontSize: 12 }) as React.ComponentProps<typeof XAxis>["tick"],
    tickLine: false,
    axisLine: { stroke: colores.eje },
    interval: "preserveStartEnd" as const,
    minTickGap: 10,
    height: mostrar ? 28 : 0,
  };
}

/** Columnas para cantidades (créditos). */
export const GraficaColumnas = React.memo(function GraficaColumnas({
  datos,
  colores,
  color,
  alto,
  nombreSerie,
  formatoValor,
  formatoEje,
  seleccion = null,
  alPasar,
  alElegir,
  mostrarEjeX = true,
  syncId,
  anchoEjeY = 48,
  textoNulo = "Sin datos",
}: PropsComunes) {
  const reducir = useReducedMotion();
  const idGradiente = React.useId().replace(/:/g, "");
  const { largas, setAncho } = useEtiquetasLargas(datos.length);
  const contenidoTooltip = useContenidoTooltip(nombreSerie, color, formatoValor, textoNulo);
  const filas = React.useMemo(
    () => datos.map((punto) => ({ ...punto, etiquetaEje: largas ? punto.etiqueta : punto.etiquetaCorta })),
    [datos, largas],
  );
  const celdas = React.useMemo(
    () =>
      filas.map((punto, indice) => (
        <Cell
          key={punto.clave}
          fill={seleccion !== null && seleccion !== indice ? colores.atenuada : seleccion === indice ? color : `url(#${idGradiente})`}
        />
      )),
    [filas, seleccion, colores.atenuada, color, idGradiente],
  );

  return (
    <ResponsiveContainer width="100%" height={alto} debounce={80} initialDimension={{ width: 320, height: 200 }} onResize={(ancho) => setAncho(ancho)}>
      <BarChart
        data={filas}
        syncId={syncId}
        margin={{ top: 8, right: 8, bottom: 0, left: 0 }}
        onMouseMove={(estado) => alPasar?.(indiceDe(estado))}
        onMouseLeave={() => alPasar?.(null)}
        onClick={(estado) => {
          const indice = indiceDe(estado);
          if (indice !== null) alElegir?.(indice);
        }}
        style={{ cursor: alElegir ? "pointer" : undefined }}
      >
        <defs>
          <linearGradient id={idGradiente} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={1} />
            <stop offset="100%" stopColor={color} stopOpacity={0.55} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} stroke={colores.rejilla} strokeWidth={1} />
        <XAxis {...ejeXProps(colores, mostrarEjeX)} />
        <YAxis
          allowDecimals={false}
          tickFormatter={formatoEje}
          tick={{ fill: colores.texto, fontSize: 12 }}
          tickLine={false}
          axisLine={false}
          width={anchoEjeY}
        />
        <Tooltip
          cursor={{ fill: colores.rejilla, opacity: 0.6 }}
          content={contenidoTooltip}
          isAnimationActive={false}
        />
        <Bar
          dataKey="valor"
          name={nombreSerie}
          maxBarSize={24}
          radius={[4, 4, 0, 0]}
          // Sin «barra activa»: Recharts la dibuja como un elemento nuevo en cada
          // movimiento del puntero. El cursor de banda ya marca la columna.
          activeBar={false}
          isAnimationActive={!reducir}
          animationDuration={450}
          animationEasing="ease-out"
        >
          {/* Sólo la selección cambia el relleno. El puntero y el foco se marcan con el
              cursor de banda: cambiar celdas en cada movimiento haría que Recharts
              recreara los rectángulos (y se perdiera el clic bajo el puntero). */}
          {celdas}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
});

/** Área con línea para importes. Un `null` deja hueco: no es cero. */
export const GraficaArea = React.memo(function GraficaArea({
  datos,
  colores,
  color,
  alto,
  nombreSerie,
  formatoValor,
  formatoEje,
  seleccion = null,
  foco = null,
  alPasar,
  alElegir,
  mostrarEjeX = true,
  syncId,
  anchoEjeY = 72,
  textoNulo = "Sin importe disponible",
}: PropsComunes) {
  const reducir = useReducedMotion();
  const idGradiente = React.useId().replace(/:/g, "");
  const { largas, setAncho } = useEtiquetasLargas(datos.length);
  const contenidoTooltip = useContenidoTooltip(nombreSerie, color, formatoValor, textoNulo);
  const filas = React.useMemo(
    () => datos.map((punto) => ({ ...punto, etiquetaEje: largas ? punto.etiqueta : punto.etiquetaCorta })),
    [datos, largas],
  );
  const marcado = foco ?? seleccion;
  const puntoMarcado = marcado !== null ? filas[marcado] : undefined;

  return (
    <ResponsiveContainer width="100%" height={alto} debounce={80} initialDimension={{ width: 320, height: 200 }} onResize={(ancho) => setAncho(ancho)}>
      <AreaChart
        data={filas}
        syncId={syncId}
        margin={{ top: 10, right: 8, bottom: 0, left: 0 }}
        onMouseMove={(estado) => alPasar?.(indiceDe(estado))}
        onMouseLeave={() => alPasar?.(null)}
        onClick={(estado) => {
          const indice = indiceDe(estado);
          if (indice !== null) alElegir?.(indice);
        }}
        style={{ cursor: alElegir ? "pointer" : undefined }}
      >
        <defs>
          <linearGradient id={idGradiente} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={0.18} />
            <stop offset="100%" stopColor={color} stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} stroke={colores.rejilla} strokeWidth={1} />
        <XAxis {...ejeXProps(colores, mostrarEjeX, syncId ? filas.length : 0)} />
        <YAxis
          tickFormatter={formatoEje}
          tick={{ fill: colores.texto, fontSize: 12 }}
          tickLine={false}
          axisLine={false}
          width={anchoEjeY}
        />
        <Tooltip cursor={{ stroke: colores.eje, strokeWidth: 1 }} content={contenidoTooltip} isAnimationActive={false} />
        <Area
          type="monotone"
          dataKey="valor"
          name={nombreSerie}
          stroke={color}
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill={`url(#${idGradiente})`}
          connectNulls={false}
          dot={false}
          activeDot={{ r: 5, fill: color, stroke: colores.superficie, strokeWidth: 2 }}
          isAnimationActive={!reducir}
          animationDuration={550}
          animationEasing="ease-out"
        />
        {puntoMarcado && puntoMarcado.valor !== null && (
          <ReferenceDot
            x={puntoMarcado.etiquetaEje}
            y={puntoMarcado.valor}
            r={5}
            fill={color}
            stroke={colores.superficie}
            strokeWidth={2}
            ifOverflow="extendDomain"
          />
        )}
      </AreaChart>
    </ResponsiveContainer>
  );
});

// ── Barras horizontales ─────────────────────────────────────────────────────

/**
 * Una barra por periodo, con su nombre a la izquierda: se leen bien también
 * con muchos periodos (31 días, 52 semanas). Barras ≤ 18 px, extremo
 * redondeado de 4 px, una sola escala.
 */
export const GraficaBarrasHorizontales = React.memo(function GraficaBarrasHorizontales({
  datos,
  colores,
  color,
  alto,
  nombreSerie,
  formatoValor,
  formatoEje,
  seleccion = null,
  alPasar,
  alElegir,
  anchoEjeY = 112,
  textoNulo = "Sin datos",
}: PropsComunes) {
  const reducir = useReducedMotion();
  const contenidoTooltip = useContenidoTooltip(nombreSerie, color, formatoValor, textoNulo);
  // Sólo la selección cambia las barras: si el puntero las cambiara, Recharts
  // las volvería a crear entre la pulsación y el clic, y el clic se perdería.
  // El foco se ve en la lectura del punto y en el tooltip.
  const celdas = React.useMemo(
    () =>
      datos.map((punto, indice) => (
        <Cell key={punto.clave} fill={seleccion !== null && seleccion !== indice ? colores.atenuada : color} />
      )),
    [datos, seleccion, colores.atenuada, color],
  );

  return (
    <ResponsiveContainer width="100%" height={alto} debounce={80} initialDimension={{ width: 320, height: 200 }}>
      <BarChart
        data={datos as PuntoGrafica[]}
        layout="vertical"
        margin={{ top: 4, right: 12, bottom: 0, left: 0 }}
        barCategoryGap="22%"
        onMouseMove={(estado) => alPasar?.(indiceDe(estado))}
        onMouseLeave={() => alPasar?.(null)}
        onClick={(estado) => {
          const indice = indiceDe(estado);
          if (indice !== null) alElegir?.(indice);
        }}
        style={{ cursor: alElegir ? "pointer" : undefined }}
      >
        <CartesianGrid horizontal={false} stroke={colores.rejilla} strokeWidth={1} />
        <XAxis
          type="number"
          tickFormatter={formatoEje}
          tick={{ fill: colores.texto, fontSize: 12 }}
          tickLine={false}
          axisLine={{ stroke: colores.eje }}
          allowDecimals={false}
        />
        <YAxis
          type="category"
          dataKey="etiqueta"
          width={anchoEjeY}
          tick={{ fill: colores.texto, fontSize: 12 }}
          tickLine={false}
          axisLine={false}
          interval={0}
        />
        <Tooltip cursor={{ fill: colores.rejilla, opacity: 0.6 }} content={contenidoTooltip} isAnimationActive={false} />
        <Bar
          dataKey="valor"
          maxBarSize={18}
          radius={[0, 4, 4, 0]}
          isAnimationActive={!reducir}
          animationDuration={500}
          activeBar={false}
        >
          {celdas}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
});

// ── Circular ────────────────────────────────────────────────────────────────

/**
 * Anillo con el reparto de una medida entre periodos (como máximo 6 porciones
 * más «Otros», ver `lib/comercial/calculos/circular.ts`). Un hueco de 2 px del color
 * de la superficie separa las porciones; el total va en el centro. La
 * identidad de cada porción la da la leyenda con nombre y valor, nunca sólo
 * el color.
 */
export const GraficaCircular = React.memo(function GraficaCircular({
  porciones,
  medida,
  colores,
  total,
  unidad,
  formatoValor,
  marcada = null,
  alPasar,
  alElegir,
}: {
  porciones: readonly Porcion[];
  medida: "creditos" | "valor";
  colores: ColoresGrafica;
  total: string;
  unidad: string;
  formatoValor: (valor: number) => string;
  /**
   * Porción elegida: las demás se atenúan. Sólo la selección, nunca el puntero
   * (cambiar las porciones al pasar el puntero haría perder el clic).
   */
  marcada?: number | null;
  alPasar?: (porcion: number | null) => void;
  alElegir?: (porcion: number) => void;
}) {
  const reducir = useReducedMotion();
  const suma = porciones.reduce((acumulado, porcion) => acumulado + porcion[medida], 0);

  const contenidoTooltip = React.useCallback(
    (props: { active?: boolean; payload?: unknown }) => {
      const porcion = (props.payload as readonly { payload?: Porcion }[] | undefined)?.[0]?.payload;
      if (!props.active || !porcion) return null;
      const parte = suma > 0 ? Math.round((porcion[medida] / suma) * 1000) / 10 : 0;
      return (
        <div className="rounded-2xl border border-default-200 bg-content1 px-3 py-2 text-xs shadow-lg">
          <p className="mb-1 flex items-center gap-1.5 text-default-500">
            <span className="h-2 w-2 rounded-sm" style={{ background: porcion.color }} aria-hidden />
            {porcion.etiqueta}
          </p>
          <p className="flex items-baseline gap-2">
            <span className="text-sm font-semibold text-foreground">{formatoValor(porcion[medida])}</span>
            <span className="text-default-500">{parte.toLocaleString("es-CO")}%</span>
          </p>
        </div>
      );
    },
    [formatoValor, medida, suma],
  );

  return (
    <div className="relative h-full w-full">
      <ResponsiveContainer width="100%" height="100%" debounce={80} initialDimension={{ width: 240, height: 200 }}>
        <PieChart>
          <Tooltip content={contenidoTooltip} isAnimationActive={false} />
          <Pie
            data={porciones as Porcion[]}
            dataKey={medida}
            nameKey="etiqueta"
            innerRadius="60%"
            outerRadius="86%"
            startAngle={90}
            endAngle={-270}
            stroke={colores.superficie}
            strokeWidth={2}
            isAnimationActive={!reducir}
            animationDuration={500}
            onMouseEnter={(_, indice) => alPasar?.(indice)}
            onMouseLeave={() => alPasar?.(null)}
            onClick={(_, indice) => alElegir?.(indice)}
            style={{ cursor: alElegir ? "pointer" : undefined, outline: "none" }}
          >
            {porciones.map((porcion, indice) => (
              <Cell
                key={porcion.clave}
                fill={porcion.color}
                fillOpacity={marcada !== null && marcada !== indice ? 0.35 : 1}
              />
            ))}
          </Pie>
        </PieChart>
      </ResponsiveContainer>
      {/* Total en el centro: la cifra manda, la unidad acompaña. */}
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="max-w-[60%] truncate text-lg font-semibold tabular-nums leading-tight">{total}</span>
        <span className="text-xs text-default-500">{unidad}</span>
      </div>
    </div>
  );
});

