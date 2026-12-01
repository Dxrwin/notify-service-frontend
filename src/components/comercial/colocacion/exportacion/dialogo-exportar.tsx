"use client";

// «Exportar selección» y «Exportar» de cada tarjeta: un diálogo para combinar
// componentes en un archivo (POST /solicitudes/exportar-componentes).
//
//  1. Componentes, con orden accesible (botones subir/bajar, sin arrastrar).
//     Nada se incluye solo: «Exportar» de una tarjeta propone sólo esa.
//  2. Formato: Excel (gráficas como imagen, datos en celdas), HTML (imágenes y
//     tablas, sin conexión, imprimible) o CSV (series, nunca imágenes; varios
//     componentes llegan en ZIP).
//  3. Filas de la tabla: página visible, filas seleccionadas o todos los
//     resultados filtrados. Separado de la elección de componentes.
//  4. Columnas de la tabla y su orden.
//  5. Resumen: rango efectivo, estados, asesor, universidad, moneda, filas y
//     fecha de consulta.
//  6. Confirmar: se congela el contexto, se capturan las gráficas y se
//     descarga. Etapas visibles, sin porcentajes inventados.
//
// Modal de HeroUI: foco contenido, Escape cierra y el foco vuelve al botón
// que lo abrió. En móvil ocupa la pantalla y se desplaza por dentro.
import React from "react";
import {
  Button,
  Checkbox,
  Chip,
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader,
  Radio,
  RadioGroup,
  Select,
  SelectItem,
  Spinner,
} from "@heroui/react";
import { ArrowDown, ArrowUp, CheckCircle2, FileDown, Plus, X } from "lucide-react";
import type { FormatoExportacion } from "@/src/types/comercial";
import { formatearInstante, formatearRango } from "@/src/lib/comercial/calculos/calendario";
import { ESTADOS_CREDITO, nombreEstado } from "@/src/lib/comercial/calculos/estados";
import { formatearEntero, nombreMoneda, pluralCreditos } from "@/src/lib/comercial/presentacion/formato";
import { conteoPrincipal } from "@/src/lib/comercial/calculos/metricas";
import { NOMBRES_ENTIDAD } from "@/src/lib/tema/entidad/tema-entidad";
import {
  COLUMNAS_CREDITOS,
  COLUMNAS_POR_DEFECTO,
  TITULOS_COMPONENTE_EXPORTABLE,
  TITULOS_FUENTE_REPARTO,
  mover,
  seraZip,
  validarSeleccion,
  type AlcanceTabla,
  type ColumnaCredito,
  type FuenteReparto,
  type IdComponente,
  type SeleccionExportacion,
} from "@/src/lib/comercial/exportacion/manifiesto";
import type { EstadoColocacion, EtapaExportacion, ResultadoExportacion } from "../../hooks/use-colocacion";

const ORDEN_INICIAL: IdComponente[] = ["evolucion", "reparto", "desglose"];

const ETAPAS: Record<EtapaExportacion, string> = {
  capturando: "Preparando imágenes",
  generando: "Generando archivo",
  descargando: "Descargando",
};

const FORMATOS: { valor: FormatoExportacion; texto: string; nota: string }[] = [
  {
    valor: "xlsx",
    texto: "Excel (.xlsx)",
    nota: "Excel: la gráfica se incluye como imagen; su tabla de datos sí se puede utilizar en celdas.",
  },
  { valor: "html", texto: "HTML (.html)", nota: "Incluye imágenes y tablas; se abre sin conexión y se puede imprimir." },
  { valor: "csv", texto: "CSV (.csv)", nota: "Contiene las series y las filas, nunca imágenes." },
];

const ETIQUETA_COLUMNA = new Map<string, string>(COLUMNAS_CREDITOS.map((c) => [c.clave, c.etiqueta]));

function Seccion({ titulo, children, id }: { titulo: string; children: React.ReactNode; id: string }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3 border-t border-default-100 pt-4 first:border-t-0 first:pt-0">
      <h3 id={id} className="text-sm font-semibold">
        {titulo}
      </h3>
      {children}
    </section>
  );
}

