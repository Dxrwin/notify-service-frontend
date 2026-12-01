"use client";

// Filtros de «Colocación»: una sola fila de controles sobre todo lo que
// afectan. Periodo de calendario o rango exacto, agrupación, criterio,
// estados, asesor y universidad, y «Consultar» (o «Cancelar» mientras carga).
//
// «Cosechas» es una opción más del selector Periodo (no un periodo del
// contrato): oculta año, mes y semestre y muestra un selector de cosecha con
// su código y sus fechas programadas, tal como llegan del catálogo.
import React from "react";
import {
  Autocomplete,
  AutocompleteItem,
  Button,
  Chip,
  DatePicker,
  Select,
  SelectItem,
  Tab,
  Tabs,
} from "@heroui/react";
import { parseDate } from "@internationalized/date";
import { Info, Search, X } from "lucide-react";
import type { Agrupacion, Cosecha, OpcionCatalogo } from "@/src/types/comercial";
import {
  NOMBRES_UNIDAD,
  UNIDADES,
  agrupacionSugerida,
  agrupacionesPermitidas,
  civil,
  esFechaCivil,
  formatearCivil,
  formatearRango,
  leerCivil,
  lunesDeSemanaIso,
  nombreMes,
  rangoDePeriodo,
  semanaIsoDe,
  semanasEnAnio,
  sumarDias,
} from "@/src/lib/comercial/calculos/calendario";
import { claveOpcion, type ConsultaComercial } from "@/src/lib/comercial/api/consulta";
import {
  ETIQUETA_ESTADO_COSECHA,
  cosechaInicial,
  estadoCosecha,
} from "@/src/lib/comercial/cosechas/cosechas";
import { useCosechas } from "../../hooks/use-cosechas";
import { ESTADOS_CREDITO, ESTADOS_POR_DEFECTO_CREACION, nombreEstado } from "@/src/lib/comercial/calculos/estados";
import type { EstadoColocacion } from "../../hooks/use-colocacion";
import { AyudaFiltros } from "./ayuda-filtros";
import { SUPERFICIE_TARJETA } from "../../compartidos/piezas";

const AVISO_ANUAL =
  "La consulta anual puede tardar más porque incluye un mayor volumen de datos. Puedes seguir su progreso durante la carga.";

const PRIMER_ANIO = 2020;
const ORDINAL = ["Primer", "Segundo", "Tercer", "Cuarto"];

function aniosHasta(hoy: string): number[] {
  const actual = leerCivil(hoy).anio;
  return Array.from({ length: actual - PRIMER_ANIO + 1 }, (_, i) => actual - i);
}

/** Select compacto con etiqueta encima, como el resto de filtros. */
function Selector<T extends string>({
  etiqueta,
  valor,
  opciones,
  alCambiar,
  invalido,
  error,
  className = "",
  descripcion,
}: {
  etiqueta: string;
  valor: T;
  opciones: readonly { valor: T; texto: string }[];
  alCambiar: (valor: T) => void;
  invalido?: boolean;
  error?: string;
  className?: string;
  descripcion?: string;
}) {
  return (
    <Select
      label={etiqueta}
      labelPlacement="outside-top"
      variant="bordered"
      radius="lg"
      disallowEmptySelection
      selectedKeys={[valor]}
      onSelectionChange={(claves) => {
        const elegido = Array.from(claves)[0];
        if (elegido !== undefined) alCambiar(String(elegido) as T);
      }}
      isInvalid={invalido}
      errorMessage={error}
      description={descripcion}
      className={className}
    >
      {opciones.map((opcion) => (
        <SelectItem key={opcion.valor}>{opcion.texto}</SelectItem>
      ))}
    </Select>
  );
}

