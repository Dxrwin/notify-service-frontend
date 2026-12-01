"use client";

// Evolución del rango en tres formas, a elegir (se recuerda en este navegador):
//  - Columnas: créditos en columnas y dinero en área, cada uno con su escala,
//    sincronizados en el eje horizontal.
//  - Barras: una barra horizontal por periodo, créditos y dinero lado a lado;
//    se leen bien también con muchos periodos.
//  - Circular: reparto de créditos y de dinero entre periodos (como máximo 6
//    porciones más «Otros»), con leyenda de valores.
// En todas, clic o Enter sobre un periodo consulta sus créditos; la gráfica y
// la selección siguen visibles. Las gráficas llenan el alto de la tarjeta.
// «Exportar» la propone en el diálogo de exportación; su captura toma sólo las
// gráficas, sus rótulos y la leyenda, cuando ya terminaron de animarse.
import React from "react";
import { Button, Tab, Tabs } from "@heroui/react";
import { ChartBar, ChartColumn, ChartPie, FileDown } from "lucide-react";
import { capturarGraficas } from "@/src/lib/comercial/exportacion/captura";
import { esperarGrafica } from "../exportacion/esperar-grafica";
import { MAXIMO_PORCIONES, porcionDe, porcionesCirculares } from "@/src/lib/comercial/calculos/circular";
import { NOMBRES_UNIDAD, formatearRango } from "@/src/lib/comercial/calculos/calendario";
import {
  SIN_IMPORTE,
  formatearCompacto,
  formatearEntero,
  formatearMonto,
  formatearMontoCompacto,
  nombreMoneda,
  pluralCreditos,
} from "@/src/lib/comercial/presentacion/formato";
import { etiquetaConteo, filasEvolucion, type FilaEvolucion } from "@/src/lib/comercial/calculos/metricas";
import { GraficaArea, GraficaBarrasHorizontales, GraficaCircular, GraficaColumnas, GraficaNavegable } from "../../graficas/grafica-navegable";
import { AvisoEnLinea, AvisoPanel, AvisoReintento, BotonRecarga, BotonTabla, CapaRecarga, EsqueletoGrafica, TablaValores, Tarjeta } from "../../compartidos/piezas";
import type { EstadoColocacion } from "../../hooks/use-colocacion";
import { useColoresGrafica } from "../../hooks/use-colores-grafica";

type TipoGrafica = "columnas" | "barras" | "circular";
const TIPOS: { clave: TipoGrafica; texto: string; icono: React.ReactNode }[] = [
  { clave: "columnas", texto: "Columnas", icono: <ChartColumn className="h-4 w-4" aria-hidden /> },
  { clave: "barras", texto: "Barras", icono: <ChartBar className="h-4 w-4" aria-hidden /> },
  { clave: "circular", texto: "Circular", icono: <ChartPie className="h-4 w-4" aria-hidden /> },
];
/** Conveniencia de este navegador, sin datos del usuario. */
const CLAVE_TIPO = "one2notify.comercial.tipo_evolucion";

/** Tipo de gráfica elegido. Se lee tras montar: el servidor no ve localStorage. */
function useTipoGrafica(): [TipoGrafica, (tipo: TipoGrafica) => void] {
  const [tipo, setTipo] = React.useState<TipoGrafica>("columnas");
  React.useEffect(() => {
    try {
      const guardado = localStorage.getItem(CLAVE_TIPO);
      if (guardado === "barras" || guardado === "circular") setTipo(guardado);
    } catch {
      // Sin almacenamiento se usa el predeterminado.
    }
  }, []);
  const elegir = React.useCallback((nuevo: TipoGrafica) => {
    setTipo(nuevo);
    try {
      localStorage.setItem(CLAVE_TIPO, nuevo);
    } catch {
      // Sin almacenamiento sólo dura esta visita.
    }
  }, []);
  return [tipo, elegir];
}

