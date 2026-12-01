"use client";

// Pestaña «Información general».
//
//  - Encabezado con el selector de cosecha (y «Configurar cosechas» para
//    quien tiene `comercial:cosechas:gestionar`).
//  - Bloque REAL de cumplimiento: «Meta de cumplimiento · COP» en cuanto se
//    elige la cosecha y «Desembolsado en la cosecha · COP» con su porcentaje,
//    calculados por el backend sobre toda la entidad (sin los filtros de
//    Colocación). La barra se limita a 100 %; el texto conserva el valor real.
//  - «Desembolsado por mes · COP»: la serie real que acompaña al cumplimiento.
//  - Las gráficas que siguen siendo sintéticas quedan aparte, con su propia
//    etiqueta «Datos de ejemplo». Sus indicadores de ejemplo se retiraron.
import React from "react";
import { Button, Chip, Select, SelectItem, Skeleton, Tab, Tabs } from "@heroui/react";
import { motion, useReducedMotion } from "framer-motion";
import { AlertTriangle, FlaskConical, Info, Pencil, RefreshCw, Settings2 } from "lucide-react";
import { formatearInstante, formatearRango, hoyBogota } from "@/src/lib/comercial/calculos/calendario";
import {
  formatearEntero,
  formatearMonto,
  formatearMontoCompacto,
  pluralCreditos,
} from "@/src/lib/comercial/presentacion/formato";
import { filasEvolucion } from "@/src/lib/comercial/calculos/metricas";
import { textoProgreso } from "@/src/lib/comercial/api/preparacion";
import {
  ETIQUETA_ESTADO_COSECHA,
  cosechaInicial,
  estadoCosecha,
  instanteUtc,
  presentarAvance,
  presentarMeta,
} from "@/src/lib/comercial/cosechas/cosechas";
import { mesesDeMuestra, muestraDelMes } from "@/src/lib/comercial/presentacion/muestra";
import { NOMBRES_ENTIDAD } from "@/src/lib/tema/entidad/tema-entidad";
import type { Cosecha } from "@/src/types/comercial";
import { BarrasRanking } from "./graficas/barras-ranking";
import { GraficaArea, GraficaColumnas, GraficaNavegable } from "./graficas/grafica-navegable";
import { Aparecer, BotonTabla, Cifra, Pildora, SUPERFICIE_TARJETA, TablaValores, Tarjeta } from "./compartidos/piezas";
import { useColoresGrafica } from "./hooks/use-colores-grafica";
import { useCosechas } from "./hooks/use-cosechas";
import { useCumplimiento, type EstadoAvance, type EstadoMeta } from "./hooks/use-cumplimiento";
import { CAPACIDAD, usePuede } from "../sesion/use-capacidades";
import { ModalCosechas } from "./cosechas/modal-cosechas";
import { ModalMeta } from "./cosechas/modal-meta";

// ── Cumplimiento real ───────────────────────────────────────────────────────

function Aviso({ children, tono = "aviso" }: { children: React.ReactNode; tono?: "aviso" | "info" }) {
  return (
    <p
      className={`flex items-start gap-2 rounded-2xl px-3 py-2 text-sm ${
        tono === "aviso"
          ? "border border-warning-200 bg-warning-50 dark:border-warning-500/30 dark:bg-warning-500/10"
          : "bg-default-100/60 text-default-600 dark:bg-default-100/30"
      }`}
    >
      {tono === "aviso" ? (
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden />
      ) : (
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-default-500" aria-hidden />
      )}
      <span>{children}</span>
    </p>
  );
}

function BarraAvance({ ancho, texto }: { ancho: number; texto: string }) {
  const reducir = useReducedMotion();
  return (
    <div
      role="progressbar"
      aria-label="Avance sobre la meta"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(ancho)}
      aria-valuetext={texto}
      className="h-3 w-full overflow-hidden rounded-full bg-default-100"
    >
      <motion.div
        className="h-full rounded-full bg-primary"
        initial={reducir ? false : { width: 0 }}
        animate={{ width: `${ancho}%` }}
        transition={{ duration: reducir ? 0 : 0.6, ease: [0.22, 1, 0.36, 1] }}
      />
    </div>
  );
}

