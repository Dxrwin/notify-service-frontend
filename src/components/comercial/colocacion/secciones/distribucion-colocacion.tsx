"use client";

// Reparto por asesor, universidad y su cruce (/solicitudes/distribucion).
//  - Las asignaciones pendientes o ambiguas se muestran con su etiqueta: nunca
//    se descartan créditos por no tener nombre resuelto.
//  - En «Asesores» y en «Cruce», pulsar un asesor filtra sólo la tabla del
//    desglose por ese asesor (en el cruce, sólo por el asesor de la fila).
//    Volver a pulsarlo quita el filtro.
//  - «Ver lista completa» abre la vista ampliada con todo el detalle.
//  - «Exportar» lo propone en el diálogo. El reparto es HTML, así que su
//    imagen se dibuja desde las mismas filas, colores y moneda que se ven.
import React from "react";
import { Button, Tab, Tabs } from "@heroui/react";
import { AlertTriangle, ArrowDown, FileDown, Filter, Maximize2, X } from "lucide-react";
import { formatearEntero, formatearMonto, nombreMoneda } from "@/src/lib/comercial/presentacion/formato";
import { formatearRango } from "@/src/lib/comercial/calculos/calendario";
import { dibujarRanking } from "@/src/lib/comercial/exportacion/captura";
import { TITULOS_FUENTE_REPARTO, type FuenteReparto } from "@/src/lib/comercial/exportacion/manifiesto";
import { esperarGrafica } from "../exportacion/esperar-grafica";
import { desembolsoEn } from "@/src/lib/comercial/calculos/metricas";
import { gruposReparto, mismoAsesor, type AsesorFiltrable, type VistaReparto } from "@/src/lib/comercial/calculos/reparto";
import { BarrasRanking, type FilaRanking } from "../../graficas/barras-ranking";
import {
  AvisoEnLinea,
  AvisoPanel,
  AvisoReintento,
  BotonRecarga,
  BotonRedondo,
  CapaRecarga,
  EsqueletoFilas,
  Tarjeta,
} from "../../compartidos/piezas";
import { RepartoCompleto } from "./reparto-completo";
import type { EstadoColocacion } from "../../hooks/use-colocacion";
import { useColoresGrafica } from "../../hooks/use-colores-grafica";

const MAXIMO_VISIBLE = 8;

function irATabla() {
  document.getElementById("titulo-desglose")?.scrollIntoView({ behavior: "smooth", block: "start" });
}

const VISTA_DE_FUENTE: Record<FuenteReparto, VistaReparto> = {
  asesores: "asesores",
  universidades: "universidades",
  asesores_universidades: "cruce",
};