function SelectorTipo({ tipo, alElegir }: { tipo: TipoGrafica; alElegir: (tipo: TipoGrafica) => void }) {
  return (
    <Tabs
      aria-label="Tipo de gráfica"
      size="sm"
      radius="full"
      color="primary"
      selectedKey={tipo}
      onSelectionChange={(clave) => alElegir(clave as TipoGrafica)}
      classNames={{ tabList: "bg-default-100/80", tab: "px-2.5" }}
    >
      {TIPOS.map((t) => (
        <Tab
          key={t.clave}
          title={
            <span className="flex items-center gap-1.5" title={t.texto}>
              {t.icono}
              <span className="hidden sm:inline">{t.texto}</span>
            </span>
          }
          aria-label={t.texto}
        />
      ))}
    </Tabs>
  );
}

/**
 * Lienzo de una gráfica de alto fluido. El alto lo decide sólo el diseño
 * (flex y mínimo) y la gráfica se dibuja encima, en posición absoluta: así no
 * puede agrandar su contenedor. Si pudiera, medir → dibujar → cambiar el alto
 * → volver a medir entra en bucle y la gráfica parpadea (pasaba en Barras con
 * la tabla abierta, que hace que la Evolución decida el alto de la fila).
 */
function Lienzo({ minimo, className = "", children }: { minimo: number; className?: string; children: React.ReactNode }) {
  return (
    <div className={`relative min-w-0 ${className}`} style={{ minHeight: minimo }}>
      <div className="absolute inset-0">{children}</div>
    </div>
  );
}

/** Con muchos periodos, Barras tiene alto fijo y desplazamiento propio. */
const MAXIMO_BARRAS_SIN_DESPLAZAR = 18;
const ALTO_BARRAS_CON_DESPLAZAMIENTO = 560;

function textoValor(fila: FilaEvolucion, moneda: string | null): string {
  if (!moneda) return fila.creditos === 0 ? "Sin créditos" : SIN_IMPORTE;
  return fila.valorTexto === null ? SIN_IMPORTE : formatearMonto(fila.valorTexto, moneda);
}

