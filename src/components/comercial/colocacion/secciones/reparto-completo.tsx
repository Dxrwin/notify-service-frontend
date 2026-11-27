"use client";

// Vista ampliada del reparto: la lista completa de asesores, universidades y
// cruces, con más detalle (créditos, parte del total, valor, créditos con
// importe y ticket promedio), búsqueda y orden. Desde aquí también se filtra
// la tabla por un asesor.
import React from "react";
import {
  Button,
  Chip,
  Input,
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader,
  Select,
  SelectItem,
  Tab,
  Tabs,
} from "@heroui/react";
import { Filter, Search } from "lucide-react";
import { formatearRango } from "@/src/lib/comercial/calculos/calendario";
import { SIN_IMPORTE, formatearEntero, formatearMonto } from "@/src/lib/comercial/presentacion/formato";
import { desembolsoEn } from "@/src/lib/comercial/calculos/metricas";
import { gruposReparto, mismoAsesor, type AsesorFiltrable, type VistaReparto } from "@/src/lib/comercial/calculos/reparto";
import type { Distribucion } from "@/src/types/comercial";
import { useEsEscritorio } from "../../hooks/use-en-pantalla";

type Orden = "creditos" | "valor" | "nombre";

const TITULOS: Record<VistaReparto, string> = {
  asesores: "Asesores",
  universidades: "Universidades",
  cruce: "Asesor y universidad",
};

