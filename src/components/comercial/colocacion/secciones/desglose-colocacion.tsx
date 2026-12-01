"use client";

// Desglose paginado (/solicitudes) y exportación (/solicitudes/exportar).
//  - Sin intervalo: todo el rango. Con intervalo: sólo sus fechas; «Ver todo
//    el rango» vuelve atrás.
//  - Paginar conserva los totales: el total viene del rango, no de la página.
//  - Un crédito con advertencias se mantiene y se señala lo que no se completó.
//  - Filtros propios (asesor, universidad, estado preparado), orden del
//    servidor y filas por página en `HerramientasTabla`. Asesor y universidad
//    se presentan según su `resolucion`: nunca se piden nombres por fila.
//  - Cada fila se puede marcar para «Filas seleccionadas» al exportar; la
//    selección se vacía al cambiar los filtros de la tabla.
//  - La tabla llega sin enriquecer; al expandir una fila se pide su detalle a
//    la misma versión preparada. El importe desembolsado es el del resumen,
//    el mismo que suman los indicadores.
//  - Cada exportación muestra junto al botón las fechas efectivas que lleva.
import React from "react";
import { Button, Checkbox, Chip, Pagination, Select, SelectItem, Skeleton, Tooltip } from "@heroui/react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { AlertTriangle, ChevronDown, Download, FileDown, Layers } from "lucide-react";
import type {
  AdvertenciaComercial,
  CreditoComercial,
  DetalleConsulta,
  FormatoExportacion,
} from "@/src/types/comercial";
import { etiquetaIntervalo, formatearInstante, formatearRango } from "@/src/lib/comercial/calculos/calendario";
import { formatearEntero, formatearMonto, pluralCreditos } from "@/src/lib/comercial/presentacion/formato";
import { avisoReferencia, nombreReferencia, presentarUniversidad } from "@/src/lib/comercial/calculos/metricas";
import { HerramientasTabla } from "./herramientas-tabla";
import { AvisoEnLinea, AvisoPanel, AvisoReintento, BotonRecarga, CapaRecarga, EsqueletoFilas, Tarjeta } from "../../compartidos/piezas";
import type { AlcanceExportacion, EstadoColocacion, Panel } from "../../hooks/use-colocacion";

type PanelDetalle = Panel<DetalleConsulta> | undefined;

const FORMATOS: { valor: FormatoExportacion; texto: string }[] = [
  { valor: "xlsx", texto: "Excel (.xlsx)" },
  { valor: "csv", texto: "CSV (.csv)" },
  { valor: "html", texto: "Informe (.html)" },
];

function identificador(credito: CreditoComercial): string {
  return credito.referencia ?? credito.consecutivo ?? credito.id_credito.slice(0, 8);
}

function Detalle({ etiqueta, valor }: { etiqueta: string; valor: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col">
      <dt className="text-xs text-default-500">{etiqueta}</dt>
      <dd className="break-words text-sm">{valor ?? <span className="text-default-400">Sin dato</span>}</dd>
    </div>
  );
}

function DatoPendiente() {
  return <Skeleton className="mt-1 h-4 w-28 rounded-md" />;
}