function BloqueCumplimiento({
  cosecha,
  entidad,
  hoy,
  meta,
  avance,
  puedeEditarMeta,
  alEditarMeta,
  alReintentar,
}: {
  cosecha: Cosecha;
  entidad: string | null;
  hoy: string;
  meta: EstadoMeta;
  avance: EstadoAvance;
  puedeEditarMeta: boolean;
  alEditarMeta: () => void;
  alReintentar: () => void;
}) {
  const estado = estadoCosecha(cosecha, hoy);
  const presentacionMeta = meta.datos ? presentarMeta(meta.datos.monto) : null;
  const datos = avance.datos;
  const presentacion = datos ? presentarAvance(datos) : null;
  const efectivas = datos?.evolucion.filtros;
  const actualizadaMeta = formatearInstante(instanteUtc(meta.datos?.fecha_actualizacion ?? null));

  return (
    <Tarjeta
      rotulo={`Cumplimiento · ${entidad ? NOMBRES_ENTIDAD[entidad as keyof typeof NOMBRES_ENTIDAD] : "One2Credit"}`}
      titulo={`Cosecha ${cosecha.codigo}`}
      idTitulo="titulo-cumplimiento"
      acciones={
        <>
          <Chip size="sm" variant="flat">
            {formatearRango(cosecha.fecha_desde, cosecha.fecha_hasta)}
          </Chip>
          <Chip size="sm" variant="flat" color={estado === "en_curso" ? "primary" : "default"}>
            {ETIQUETA_ESTADO_COSECHA[estado]}
          </Chip>
        </>
      }
    >
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
        {/* Meta: se ve en cuanto se elige la cosecha. */}
        <div className="flex flex-col gap-2">
          {meta.estado === "cargando" || (meta.estado === "inactivo" && !meta.datos) ? (
            <div className="flex flex-col gap-2" aria-busy>
              <span className="text-sm text-default-500">Meta de cumplimiento · COP</span>
              <Skeleton className="h-10 w-48 rounded-xl" />
            </div>
          ) : meta.estado === "error" ? (
            <div className="flex flex-col gap-1" role="alert">
              <span className="text-sm text-default-500">Meta de cumplimiento · COP</span>
              <span className="text-sm text-danger">{meta.decision?.mensaje ?? "No se pudo cargar la meta."}</span>
            </div>
          ) : (
            <Cifra
              rotulo="Meta de cumplimiento · COP"
              grande={presentacionMeta?.configurada}
              valor={
                presentacionMeta?.configurada ? (
                  presentacionMeta.texto
                ) : (
                  <span className="text-2xl text-default-500">Meta sin configurar</span>
                )
              }
              pildoras={actualizadaMeta && <Pildora>Actualizada el {actualizadaMeta}</Pildora>}
            />
          )}
          {puedeEditarMeta && meta.estado === "listo" && (
            <Button
              size="sm"
              radius="full"
              variant="flat"
              className="self-start"
              startContent={<Pencil className="h-3.5 w-3.5" aria-hidden />}
              onPress={alEditarMeta}
            >
              Editar meta
            </Button>
          )}
        </div>

        {/* Avance: desembolsos de toda la entidad en la cosecha. */}
        <div className="flex flex-col gap-2" aria-live="polite">
          {avance.estado === "futura" ? (
            <Cifra rotulo="Desembolsado en la cosecha · COP" valor={<span className="text-2xl text-default-500">Aún no inicia</span>} />
          ) : avance.estado === "error" ? (
            <div className="flex flex-col gap-2" role="alert">
              <span className="text-sm text-default-500">Desembolsado en la cosecha · COP</span>
              <span className="text-sm text-danger">
                <span className="font-medium">{avance.decision?.titulo ?? "No se pudo calcular el avance"}.</span>{" "}
                {avance.decision?.mensaje}
              </span>
              {avance.decision?.reintentable && (
                <Button size="sm" radius="full" variant="flat" color="danger" className="self-start" onPress={alReintentar}>
                  Reintentar
                </Button>
              )}
            </div>
          ) : datos && presentacion ? (
            <Cifra
              rotulo="Desembolsado en la cosecha · COP"
              grande={!presentacion.sinImporte}
              valor={presentacion.sinImporte ? <span className="text-2xl text-default-500">{presentacion.desembolsado}</span> : presentacion.desembolsado}
              pildoras={presentacion.porcentaje && <Pildora>{presentacion.porcentaje} de la meta</Pildora>}
            />
          ) : (
            <div className="flex flex-col gap-2" aria-busy>
              <span className="text-sm text-default-500">Desembolsado en la cosecha · COP</span>
              <Skeleton className="h-10 w-48 rounded-xl" />
              <span className="text-xs text-default-500">
                {avance.pausa === "oculta"
                  ? "En pausa mientras la pestaña está oculta."
                  : avance.pausa === "sin_conexion"
                    ? "Sin conexión: se reanuda en cuanto vuelva."
                    : avance.progreso && avance.estado === "preparando" && avance.progreso.estado !== "pendiente"
                      ? `Preparando los datos · ${textoProgreso(avance.progreso)}`
                      : avance.progreso?.estado === "pendiente"
                        ? "Consulta en espera"
                        : "Consultando los desembolsos"}
              </span>
            </div>
          )}
        </div>
      </div>

      {presentacion?.barra !== null && presentacion?.barra !== undefined && (
        <div className="mt-5 flex flex-col gap-1.5">
          <BarraAvance ancho={presentacion.barra} texto={`${presentacion.porcentaje} de la meta`} />
          <span className="text-xs text-default-500">
            {presentacion.porcentaje} de la meta{presentacion.barra === 100 && " · la barra se detiene en 100 %"}
          </span>
        </div>
      )}
      {presentacionMeta?.cero && datos && (
        <p className="mt-3 text-xs text-default-500">Con una meta de COP 0 no se calcula porcentaje.</p>
      )}

      {datos && (
        <div className="mt-5 flex flex-col gap-2">
          {datos.cantidad_sin_importe_cop > 0 && (
            <Aviso>
              {pluralCreditos(datos.cantidad_sin_importe_cop, "crédito COP no tiene", "créditos COP no tienen")} importe utilizable: la
              suma puede estar incompleta. Se cuentan en los {pluralCreditos(datos.cantidad_creditos_cop)} COP.
            </Aviso>
          )}
          {datos.cantidad_otras_monedas > 0 && (
            <Aviso>
              {pluralCreditos(datos.cantidad_otras_monedas, "crédito en otra moneda queda", "créditos en otras monedas quedan")} fuera de
              la suma en COP.
            </Aviso>
          )}
          <Aviso tono="info">
            Mide toda la entidad, sin los filtros de Colocación. Suma el valor de desembolso disponible, sin descontar recaudos ni
            otros movimientos: no es saldo de cartera ni utilidad.
          </Aviso>
          <p className="text-xs text-default-500">
            {efectivas && <>Fechas efectivas: {formatearRango(efectivas.fecha_desde, efectivas.fecha_hasta)}</>}
            {datos.evolucion.consultado_en && <> · Consultado el {formatearInstante(datos.evolucion.consultado_en)}</>}
          </p>
        </div>
      )}
    </Tarjeta>
  );
}