/** Elige el periodo concreto y devuelve un día dentro de él (`fecha_referencia`). */
function SelectorReferencia({
  periodo,
  referencia,
  hoy,
  alCambiar,
  error,
}: {
  periodo: Agrupacion;
  referencia: string;
  hoy: string;
  alCambiar: (referencia: string) => void;
  error?: string;
}) {
  const anios = aniosHasta(hoy);
  const { anio, mes } = leerCivil(referencia);
  const opcionesAnio = anios.map((a) => ({ valor: String(a), texto: String(a) }));

  if (periodo === "dia") {
    return (
      <DatePicker
        label="Día"
        labelPlacement="outside"
        variant="bordered"
        radius="lg"
        showMonthAndYearPickers
        value={parseDate(referencia)}
        maxValue={parseDate(hoy)}
        onChange={(valor) => valor && alCambiar(valor.toString())}
        isInvalid={Boolean(error)}
        errorMessage={error}
      />
    );
  }

  const selectorAnio = (alElegir: (a: number) => void) => (
    <Selector etiqueta="Año" valor={String(anio)} opciones={opcionesAnio} alCambiar={(a) => alElegir(Number(a))} />
  );

  if (periodo === "anio") {
    return selectorAnio((a) => alCambiar(civil(a, 1, 1)));
  }

  if (periodo === "semana") {
    const { anio: anioIso, semana } = semanaIsoDe(referencia);
    const ultimaSemana = anioIso === semanaIsoDe(hoy).anio ? semanaIsoDe(hoy).semana : semanasEnAnio(anioIso);
    const semanas = Array.from({ length: ultimaSemana }, (_, i) => {
      const lunes = lunesDeSemanaIso(anioIso, i + 1);
      return { valor: String(i + 1), texto: `Semana ${i + 1} · ${formatearRango(lunes, sumarDias(lunes, 6))}` };
    }).reverse();
    return (
      <>
        <Selector
          etiqueta="Año"
          valor={String(anioIso)}
          opciones={opcionesAnio}
          alCambiar={(a) => alCambiar(lunesDeSemanaIso(Number(a), 1))}
        />
        <Selector
          etiqueta="Semana ISO"
          valor={String(semana)}
          opciones={semanas}
          alCambiar={(s) => alCambiar(lunesDeSemanaIso(anioIso, Number(s)))}
          invalido={Boolean(error)}
          error={error}
        />
      </>
    );
  }

  const unidad = periodo === "mes" ? 1 : periodo === "trimestre" ? 3 : 6;
  const cuantas = 12 / unidad;
  const actual = Math.floor((mes - 1) / unidad);
  const opciones = Array.from({ length: cuantas }, (_, i) => ({
    valor: String(i),
    texto:
      periodo === "mes" ? nombreMes(i + 1) : `${ORDINAL[i]} ${periodo === "trimestre" ? "trimestre" : "semestre"}`,
  })).filter((opcion) => civil(anio, Number(opcion.valor) * unidad + 1, 1) <= hoy);

  return (
    <>
      {selectorAnio((a) => alCambiar(civil(a, Math.min(actual * unidad + 1, a === leerCivil(hoy).anio ? leerCivil(hoy).mes : 12), 1)))}
      <Selector
        etiqueta={NOMBRES_UNIDAD[periodo].singular}
        valor={String(actual)}
        opciones={opciones}
        alCambiar={(i) => alCambiar(civil(anio, Number(i) * unidad + 1, 1))}
        invalido={Boolean(error)}
        error={error}
      />
    </>
  );
}

function SelectorOpcion({
  etiqueta,
  opciones,
  seleccion,
  alCambiar,
  cargando,
  fallo,
  vacio,
  todos,
  avisos,
}: {
  etiqueta: string;
  todos: string;
  opciones: readonly OpcionCatalogo[] | null;
  seleccion: OpcionCatalogo | null;
  alCambiar: (opcion: OpcionCatalogo | null) => void;
  cargando: boolean;
  fallo: boolean;
  vacio: string;
  avisos?: string;
}) {
  const sinOpciones = opciones !== null && opciones.length === 0;
  const elementos = React.useMemo(
    () => (opciones ?? []).map((opcion) => ({ clave: claveOpcion(opcion), opcion })),
    [opciones],
  );
  return (
    <Autocomplete
      label={etiqueta}
      labelPlacement="outside"
      variant="bordered"
      radius="lg"
      placeholder={sinOpciones ? vacio : todos}
      defaultItems={elementos}
      selectedKey={seleccion ? claveOpcion(seleccion) : null}
      onSelectionChange={(clave) => {
        const elegido = elementos.find((elemento) => elemento.clave === clave);
        alCambiar(elegido?.opcion ?? null);
      }}
      isLoading={cargando}
      isDisabled={sinOpciones || fallo}
      description={sinOpciones ? `${vacio} · Sin opciones para esta entidad` : fallo ? "No se pudo cargar el catálogo." : avisos}
      isVirtualized={elementos.length > 60}
      maxListboxHeight={280}
      itemHeight={36}
      listboxProps={{ emptyContent: "Sin coincidencias" }}
    >
      {(elemento) => (
        <AutocompleteItem key={elemento.clave} textValue={elemento.opcion.nombre}>
          <span className="flex items-center justify-between gap-2">
            <span className="truncate">{elemento.opcion.nombre}</span>
            <span className="shrink-0 font-mono text-[11px] text-default-400">{elemento.opcion.codigo}</span>
          </span>
        </AutocompleteItem>
      )}
    </Autocomplete>
  );
}