function BotonesOrden({
  nombre,
  indice,
  total,
  alMover,
}: {
  nombre: string;
  indice: number;
  total: number;
  alMover: (direccion: -1 | 1) => void;
}) {
  return (
    <span className="flex shrink-0 gap-1">
      <Button isIconOnly size="sm" radius="full" variant="light" isDisabled={indice === 0} aria-label={`Subir ${nombre}`} onPress={() => alMover(-1)}>
        <ArrowUp className="h-4 w-4" aria-hidden />
      </Button>
      <Button
        isIconOnly
        size="sm"
        radius="full"
        variant="light"
        isDisabled={indice === total - 1}
        aria-label={`Bajar ${nombre}`}
        onPress={() => alMover(1)}
      >
        <ArrowDown className="h-4 w-4" aria-hidden />
      </Button>
    </span>
  );
}

function Dato({ etiqueta, valor }: { etiqueta: string; valor: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col">
      <dt className="text-xs text-default-500">{etiqueta}</dt>
      <dd className="break-words text-sm">{valor}</dd>
    </div>
  );
}

const FUENTE_DE_VISTA: Record<string, FuenteReparto> = {
  asesores: "asesores",
  universidades: "universidades",
  cruce: "asesores_universidades",
};

export function DialogoExportar({
  estado,
  abierto,
  inicial,
  alCerrar,
}: {
  estado: EstadoColocacion;
  abierto: boolean;
  /** Componente de la tarjeta que abrió el diálogo; null = «Exportar selección». */
  inicial: IdComponente | null;
  alCerrar: () => void;
}) {
  const [orden, setOrden] = React.useState<IdComponente[]>(ORDEN_INICIAL);
  const [incluidos, setIncluidos] = React.useState<ReadonlySet<IdComponente>>(new Set());
  const [formato, setFormato] = React.useState<FormatoExportacion>("xlsx");
  const [fuente, setFuente] = React.useState<FuenteReparto>("asesores");
  const [alcance, setAlcance] = React.useState<AlcanceTabla>("todos");
  const [columnas, setColumnas] = React.useState<ColumnaCredito[]>([...COLUMNAS_POR_DEFECTO]);
  const [etapa, setEtapa] = React.useState<EtapaExportacion | null>(null);
  const [resultado, setResultado] = React.useState<ResultadoExportacion | null>(null);
  const enCurso = React.useRef(false);
  // El botón ocupado suelta el foco; al terminar se lleva al resultado.
  const refResultado = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (resultado && !etapa) refResultado.current?.focus();
  }, [resultado, etapa]);

  // Cada apertura empieza sin componentes, salvo el de la tarjeta que lo abrió.
  React.useEffect(() => {
    if (!abierto) return;
    setIncluidos(new Set(inicial ? [inicial] : []));
    setResultado(null);
    setEtapa(null);
    setAlcance(estado.seleccionFilas.size > 0 ? "seleccion" : "todos");
    // Sólo al abrir.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abierto, inicial]);

  const { version, evolucion, desglose, distribucion, moneda, tabla, pagina, seleccionFilas, entidad } = estado;
  const contexto = abierto ? estado.contextoExportacion() : null;
  const componentes = orden.filter((id) => incluidos.has(id));
  const seleccion: SeleccionExportacion = {
    formato,
    componentes,
    fuenteReparto: fuente,
    alcanceTabla: alcance,
    columnas,
    moneda,
  };
  const errores = validarSeleccion(seleccion, contexto);
  // Sin datos del reparto no hay qué dibujar (HTML y Excel llevan su imagen).
  const repartoSinImagen = incluidos.has("reparto") && formato !== "csv" && !distribucion.datos;
  const ocupado = etapa !== null;
  const preparando = estado.preparacion.fase === "preparando";
  const puedeConfirmar = errores.length === 0 && !repartoSinImagen && !ocupado && !preparando;

  const alternar = (id: IdComponente) =>
    setIncluidos((previos) => {
      const nuevos = new Set(previos);
      if (nuevos.has(id)) nuevos.delete(id);
      else nuevos.add(id);
      return nuevos;
    });

  const confirmar = async () => {
    if (enCurso.current || !puedeConfirmar) return;
    enCurso.current = true;
    setResultado(null);
    try {
      const final = await estado.exportarSeleccion(seleccion, setEtapa);
      setResultado(final);
    } finally {
      setEtapa(null);
      enCurso.current = false;
    }
  };

  const evol = evolucion.datos;
  const criterio = evol?.filtros.criterio_fecha ?? "desembolso";
  const filasPagina = desglose.datos?.creditos.length ?? 0;
  const totalFilas = desglose.datos?.total ?? (evol ? conteoPrincipal(evol, criterio) : 0);
  const filasExportadas =
    alcance === "pagina" ? filasPagina : alcance === "seleccion" ? seleccionFilas.size : totalFilas;
  const estadosPreparados = version?.estados ?? [];
  const textoEstados =
    tabla.estado !== null
      ? `${nombreEstado(tabla.estado)} (sólo en la tabla)`
      : estadosPreparados.length === 0 || estadosPreparados.length === ESTADOS_CREDITO.length
        ? "Todos los estados"
        : estadosPreparados.length <= 4
          ? estadosPreparados.map(nombreEstado).join(", ")
          : `${estadosPreparados.length} estados`;
  const vistaReparto = Object.entries(FUENTE_DE_VISTA).find(([, f]) => f === fuente)?.[0];

  return (
    <Modal
      isOpen={abierto}
      onOpenChange={(abrir) => {
        if (!abrir && !ocupado) alCerrar();
      }}
      isDismissable={!ocupado}
      hideCloseButton={ocupado}
      size="3xl"
      scrollBehavior="inside"
      placement="center"
      classNames={{ base: "max-sm:m-0 max-sm:h-[100dvh] max-sm:max-h-[100dvh] max-sm:rounded-none" }}
    >
      <ModalContent>
        <ModalHeader className="flex flex-col gap-1">
          <span>Exportar selección</span>
          <span className="text-sm font-normal text-default-500">
            Combina gráficas y la tabla en un solo archivo. Los filtros de la pantalla no cambian.
          </span>
        </ModalHeader>
        <ModalBody className="gap-5">
          <Seccion titulo="1. Componentes" id="exp-componentes">
            <p className="text-xs text-default-500">Marca los que quieres incluir y ordénalos con las flechas.</p>
            <ol className="flex flex-col gap-2">
              {orden.map((id, indice) => (
                <li key={id} className="flex flex-col gap-2 rounded-2xl border border-default-100 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <Checkbox isSelected={incluidos.has(id)} onValueChange={() => alternar(id)} isDisabled={ocupado}>
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">{TITULOS_COMPONENTE_EXPORTABLE[id]}</span>
                        <Chip size="sm" variant="flat">
                          {id === "desglose" ? "Tabla" : "Gráfica"}
                        </Chip>
                      </span>
                    </Checkbox>
                    <BotonesOrden
                      nombre={TITULOS_COMPONENTE_EXPORTABLE[id]}
                      indice={indice}
                      total={orden.length}
                      alMover={(direccion) => setOrden((previo) => mover(previo, indice, direccion))}
                    />
                  </div>
                  {id === "reparto" && incluidos.has("reparto") && (
                    <Select
                      label="Reparto por"
                      labelPlacement="outside-left"
                      size="sm"
                      radius="lg"
                      variant="bordered"
                      disallowEmptySelection
                      selectedKeys={[fuente]}
                      onSelectionChange={(claves) => setFuente(String(Array.from(claves)[0]) as FuenteReparto)}
                      className="max-w-xs"
                    >
                      {(Object.keys(TITULOS_FUENTE_REPARTO) as FuenteReparto[]).map((f) => (
                        <SelectItem key={f}>{TITULOS_FUENTE_REPARTO[f].replace("Reparto por ", "")}</SelectItem>
                      ))}
                    </Select>
                  )}
                  {id === "reparto" && repartoSinImagen && (
                    <p className="text-xs text-warning-700 dark:text-warning-500">
                      El reparto todavía no se ha cargado. Desplázate hasta él para cargarlo, o elige CSV.
                    </p>
                  )}
                </li>
              ))}
            </ol>
          </Seccion>

          <Seccion titulo="2. Formato" id="exp-formato">
            <RadioGroup
              aria-labelledby="exp-formato"
              value={formato}
              onValueChange={(v) => setFormato(v as FormatoExportacion)}
              isDisabled={ocupado}
            >
              {FORMATOS.map((f) => (
                <Radio key={f.valor} value={f.valor} description={f.nota}>
                  {f.texto}
                </Radio>
              ))}
            </RadioGroup>
            {seraZip(seleccion) && (
              <p className="rounded-xl bg-primary/10 px-3 py-2 text-xs" role="note">
                Con varios componentes en CSV se descarga un ZIP, con un archivo por componente y los filtros de cada uno.
              </p>
            )}
          </Seccion>

          {incluidos.has("desglose") && (
            <>
              <Seccion titulo="3. Filas de la tabla" id="exp-filas">
                <RadioGroup
                  aria-labelledby="exp-filas"
                  value={alcance}
                  onValueChange={(v) => setAlcance(v as AlcanceTabla)}
                  isDisabled={ocupado}
                >
                  <Radio value="pagina" description={`Sólo la página ${pagina}: las demás páginas no se incluyen.`}>
                    Página visible ({pluralCreditos(filasPagina, "fila", "filas")})
                  </Radio>
                  <Radio
                    value="seleccion"
                    isDisabled={seleccionFilas.size === 0}
                    description={seleccionFilas.size === 0 ? "Marca filas en la tabla para usar esta opción." : undefined}
                  >
                    Filas seleccionadas ({formatearEntero(seleccionFilas.size)})
                  </Radio>
                  <Radio value="todos">Todos los resultados filtrados ({pluralCreditos(totalFilas, "fila", "filas")})</Radio>
                </RadioGroup>
              </Seccion>

              <Seccion titulo="4. Columnas" id="exp-columnas">
                <ol className="flex flex-col gap-1">
                  {columnas.map((clave, indice) => (
                    <li key={clave} className="flex items-center justify-between gap-2 rounded-xl px-2 py-1 hover:bg-default-50">
                      <span className="text-sm">{ETIQUETA_COLUMNA.get(clave)}</span>
                      <span className="flex items-center gap-1">
                        <BotonesOrden
                          nombre={ETIQUETA_COLUMNA.get(clave) ?? clave}
                          indice={indice}
                          total={columnas.length}
                          alMover={(direccion) => setColumnas((previas) => mover(previas, indice, direccion))}
                        />
                        <Button
                          isIconOnly
                          size="sm"
                          radius="full"
                          variant="light"
                          aria-label={`Quitar la columna ${ETIQUETA_COLUMNA.get(clave)}`}
                          onPress={() => setColumnas((previas) => previas.filter((c) => c !== clave))}
                        >
                          <X className="h-4 w-4" aria-hidden />
                        </Button>
                      </span>
                    </li>
                  ))}
                </ol>
                {columnas.length < COLUMNAS_CREDITOS.length && (
                  <Select
                    aria-label="Añadir columna"
                    placeholder="Añadir columna"
                    size="sm"
                    radius="lg"
                    variant="bordered"
                    selectedKeys={[]}
                    startContent={<Plus className="h-4 w-4 text-default-400" aria-hidden />}
                    onSelectionChange={(claves) => {
                      const clave = Array.from(claves)[0];
                      if (clave !== undefined) setColumnas((previas) => [...previas, String(clave) as ColumnaCredito]);
                    }}
                    className="max-w-xs"
                  >
                    {COLUMNAS_CREDITOS.filter((c) => !columnas.includes(c.clave)).map((c) => (
                      <SelectItem key={c.clave}>{c.etiqueta}</SelectItem>
                    ))}
                  </Select>
                )}
              </Seccion>
            </>
          )}

          <Seccion titulo={incluidos.has("desglose") ? "5. Revisa antes de descargar" : "3. Revisa antes de descargar"} id="exp-resumen">
            {contexto && version ? (
              <dl className="grid grid-cols-1 gap-3 rounded-2xl bg-default-50 p-4 sm:grid-cols-2 dark:bg-default-100/40">
                <Dato etiqueta="Entidad" valor={entidad ? NOMBRES_ENTIDAD[entidad] : "One2Credit (API Key)"} />
                <Dato etiqueta="Rango efectivo" valor={formatearRango(contexto.rango.desde, contexto.rango.hasta)} />
                <Dato etiqueta="Criterio" valor={criterio === "creacion" ? "Fecha de creación" : "Fecha de desembolso"} />
                <Dato etiqueta="Estados" valor={textoEstados} />
                <Dato
                  etiqueta="Asesor"
                  valor={tabla.asesor?.nombre ?? version.consulta.asesor?.nombre ?? "Todos"}
                />
                <Dato
                  etiqueta="Universidad"
                  valor={tabla.universidad?.nombre ?? version.consulta.universidad?.nombre ?? "Todas"}
                />
                <Dato etiqueta="Moneda" valor={moneda ? nombreMoneda(moneda) : "Sólo conteos (sin importes)"} />
                {incluidos.has("desglose") && (
                  <Dato
                    etiqueta="Filas de la tabla"
                    valor={`${pluralCreditos(filasExportadas, "fila", "filas")} · ${formatearRango(contexto.tabla.rango.desde, contexto.tabla.rango.hasta)}`}
                  />
                )}
                {incluidos.has("reparto") && vistaReparto && <Dato etiqueta="Reparto" valor={TITULOS_FUENTE_REPARTO[fuente]} />}
                <Dato etiqueta="Fecha de consulta" valor={formatearInstante(version.consultado_en) ?? "—"} />
              </dl>
            ) : (
              <p className="text-sm text-default-500">Consulta primero para tener datos que exportar.</p>
            )}
            {errores.length > 0 && componentes.length > 0 && (
              <ul className="flex flex-col gap-1 text-xs text-warning-700 dark:text-warning-500">
                {errores.map((e) => (
                  <li key={e}>{e}</li>
                ))}
              </ul>
            )}
          </Seccion>

          {(etapa || resultado) && (
            <div ref={refResultado} tabIndex={-1} aria-live="polite" role="status" className="flex flex-col gap-2 outline-none">
              {etapa && (
                <p className="flex items-center gap-2 text-sm">
                  <Spinner size="sm" />
                  {ETAPAS[etapa]}
                </p>
              )}
              {resultado?.tipo === "ok" && (
                <p className="flex items-center gap-2 text-sm text-success-700 dark:text-success-500">
                  <CheckCircle2 className="h-4 w-4" aria-hidden />
                  Descarga iniciada: {resultado.nombre}
                </p>
              )}
              {resultado && resultado.tipo !== "ok" && (
                <p role="alert" className={`text-sm ${resultado.tipo === "error" ? "text-danger" : "text-warning-700 dark:text-warning-500"}`}>
                  {resultado.mensaje}
                </p>
              )}
            </div>
          )}
        </ModalBody>
        <ModalFooter>
          <Button radius="full" variant="light" onPress={alCerrar} isDisabled={ocupado}>
            {resultado?.tipo === "ok" ? "Cerrar" : "Cancelar"}
          </Button>
          <Button
            radius="full"
            color="primary"
            onPress={() => void confirmar()}
            isDisabled={!puedeConfirmar}
            isLoading={ocupado}
            startContent={ocupado ? null : <FileDown className="h-4 w-4" aria-hidden />}
          >
            {preparando ? "Esperando los datos" : "Confirmar descarga"}
          </Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
}
