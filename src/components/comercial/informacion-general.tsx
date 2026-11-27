"use client";

// Pestaña «Información general»: una muestra SINTÉTICA y estable, marcada como
// «Datos de ejemplo». No consulta al backend. Al elegir un mes cambian el
// total, el monto, la tendencia y el reparto por asesor.
import React from "react";
import { Chip, Tab, Tabs } from "@heroui/react";
import { FlaskConical } from "lucide-react";
import { hoyBogota } from "@/src/lib/comercial/calculos/calendario";
import { formatearEntero, formatearMonto, formatearMontoCompacto, pluralCreditos } from "@/src/lib/comercial/presentacion/formato";
import { mesesDeMuestra, muestraDelMes } from "@/src/lib/comercial/presentacion/muestra";
import { BarrasRanking } from "./graficas/barras-ranking";
import { GraficaArea, GraficaNavegable } from "./graficas/grafica-navegable";
import { Aparecer, BotonTabla, Cifra, Pildora, SUPERFICIE_TARJETA, TablaValores, Tarjeta } from "./compartidos/piezas";
import { useColoresGrafica } from "./hooks/use-colores-grafica";

function Variacion({ actual, anterior, nombreAnterior }: { actual: number; anterior: number; nombreAnterior: string }) {
  const diferencia = actual - anterior;
  const signo = diferencia > 0 ? "▲" : diferencia < 0 ? "▼" : "=";
  return (
    <Pildora>
      <span aria-hidden>{signo}</span>
      <span>
        {diferencia === 0 ? "igual que" : `${formatearEntero(Math.abs(diferencia))} ${diferencia > 0 ? "más" : "menos"} que`}{" "}
        {nombreAnterior.toLowerCase()}
      </span>
    </Pildora>
  );
}

export function InformacionGeneral() {
  const colores = useColoresGrafica();
  const meses = React.useMemo(() => mesesDeMuestra(hoyBogota()), []);
  // La muestra elegida vive en el estado de esta pestaña: sobrevive al cambio de pestaña.
  const [clave, setClave] = React.useState(() => meses.find((m) => m.clave.endsWith("-10"))?.clave ?? meses.at(-1)!.clave);
  const [foco, setFoco] = React.useState<number | null>(null);
  const [verTabla, setVerTabla] = React.useState(false);

  const muestra = React.useMemo(() => muestraDelMes(clave), [clave]);
  const posicion = meses.findIndex((m) => m.clave === clave);
  const anterior = posicion > 0 ? muestraDelMes(meses[posicion - 1].clave) : null;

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
  const ticket = muestra.creditos > 0 ? Math.round(muestra.monto / muestra.creditos) : 0;

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-xl font-semibold tracking-tight">Información general</h2>
          <Chip size="sm" variant="flat" startContent={<FlaskConical className="ml-1 h-3.5 w-3.5" aria-hidden />}>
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

      <Aparecer key={`cifras-${clave}`}>
        <div className={`${SUPERFICIE_TARJETA} grid grid-cols-1 gap-6 p-5 sm:grid-cols-2 sm:p-6`}>
          <Cifra
            rotulo={`Créditos del mes · ${muestra.etiqueta}`}
            valor={formatearEntero(muestra.creditos)}
            grande
            pildoras={anterior && <Variacion actual={muestra.creditos} anterior={anterior.creditos} nombreAnterior={anterior.etiqueta.split(" ")[0]} />}
          />
          <Cifra
            rotulo="Monto de ejemplo (COP)"
            valor={formatearMonto(String(muestra.monto), "COP")}
            grande
            pildoras={<Pildora>Ticket promedio {formatearMontoCompacto(ticket, "COP")}</Pildora>}
          />
        </div>
      </Aparecer>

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
    </div>
  );
}
