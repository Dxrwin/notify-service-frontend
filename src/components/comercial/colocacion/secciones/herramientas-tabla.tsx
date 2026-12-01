"use client";

// Herramientas de la tabla del desglose: filtros por columna (asesor,
// universidad, estado), orden y cantidad de filas por página.
//  - Asesor, universidad y estado filtran sólo la tabla (y su exportación).
//  - Estado: sólo se ofrecen los estados que cubre la consulta preparada; un
//    subconjunto reutiliza el mismo `consulta_id` y no cambia indicadores,
//    gráficas ni reparto. Para otros estados hay que consultar de nuevo.
//  - Orden: más recientes (`orden=desc`) o más antiguos (`orden=asc`); lo
//    aplica el servidor antes de paginar.
import React from "react";
import {
  Button,
  Chip,
  Input,
  Listbox,
  ListboxItem,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Select,
  SelectItem,
} from "@heroui/react";
import { ArrowDownWideNarrow, ArrowUpNarrowWide, Check, ChevronDown, Filter, Info, Search } from "lucide-react";
import { claveOpcion } from "@/src/lib/comercial/api/consulta";
import { ESTADOS_CREDITO, nombreEstado } from "@/src/lib/comercial/calculos/estados";
import { formatearEntero } from "@/src/lib/comercial/presentacion/formato";
import { gruposReparto } from "@/src/lib/comercial/calculos/reparto";
import { TAMANOS_TABLA, type EstadoColocacion, type SeleccionTabla, type TamanoTabla } from "../../hooks/use-colocacion";

interface OpcionFiltro {
  clave: string;
  texto: string;
  cantidad?: number;
}

const TODOS = "__todos";