function DetalleCredito({
  resumen,
  panel,
  advertencias,
  alReintentar,
}: {
  resumen: CreditoComercial;
  panel: PanelDetalle;
  advertencias: AdvertenciaComercial[];
  alReintentar: () => void;
}) {
  const enriquecido = panel?.datos?.credito;
  // El detalle completa la fila; el importe desembolsado sigue siendo el del resumen.
  const credito: CreditoComercial = enriquecido
    ? { ...enriquecido, monto_desembolsado: resumen.monto_desembolsado }
    : resumen;
  const cargando = panel?.estado === "cargando" && !enriquecido;
  const avisos = React.useMemo(() => {
    const vistos = new Set<string>();
    return [...advertencias, ...(panel?.datos?.advertencias ?? [])].filter((aviso) => {
      const clave = `${aviso.codigo}|${aviso.mensaje}`;
      if (vistos.has(clave)) return false;
      vistos.add(clave);
      return true;
    });
  }, [advertencias, panel]);
  const moneda = credito.linea.moneda ?? "DESCONOCIDA";
  const pendiente = (valor: React.ReactNode) => (cargando ? <DatoPendiente /> : valor);

  return (
    <div className="flex flex-col gap-3 rounded-2xl bg-default-50 p-4 dark:bg-default-100/40" aria-busy={cargando || undefined}>
      {panel?.estado === "error" && panel.decision && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="flex items-start gap-1.5 text-danger">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
            {panel.decision.titulo}. {panel.decision.mensaje}
          </span>
          {panel.decision.reintentable && (
            <Button size="sm" radius="full" variant="flat" color="danger" onPress={alReintentar}>
              Reintentar
            </Button>
          )}
        </div>
      )}
      {avisos.length > 0 && (
        <ul className="flex flex-col gap-1 text-xs text-warning-700 dark:text-warning-500">
          {avisos.map((aviso, i) => (
            <li key={i} className="flex items-start gap-1.5">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
              {aviso.mensaje}
            </li>
          ))}
        </ul>
      )}
      <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3 lg:grid-cols-4">
        <Detalle etiqueta="Línea" valor={pendiente(credito.linea.nombre)} />
        <Detalle etiqueta="Fecha de creación" valor={formatearInstante(credito.fecha_creacion)} />
        <Detalle etiqueta="Fecha de desembolso" valor={formatearInstante(credito.fecha_desembolso)} />
        <Detalle etiqueta="Estado actual" valor={<span className="capitalize">{credito.estado.nombre.toLowerCase()}</span>} />
        <Detalle etiqueta="Monto solicitado" valor={pendiente(formatearMonto(credito.monto_solicitado, moneda))} />
        <Detalle etiqueta="Desembolso previsto" valor={pendiente(formatearMonto(credito.monto_desembolso_previsto, moneda))} />
        <Detalle etiqueta="Monto desembolsado" valor={formatearMonto(credito.monto_desembolsado, moneda)} />
        <Detalle etiqueta="Referencia / consecutivo" valor={[credito.referencia, credito.consecutivo].filter(Boolean).join(" · ") || null} />
        <Detalle etiqueta="Documento del titular" valor={pendiente(credito.titular.documento)} />
        <Detalle etiqueta="Teléfono del titular" valor={pendiente(credito.titular.telefono)} />
        <Detalle etiqueta="Correo del titular" valor={pendiente(credito.titular.correo)} />
        <Detalle etiqueta="Identificador" valor={<span className="font-mono text-xs">{credito.id_credito}</span>} />
      </dl>
    </div>
  );
}

/** Nombre según la resolución; el aviso (código sin nombre, ambiguo…) va debajo. */
function Asignacion({ nombre, aviso }: { nombre: string; aviso: string | null }) {
  return (
    <span className="flex min-w-0 flex-col">
      <span className="truncate">{nombre}</span>
      {aviso && <span className="text-[11px] text-warning-600 dark:text-warning-500">{aviso}</span>}
    </span>
  );
}

