"use client";

// Indicadores de «Colocación»: créditos desembolsados y valor desembolsado,
// cada uno con su unidad. El valor es por moneda (nunca se suman divisas) y
// dice cuántos créditos aportaron importe. «↗» abre la vista ampliada.
import React from "react";
import { Button, Modal, ModalBody, ModalContent, ModalFooter, ModalHeader, Skeleton, Tab, Tabs } from "@heroui/react";
import type { CriterioFecha, EvolucionSolicitudes, TotalesSolicitudes } from "@/src/types/comercial";
import { NOMBRES_UNIDAD, formatearRango } from "@/src/lib/comercial/calculos/calendario";
import {
  formatearDecimal,
  formatearEntero,
  formatearMonto,
  nombreMoneda,
  pluralCreditos,
} from "@/src/lib/comercial/presentacion/formato";
import { conteoPrincipal, desembolsoEn, etiquetaConteo, monedasDe } from "@/src/lib/comercial/calculos/metricas";
import type { DecisionComercial } from "@/src/lib/comercial/api/errores-comercial";
import {
  Aparecer,
  AvisoEnLinea,
  AvisoPanel,
  AvisoReintento,
  BotonRecarga,
  BotonRedondo,
  CapaRecarga,
  Cifra,
  MarcaFallo,
  Pildora,
  SUPERFICIE_TARJETA,
  anilloFallo,
} from "../../compartidos/piezas";
import type { EstadoColocacion } from "../../hooks/use-colocacion";

function ValorMoneda({ totales, moneda, criterio }: { totales: TotalesSolicitudes; moneda: string | null; criterio: CriterioFecha }) {
  const conteo = conteoPrincipal(totales, criterio);
  const desembolso = desembolsoEn(totales, moneda);
  if (!desembolso) {
    // Sin créditos el valor es cero; con créditos pero sin importes, no hay cifra que dar.
    return <>{conteo === 0 ? formatearMonto("0", moneda ?? "COP") : "Sin importe disponible"}</>;
  }
  return <>{formatearMonto(desembolso.sumatoria, desembolso.moneda)}</>;
}

function Dato({ rotulo, valor }: { rotulo: string; valor: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1 rounded-2xl bg-default-100/70 p-3.5 dark:bg-default-100/40">
      <span className="text-xs text-default-500">{rotulo}</span>
      <span className="text-lg font-semibold leading-tight">{valor}</span>
    </div>
  );
}