export function RepartoCompleto({
  abierta,
  alCerrar,
  datos,
  moneda,
  vistaInicial,
  asesorTabla,
  alFiltrarAsesor,
}: {
  abierta: boolean;
  alCerrar: () => void;
  datos: Distribucion;
  moneda: string | null;
  vistaInicial: VistaReparto;
  asesorTabla: { codigo: string; configuracion_id: string } | null;
  alFiltrarAsesor: (asesor: AsesorFiltrable) => void;
}) {
  const escritorio = useEsEscritorio();
  const [vista, setVista] = React.useState<VistaReparto>(vistaInicial);
  const [busqueda, setBusqueda] = React.useState("");
  const [orden, setOrden] = React.useState<Orden>("creditos");
  const criterio = datos.filtros.criterio_fecha;

  React.useEffect(() => {
    if (abierta) setVista(vistaInicial);
  }, [abierta, vistaInicial]);

  const grupos = React.useMemo(() => {
    const texto = busqueda.trim().toLocaleLowerCase("es");
    const todos = gruposReparto(datos, vista, criterio).filter((g) => !texto || g.nombre.toLocaleLowerCase("es").includes(texto));
    const valor = (g: (typeof todos)[number]) => Number(desembolsoEn(g.totales, moneda)?.sumatoria ?? -1);
    if (orden === "valor") return [...todos].sort((a, b) => valor(b) - valor(a));
    if (orden === "nombre") return [...todos].sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
    return todos;
  }, [busqueda, criterio, datos, moneda, orden, vista]);

  const total = grupos.reduce((suma, g) => suma + g.cantidad, 0);

  return (
    <Modal
      isOpen={abierta}
      onOpenChange={(abrir) => !abrir && alCerrar()}
      size={escritorio ? "4xl" : "full"}
      scrollBehavior="inside"
      placement="center"
    >
      <ModalContent>
        <ModalHeader className="flex flex-col gap-1">
          <span>Reparto de créditos completo</span>
          <span className="text-sm font-normal text-default-500">
            {formatearRango(datos.filtros.fecha_desde, datos.filtros.fecha_hasta)} · pulsa un asesor para ver sólo sus créditos
            en la tabla
          </span>
        </ModalHeader>
        <ModalBody className="gap-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <Tabs
              aria-label="Reparto por"
              size="sm"
              radius="full"
              color="primary"
              selectedKey={vista}
              onSelectionChange={(v) => setVista(v as VistaReparto)}
              classNames={{ tabList: "bg-default-100/80" }}
            >
              <Tab key="asesores" title="Asesores" />
              <Tab key="universidades" title="Universidades" />
              <Tab key="cruce" title="Cruce" />
            </Tabs>
            <div className="flex gap-2">
              <Input
                aria-label="Buscar por nombre"
                size="sm"
                radius="full"
                variant="bordered"
                placeholder="Buscar por nombre"
                value={busqueda}
                onValueChange={setBusqueda}
                startContent={<Search className="h-4 w-4 text-default-400" aria-hidden />}
                isClearable
                onClear={() => setBusqueda("")}
                className="w-full sm:w-56"
              />
              <Select
                aria-label="Ordenar por"
                size="sm"
                radius="full"
                variant="bordered"
                disallowEmptySelection
                selectedKeys={[orden]}
                onSelectionChange={(k) => setOrden(String(Array.from(k)[0]) as Orden)}
                className="w-40 shrink-0"
              >
                <SelectItem key="creditos">Más créditos</SelectItem>
                <SelectItem key="valor">Mayor valor</SelectItem>
                <SelectItem key="nombre">Nombre (A–Z)</SelectItem>
              </Select>
            </div>
          </div>

          <p className="text-sm text-default-500" aria-live="polite">
            {formatearEntero(grupos.length)} {vista === "cruce" ? "combinaciones" : TITULOS[vista].toLowerCase()} ·{" "}
            {formatearEntero(total)} créditos
          </p>

          <div className="overflow-x-auto rounded-2xl border border-default-100">
            <table className="w-full min-w-[720px] text-sm">
              <caption className="sr-only">{TITULOS[vista]}: reparto completo</caption>
              <thead className="sticky top-0 z-10 bg-default-50 dark:bg-default-100">
                <tr className="text-xs text-default-500">
                  <th scope="col" className="px-3 py-2 text-left font-medium">
                    {TITULOS[vista]}
                  </th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">Créditos</th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">% del total</th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">Valor desembolsado</th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">Con importe</th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">Ticket promedio</th>
                  {vista !== "universidades" && (
                    <th scope="col" className="px-3 py-2">
                      <span className="sr-only">Tabla</span>
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {grupos.map((grupo, indice) => {
                  const d = desembolsoEn(grupo.totales, moneda);
                  const elegido = mismoAsesor(grupo.asesor, asesorTabla);
                  return (
                    <tr
                      key={grupo.clave}
                      className={`fila-aparece border-t border-default-100 ${elegido ? "bg-primary/10" : ""}`}
                      style={{ animationDelay: `${Math.min(indice, 20) * 18}ms` }}
                    >
                      <th scope="row" className="max-w-[18rem] px-3 py-2 text-left font-normal">
                        <span className="flex min-w-0 items-center gap-2">
                          <span className="truncate" title={grupo.nombre}>
                            {grupo.nombre}
                          </span>
                          {grupo.aviso && (
                            <Chip size="sm" variant="flat" color="warning" className="h-5 shrink-0 text-[11px]">
                              {grupo.aviso}
                            </Chip>
                          )}
                        </span>
                      </th>
                      <td className="px-3 py-2 text-right font-semibold tabular-nums">{formatearEntero(grupo.cantidad)}</td>
                      <td className="px-3 py-2 text-right tabular-nums text-default-600">{Math.round(grupo.parte * 1000) / 10}%</td>
                      <td className="px-3 py-2 text-right tabular-nums">{d ? formatearMonto(d.sumatoria, d.moneda) : SIN_IMPORTE}</td>
                      <td className="px-3 py-2 text-right tabular-nums text-default-600">
                        {d ? formatearEntero(d.cantidad_con_monto) : "—"}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums text-default-600">
                        {d ? formatearMonto(d.ticket_promedio, d.moneda) : SIN_IMPORTE}
                      </td>
                      {vista !== "universidades" && (
                        <td className="px-3 py-2 text-right">
                          {grupo.asesor && (
                            <Button
                              size="sm"
                              radius="full"
                              variant={elegido ? "solid" : "light"}
                              color={elegido ? "primary" : "default"}
                              aria-pressed={elegido}
                              startContent={<Filter className="h-3.5 w-3.5" aria-hidden />}
                              onPress={() => grupo.asesor && alFiltrarAsesor(grupo.asesor)}
                            >
                              {elegido ? "En la tabla" : "Ver en la tabla"}
                            </Button>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
                {grupos.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-3 py-8 text-center text-default-500">
                      Sin coincidencias.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </ModalBody>
        <ModalFooter>
          <Button radius="full" color="primary" onPress={alCerrar}>
            Listo
          </Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
}