function FilaCredito({
  retraso = 0,
  credito,
  advertencias,
  detalle,
  alReintentar,
  criterio,
  abierta,
  alAlternar,
  marcada,
  alMarcar,
}: {
  credito: CreditoComercial;
  advertencias: AdvertenciaComercial[];
  detalle: PanelDetalle;
  alReintentar: () => void;
  criterio: "desembolso" | "creacion";
  abierta: boolean;
  alAlternar: () => void;
  marcada: boolean;
  alMarcar: () => void;
  /** Retraso de la entrada escalonada (ms). */
  retraso?: number;
}) {
  const reducir = useReducedMotion();
  const idDetalle = `detalle-${credito.id_credito}`;
  const moneda = credito.linea.moneda ?? "DESCONOCIDA";
  const fecha = criterio === "creacion" ? credito.fecha_creacion : credito.fecha_desembolso;
  const universidad = presentarUniversidad(credito.universidad);

  return (
    <>
      <tr
        className={`fila-aparece border-t border-default-100 transition-colors hover:bg-default-50/70 ${abierta || marcada ? "bg-default-50/70" : ""}`}
        style={{ animationDelay: `${retraso}ms` }}
      >
        <td className="w-8 py-2.5 pl-3">
          <Checkbox
            size="sm"
            isSelected={marcada}
            onValueChange={alMarcar}
            aria-label={`Seleccionar el crédito ${identificador(credito)} para exportar`}
          />
        </td>
        <td className="w-10 py-2.5">
          <Button
            isIconOnly
            size="sm"
            variant="light"
            radius="full"
            aria-expanded={abierta}
            aria-controls={idDetalle}
            aria-label={`${abierta ? "Ocultar" : "Ver"} detalle del crédito ${identificador(credito)}`}
            onPress={alAlternar}
          >
            <ChevronDown className={`h-4 w-4 transition-transform duration-200 ${abierta ? "rotate-180" : ""}`} aria-hidden />
          </Button>
        </td>
        <th scope="row" className="px-3 py-2.5 text-left font-medium">
          <span className="flex items-center gap-1.5">
            {identificador(credito)}
            {advertencias.length > 0 && (
              <Tooltip content="Algunos datos no se pudieron completar">
                <AlertTriangle className="h-3.5 w-3.5 text-warning" aria-label="Datos incompletos" />
              </Tooltip>
            )}
          </span>
        </th>
        <td className="max-w-[12rem] px-3 py-2.5">
          <span className="block truncate">{credito.titular.nombre ?? <span className="text-default-400">Sin dato</span>}</span>
        </td>
        <td className="max-w-[12rem] px-3 py-2.5">
          <Asignacion nombre={nombreReferencia(credito.asesor, "Asesor")} aviso={avisoReferencia(credito.asesor)} />
        </td>
        <td className="max-w-[12rem] px-3 py-2.5">
          <Asignacion nombre={universidad.nombre} aviso={universidad.aviso} />
        </td>
        <td className="px-3 py-2.5">
          <Chip size="sm" variant="flat" className="capitalize">
            {credito.estado.nombre.toLowerCase()}
          </Chip>
        </td>
        <td className="whitespace-nowrap px-3 py-2.5 text-default-600">{formatearInstante(fecha) ?? "—"}</td>
        <td className="whitespace-nowrap px-3 py-2.5 pr-4 text-right tabular-nums">{formatearMonto(credito.monto_desembolsado, moneda)}</td>
      </tr>
      <tr id={idDetalle} hidden={!abierta}>
        <td colSpan={9} className="px-3 pb-3">
          <AnimatePresence initial={false}>
            {abierta && (
              <motion.div
                initial={reducir ? false : { opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.2 }}
                className="overflow-hidden"
              >
                <DetalleCredito resumen={credito} panel={detalle} advertencias={advertencias} alReintentar={alReintentar} />
              </motion.div>
            )}
          </AnimatePresence>
        </td>
      </tr>
    </>
  );
}