/** Periodo visible: las seis unidades del contrato y «Cosechas», que es sólo visual. */
type OpcionPeriodo = Agrupacion | "cosecha";
const OPCIONES_PERIODO: { valor: OpcionPeriodo; texto: string }[] = [
  ...UNIDADES.map((u) => ({ valor: u as OpcionPeriodo, texto: NOMBRES_UNIDAD[u].singular })),
  { valor: "cosecha", texto: "Cosechas" },
];

/** Cosechas del catálogo: código, fechas programadas y si aún no inicia. */
function SelectorCosecha({
  cosechas,
  cargando,
  fallo,
  seleccion,
  hoy,
  alCambiar,
  error,
  alReintentar,
}: {
  cosechas: readonly Cosecha[] | null;
  cargando: boolean;
  fallo: string | null;
  seleccion: Cosecha | null;
  hoy: string;
  alCambiar: (cosecha: Cosecha) => void;
  error?: string;
  alReintentar: () => void;
}) {
  const vacio = cosechas !== null && cosechas.length === 0;
  const elegida = seleccion ? estadoCosecha(seleccion, hoy) : null;
  return (
    <div className="flex flex-col gap-1 sm:col-span-2 lg:col-span-1">
      <Select
        label="Cosecha"
        labelPlacement="outside-top"
        variant="bordered"
        radius="lg"
        placeholder={vacio ? "No hay cosechas configuradas" : "Elige una cosecha"}
        isLoading={cargando}
        isDisabled={vacio || (cosechas === null && !cargando)}
        disallowEmptySelection
        selectedKeys={seleccion ? [String(seleccion.id)] : []}
        onSelectionChange={(claves) => {
          const id = Number(Array.from(claves)[0]);
          const cosecha = cosechas?.find((c) => c.id === id);
          if (cosecha) alCambiar(cosecha);
        }}
        isInvalid={Boolean(error) || Boolean(fallo)}
        errorMessage={error ?? fallo ?? undefined}
        description={
          vacio
            ? "No hay cosechas configuradas"
            : seleccion
              ? `${formatearRango(seleccion.fecha_desde, seleccion.fecha_hasta)} · ${ETIQUETA_ESTADO_COSECHA[elegida!]}`
              : undefined
        }
      >
        {(cosechas ?? []).map((cosecha) => {
          const estado = estadoCosecha(cosecha, hoy);
          return (
            <SelectItem key={String(cosecha.id)} textValue={`${cosecha.codigo} ${formatearRango(cosecha.fecha_desde, cosecha.fecha_hasta)}`}>
              <span className="flex items-center justify-between gap-2">
                <span className="flex min-w-0 flex-col">
                  <span className="font-medium">{cosecha.codigo}</span>
                  <span className="text-xs text-default-500">{formatearRango(cosecha.fecha_desde, cosecha.fecha_hasta)}</span>
                </span>
                {estado !== "cerrada" && (
                  <Chip size="sm" variant="flat" color={estado === "futura" ? "default" : "primary"} className="shrink-0">
                    {ETIQUETA_ESTADO_COSECHA[estado]}
                  </Chip>
                )}
              </span>
            </SelectItem>
          );
        })}
      </Select>
      {fallo && (
        <Button size="sm" radius="full" variant="light" className="self-start" onPress={alReintentar}>
          Reintentar
        </Button>
      )}
    </div>
  );
}