/** Serie real que acompaña al cumplimiento: desembolsado COP por mes. */
function SerieCosecha({ avance }: { avance: EstadoAvance }) {
  const colores = useColoresGrafica();
  const [foco, setFoco] = React.useState<number | null>(null);
  const [verTabla, setVerTabla] = React.useState(false);
  const datos = avance.datos;
  const filas = React.useMemo(
    () => (datos ? filasEvolucion(datos.evolucion.serie, "mes", "desembolso", "COP") : []),
    [datos],
  );
  const puntos = React.useMemo(
    () => filas.map((f) => ({ clave: f.inicio, etiqueta: f.etiqueta, etiquetaCorta: f.etiquetaCorta, valor: f.valor })),
    [filas],
  );
  const formatoValor = React.useCallback((v: number) => formatearMonto(String(v), "COP"), []);
  const formatoEje = React.useCallback((v: number) => formatearMontoCompacto(v, "COP"), []);
  if (!datos) return null;
  const texto = (i: number) =>
    `${filas[i].etiqueta}: ${filas[i].valorTexto === null ? "Sin importe disponible" : formatearMonto(filas[i].valorTexto, "COP")}, ${pluralCreditos(filas[i].creditos)}`;

  return (
    <Tarjeta
      rotulo={`Cosecha · ${formatearRango(datos.evolucion.filtros.fecha_desde, datos.evolucion.filtros.fecha_hasta)}`}
      titulo="Desembolsado por mes · COP"
      idTitulo="titulo-serie-cosecha"
      acciones={<BotonTabla activo={verTabla} alPulsar={() => setVerTabla((v) => !v)} />}
    >
      <p className="mb-2 min-h-5 text-sm text-default-600" aria-hidden>
        {foco !== null && filas[foco] ? texto(foco) : "Pasa el puntero o usa las flechas para ver cada mes."}
      </p>
      <GraficaNavegable cantidad={filas.length} foco={foco} alEnfocar={setFoco} etiqueta="Desembolsado en COP por mes de la cosecha" describir={texto}>
        <GraficaColumnas
          datos={puntos}
          colores={colores}
          color={colores.primaria}
          alto={240}
          nombreSerie="COP"
          formatoValor={formatoValor}
          formatoEje={formatoEje}
          seleccion={null}
          alPasar={setFoco}
          anchoEjeY={84}
        />
      </GraficaNavegable>
      {verTabla && (
        <TablaValores
          titulo="Desembolsado por mes de la cosecha (COP)"
          columnas={[
            { clave: "mes", etiqueta: "Mes" },
            { clave: "fechas", etiqueta: "Fechas" },
            { clave: "creditos", etiqueta: "Créditos", numerica: true },
            { clave: "valor", etiqueta: "Desembolsado (COP)", numerica: true },
          ]}
          filas={filas.map((fila) => ({
            mes: `${fila.etiqueta}${fila.parcial ? " (parcial)" : ""}`,
            fechas: formatearRango(fila.inicio, fila.fin),
            creditos: formatearEntero(fila.creditos),
            valor: fila.valorTexto === null ? "Sin importe disponible" : formatearMonto(fila.valorTexto, "COP"),
          }))}
        />
      )}
    </Tarjeta>
  );
}