function TarjetaCredito({
  retraso = 0,
  credito,
  advertencias,
  detalle,
  alReintentar,
  criterio,
  abierta,
  alAlternar,
  marcada,
  alMarcar,
}: {
  credito: CreditoComercial;
  advertencias: AdvertenciaComercial[];
  detalle: PanelDetalle;
  alReintentar: () => void;
  criterio: "desembolso" | "creacion";
  abierta: boolean;
  alAlternar: () => void;
  marcada: boolean;
  alMarcar: () => void;
  /** Retraso de la entrada escalonada (ms). */
  retraso?: number;
}) {
  const moneda = credito.linea.moneda ?? "DESCONOCIDA";
  const fecha = criterio === "creacion" ? credito.fecha_creacion : credito.fecha_desembolso;
  return (
    <li className="fila-aparece flex flex-col gap-2 border-t border-default-100 py-3 first:border-t-0" style={{ animationDelay: `${retraso}ms` }}>
      <Checkbox
        size="sm"
        isSelected={marcada}
        onValueChange={alMarcar}
        aria-label={`Seleccionar el crédito ${identificador(credito)} para exportar`}
        classNames={{ label: "text-xs text-default-500" }}
      >
        Seleccionar para exportar
      </Checkbox>
      <button
        type="button"
        onClick={alAlternar}
        aria-expanded={abierta}
        className="flex w-full items-start justify-between gap-3 rounded-xl text-left outline-none focus-visible:ring-2 focus-visible:ring-focus"
      >
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="flex items-center gap-1.5 font-medium">
            {identificador(credito)}
            {advertencias.length > 0 && <AlertTriangle className="h-3.5 w-3.5 text-warning" aria-label="Datos incompletos" />}
          </span>
          <span className="truncate text-sm text-default-600">{credito.titular.nombre ?? "Titular sin dato"}</span>
          <span className="text-xs text-default-500">
            {nombreReferencia(credito.asesor, "Asesor")} · {formatearInstante(fecha) ?? "—"}
          </span>
        </span>
        <span className="flex shrink-0 flex-col items-end gap-1">
          <span className="text-sm font-semibold tabular-nums">{formatearMonto(credito.monto_desembolsado, moneda)}</span>
          <ChevronDown className={`h-4 w-4 transition-transform ${abierta ? "rotate-180" : ""}`} aria-hidden />
        </span>
      </button>
      {abierta && (
        <DetalleCredito resumen={credito} panel={detalle} advertencias={advertencias} alReintentar={alReintentar} />
      )}
    </li>
  );
}

function AccionExportar({
  etiqueta,
  fechas,
  estado,
  alExportar,
}: {
  etiqueta: string;
  fechas: string;
  estado: { estado: string; mensaje: string | null };
  alExportar: () => void;
}) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          radius="full"
          variant="bordered"
          className="border-default-200"
          isLoading={estado.estado === "descargando"}
          startContent={estado.estado === "descargando" ? null : <Download className="h-4 w-4" aria-hidden />}
          onPress={alExportar}
        >
          {etiqueta}
        </Button>
        <span className="text-xs text-default-500">{fechas}</span>
      </div>
      {estado.mensaje && (
        <p
          role={estado.estado === "error" ? "alert" : "status"}
          className={`text-xs ${estado.estado === "error" ? "text-danger" : "text-success-600 dark:text-success-500"}`}
        >
          {estado.mensaje}
        </p>
      )}
    </div>
  );
}