export function EvolucionColocacion({
  estado,
  className = "",
  alExportar,
}: {
  estado: EstadoColocacion;
  className?: string;
  alExportar?: () => void;
}) {
  const colores = useColoresGrafica();
  const { evolucion, moneda, base } = estado;
  const [foco, setFoco] = React.useState<number | null>(null);
  const [verTabla, setVerTabla] = React.useState(false);
  const [tipo, setTipo] = useTipoGrafica();
  const datos = evolucion.datos;

  const criterio = datos?.filtros.criterio_fecha ?? "desembolso";
  const agrupacion = datos?.filtros.agrupacion ?? "mes";
  const filas = React.useMemo(
    () => (datos ? filasEvolucion(datos.serie, agrupacion, criterio, moneda) : []),
    [datos, agrupacion, criterio, moneda],
  );
  const puntosCreditos = React.useMemo(
    () => filas.map((f) => ({ clave: f.inicio, etiqueta: f.etiqueta, etiquetaCorta: f.etiquetaCorta, valor: f.creditos })),
    [filas],
  );
  const puntosValor = React.useMemo(
    () => filas.map((f) => ({ clave: f.inicio, etiqueta: f.etiqueta, etiquetaCorta: f.etiquetaCorta, valor: f.valor })),
    [filas],
  );

  const seleccion = base.tipo === "intervalo" ? base.indice : null;
  const activo = foco ?? seleccion;
  const filaActiva = activo !== null ? filas[activo] : null;
  const porUnidad = NOMBRES_UNIDAD[agrupacion].porUnidad.toLowerCase();
  const unidadMoneda = moneda ? nombreMoneda(moneda) : "sin moneda";

  // Props estables: la gráfica de columnas no se vuelve a pintar al mover el puntero.
  const formatoCreditos = React.useCallback((v: number) => pluralCreditos(v), []);
  const formatoEjeCreditos = React.useCallback((v: number) => formatearCompacto(v), []);
  const formatoValor = React.useCallback(
    (v: number) => (moneda ? formatearMonto(String(v), moneda) : formatearEntero(v)),
    [moneda],
  );
  const formatoEjeValor = React.useCallback(
    (v: number) => (moneda ? formatearMontoCompacto(v, moneda) : formatearCompacto(v)),
    [moneda],
  );

  // Circular: porciones compartidas por las dos medidas (mismos colores y leyenda).
  const porciones = React.useMemo(
    () =>
      porcionesCirculares(
        filas.map((f) => ({ clave: f.inicio, etiqueta: f.etiqueta, creditos: f.creditos, valor: f.valor })),
        colores.categorias,
        colores.otros,
      ),
    [filas, colores.categorias, colores.otros],
  );
  const totalCreditos = filas.reduce((suma, f) => suma + f.creditos, 0);
  const totalValor = filas.reduce((suma, f) => suma + (f.valor ?? 0), 0);
  /** Leyenda: foco o selección. Anillos: sólo la selección (ver GraficaCircular). */
  const porcionMarcada = porcionDe(porciones, activo);
  const porcionElegida = porcionDe(porciones, seleccion);
  const pasarPorcion = React.useCallback(
    (p: number | null) => setFoco(p === null ? null : (porciones[p]?.indice ?? null)),
    [porciones],
  );
  const elegirPorcion = React.useCallback(
    (p: number) => {
      const indice = porciones[p]?.indice;
      if (indice !== null && indice !== undefined) estado.seleccionarIntervalo(indice);
    },
    [estado, porciones],
  );
  // Barras horizontales: 24 px por periodo; con muchos, desplazamiento propio.
  const altoBarras = Math.max(200, filas.length * 24 + 36);

  // ── Captura para exportar ─────────────────────────────────────────────────
  const lienzo = React.useRef<HTMLDivElement>(null);
  const ultimoCambio = React.useRef(0);
  React.useEffect(() => {
    ultimoCambio.current = Date.now();
  }, [datos, tipo, moneda, seleccion]);
  const vivo = React.useRef({ listo: false, titulo: "", subtitulo: "", leyenda: [] as { color: string; texto: string }[] });
  const actual = {
    listo: Boolean(datos) && evolucion.estado !== "cargando",
    titulo: `Evolución ${porUnidad}`,
    subtitulo: [
      datos ? formatearRango(datos.filtros.fecha_desde, datos.filtros.fecha_hasta) : "",
      `${etiquetaConteo(criterio)} y valor desembolsado (${unidadMoneda})`,
    ]
      .filter(Boolean)
      .join(" · "),
    leyenda:
      tipo === "circular"
        ? porciones.map((p) => ({ color: p.color, texto: p.etiqueta }))
        : [
            { color: colores.primaria, texto: `${etiquetaConteo(criterio)} (créditos)` },
            { color: colores.secundaria, texto: `Valor desembolsado (${unidadMoneda})` },
          ],
  };
  // Lo vigente, para leerlo al capturar (después del render).
  React.useEffect(() => {
    vivo.current = actual;
  });
  const { registrarCapturador } = estado;
  React.useEffect(
    () =>
      registrarCapturador("evolucion", async () => {
        await esperarGrafica(() => vivo.current.listo && lienzo.current !== null, () => ultimoCambio.current);
        const { titulo, subtitulo, leyenda } = vivo.current;
        return capturarGraficas(lienzo.current!, { titulo, subtitulo, leyenda });
      }),
    [registrarCapturador],
  );

  const describir = (i: number) => {
    const fila = filas[i];
    return `${fila.etiqueta}: ${pluralCreditos(fila.creditos)}, ${textoValor(fila, moneda)}${fila.parcial ? ", intervalo parcial" : ""}`;
  };

  return (
    <Tarjeta
      className={className}
      rotulo={`Colocación · ${NOMBRES_UNIDAD[agrupacion].porUnidad}`}
      titulo="Evolución del periodo"
      idTitulo="titulo-evolucion"
      fallo={estado.falloDe("evolucion")}
      acciones={
        <>
          {datos && <SelectorTipo tipo={tipo} alElegir={setTipo} />}
          {datos && alExportar && (
            <Button size="sm" radius="full" variant="flat" startContent={<FileDown className="h-4 w-4" aria-hidden />} onPress={alExportar}>
              Exportar
            </Button>
          )}
          <BotonRecarga
            titulo="Evolución del periodo"
            alPulsar={() => estado.recargar("evolucion")}
            cargando={evolucion.estado === "cargando"}
          />
          {datos && <BotonTabla activo={verTabla} alPulsar={() => setVerTabla((v) => !v)} />}
        </>
      }
    >
      {evolucion.reintento && <AvisoReintento reintento={evolucion.reintento} decision={evolucion.decision} />}
      {!datos ? (
        evolucion.estado === "error" && evolucion.decision ? (
          <AvisoPanel decision={evolucion.decision} alReintentar={() => estado.recargar("evolucion")} />
        ) : (
          <div className="flex flex-col gap-6">
            <EsqueletoGrafica alto={200} />
            <EsqueletoGrafica alto={150} />
          </div>
        )
      ) : (
        <CapaRecarga activa={evolucion.estado === "cargando"} llenar>
          {evolucion.estado === "error" && evolucion.decision && (
            <AvisoEnLinea decision={evolucion.decision} alReintentar={() => estado.recargar("evolucion")} />
          )}
          {/* Lectura del punto activo: los mismos valores que el tooltip, sin depender de él. */}
          <div className="mb-3 flex min-h-[44px] flex-wrap items-center gap-x-4 gap-y-1 rounded-2xl bg-default-100/60 px-4 py-2 text-sm dark:bg-default-100/30" aria-hidden>
            {filaActiva ? (
              <>
                <span className="font-semibold">{filaActiva.etiqueta}</span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full" style={{ background: colores.primaria }} />
                  <span className="font-semibold">{formatearEntero(filaActiva.creditos)}</span>
                  <span className="text-default-500">{filaActiva.creditos === 1 ? "crédito" : "créditos"}</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-0.5 w-3 rounded-full" style={{ background: colores.secundaria }} />
                  <span className="font-semibold">{textoValor(filaActiva, moneda)}</span>
                  {filaActiva.conMonto > 0 && filaActiva.conMonto < filaActiva.creditos && (
                    <span className="text-default-500">({filaActiva.conMonto} con importe)</span>
                  )}
                </span>
                {filaActiva.parcial && (
                  <span className="text-xs text-default-500">Parcial: {formatearRango(filaActiva.inicio, filaActiva.fin)}</span>
                )}
                {seleccion === activo && <span className="text-xs font-medium text-primary-600 dark:text-primary">Seleccionado</span>}
              </>
            ) : (
              <span className="text-default-500">Pulsa un punto, o enfócalo con las flechas y pulsa Enter, para ver sus créditos.</span>
            )}
          </div>

          <div ref={lienzo} className="flex min-h-0 flex-1 flex-col">
          <GraficaNavegable
            cantidad={filas.length}
            foco={foco}
            alEnfocar={setFoco}
            alElegir={estado.seleccionarIntervalo}
            etiqueta={`Evolución ${porUnidad}: créditos y valor desembolsado`}
            describir={describir}
            className="flex min-h-0 flex-1 flex-col"
          >
            {tipo === "columnas" && (
              <>
                <p data-captura-texto className="mb-1 text-xs font-medium text-default-500">{etiquetaConteo(criterio)} (créditos)</p>
                <Lienzo minimo={170} className="flex-[3_1_0%]">
                  <GraficaColumnas
                    datos={puntosCreditos}
                    colores={colores}
                    color={colores.primaria}
                    alto="100%"
                    nombreSerie="créditos"
                    formatoValor={formatoCreditos}
                    formatoEje={formatoEjeCreditos}
                    seleccion={seleccion}
                    alPasar={setFoco}
                    alElegir={estado.seleccionarIntervalo}
                    mostrarEjeX={false}
                    syncId="evolucion-colocacion"
                    anchoEjeY={84}
                  />
                </Lienzo>
                <p data-captura-texto className="mb-1 mt-4 text-xs font-medium text-default-500">Valor desembolsado ({unidadMoneda})</p>
                <Lienzo minimo={150} className="flex-[2_1_0%]">
                  <GraficaArea
                    datos={puntosValor}
                    colores={colores}
                    color={colores.secundaria}
                    alto="100%"
                    nombreSerie={unidadMoneda}
                    formatoValor={formatoValor}
                    formatoEje={formatoEjeValor}
                    seleccion={seleccion}
                    foco={foco}
                    alPasar={setFoco}
                    alElegir={estado.seleccionarIntervalo}
                    syncId="evolucion-colocacion"
                    anchoEjeY={84}
                  />
                </Lienzo>
              </>
            )}

            {tipo === "barras" && (
              <div className="grid min-h-0 flex-1 grid-cols-1 gap-6 xl:grid-cols-2">
                {[
                  { titulo: `${etiquetaConteo(criterio)} (créditos)`, puntos: puntosCreditos, color: colores.primaria, nombre: "créditos", formato: formatoCreditos, eje: formatoEjeCreditos },
                  { titulo: `Valor desembolsado (${unidadMoneda})`, puntos: puntosValor, color: colores.secundaria, nombre: unidadMoneda, formato: formatoValor, eje: formatoEjeValor },
                ].map((panel) => (
                  <div key={panel.nombre} className="flex min-h-0 flex-col">
                    <p data-captura-texto className="mb-1 text-xs font-medium text-default-500">{panel.titulo}</p>
                    {filas.length > MAXIMO_BARRAS_SIN_DESPLAZAR ? (
                      // Alto fijo y desplazamiento propio; el hueco de la barra de
                      // desplazamiento queda reservado, así el ancho no oscila.
                      <div
                        className="overflow-y-auto overflow-x-hidden"
                        style={{ height: ALTO_BARRAS_CON_DESPLAZAMIENTO, scrollbarGutter: "stable" }}
                      >
                        <GraficaBarrasHorizontales
                          datos={panel.puntos}
                          colores={colores}
                          color={panel.color}
                          alto={altoBarras}
                          nombreSerie={panel.nombre}
                          formatoValor={panel.formato}
                          formatoEje={panel.eje}
                          seleccion={seleccion}
                          alPasar={setFoco}
                          alElegir={estado.seleccionarIntervalo}
                        />
                      </div>
                    ) : (
                      <Lienzo minimo={altoBarras} className="flex-1">
                        <GraficaBarrasHorizontales
                          datos={panel.puntos}
                          colores={colores}
                          color={panel.color}
                          alto="100%"
                          nombreSerie={panel.nombre}
                          formatoValor={panel.formato}
                          formatoEje={panel.eje}
                          seleccion={seleccion}
                          alPasar={setFoco}
                          alElegir={estado.seleccionarIntervalo}
                        />
                      </Lienzo>
                    )}
                  </div>
                ))}
              </div>
            )}

            {tipo === "circular" && (
              <div className="flex min-h-0 flex-1 flex-col gap-4">
                <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 sm:grid-cols-2">
                  <figure className="flex min-h-[230px] flex-col">
                    <figcaption data-captura-texto className="mb-1 text-xs font-medium text-default-500">{etiquetaConteo(criterio)} (créditos)</figcaption>
                    <Lienzo minimo={200} className="flex-1">
                      <GraficaCircular
                        porciones={porciones}
                        medida="creditos"
                        colores={colores}
                        total={formatearEntero(totalCreditos)}
                        unidad={totalCreditos === 1 ? "crédito" : "créditos"}
                        formatoValor={formatoCreditos}
                        marcada={porcionElegida}
                        alPasar={pasarPorcion}
                        alElegir={elegirPorcion}
                      />
                    </Lienzo>
                  </figure>
                  <figure className="flex min-h-[230px] flex-col">
                    <figcaption data-captura-texto className="mb-1 text-xs font-medium text-default-500">Valor desembolsado ({unidadMoneda})</figcaption>
                    <Lienzo minimo={200} className="flex-1">
                      <GraficaCircular
                        porciones={porciones}
                        medida="valor"
                        colores={colores}
                        total={moneda ? formatearMontoCompacto(totalValor, moneda) : SIN_IMPORTE}
                        unidad="desembolsado"
                        formatoValor={formatoValor}
                        marcada={porcionElegida}
                        alPasar={pasarPorcion}
                        alElegir={elegirPorcion}
                      />
                    </Lienzo>
                  </figure>
                </div>
                {/* Leyenda con valores: la identidad de cada porción nunca depende sólo del color. */}
                <ul className="grid grid-cols-1 gap-1 text-sm sm:grid-cols-2" aria-label="Porciones de la gráfica circular">
                  {porciones.map((porcion, i) => {
                    const parteCreditos = totalCreditos > 0 ? Math.round((porcion.creditos / totalCreditos) * 1000) / 10 : 0;
                    const parteValor = totalValor > 0 ? Math.round((porcion.valor / totalValor) * 1000) / 10 : 0;
                    const contenido = (
                      <>
                        <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: porcion.color }} aria-hidden />
                        <span className="min-w-0 flex-1 truncate">{porcion.etiqueta}</span>
                        <span className="shrink-0 tabular-nums">
                          <span className="font-semibold">{formatearEntero(porcion.creditos)}</span>
                          <span className="ml-1 text-xs text-default-500">{parteCreditos.toLocaleString("es-CO")}%</span>
                        </span>
                        <span className="hidden shrink-0 text-xs tabular-nums text-default-500 md:inline">
                          {moneda ? formatearMontoCompacto(porcion.valor, moneda) : "—"} · {parteValor.toLocaleString("es-CO")}%
                        </span>
                      </>
                    );
                    const clase = `flex w-full items-center gap-2 rounded-xl px-2 py-1.5 text-left transition-colors ${
                      porcionMarcada === i ? "bg-default-100 dark:bg-default-100/60" : ""
                    }`;
                    return (
                      <li key={porcion.clave}>
                        {porcion.indice !== null ? (
                          <button
                            type="button"
                            className={`${clase} outline-none hover:bg-default-100/70 focus-visible:ring-2 focus-visible:ring-focus`}
                            onClick={() => elegirPorcion(i)}
                            onMouseEnter={() => pasarPorcion(i)}
                            onMouseLeave={() => pasarPorcion(null)}
                            aria-pressed={seleccion === porcion.indice}
                          >
                            {contenido}
                          </button>
                        ) : (
                          <div className={clase} title="Periodos agrupados: elígelos en Columnas o Barras">
                            {contenido}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
                {filas.length > MAXIMO_PORCIONES && (
                  <p className="text-xs text-default-500">
                    Con más de {MAXIMO_PORCIONES} periodos, los de menos créditos se agrupan en «Otros». Para compararlos todos,
                    usa Barras.
                  </p>
                )}
              </div>
            )}
          </GraficaNavegable>
          </div>

          {verTabla && (
            <TablaValores
              titulo={`Evolución ${porUnidad}`}
              columnas={[
                { clave: "periodo", etiqueta: "Periodo" },
                { clave: "fechas", etiqueta: "Fechas" },
                { clave: "creditos", etiqueta: "Créditos", numerica: true },
                { clave: "valor", etiqueta: `Valor (${unidadMoneda})`, numerica: true },
              ]}
              filas={filas.map((fila) => ({
                periodo: `${fila.etiqueta}${fila.parcial ? " (parcial)" : ""}`,
                fechas: formatearRango(fila.inicio, fila.fin),
                creditos: formatearEntero(fila.creditos),
                valor: textoValor(fila, moneda),
              }))}
            />
          )}
        </CapaRecarga>
      )}
    </Tarjeta>
  );
}