// ── Gráficas de ejemplo (sintéticas, aparte) ────────────────────────────────

function GraficasDeEjemplo() {
  const colores = useColoresGrafica();
  const meses = React.useMemo(() => mesesDeMuestra(hoyBogota()), []);
  const [clave, setClave] = React.useState(() => meses.find((m) => m.clave.endsWith("-10"))?.clave ?? meses.at(-1)!.clave);
  const [foco, setFoco] = React.useState<number | null>(null);
  const [verTabla, setVerTabla] = React.useState(false);
  const muestra = React.useMemo(() => muestraDelMes(clave), [clave]);
  const puntos = React.useMemo(
    () =>
      muestra.dias.map((dia) => ({
        clave: dia.fecha,
        etiqueta: `${dia.dia} de ${muestra.etiqueta.split(" ")[0].toLowerCase()}`,
        etiquetaCorta: String(dia.dia),
        valor: dia.acumulado,
      })),
    [muestra],
  );
  const diaFoco = foco !== null ? muestra.dias[foco] : null;

  return (
    <section aria-labelledby="titulo-ejemplos" className="flex flex-col gap-4 rounded-[28px] border border-dashed border-default-300 p-4 sm:p-5">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <h3 id="titulo-ejemplos" className="text-lg font-semibold tracking-tight">
            Gráficas de ejemplo
          </h3>
          <Chip size="sm" variant="flat" color="warning" startContent={<FlaskConical className="ml-1 h-3.5 w-3.5" aria-hidden />}>
            Datos de ejemplo
          </Chip>
        </div>
        <Tabs
          aria-label="Periodo de la muestra"
          size="sm"
          radius="full"
          color="primary"
          variant="solid"
          selectedKey={clave}
          onSelectionChange={(nueva) => {
            setClave(String(nueva));
            setFoco(null);
          }}
          classNames={{ base: "max-w-full", tabList: "overflow-x-auto bg-default-100/80 backdrop-blur", tab: "px-3" }}
        >
          {meses.map((mes) => (
            <Tab key={mes.clave} title={mes.etiqueta.split(" ")[0]} aria-label={mes.etiqueta} />
          ))}
        </Tabs>
      </header>
      <p className="text-xs text-default-500">
        Muestra sintética para ilustrar el diseño: no son créditos reales ni dependen de la cosecha elegida.
      </p>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Tarjeta
          className="lg:col-span-8"
          rotulo="Tendencia · ejemplo"
          titulo={`Créditos acumulados por día (créditos) · ${muestra.etiqueta}`}
          idTitulo="titulo-tendencia-muestra"
          acciones={<BotonTabla activo={verTabla} alPulsar={() => setVerTabla((v) => !v)} />}
        >
          <p className="mb-2 min-h-5 text-sm text-default-600" aria-hidden>
            {diaFoco ? (
              <>
                <span className="font-semibold text-foreground">{pluralCreditos(diaFoco.acumulado)}</span> acumulados al{" "}
                {puntos[foco!].etiqueta} · {pluralCreditos(diaFoco.creditos)} ese día
              </>
            ) : (
              <>Pasa el puntero o usa las flechas para ver cada día.</>
            )}
          </p>
          <GraficaNavegable
            cantidad={puntos.length}
            foco={foco}
            alEnfocar={setFoco}
            etiqueta={`Créditos acumulados por día en ${muestra.etiqueta}, datos de ejemplo`}
            describir={(i) =>
              `${puntos[i].etiqueta}: ${pluralCreditos(muestra.dias[i].acumulado)} acumulados, ${pluralCreditos(muestra.dias[i].creditos)} ese día`
            }
          >
            <GraficaArea
              datos={puntos}
              colores={colores}
              color={colores.primaria}
              alto={260}
              nombreSerie="créditos acumulados"
              formatoValor={(v) => pluralCreditos(v)}
              formatoEje={(v) => formatearEntero(v)}
              foco={foco}
              alPasar={setFoco}
            />
          </GraficaNavegable>
          {verTabla && (
            <TablaValores
              titulo={`Créditos por día en ${muestra.etiqueta} (ejemplo)`}
              columnas={[
                { clave: "dia", etiqueta: "Día" },
                { clave: "creditos", etiqueta: "Créditos del día", numerica: true },
                { clave: "acumulado", etiqueta: "Acumulado", numerica: true },
                { clave: "monto", etiqueta: "Monto (COP)", numerica: true },
              ]}
              filas={muestra.dias.map((dia, i) => ({
                dia: puntos[i].etiqueta,
                creditos: formatearEntero(dia.creditos),
                acumulado: formatearEntero(dia.acumulado),
                monto: formatearMonto(String(dia.monto), "COP"),
              }))}
            />
          )}
        </Tarjeta>

        <Tarjeta className="lg:col-span-4" rotulo="Reparto · ejemplo" titulo="Créditos por asesor (créditos)">
          <Aparecer key={`asesores-${clave}`}>
            <BarrasRanking
              etiqueta={`Créditos por asesor en ${muestra.etiqueta}, datos de ejemplo`}
              color={colores.primaria}
              formatoCantidad={(n) => formatearEntero(n)}
              filas={muestra.asesores.map((asesor) => ({
                clave: asesor.nombre,
                nombre: asesor.nombre,
                cantidad: asesor.creditos,
                parte: muestra.creditos ? asesor.creditos / muestra.creditos : 0,
                detalle: formatearMonto(String(asesor.monto), "COP"),
              }))}
            />
          </Aparecer>
        </Tarjeta>
      </div>
    </section>
  );
}