export function DistribucionColocacion({
  estado,
  className = "",
  alExportar,
}: {
  estado: EstadoColocacion;
  className?: string;
  alExportar?: () => void;
}) {
  const colores = useColoresGrafica();
  const { distribucion, moneda, tabla } = estado;
  const [vista, setVista] = React.useState<VistaReparto>("asesores");
  const [completa, setCompleta] = React.useState(false);
  const datos = distribucion.datos;
  const criterio = datos?.filtros.criterio_fecha ?? "desembolso";
  const fallo = estado.falloDe("distribucion");

  const grupos = React.useMemo(() => (datos ? gruposReparto(datos, vista, criterio) : []), [criterio, datos, vista]);
  const asesorPorClave = React.useMemo(
    () => new Map<string, AsesorFiltrable>(grupos.flatMap((g) => (g.asesor ? [[g.clave, g.asesor] as const] : []))),
    [grupos],
  );
  const filas: FilaRanking[] = React.useMemo(() => {
    if (!datos) return [];
    const valor = (totales: (typeof grupos)[number]["totales"]) => {
      const d = desembolsoEn(totales, moneda);
      return d ? formatearMonto(d.sumatoria, d.moneda) : undefined;
    };
    const visibles: FilaRanking[] = grupos.slice(0, MAXIMO_VISIBLE).map((g) => ({
      clave: g.clave,
      nombre: g.nombre,
      cantidad: g.cantidad,
      parte: g.parte,
      detalle: valor(g.totales),
      aviso: g.aviso ?? undefined,
      elegible: vista !== "universidades" && g.asesor !== null,
      elegida: vista !== "universidades" && mismoAsesor(g.asesor, tabla.asesor),
    }));
    const resto = grupos.slice(MAXIMO_VISIBLE);
    if (resto.length > 0) {
      visibles.push({
        clave: "__otros",
        nombre: `Otros (${resto.length})`,
        cantidad: resto.reduce((suma, g) => suma + g.cantidad, 0),
        parte: resto.reduce((suma, g) => suma + g.parte, 0),
      });
    }
    return visibles;
  }, [datos, grupos, moneda, tabla.asesor, vista]);

  // ── Captura para exportar ─────────────────────────────────────────────────
  const ultimoCambio = React.useRef(0);
  React.useEffect(() => {
    ultimoCambio.current = Date.now();
  }, [datos, moneda]);
  const vivo = React.useRef({ datos, moneda, cargando: false, color: colores.primaria });
  const cargandoReparto = distribucion.estado === "cargando";
  // Lo vigente, para leerlo al capturar (después del render).
  React.useEffect(() => {
    vivo.current = { datos, moneda, cargando: cargandoReparto, color: colores.primaria };
  });
  const { registrarCapturador } = estado;
  React.useEffect(
    () =>
      registrarCapturador("reparto", async (seleccion) => {
        await esperarGrafica(() => Boolean(vivo.current.datos) && !vivo.current.cargando, () => ultimoCambio.current);
        const { datos: actuales, moneda: monedaActual, color } = vivo.current;
        if (!actuales) throw new Error("El reparto todavía no está cargado.");
        const grupos = gruposReparto(actuales, VISTA_DE_FUENTE[seleccion.fuenteReparto], actuales.filtros.criterio_fecha);
        const maximo = Math.max(1, ...grupos.map((g) => g.cantidad));
        const visibles = grupos.slice(0, 15);
        return dibujarRanking(
          {
            titulo: TITULOS_FUENTE_REPARTO[seleccion.fuenteReparto],
            subtitulo: `${formatearRango(actuales.filtros.fecha_desde, actuales.filtros.fecha_hasta)} · créditos${
              monedaActual ? ` y valor en ${nombreMoneda(monedaActual)}` : ""
            }${grupos.length > visibles.length ? ` · los ${visibles.length} con más créditos de ${grupos.length}` : ""}`,
          },
          visibles.map((g) => {
            const d = desembolsoEn(g.totales, monedaActual);
            return {
              nombre: g.aviso ? `${g.nombre} (${g.aviso})` : g.nombre,
              cantidad: formatearEntero(g.cantidad),
              proporcion: g.cantidad / maximo,
              detalle: d ? formatearMonto(d.sumatoria, d.moneda) : undefined,
            };
          }),
          color,
        );
      }),
    [registrarCapturador],
  );

  const elegir = React.useCallback(
    (fila: FilaRanking) => {
      const asesor = asesorPorClave.get(fila.clave);
      if (asesor) estado.filtrarTablaPorAsesor(asesor);
    },
    [asesorPorClave, estado],
  );

  return (
    <Tarjeta
      className={className}
      rotulo="Atribución"
      titulo="Reparto de créditos"
      idTitulo="titulo-distribucion"
      fallo={fallo}
      acciones={
        <>
          {datos && alExportar && (
            <Button size="sm" radius="full" variant="flat" startContent={<FileDown className="h-4 w-4" aria-hidden />} onPress={alExportar}>
              Exportar
            </Button>
          )}
          <BotonRecarga
            titulo="Reparto de créditos"
            alPulsar={() => estado.recargar("distribucion")}
            cargando={distribucion.estado === "cargando"}
          />
          <BotonRedondo
            etiqueta="Ver lista completa del reparto"
            alPulsar={() => setCompleta(true)}
            deshabilitado={!datos}
            icono={<Maximize2 className="h-4 w-4" aria-hidden />}
          />
        </>
      }
    >
      {distribucion.reintento && <AvisoReintento reintento={distribucion.reintento} decision={distribucion.decision} />}
      {!datos ? (
        distribucion.estado === "error" && distribucion.decision ? (
          <AvisoPanel decision={distribucion.decision} alReintentar={() => estado.recargar("distribucion")} />
        ) : (
          <EsqueletoFilas filas={7} />
        )
      ) : (
        <CapaRecarga activa={distribucion.estado === "cargando"} llenar>
          {distribucion.estado === "error" && distribucion.decision && (
            <AvisoEnLinea decision={distribucion.decision} alReintentar={() => estado.recargar("distribucion")} />
          )}
          <Tabs
            aria-label="Reparto por"
            size="sm"
            radius="full"
            color="primary"
            selectedKey={vista}
            onSelectionChange={(v) => setVista(v as VistaReparto)}
            classNames={{ base: "mb-3", tabList: "bg-default-100/80" }}
          >
            <Tab key="asesores" title="Asesores" />
            <Tab key="universidades" title="Universidades" />
            <Tab key="cruce" title="Cruce" />
          </Tabs>

          {tabla.asesor ? (
            <div
              className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-primary/10 px-3 py-2 text-xs"
              role="status"
            >
              <span className="flex min-w-0 items-center gap-1.5">
                <Filter className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden />
                <span className="truncate">
                  Tabla filtrada por <span className="font-semibold">{tabla.asesor.nombre}</span>
                </span>
              </span>
              <span className="flex gap-1">
                <Button size="sm" radius="full" variant="light" className="h-7 min-w-0 px-2" onPress={irATabla} startContent={<ArrowDown className="h-3.5 w-3.5" aria-hidden />}>
                  Ver
                </Button>
                <Button
                  size="sm"
                  radius="full"
                  variant="light"
                  className="h-7 min-w-0 px-2"
                  onPress={() => estado.cambiarTabla({ asesor: null })}
                  startContent={<X className="h-3.5 w-3.5" aria-hidden />}
                >
                  Quitar
                </Button>
              </span>
            </div>
          ) : (
            vista !== "universidades" && (
              <p className="mb-3 text-xs text-default-500">Pulsa un asesor para ver sólo sus créditos en la tabla.</p>
            )
          )}

          {filas.length === 0 || filas.every((f) => f.cantidad === 0) ? (
            <p className="py-8 text-center text-sm text-default-500">Sin créditos en este rango: 0 créditos.</p>
          ) : (
            <BarrasRanking
              key={vista}
              filas={filas}
              color={colores.primaria}
              etiqueta={`Créditos por ${vista === "cruce" ? "asesor y universidad" : vista === "asesores" ? "asesor" : "universidad"}`}
              formatoCantidad={(n) => formatearEntero(n)}
              alElegir={elegir}
            />
          )}

          {/* Pie de la tarjeta: abajo del todo cuando la fila es más alta que la lista. */}
          <div className="mt-auto flex flex-col">
          {filas.some((f) => f.clave === "__otros") && (
            <Button size="sm" radius="full" variant="flat" className="mt-3 self-start" onPress={() => setCompleta(true)} startContent={<Maximize2 className="h-3.5 w-3.5" aria-hidden />}>
              Ver lista completa
            </Button>
          )}

          {datos.advertencias.length > 0 && (
            <ul className="mt-4 flex flex-col gap-1.5 border-t border-default-100 pt-3 text-xs text-default-500">
              {datos.advertencias.map((aviso) => (
                <li key={aviso.codigo} className="flex items-start gap-1.5">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" aria-hidden />
                  <span>
                    {aviso.mensaje}
                    {aviso.cantidad > 0 && ` (${formatearEntero(aviso.cantidad)})`}
                  </span>
                </li>
              ))}
            </ul>
          )}
          </div>
          <RepartoCompleto
            abierta={completa}
            alCerrar={() => setCompleta(false)}
            datos={datos}
            moneda={moneda}
            vistaInicial={vista}
            asesorTabla={tabla.asesor}
            alFiltrarAsesor={(asesor) => {
              estado.filtrarTablaPorAsesor(asesor);
              setCompleta(false);
              setTimeout(irATabla, 350);
            }}
          />
        </CapaRecarga>
      )}
    </Tarjeta>
  );
}