/** Botón de columna que abre una lista con búsqueda. */
function FiltroColumna({
  etiqueta,
  valor,
  opciones,
  alElegir,
  deshabilitado,
  nota,
  vacio,
}: {
  etiqueta: string;
  /** Texto de lo elegido; null = todos. */
  valor: string | null;
  opciones: OpcionFiltro[];
  alElegir: (clave: string | null) => void;
  deshabilitado?: boolean;
  nota?: string;
  vacio?: string;
}) {
  const [abierto, setAbierto] = React.useState(false);
  const [busqueda, setBusqueda] = React.useState("");
  const visibles = React.useMemo(() => {
    const texto = busqueda.trim().toLocaleLowerCase("es");
    return opciones.filter((o) => !texto || o.texto.toLocaleLowerCase("es").includes(texto));
  }, [busqueda, opciones]);

  return (
    <Popover
      placement="bottom-start"
      isOpen={abierto}
      onOpenChange={(abrir) => {
        setAbierto(abrir);
        if (!abrir) setBusqueda("");
      }}
    >
      <PopoverTrigger>
        <Button
          size="sm"
          radius="full"
          variant={valor ? "flat" : "bordered"}
          color={valor ? "primary" : "default"}
          className={valor ? "" : "border-default-200"}
          isDisabled={deshabilitado}
          startContent={<Filter className="h-3.5 w-3.5" aria-hidden />}
          endContent={<ChevronDown className="h-3.5 w-3.5" aria-hidden />}
          aria-label={valor ? `Filtrar por ${etiqueta.toLowerCase()}: ${valor}` : `Filtrar por ${etiqueta.toLowerCase()}`}
        >
          <span className="max-w-[11rem] truncate">{valor ? `${etiqueta}: ${valor}` : etiqueta}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-72 p-2" aria-label={`Filtrar por ${etiqueta.toLowerCase()}`}>
        <div className="flex w-full flex-col gap-2">
          {nota && (
            <p className="flex items-start gap-1.5 rounded-xl bg-warning-50 px-2.5 py-2 text-xs text-default-700 dark:bg-warning-500/10 dark:text-default-600">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" aria-hidden />
              {nota}
            </p>
          )}
          {opciones.length > 8 && (
            <Input
              aria-label={`Buscar ${etiqueta.toLowerCase()}`}
              size="sm"
              radius="full"
              variant="bordered"
              placeholder="Buscar"
              value={busqueda}
              onValueChange={setBusqueda}
              startContent={<Search className="h-3.5 w-3.5 text-default-400" aria-hidden />}
              autoFocus
            />
          )}
          <div className="max-h-72 overflow-y-auto">
            {/* Sin `selectionMode`: con él, un clic sólo marca y no ejecuta la acción. */}
            <Listbox
              aria-label={etiqueta}
              onAction={(clave) => {
                const elegida = String(clave);
                setAbierto(false);
                setBusqueda("");
                alElegir(elegida === TODOS ? null : elegida);
              }}
              emptyContent={vacio ?? "Sin coincidencias"}
              items={[{ clave: TODOS, texto: "Todos" } as OpcionFiltro, ...visibles]}
            >
              {(opcion) => (
                <ListboxItem
                  key={opcion.clave}
                  textValue={opcion.texto}
                  aria-current={(opcion.clave === TODOS ? valor === null : opcion.texto === valor) || undefined}
                  startContent={
                    <Check
                      className={`h-3.5 w-3.5 shrink-0 text-primary ${
                        (opcion.clave === TODOS ? valor === null : opcion.texto === valor) ? "" : "invisible"
                      }`}
                      aria-hidden
                    />
                  }
                  endContent={
                    opcion.cantidad !== undefined ? (
                      <span className="text-xs tabular-nums text-default-500">{formatearEntero(opcion.cantidad)}</span>
                    ) : undefined
                  }
                >
                  <span className="block truncate">{opcion.texto}</span>
                </ListboxItem>
              )}
            </Listbox>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}

export function HerramientasTabla({ estado }: { estado: EstadoColocacion }) {
  const { tabla, asesores, universidades, distribucion, evolucion, version } = estado;
  const datosDistribucion = distribucion.datos;
  const criterio = evolucion.datos?.filtros.criterio_fecha ?? "desembolso";

  // Créditos por opción, del reparto ya cargado (si lo está). Son un dato de
  // apoyo: si el reparto llegó con una forma inesperada, la tabla sigue sin
  // cantidades en lugar de fallar con él.
  const cantidades = React.useMemo(() => {
    const mapa = new Map<string, number>();
    if (!datosDistribucion) return mapa;
    try {
      for (const g of gruposReparto(datosDistribucion, "asesores", criterio)) {
        if (g.asesor) mapa.set(`a␟${claveOpcion(g.asesor)}`, g.cantidad);
      }
      for (const grupo of datosDistribucion.universidades) {
        const ref = grupo.referencia;
        if (ref.codigo && ref.configuracion_id) mapa.set(`u␟${claveOpcion({ codigo: ref.codigo, configuracion_id: ref.configuracion_id })}`, grupo.cantidad_creditos_desembolsados);
      }
    } catch {
      return new Map<string, number>();
    }
    return mapa;
  }, [criterio, datosDistribucion]);

  const opcionesAsesor = React.useMemo<OpcionFiltro[]>(
    () =>
      (asesores.datos?.asesores ?? []).map((o) => ({
        clave: claveOpcion(o),
        texto: o.nombre,
        cantidad: cantidades.get(`a␟${claveOpcion(o)}`) ?? (datosDistribucion ? 0 : undefined),
      })).sort((a, b) => (b.cantidad ?? 0) - (a.cantidad ?? 0) || a.texto.localeCompare(b.texto, "es")),
    [asesores.datos, cantidades, datosDistribucion],
  );
  const opcionesUniversidad = React.useMemo<OpcionFiltro[]>(
    () =>
      (universidades.datos?.universidades ?? []).map((o) => ({
        clave: claveOpcion(o),
        texto: o.nombre,
        cantidad: cantidades.get(`u␟${claveOpcion(o)}`) ?? (datosDistribucion ? 0 : undefined),
      })).sort((a, b) => (b.cantidad ?? 0) - (a.cantidad ?? 0) || a.texto.localeCompare(b.texto, "es")),
    [universidades.datos, cantidades, datosDistribucion],
  );
  const porEstado = React.useMemo(
    () => new Map((evolucion.datos?.totales_por_estado ?? []).map((t) => [t.codigo, t.cantidad])),
    [evolucion.datos],
  );
  // Sólo los estados preparados: otro estado exigiría preparar otra cobertura (422).
  const preparados = React.useMemo(() => new Set(version?.estados ?? []), [version]);
  const opcionesEstado = React.useMemo<OpcionFiltro[]>(
    () =>
      ESTADOS_CREDITO.filter((e) => preparados.has(e.codigo))
        .map((e) => ({ clave: String(e.codigo), texto: e.nombre, cantidad: porEstado.get(e.codigo) ?? 0 }))
        .sort((a, b) => (b.cantidad ?? 0) - (a.cantidad ?? 0)),
    [porEstado, preparados],
  );

  const elegirOpcion = (lista: readonly { codigo: string; configuracion_id: string; nombre: string }[], clave: string | null): SeleccionTabla | null => {
    if (clave === null) return null;
    const opcion = lista.find((o) => claveOpcion(o) === clave);
    return opcion ? { codigo: opcion.codigo, configuracion_id: opcion.configuracion_id, nombre: opcion.nombre } : null;
  };

  const estadoAplicado = tabla.estado !== null ? nombreEstado(tabla.estado) : null;
  const sinUniversidades = universidades.datos !== null && universidades.datos.universidades.length === 0;

  return (
    <div className="flex flex-col gap-3" role="group" aria-label="Filtros y orden de la tabla">
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-1 text-xs text-default-500">Filtrar tabla:</span>
        <FiltroColumna
          etiqueta="Asesor"
          valor={tabla.asesor?.nombre ?? null}
          opciones={opcionesAsesor}
          alElegir={(clave) => estado.cambiarTabla({ asesor: elegirOpcion(asesores.datos?.asesores ?? [], clave) })}
          deshabilitado={!asesores.datos}
        />
        <FiltroColumna
          etiqueta="Universidad"
          valor={sinUniversidades ? null : (tabla.universidad?.nombre ?? null)}
          opciones={opcionesUniversidad}
          alElegir={(clave) =>
            estado.cambiarTabla({ universidad: elegirOpcion(universidades.datos?.universidades ?? [], clave) })
          }
          deshabilitado={!universidades.datos || sinUniversidades}
          vacio="Sin universidades configuradas"
        />
        <FiltroColumna
          etiqueta="Estado"
          valor={estadoAplicado}
          opciones={opcionesEstado}
          alElegir={(clave) => estado.cambiarEstadoTabla(clave === null ? null : Number(clave))}
          nota="Filtra sólo la tabla, dentro de los estados ya consultados. Indicadores, gráficas y reparto no cambian. Para otros estados, elígelos en los filtros de arriba y consulta."
        />
        {sinUniversidades && <span className="text-xs text-default-400">Sin universidades configuradas</span>}

        <div className="ml-auto flex items-center gap-2">
          <Button
            size="sm"
            radius="full"
            variant="bordered"
            className="border-default-200"
            onPress={() => estado.cambiarTabla({ orden: tabla.orden === "recientes" ? "antiguos" : "recientes" })}
            startContent={
              tabla.orden === "recientes" ? (
                <ArrowDownWideNarrow className="h-4 w-4" aria-hidden />
              ) : (
                <ArrowUpNarrowWide className="h-4 w-4" aria-hidden />
              )
            }
            aria-label={`Orden: ${tabla.orden === "recientes" ? "más recientes primero" : "más antiguos primero"}. Cambiar orden`}
          >
            {tabla.orden === "recientes" ? "Más recientes" : "Más antiguos"}
          </Button>
          <Select
            aria-label="Créditos por página"
            size="sm"
            radius="full"
            variant="bordered"
            disallowEmptySelection
            selectedKeys={[String(tabla.tamano)]}
            onSelectionChange={(k) => estado.cambiarTabla({ tamano: Number(Array.from(k)[0]) as TamanoTabla })}
            className="w-32"
            renderValue={(items) => items.map((item) => <span key={item.key}>Mostrar {String(item.key)}</span>)}
          >
            {TAMANOS_TABLA.map((n) => (
              <SelectItem key={String(n)} textValue={`Mostrar ${n}`}>
                1–{n} por página
              </SelectItem>
            ))}
          </Select>
        </div>
      </div>

      {(tabla.asesor || tabla.universidad || tabla.estado !== null) && (
        <div className="flex flex-wrap items-center gap-2 text-xs" aria-live="polite">
          <span className="text-default-500">Sólo en la tabla:</span>
          {tabla.asesor && (
            <Chip size="sm" variant="flat" color="primary" onClose={() => estado.cambiarTabla({ asesor: null })}>
              Asesor: {tabla.asesor.nombre}
            </Chip>
          )}
          {tabla.universidad && (
            <Chip size="sm" variant="flat" color="primary" onClose={() => estado.cambiarTabla({ universidad: null })}>
              Universidad: {tabla.universidad.nombre}
            </Chip>
          )}
          {tabla.estado !== null && (
            <Chip size="sm" variant="flat" color="primary" onClose={() => estado.cambiarTabla({ estado: null })}>
              Estado: {nombreEstado(tabla.estado)}
            </Chip>
          )}
        </div>
      )}
    </div>
  );
}