// ── Pestaña ─────────────────────────────────────────────────────────────────

export function InformacionGeneral() {
  const hoy = React.useMemo(() => hoyBogota(), []);
  const catalogo = useCosechas(true);
  const [elegida, setElegida] = React.useState<number | null>(null);
  const [modal, setModal] = React.useState<"cosechas" | "meta" | null>(null);
  const puedeCosechas = usePuede(CAPACIDAD.gestionarCosechas) === true;
  const puedeMetas = usePuede(CAPACIDAD.gestionarMetas) === true;

  const cosechas = catalogo.cosechas;
  const cosecha = React.useMemo(
    () => (cosechas ? (cosechas.find((c) => c.id === elegida) ?? cosechaInicial(cosechas, hoy)) : null),
    [cosechas, elegida, hoy],
  );
  // 404: la cosecha ya no existe; se vuelve a leer el catálogo y se propone otra.
  const alPerderCosecha = React.useCallback(() => {
    setElegida(null);
    catalogo.recargar();
  }, [catalogo]);
  const { meta, avance, actualizar, reintentar, alGuardarMeta } = useCumplimiento(cosecha, catalogo.entidad, hoy, alPerderCosecha);

  // Al cambiar de entidad, la meta y el avance se vacían (en el hook); la
  // cosecha elegida se conserva si existe en el catálogo nuevo.
  const cargandoCatalogo = catalogo.estado === "cargando" && !cosechas;
  const vacio = cosechas !== null && cosechas.length === 0;

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex flex-col gap-1">
          <h2 className="text-xl font-semibold tracking-tight">Información general</h2>
          <p className="text-sm text-default-500">Meta y avance de la cosecha para la entidad seleccionada</p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <Select
            aria-label="Cosecha"
            label="Cosecha"
            labelPlacement="outside-left"
            size="sm"
            radius="full"
            variant="bordered"
            className="w-full sm:w-72"
            isLoading={cargandoCatalogo}
            isDisabled={vacio || (!cosechas && !cargandoCatalogo)}
            placeholder={vacio ? "No hay cosechas configuradas" : "Elige una cosecha"}
            disallowEmptySelection
            selectedKeys={cosecha ? [String(cosecha.id)] : []}
            onSelectionChange={(claves) => {
              const id = Number(Array.from(claves)[0]);
              if (!Number.isNaN(id)) setElegida(id);
            }}
          >
            {(cosechas ?? []).map((c) => (
              <SelectItem key={String(c.id)} textValue={`${c.codigo} · ${formatearRango(c.fecha_desde, c.fecha_hasta)}`}>
                <span className="flex flex-col">
                  <span className="font-medium">{c.codigo}</span>
                  <span className="text-xs text-default-500">
                    {formatearRango(c.fecha_desde, c.fecha_hasta)} · {ETIQUETA_ESTADO_COSECHA[estadoCosecha(c, hoy)]}
                  </span>
                </span>
              </SelectItem>
            ))}
          </Select>
          <Button
            size="sm"
            radius="full"
            variant="flat"
            startContent={<RefreshCw className="h-4 w-4" aria-hidden />}
            isDisabled={!cosecha}
            onPress={() => {
              catalogo.recargar();
              actualizar();
            }}
          >
            Actualizar
          </Button>
          {puedeCosechas && (
            <Button
              size="sm"
              radius="full"
              variant="bordered"
              className="border-default-200"
              startContent={<Settings2 className="h-4 w-4" aria-hidden />}
              onPress={() => setModal("cosechas")}
            >
              Configurar cosechas
            </Button>
          )}
        </div>
      </header>

      {catalogo.estado === "error" && !cosechas ? (
        <div className={`${SUPERFICIE_TARJETA} flex flex-col items-center gap-3 px-6 py-10 text-center`} role="alert">
          <p className="font-medium">{catalogo.decision?.titulo ?? "No se pudieron cargar las cosechas"}</p>
          <p className="max-w-md text-sm text-default-500">{catalogo.decision?.mensaje}</p>
          {catalogo.decision?.reintentable && (
            <Button radius="full" variant="flat" onPress={catalogo.recargar}>
              Reintentar
            </Button>
          )}
        </div>
      ) : vacio ? (
        <div className={`${SUPERFICIE_TARJETA} flex flex-col items-center gap-3 px-6 py-10 text-center`}>
          <p className="font-medium">No hay cosechas configuradas</p>
          <p className="max-w-md text-sm text-default-500">
            {puedeCosechas
              ? "Crea la primera cosecha para fijar metas y medir el avance."
              : "Cuando un administrador configure las cosechas, aquí verás la meta y el avance."}
          </p>
          {puedeCosechas && (
            <Button radius="full" color="primary" onPress={() => setModal("cosechas")}>
              Configurar cosechas
            </Button>
          )}
        </div>
      ) : cosecha ? (
        <Aparecer key={`${catalogo.entidad}-${cosecha.id}`}>
          <div className="flex flex-col gap-4">
            <BloqueCumplimiento
              cosecha={cosecha}
              entidad={catalogo.entidad}
              hoy={hoy}
              meta={meta}
              avance={avance}
              puedeEditarMeta={puedeMetas}
              alEditarMeta={() => setModal("meta")}
              alReintentar={reintentar}
            />
            <SerieCosecha avance={avance} />
          </div>
        </Aparecer>
      ) : (
        <div className={`${SUPERFICIE_TARJETA} flex flex-col gap-3 p-6`} aria-busy>
          <Skeleton className="h-6 w-40 rounded-lg" />
          <Skeleton className="h-12 w-64 rounded-xl" />
        </div>
      )}

      <GraficasDeEjemplo />

      <ModalCosechas abierto={modal === "cosechas"} cosechas={cosechas} hoy={hoy} alCerrar={() => setModal(null)} />
      {cosecha && (
        <ModalMeta
          abierto={modal === "meta"}
          cosecha={cosecha}
          entidad={catalogo.entidad}
          montoActual={meta.datos?.monto ?? null}
          alCerrar={() => setModal(null)}
          alGuardada={alGuardarMeta}
          alPerderCosecha={alPerderCosecha}
        />
      )}
    </div>
  );
}