export function FiltrosColocacion({ estado }: { estado: EstadoColocacion }) {
  const { borrador, setBorrador, hoy, erroresCampos, camposServidor, asesores, universidades, cargando, aplicada } =
    estado;
  const cambiar = (cambios: Partial<ConsultaComercial>) => setBorrador((previo) => ({ ...previo, ...cambios }));

  const enCosecha = borrador.modo === "cosecha";
  const catalogo = useCosechas(enCosecha);
  const cosechas = catalogo.cosechas;

  // Catálogo releído (otra entidad, una cosecha editada): la elegida se
  // reemplaza por su versión vigente; si ya no existe, se propone otra.
  React.useEffect(() => {
    if (!enCosecha || !cosechas) return;
    setBorrador((previo) => {
      const vigente = previo.cosecha ? cosechas.find((c) => c.id === previo.cosecha!.id) ?? null : null;
      const nueva = vigente ?? cosechaInicial(cosechas, hoy);
      return nueva === previo.cosecha ? previo : { ...previo, cosecha: nueva };
    });
  }, [cosechas, enCosecha, hoy, setBorrador]);

  const sinCosechas = enCosecha && cosechas !== null && cosechas.length === 0;
  const cosechaFutura = enCosecha && borrador.cosecha !== null && estadoCosecha(borrador.cosecha, hoy) === "futura";
  const bloquearConsulta = enCosecha && (sinCosechas || cosechaFutura || borrador.cosecha === null);

  const agrupaciones = borrador.modo === "calendario" ? agrupacionesPermitidas(borrador.periodo) : [...UNIDADES];
  const marcado = (campo: string) => camposServidor.includes(campo);

  return (
    <div id="filtros-colocacion" className={`${SUPERFICIE_TARJETA} flex flex-col gap-4 p-5 sm:p-6`}>
      <form
        className="flex flex-col gap-4"
        aria-label="Filtros de colocación"
        onSubmit={(evento) => {
          evento.preventDefault();
          estado.consultar();
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Tabs
            aria-label="Modo de fecha"
            size="sm"
            radius="full"
            color="primary"
            selectedKey={borrador.modo === "rango" ? "rango" : "calendario"}
            onSelectionChange={(modo) =>
              cambiar({ modo: modo === "rango" ? "rango" : borrador.modo === "cosecha" ? "cosecha" : "calendario" })
            }
            classNames={{ tabList: "bg-default-100/80" }}
          >
            <Tab key="calendario" title="Periodo de calendario" />
            <Tab key="rango" title="Rango exacto" />
          </Tabs>
          {/* «Consultar» no se transforma en «Cancelar»: si el mismo botón cambiara
              de tipo bajo el puntero, el clic nativo que sigue a la pulsación
              volvería a enviar el formulario. Cancelar aparece al lado. */}
          <div className="flex flex-wrap items-center justify-end gap-2">
            <AyudaFiltros />
            {cargando && (
              <Button
                key="cancelar"
                type="button"
                radius="full"
                variant="flat"
                onPress={estado.cancelar}
                startContent={<X className="h-4 w-4" aria-hidden />}
              >
                Cancelar
              </Button>
            )}
            <Button
              key="consultar"
              type="submit"
              radius="full"
              color="primary"
              isDisabled={bloquearConsulta && !cargando}
              isLoading={cargando}
              startContent={cargando ? null : <Search className="h-4 w-4" aria-hidden />}
            >
              {cargando ? "Consultando" : "Consultar"}
            </Button>
          </div>
        </div>

        {/* Fila de fechas: cuándo y cómo se agrupa. */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {borrador.modo !== "rango" ? (
            <>
              <Selector<OpcionPeriodo>
                etiqueta="Periodo"
                valor={enCosecha ? "cosecha" : borrador.periodo}
                opciones={OPCIONES_PERIODO}
                alCambiar={(opcion) => {
                  if (opcion === "cosecha") {
                    // Las cosechas se miden por desembolso y se ven por meses.
                    cambiar({
                      modo: "cosecha",
                      agrupacion: "mes",
                      criterio: "desembolso",
                      cosecha: borrador.cosecha ?? (cosechas ? cosechaInicial(cosechas, hoy) : null),
                    });
                    return;
                  }
                  const periodo = opcion;
                  cambiar({
                    modo: "calendario",
                    periodo,
                    // El año se consulta por meses (requerimiento). En los demás, la
                    // agrupación se conserva sólo si es más fina que el periodo:
                    // igual daría un único punto.
                    agrupacion:
                      periodo === "anio"
                        ? "mes"
                        : UNIDADES.indexOf(borrador.agrupacion) < UNIDADES.indexOf(periodo)
                          ? borrador.agrupacion
                          : agrupacionSugerida(periodo),
                  });
                }}
                invalido={marcado("periodo")}
              />
              {enCosecha ? (
                <SelectorCosecha
                  cosechas={cosechas}
                  cargando={catalogo.estado === "cargando"}
                  fallo={catalogo.estado === "error" ? (catalogo.decision?.mensaje ?? "No se pudo cargar el catálogo.") : null}
                  seleccion={borrador.cosecha}
                  hoy={hoy}
                  alCambiar={(cosecha) => cambiar({ cosecha })}
                  error={erroresCampos.cosecha ?? (cosechaFutura ? "Aún no inicia: todavía no se puede consultar." : undefined)}
                  alReintentar={catalogo.recargar}
                />
              ) : (
                <SelectorReferencia
                  periodo={borrador.periodo}
                  referencia={borrador.referencia}
                  hoy={hoy}
                  alCambiar={(referencia) => cambiar({ referencia })}
                  error={erroresCampos.referencia ?? (marcado("fecha_referencia") ? "Periodo no válido." : undefined)}
                />
              )}
            </>
          ) : (
            <>
              <DatePicker
                label="Desde"
                labelPlacement="outside"
                variant="bordered"
                radius="lg"
                showMonthAndYearPickers
                value={esFechaCivil(borrador.fechaDesde) ? parseDate(borrador.fechaDesde) : null}
                maxValue={parseDate(hoy)}
                onChange={(valor) => cambiar({ fechaDesde: valor ? valor.toString() : "" })}
                isInvalid={Boolean(erroresCampos.fechaDesde) || marcado("fecha_desde")}
                errorMessage={erroresCampos.fechaDesde ?? "Fecha no válida."}
              />
              <DatePicker
                label="Hasta"
                labelPlacement="outside"
                variant="bordered"
                radius="lg"
                showMonthAndYearPickers
                value={esFechaCivil(borrador.fechaHasta) ? parseDate(borrador.fechaHasta) : null}
                onChange={(valor) => cambiar({ fechaHasta: valor ? valor.toString() : "" })}
                isInvalid={Boolean(erroresCampos.fechaHasta) || marcado("fecha_hasta")}
                errorMessage={erroresCampos.fechaHasta ?? "Fecha no válida."}
                description="Si es futura, el rango termina hoy."
              />
            </>
          )}

          <Selector
            etiqueta="Agrupación"
            valor={borrador.agrupacion}
            opciones={agrupaciones.map((u) => ({ valor: u, texto: NOMBRES_UNIDAD[u].porUnidad }))}
            alCambiar={(agrupacion) => cambiar({ agrupacion })}
            invalido={Boolean(erroresCampos.agrupacion) || marcado("agrupacion")}
            error={erroresCampos.agrupacion}
          />
          {enCosecha ? (
            <Selector
              etiqueta="Criterio de fecha"
              valor="desembolso"
              opciones={[{ valor: "desembolso", texto: "Fecha de desembolso" }]}
              alCambiar={() => undefined}
              descripcion="Las cosechas se miden por fecha de desembolso."
            />
          ) : (
            <Selector
              etiqueta="Criterio de fecha"
              valor={borrador.criterio}
              opciones={[
                { valor: "desembolso", texto: "Fecha de desembolso" },
                { valor: "creacion", texto: "Fecha de creación" },
              ]}
              alCambiar={(criterio) => cambiar({ criterio })}
            />
          )}

        </div>

        {/* El año se puede pedir; antes de consultar se avisa de que tarda más. */}
        {borrador.modo === "calendario" && borrador.periodo === "anio" && (
          <p
            className="flex items-start gap-2 rounded-2xl border border-primary-200 bg-primary-50 px-3 py-2 text-sm text-default-700 dark:border-primary-500/30 dark:bg-primary-500/10 dark:text-default-600"
            role="note"
          >
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
            {AVISO_ANUAL}
          </p>
        )}

        {/* Fila de atribución: qué créditos cuentan. */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Select
            label="Estados actuales"
            labelPlacement="outside-top"
            variant="bordered"
            radius="lg"
            selectionMode="multiple"
            placeholder={
              borrador.criterio === "creacion"
                ? `Por defecto: ${ESTADOS_POR_DEFECTO_CREACION.map(nombreEstado).join(", ")}`
                : "Todos los estados"
            }
            selectedKeys={borrador.estados.map(String)}
            onSelectionChange={(claves) => cambiar({ estados: Array.from(claves).map(Number).sort((a, b) => a - b) })}
            isInvalid={marcado("estados")}
            className="sm:col-span-2 lg:col-span-1"
          >
            {ESTADOS_CREDITO.map((estadoCredito) => (
              <SelectItem key={String(estadoCredito.codigo)}>{estadoCredito.nombre}</SelectItem>
            ))}
          </Select>

          <SelectorOpcion
            etiqueta="Asesor"
            opciones={asesores.datos?.asesores ?? null}
            seleccion={borrador.asesor}
            alCambiar={(asesor) => cambiar({ asesor })}
            cargando={asesores.estado === "cargando"}
            fallo={asesores.estado === "error"}
            vacio="Sin asesores configurados"
            todos="Todos los asesores"
            avisos={asesores.datos?.advertencias[0]?.mensaje}
          />
          <SelectorOpcion
            etiqueta="Universidad"
            opciones={universidades.datos?.universidades ?? null}
            seleccion={borrador.universidad}
            alCambiar={(universidad) => cambiar({ universidad })}
            cargando={universidades.estado === "cargando"}
            fallo={universidades.estado === "error"}
            vacio="Sin universidades configuradas"
            todos="Todas las universidades"
            avisos={universidades.datos?.advertencias[0]?.mensaje}
          />
        </div>
      </form>

      {aplicada && <ResumenAplicado estado={estado} />}
    </div>
  );
}

/** Lo que se está aplicando, con cada selección retirable. */
function ResumenAplicado({ estado }: { estado: EstadoColocacion }) {
  const { aplicada, evolucion, hoy, cargando, preparacion } = estado;
  if (!aplicada) return null;
  // Mientras se prepara, las fechas efectivas son las que devuelve la preparación.
  const efectivas =
    preparacion.fase === "preparando" ? (preparacion.progreso?.filtros ?? null) : evolucion.datos?.filtros;
  const rango = efectivas
    ? { desde: efectivas.fecha_desde, hasta: efectivas.fecha_hasta }
    : aplicada.modo === "calendario"
      ? rangoDePeriodo(aplicada.referencia, aplicada.periodo, hoy)
      : aplicada.modo === "cosecha" && aplicada.cosecha
        ? { desde: aplicada.cosecha.fecha_desde, hasta: aplicada.cosecha.fecha_hasta < hoy ? aplicada.cosecha.fecha_hasta : hoy }
        : null;

  return (
    <div className="flex flex-wrap items-center gap-2 border-t border-default-100 pt-4 text-sm" aria-live="polite">
      <span className="text-default-500">{cargando ? "Aplicando:" : "Aplicado:"}</span>
      {aplicada.modo === "cosecha" && aplicada.cosecha && (
        <Chip size="sm" variant="flat" color="primary">
          Cosecha {aplicada.cosecha.codigo}
        </Chip>
      )}
      <Chip size="sm" variant="flat" title="Fechas efectivas de la consulta">
        {rango ? formatearRango(rango.desde, rango.hasta) : `${aplicada.fechaDesde ? formatearCivil(aplicada.fechaDesde) : "…"} – hoy`}
      </Chip>
      <Chip size="sm" variant="flat">{NOMBRES_UNIDAD[aplicada.agrupacion].porUnidad}</Chip>
      <Chip size="sm" variant="flat">{aplicada.criterio === "creacion" ? "Por fecha de creación" : "Por fecha de desembolso"}</Chip>
      {aplicada.estados.length > 0 ? (
        <Chip size="sm" variant="flat" color="primary" onClose={() => estado.quitarYConsultar({ estados: [] })}>
          {aplicada.estados.length === 1 ? nombreEstado(aplicada.estados[0]) : `${aplicada.estados.length} estados`}
        </Chip>
      ) : (
        <Chip size="sm" variant="flat">Todos los estados</Chip>
      )}
      {aplicada.asesor && (
        <Chip size="sm" variant="flat" color="primary" onClose={() => estado.quitarYConsultar({ asesor: null })}>
          Asesor: {aplicada.asesor.nombre}
        </Chip>
      )}
      {aplicada.universidad && (
        <Chip size="sm" variant="flat" color="primary" onClose={() => estado.quitarYConsultar({ universidad: null })}>
          Universidad: {aplicada.universidad.nombre}
        </Chip>
      )}
    </div>
  );
}