function VistaAmpliada({
  abierta,
  alCerrar,
  evolucion,
  moneda,
}: {
  abierta: boolean;
  alCerrar: () => void;
  evolucion: EvolucionSolicitudes;
  moneda: string | null;
}) {
  const { filtros } = evolucion;
  const criterio = filtros.criterio_fecha;
  const unidad = NOMBRES_UNIDAD[filtros.agrupacion].singular.toLowerCase();
  const d = desembolsoEn(evolucion, moneda);
  const e = evolucion.estadisticas_cantidades;

  return (
    <Modal isOpen={abierta} onOpenChange={(abrir) => !abrir && alCerrar()} size="2xl" scrollBehavior="inside" backdrop="blur" placement="center">
      <ModalContent>
        <ModalHeader className="flex flex-col gap-1">
          <span className="text-xs font-semibold uppercase tracking-wide text-primary-600 dark:text-primary">
            Colocación · vista ampliada
          </span>
          <span className="text-xl">{etiquetaConteo(criterio)} y valor</span>
          <span className="text-sm font-normal text-default-500">
            Estadísticas del rango completo. Las cantidades diarias incluyen los días sin créditos; los importes se
            calculan sólo sobre créditos con importe válido, por moneda.
          </span>
        </ModalHeader>
        <ModalBody className="gap-5">
          <section aria-label="Cantidades">
            <h4 className="mb-2 text-sm font-medium text-default-600">Cantidades</h4>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <Dato rotulo={etiquetaConteo(criterio)} valor={formatearEntero(conteoPrincipal(evolucion, criterio))} />
              <Dato rotulo="Total de solicitudes" valor={formatearEntero(evolucion.total_solicitudes)} />
              <Dato rotulo="Hoy en estado Desembolsado" valor={formatearEntero(evolucion.total_solicitudes_desembolsados)} />
              <Dato rotulo="Ritmo diario promedio" valor={formatearDecimal(evolucion.ritmo_diario_promedio)} />
              <Dato
                rotulo={`Promedio por ${unidad} (${evolucion.periodos_considerados})`}
                valor={formatearDecimal(evolucion.colocacion_promedio_cantidad)}
              />
              <Dato
                rotulo="Mediana y modas diarias"
                valor={`${formatearDecimal(e.mediana)} · ${e.modas.length ? e.modas.join(", ") : "—"}`}
              />
            </div>
          </section>

          <section aria-label="Dinero">
            <h4 className="mb-2 text-sm font-medium text-default-600">
              Dinero {moneda ? `(${nombreMoneda(moneda)})` : ""}
            </h4>
            {d ? (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <Dato rotulo="Valor desembolsado" valor={formatearMonto(d.sumatoria, d.moneda)} />
                <Dato rotulo="Ticket promedio" valor={formatearMonto(d.ticket_promedio, d.moneda)} />
                <Dato rotulo="Ticket mediana" valor={formatearMonto(d.ticket_mediana, d.moneda)} />
                <Dato
                  rotulo="Ticket más frecuente"
                  valor={d.ticket_modas.length ? d.ticket_modas.map((m) => formatearMonto(m, d.moneda)).join(" · ") : "Sin repeticiones"}
                />
                <Dato rotulo={`Colocación promedio por ${unidad}`} valor={formatearMonto(d.colocacion_promedio, d.moneda)} />
                <Dato
                  rotulo="Créditos con importe"
                  valor={`${formatearEntero(d.cantidad_con_monto)}${d.cantidad_sin_datos_suficientes ? ` · ${formatearEntero(d.cantidad_sin_datos_suficientes)} sin datos` : ""}`}
                />
              </div>
            ) : (
              <p className="text-sm text-default-500">Sin importe disponible en este rango.</p>
            )}
          </section>

          {evolucion.totales_por_estado.length > 0 && (
            <section aria-label="Por estado actual">
              <h4 className="mb-2 text-sm font-medium text-default-600">Por estado actual</h4>
              <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {evolucion.totales_por_estado
                  .filter((estado) => estado.cantidad > 0)
                  .sort((a, b) => b.cantidad - a.cantidad)
                  .map((estado) => (
                    <li key={estado.codigo} className="flex items-center justify-between rounded-xl border border-default-100 px-3 py-2 text-sm">
                      <span className="capitalize">{estado.nombre.toLowerCase()}</span>
                      <span className="font-semibold tabular-nums">{formatearEntero(estado.cantidad)}</span>
                    </li>
                  ))}
              </ul>
            </section>
          )}
        </ModalBody>
        <ModalFooter className="items-center justify-between border-t border-default-100">
          <span className="text-xs text-default-500">
            Filtro activo: {formatearRango(filtros.fecha_desde, filtros.fecha_hasta)} · {NOMBRES_UNIDAD[filtros.agrupacion].porUnidad}
          </span>
          <Button radius="full" color="primary" onPress={alCerrar}>
            Listo
          </Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
}

export function IndicadoresColocacion({ estado }: { estado: EstadoColocacion }) {
  const { evolucion, moneda, setMoneda } = estado;
  const [ampliada, setAmpliada] = React.useState(false);
  const datos = evolucion.datos;
  const fallo = estado.falloDe("indicadores");
  const recarga = (
    <BotonRecarga titulo="Indicadores" alPulsar={() => estado.recargar("indicadores")} cargando={evolucion.estado === "cargando"} />
  );
  // La marca de fallo sólo ocupa espacio cuando hay un fallo.
  const encabezado = fallo ? (
    <div className="col-span-full -mb-2 flex min-h-5 items-center gap-2">
      <h3 id="titulo-indicadores" className="sr-only">
        Indicadores
      </h3>
      <MarcaFallo fallo={fallo} />
    </div>
  ) : (
    <h3 id="titulo-indicadores" className="sr-only">
      Indicadores
    </h3>
  );
  const avisos = (
    <>
      {evolucion.reintento && (
        <div className="col-span-full">
          <AvisoReintento reintento={evolucion.reintento} decision={evolucion.decision} />
        </div>
      )}
      {datos && evolucion.estado === "error" && evolucion.decision && (
        <div className="col-span-full">
          <AvisoEnLinea decision={evolucion.decision} alReintentar={() => estado.recargar("indicadores")} />
        </div>
      )}
    </>
  );

  if (!datos) {
    const error = evolucion.estado === "error" && evolucion.decision;
    return (
      <div
        className={`${SUPERFICIE_TARJETA} relative grid grid-cols-1 gap-6 p-5 sm:grid-cols-2 sm:p-6 ${anilloFallo(fallo)}`}
        role={error ? undefined : "status"}
        aria-label={error ? undefined : "Cargando indicadores"}
      >
        <div className="absolute right-4 top-4">{recarga}</div>
        {encabezado}
        {avisos}
        {error ? (
          <div className="col-span-full">
            <AvisoPanel decision={evolucion.decision as DecisionComercial} alReintentar={() => estado.recargar("indicadores")} />
          </div>
        ) : (
          [0, 1].map((i) => (
            <div key={i} className="flex flex-col gap-2">
              <Skeleton className="h-4 w-36 rounded-md" />
              <Skeleton className="h-12 w-52 rounded-xl" />
              <Skeleton className="h-5 w-40 rounded-full" />
            </div>
          ))
        )}
      </div>
    );
  }

  const criterio = datos.filtros.criterio_fecha;
  const conteo = conteoPrincipal(datos, criterio);
  const monedas = monedasDe(datos);
  const d = desembolsoEn(datos, moneda);
  const unidad = NOMBRES_UNIDAD[datos.filtros.agrupacion].singular.toLowerCase();

  return (
    <CapaRecarga activa={evolucion.estado === "cargando"}>
      <Aparecer>
        {/* Créditos pegado a la izquierda, valor pegado a la derecha y las acciones
            en su propia columna, para que nunca se monten sobre las cifras. */}
        <div
          className={`${SUPERFICIE_TARJETA} relative grid grid-cols-1 gap-6 p-5 transition-shadow duration-300 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-center sm:gap-x-8 sm:p-6 ${anilloFallo(fallo)}`}
        >
          {encabezado}
          {avisos}
          <div className="min-w-0 pr-24 sm:pr-0">
          <Cifra
            rotulo={`${etiquetaConteo(criterio)} (créditos)`}
            valor={formatearEntero(conteo)}
            grande
            pildoras={
              <>
                <Pildora>{formatearDecimal(datos.ritmo_diario_promedio)} al día</Pildora>
                <Pildora>
                  {formatearDecimal(datos.colocacion_promedio_cantidad)} por {unidad}
                </Pildora>
              </>
            }
          />
          </div>
          <div className="flex min-w-0 flex-col gap-2 sm:items-end">
            <Cifra
              rotulo={`Valor desembolsado${moneda ? ` (${nombreMoneda(moneda)})` : ""}`}
              valor={<ValorMoneda totales={datos} moneda={moneda} criterio={criterio} />}
              grande
              alinear="fin"
              pildoras={
                d && (
                  <Pildora>
                    {pluralCreditos(d.cantidad_con_monto)} con importe de {formatearEntero(conteo)}
                  </Pildora>
                )
              }
            />
            {monedas.length > 1 && (
              <Tabs
                aria-label="Moneda"
                size="sm"
                radius="full"
                color="primary"
                selectedKey={moneda ?? monedas[0]}
                onSelectionChange={(m) => setMoneda(String(m))}
                classNames={{ tabList: "bg-default-100/80" }}
              >
                {monedas.map((m) => (
                  <Tab key={m} title={nombreMoneda(m)} />
                ))}
              </Tabs>
            )}
          </div>
          <div className="absolute right-4 top-4 flex items-center gap-2 sm:static sm:flex-col sm:self-center">
            {recarga}
            <BotonRedondo etiqueta="Ver vista ampliada de los indicadores" alPulsar={() => setAmpliada(true)} />
          </div>
        </div>
      </Aparecer>
      <VistaAmpliada abierta={ampliada} alCerrar={() => setAmpliada(false)} evolucion={datos} moneda={moneda} />
    </CapaRecarga>
  );
}