export function DesgloseColocacion({ estado, alExportar }: { estado: EstadoColocacion; alExportar?: () => void }) {
  const { desglose, evolucion, base, pagina, exportaciones } = estado;
  const [abiertos, setAbiertos] = React.useState<ReadonlySet<string>>(new Set());
  const [formato, setFormato] = React.useState<FormatoExportacion>("xlsx");
  const datos = desglose.datos;
  const evol = evolucion.datos;
  const criterio = datos?.filtros.criterio_fecha ?? evol?.filtros.criterio_fecha ?? "desembolso";
  const fallo = estado.falloDe("desglose");
  const { seleccionFilas } = estado;
  const creditos = datos?.creditos ?? [];
  const idsPagina = creditos.map((c) => c.id_credito);
  const marcadasPagina = idsPagina.filter((id) => seleccionFilas.has(id)).length;

  const advertenciasPor = React.useMemo(() => {
    const mapa = new Map<string, AdvertenciaComercial[]>();
    for (const aviso of datos?.advertencias ?? []) mapa.set(aviso.id_credito, [...(mapa.get(aviso.id_credito) ?? []), aviso]);
    return mapa;
  }, [datos]);

  const alternar = (id: string) => {
    const abrir = !abiertos.has(id);
    setAbiertos((previos) => {
      const nuevos = new Set(previos);
      if (nuevos.has(id)) nuevos.delete(id);
      else nuevos.add(id);
      return nuevos;
    });
    // El detalle se pide al expandir, nunca para toda la tabla.
    if (abrir) void estado.cargarDetalle(id);
  };

  const etiquetaBase =
    base.tipo === "intervalo" && evol
      ? etiquetaIntervalo(evol.serie[base.indice], evol.filtros.agrupacion)
      : "todo el rango";
  const rangoTexto = evol ? formatearRango(evol.filtros.fecha_desde, evol.filtros.fecha_hasta) : "";
  const intervaloTexto = base.tipo === "intervalo" ? formatearRango(base.inicio, base.fin) : "";
  const exportar = (alcance: AlcanceExportacion) => void estado.exportar(alcance, formato);

  return (
    <Tarjeta
      rotulo="Desglose"
      titulo={`Créditos de ${etiquetaBase}`}
      idTitulo="titulo-desglose"
      fallo={fallo}
      acciones={
        <>
          {base.tipo === "intervalo" && (
            <Button size="sm" radius="full" variant="flat" startContent={<Layers className="h-4 w-4" aria-hidden />} onPress={estado.verTodoElRango}>
              Ver todo el rango
            </Button>
          )}
          {alExportar && datos && (
            <Button size="sm" radius="full" variant="flat" startContent={<FileDown className="h-4 w-4" aria-hidden />} onPress={alExportar}>
              Exportar
            </Button>
          )}
          <BotonRecarga titulo="Desglose de créditos" alPulsar={() => estado.recargar("desglose")} cargando={desglose.estado === "cargando"} />
        </>
      }
    >
      {desglose.reintento && <AvisoReintento reintento={desglose.reintento} decision={desglose.decision} />}
      {evol && (
        <div className="mb-4 flex flex-col gap-3 rounded-2xl border border-default-100 p-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex flex-col gap-2">
            <AccionExportar etiqueta="Exportar rango" fechas={rangoTexto} estado={exportaciones.rango} alExportar={() => exportar("rango")} />
            {base.tipo === "intervalo" && (
              <AccionExportar
                etiqueta="Exportar intervalo"
                fechas={intervaloTexto}
                estado={exportaciones.intervalo}
                alExportar={() => exportar("intervalo")}
              />
            )}
          </div>
          <Select
            aria-label="Formato del archivo"
            size="sm"
            radius="full"
            variant="bordered"
            className="w-full sm:w-44"
            disallowEmptySelection
            selectedKeys={[formato]}
            onSelectionChange={(claves) => setFormato(String(Array.from(claves)[0]) as FormatoExportacion)}
          >
            {FORMATOS.map((f) => (
              <SelectItem key={f.valor}>{f.texto}</SelectItem>
            ))}
          </Select>
        </div>
      )}

      {evol && (
        <div className="mb-4">
          <HerramientasTabla estado={estado} />
        </div>
      )}

      {seleccionFilas.size > 0 && (
        <div
          role="status"
          aria-live="polite"
          className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-primary/10 px-3 py-2 text-sm"
        >
          <span>
            {pluralCreditos(seleccionFilas.size, "fila seleccionada", "filas seleccionadas")} para exportar
          </span>
          <Button size="sm" radius="full" variant="light" onPress={estado.limpiarSeleccion}>
            Quitar selección
          </Button>
        </div>
      )}

      {!datos ? (
        desglose.estado === "error" && desglose.decision ? (
          <AvisoPanel decision={desglose.decision} alReintentar={() => estado.recargar("desglose")} />
        ) : (
          <EsqueletoFilas filas={8} />
        )
      ) : (
        <CapaRecarga activa={desglose.estado === "cargando"}>
          <p className="mb-2 text-sm text-default-500" aria-live="polite">
            {datos.total === 0
              ? "Sin créditos para estos filtros: 0 créditos."
              : `Mostrando ${formatearEntero((datos.pagina - 1) * datos.tamano_pagina + Math.min(1, datos.creditos.length))}–${formatearEntero(
                  (datos.pagina - 1) * datos.tamano_pagina + datos.creditos.length,
                )} de ${pluralCreditos(datos.total)} · ${formatearRango(datos.filtros.fecha_desde, datos.filtros.fecha_hasta)}`}
          </p>
          {desglose.estado === "error" && desglose.decision && (
            <AvisoEnLinea decision={desglose.decision} alReintentar={() => estado.recargar("desglose")} />
          )}

          {datos.creditos.length > 0 && (
            <>
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full min-w-[920px] text-sm">
                  <caption className="sr-only">Créditos de {etiquetaBase}</caption>
                  <thead>
                    <tr className="text-xs text-default-500">
                      <th scope="col" className="w-8 pl-3">
                        <Checkbox
                          size="sm"
                          isSelected={idsPagina.length > 0 && marcadasPagina === idsPagina.length}
                          isIndeterminate={marcadasPagina > 0 && marcadasPagina < idsPagina.length}
                          onValueChange={(marcar) => estado.marcarPagina(idsPagina, marcar)}
                          aria-label="Seleccionar todas las filas de esta página"
                        />
                      </th>
                      <th scope="col" className="w-10">
                        <span className="sr-only">Detalle</span>
                      </th>
                      <th scope="col" className="px-3 py-2 text-left font-medium">Crédito</th>
                      <th scope="col" className="px-3 py-2 text-left font-medium">Titular</th>
                      <th scope="col" className="px-3 py-2 text-left font-medium">Asesor</th>
                      <th scope="col" className="px-3 py-2 text-left font-medium">Universidad</th>
                      <th scope="col" className="px-3 py-2 text-left font-medium">Estado</th>
                      <th scope="col" className="px-3 py-2 text-left font-medium">
                        {criterio === "creacion" ? "Creación" : "Desembolso"}
                      </th>
                      <th scope="col" className="px-3 py-2 pr-4 text-right font-medium">Desembolsado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {creditos.map((credito, indice) => (
                      <FilaCredito
                        key={credito.id_credito}
                        retraso={Math.min(indice, 15) * 22}
                        credito={credito}
                        advertencias={advertenciasPor.get(credito.id_credito) ?? []}
                        detalle={estado.detalles[credito.id_credito]}
                        alReintentar={() => void estado.cargarDetalle(credito.id_credito, true)}
                        criterio={criterio}
                        abierta={abiertos.has(credito.id_credito)}
                        alAlternar={() => alternar(credito.id_credito)}
                        marcada={seleccionFilas.has(credito.id_credito)}
                        alMarcar={() => estado.alternarFila(credito.id_credito)}
                      />
                    ))}
                  </tbody>
                </table>
              </div>
              <ul className="md:hidden" aria-label={`Créditos de ${etiquetaBase}`}>
                {creditos.map((credito, indice) => (
                  <TarjetaCredito
                    key={credito.id_credito}
                    retraso={Math.min(indice, 15) * 22}
                    credito={credito}
                    advertencias={advertenciasPor.get(credito.id_credito) ?? []}
                    detalle={estado.detalles[credito.id_credito]}
                    alReintentar={() => void estado.cargarDetalle(credito.id_credito, true)}
                    criterio={criterio}
                    abierta={abiertos.has(credito.id_credito)}
                    alAlternar={() => alternar(credito.id_credito)}
                    marcada={seleccionFilas.has(credito.id_credito)}
                    alMarcar={() => estado.alternarFila(credito.id_credito)}
                  />
                ))}
              </ul>
            </>
          )}

          {datos.total_paginas > 1 && (
            <div className="mt-4 flex justify-center sm:justify-end">
              <Pagination
                aria-label="Páginas del desglose"
                total={datos.total_paginas}
                page={Math.min(pagina, datos.total_paginas)}
                onChange={estado.cambiarPagina}
                showControls
                size="sm"
                radius="full"
                color="primary"
                isDisabled={desglose.estado === "cargando"}
              />
            </div>
          )}
          <p className="sr-only">{estado.tabla.tamano} créditos por página.</p>
        </CapaRecarga>
      )}
    </Tarjeta>
  );
}
