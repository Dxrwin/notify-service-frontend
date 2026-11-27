"use client";

// Notificar universidades: listar créditos, elegir la línea de destino y
// enviar el consolidado o los correos individuales.
//
// Funciona igual con sesión por cuenta (JWT + `X-Entidad`) que con la API Key
// heredada; las acciones visibles salen de las capacidades efectivas:
//   - buscar créditos: `kuenta:consultar`;
//   - cargar líneas de destino: `catalogos:consultar`;
//   - enviar (consolidado e individual): `notificaciones:enviar`.
// Al cambiar de entidad se cancela lo pendiente y se vacían resultados y
// selección. Un envío no se reintenta solo ante un fallo incierto.
import React from "react";
import { useRouter } from "next/navigation";
import {
  Button,
  Card,
  CardBody,
  Chip,
  Divider,
  Input,
  CheckboxGroup,
  Checkbox,
  Table,
  TableHeader,
  TableColumn,
  TableBody,
  TableRow,
  TableCell,
  Select,
  SelectItem,
  Spinner,
  useDisclosure,
  Selection,
} from "@heroui/react";
import { DatePicker } from "@heroui/date-picker";
import type { CalendarDate } from "@internationalized/date";

import { AlertService } from "../../../services/alert.service";
import { Icon } from "../../../components/icon/icon";
import { DetalleCredito } from "@/src/components/notificar/detalle-credito";
import { PanelLineasDestino } from "@/src/components/notificar/panel-lineas-destino";
import { ResumenEnvio, type TipoEnvio } from "@/src/components/notificar/resumen-envio";
import { useCapacidades } from "@/src/components/sesion/use-capacidades";
import { CAPACIDAD, tieneCapacidad } from "@/src/lib/autenticacion/capacidades/capacidades";
import { exigirContextoConsulta } from "@/src/lib/autenticacion/entidad/contexto-consulta";
import {
  instantaneaDelServidor,
  obtenerGeneracion,
  obtenerInstantanea,
  suscribir,
} from "@/src/lib/autenticacion/entidad/entidad-activa";
import { getCreditLine, getCredits, sendConsolidated, sendIndividual } from "@/src/lib/notificar/api-notificar";
import {
  buildIndividualPayloads,
  buildPayload,
  formatCOP,
  getDateValue,
  getStatusQueryValue,
  itemsPage,
  normalizeCreditStatus,
  normalizeNotifStatus,
  type CreditLine,
  type CreditRow,
  type CreditStatus,
  type NotificationStatus,
} from "@/src/lib/notificar/creditos";
import { describirErrorNotificar, type OperacionNotificar } from "@/src/lib/notificar/errores-notificar";

type Operacion = "consulta" | "lineas" | TipoEnvio;

export default function ConsolidatedNotificationsPage() {
  const router = useRouter();
  const [limit, setLimit] = React.useState<number>(10);
  const { isOpen, onOpen, onOpenChange } = useDisclosure();
  const [creditsSeed, setCredits] = React.useState<CreditRow[]>([]);
  const [creditLine, setCreditLine] = React.useState<CreditLine[]>([]);
  const [query, setQuery] = React.useState<string>("");
  const [detail, setDetail] = React.useState<CreditRow>({} as CreditRow);
  const [approvedDateByRef, setApprovedDateByRef] = React.useState<Record<string, CalendarDate>>({});
  const [totalFinancedByRef, settotalFinancedByRef] = React.useState<Record<string, string>>({});
  const [idStudentByRef, setidStudentByRef] = React.useState<Record<string, string>>({});
  const [aciertaByRef, setAciertaByRef] = React.useState<Record<string, string>>({});

  // Operación en curso: bloquea las demás y evita el doble clic. La
  // referencia cubre dos pulsaciones dentro del mismo render.
  const [operacion, setOperacion] = React.useState<Operacion | null>(null);
  const enCurso = React.useRef(false);
  const loading = operacion !== null;

  // Acciones visibles según las capacidades efectivas de la sesión.
  const capacidades = useCapacidades();
  const conApiKey = capacidades?.tipo === "heredado";
  const puedeConsultar = capacidades ? tieneCapacidad(capacidades, CAPACIDAD.consultarKuenta) : false;
  const puedeCargarLineas = capacidades ? tieneCapacidad(capacidades, CAPACIDAD.consultarCatalogos) : false;
  const puedeEnviar = capacidades ? tieneCapacidad(capacidades, CAPACIDAD.enviarNotificaciones) : false;

  // Filtros
  const [creditStatuses, setCreditStatuses] = React.useState<CreditStatus[]>([
    "DESEMBOLSANDO",
    "DESEMBOLSADO",
    "REFINANCIADO",
  ]);
  const [notifStatuses, setNotifStatuses] = React.useState<NotificationStatus[]>([
    "Pendiente",
    "Enviado",
  ]);

  // Selección tabla
  const [selectedKeys, setSelectedKeys] = React.useState<Selection>(new Set([]));

  // parentId destino seleccionado por el usuario (checkbox de "LINEAS ASOCIADAS")
  const [destinationParentId, setDestinationParentId] = React.useState<string>("");

  // Los resultados pertenecen a una entidad: si se cambia desde la cabecera se
  // vacían créditos, líneas, selección y ajustes manuales.
  const instantaneaEntidad = React.useSyncExternalStore(suscribir, obtenerInstantanea, instantaneaDelServidor);
  const entidadPrevia = React.useRef<string | null>(null);
  React.useEffect(() => {
    // Durante la hidratación la instantánea aún es la del servidor: se lee el navegador.
    const actual = obtenerInstantanea();
    if (entidadPrevia.current === null) {
      entidadPrevia.current = actual;
      return;
    }
    if (entidadPrevia.current === actual) return;
    entidadPrevia.current = actual;
    setCredits([]);
    setCreditLine([]);
    setSelectedKeys(new Set());
    setDestinationParentId("");
    setApprovedDateByRef({});
    settotalFinancedByRef({});
    setidStudentByRef({});
    setAciertaByRef({});
  }, [instantaneaEntidad]);

  const credits = React.useMemo(() => {
    const q = query.trim().toLowerCase();

    return creditsSeed
      .filter((c) => {
        const cs = normalizeCreditStatus(c.estado_credito);
        return cs ? creditStatuses.includes(cs) : false;
      })
      .filter((c) => notifStatuses.includes(normalizeNotifStatus(c.estado_notificacion)))
      .filter((c) => {
        if (!q) return true;
        return `${c.titular} ${c.linea_credito} ${c.referencia}`
          .toLowerCase()
          .includes(q);
      });
  }, [creditsSeed, query, creditStatuses, notifStatuses]);

  const selectedCredits = React.useMemo(() => {
    // Si se seleccionaron todos
    if (selectedKeys === "all") {
      return credits;
    }
    // Si es un Set, filtramos por los IDs contenidos en él
    return creditsSeed.filter((c) => selectedKeys.has(c.referencia));
  }, [creditsSeed, credits, selectedKeys]);

  /**
   * Ejecuta una operación con bloqueo, validación de contexto y manejo de
   * errores. Devuelve el resultado, o null si no se completó (o si cambió la
   * entidad mientras tanto y la respuesta ya no corresponde).
   */
  const ejecutar = async <T,>(tipo: Operacion, accion: () => Promise<T>): Promise<T | null> => {
    if (enCurso.current) return null;
    enCurso.current = true;
    setOperacion(tipo);
    const generacion = obtenerGeneracion();
    try {
      // Sesión, entidad y token se validan antes de salir a la red.
      await exigirContextoConsulta();
      const resultado = await accion();
      return generacion === obtenerGeneracion() ? resultado : null;
    } catch (error) {
      // Un cambio de entidad cancela a propósito: no es un fallo.
      if (generacion !== obtenerGeneracion()) return null;
      const clase: OperacionNotificar = tipo === "consolidado" || tipo === "individual" ? "envio" : tipo;
      const descripcion = describirErrorNotificar(error, clase, conApiKey);
      if (descripcion) {
        AlertService.error(descripcion.titulo, descripcion.mensaje);
        if (descripcion.volverAlLogin) router.replace("/auth");
      }
      return null;
    } finally {
      enCurso.current = false;
      setOperacion(null);
    }
  };

  const search = async () => {
    const status = getStatusQueryValue(creditStatuses);
    const data = await ejecutar("consulta", () => getCredits(query, limit, status));
    if (!data) return;
    setCredits(data.credits ?? []);
    setSelectedKeys(new Set());
    setDestinationParentId("");
  };

  const searchCreditLine = async () => {
    const data = await ejecutar("lineas", () => getCreditLine());
    if (data) setCreditLine(data ?? []);
  };

  const onSelectionChange = (keys: Selection) => {
    // HeroUI ya maneja el objeto Selection que internamente
    // puede ser un Set o el string "all"
    setSelectedKeys(keys);
  };

  const totals = React.useMemo(() => {
    return {
      count: selectedCredits.length,
      amount: selectedCredits.reduce((acc, c) => acc + Number(c.total_financiado), 0),
    };
  }, [selectedCredits]);

  // Payload listo para enviar
  const payload = React.useMemo(() => {
    if (!destinationParentId || selectedCredits.length === 0) return null;
    return buildPayload(destinationParentId, selectedCredits, approvedDateByRef, aciertaByRef, totalFinancedByRef, idStudentByRef);
  }, [destinationParentId, selectedCredits, approvedDateByRef, aciertaByRef, totalFinancedByRef, idStudentByRef]);

  const enviar = async (tipo: TipoEnvio) => {
    if (!payload) {
      AlertService.error(
        "Falta información",
        "Selecciona al menos 1 crédito y una línea destino en 'LÍNEAS ASOCIADAS'."
      );
      return;
    }
    // La selección se conserva pase lo que pase: ante un error se puede revisar y repetir.
    if (tipo === "consolidado") {
      const response = await ejecutar("consolidado", () => sendConsolidated(payload));
      if (response) {
        AlertService.success("Listo", `Consolidado en excel enviado exitosamente a la universidad : ${response.universidad}.`);
      }
      return;
    }
    const individuales = buildIndividualPayloads(
      destinationParentId,
      selectedCredits,
      approvedDateByRef,
      aciertaByRef,
      totalFinancedByRef,
      idStudentByRef,
    );
    const response = await ejecutar("individual", () => sendIndividual(individuales));
    if (response) AlertService.success("Listo", "Correos enviados exitosamente.");
  };

  const selectCredit = (item: CreditRow) => {
    setDetail(item);
    onOpen();
  };

  return (
    <main
      className="mx-auto max-w-[1800px] px-4 pb-10 pt-6 md:px-6 md:pl-[calc(var(--ancho-barra)+24px)] md:transition-[padding] md:duration-200 motion-reduce:transition-none"
      aria-busy={loading}
    >
      <div className="grid grid-cols-1 gap-4 md:grid-cols-12 md:gap-6">
        {/* Center: Credits */}
        <section className="md:col-span-8 lg:col-span-8">
          <div className="mb-3">
            <h2 className="text-base font-semibold">Gestión de Créditos</h2>
          </div>

          <Card className="rounded-2xl border border-neutral-200/70 bg-white/80 shadow-sm backdrop-blur dark:border-neutral-800/70 dark:bg-neutral-950/60">
            <CardBody className="p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <Input
                  value={query}
                  onValueChange={setQuery}
                  variant="faded"
                  isDisabled={loading}
                  label="Buscar por crédito"
                  placeholder="Estudiante, línea o referencia"
                />
                <Select
                  className="max-w-xs"
                  variant="faded"
                  label="Ítems por página"
                  selectedKeys={new Set([String(limit)])}
                  onSelectionChange={(keys) => {
                    const k = Array.from(keys as Set<React.Key>)[0];
                    const next = Number(k);
                    if (!Number.isNaN(next)) setLimit(next);
                  }}
                  isDisabled={loading}
                >
                  {itemsPage.map((item) => (
                    <SelectItem key={item.key}>{item.label}</SelectItem>
                  ))}
                </Select>

                {puedeConsultar && (
                  <Button
                    isIconOnly
                    aria-label="Buscar créditos"
                    radius="lg"
                    color="primary"
                    size="lg"
                    onPress={() => void search()}
                    isLoading={operacion === "consulta"}
                    isDisabled={loading}
                  >
                    <Icon name="search" className="text-xl" />
                  </Button>
                )}
              </div>

              <Divider className="my-4" />

              <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
                <CheckboxGroup
                  color="secondary"
                  value={creditStatuses}
                  onValueChange={(v) => setCreditStatuses(v as CreditStatus[])}
                  label="Estado del crédito"
                  orientation="horizontal"
                >
                  <Checkbox value="DESEMBOLSANDO">Desembolsando</Checkbox>
                  <Checkbox value="DESEMBOLSADO">Desembolsado</Checkbox>
                  <Checkbox value="REFINANCIADO">Refinanciado</Checkbox>
                </CheckboxGroup>

                <CheckboxGroup
                  color="secondary"
                  value={notifStatuses}
                  onValueChange={(v) => setNotifStatuses(v as NotificationStatus[])}
                  label="Estado de notificación"
                  orientation="horizontal"
                >
                  <Checkbox value="Pendiente">Pendiente</Checkbox>
                  <Checkbox value="Enviado">Enviado</Checkbox>
                </CheckboxGroup>
              </div>

              <Divider className="my-4" />

              <div className="overflow-x-auto">
                <div className="min-w-[1600px]">
                  <Table
                    aria-label="Tabla de créditos"
                    selectionMode="multiple"
                    selectionBehavior="toggle"
                    selectedKeys={selectedKeys}
                    onSelectionChange={onSelectionChange}
                    isHeaderSticky
                    classNames={{
                      wrapper: "shadow-none bg-transparent",
                      th: "text-xs font-semibold tracking-wide text-default-500",
                      td: "text-sm",
                    }}
                  >
                    <TableHeader>
                      <TableColumn>Documento</TableColumn>
                      <TableColumn>Estudiante</TableColumn>
                      <TableColumn>Línea de crédito</TableColumn>
                      <TableColumn>Total Financiado</TableColumn>
                      <TableColumn>Valor Desembolso</TableColumn>
                      <TableColumn>Cuota Inicial</TableColumn>
                      <TableColumn>Plazo</TableColumn>
                      <TableColumn>Referencia</TableColumn>
                      <TableColumn>Fecha aprobado</TableColumn>
                      <TableColumn>Acierta</TableColumn>
                      <TableColumn>Estado crédito</TableColumn>
                      <TableColumn>Notificación</TableColumn>
                      <TableColumn className="text-right">Detalle</TableColumn>
                    </TableHeader>

                    <TableBody
                      emptyContent={
                        creditsSeed.length === 0
                          ? "No hay créditos para mostrar. Usa la búsqueda para consultar."
                          : "Ningún crédito coincide con los filtros."
                      }
                      isLoading={operacion === "consulta"}
                      loadingContent={<Spinner label="Consultando créditos…" />}
                    >
                      {credits.map((c) => {
                        const credit = normalizeCreditStatus(c.estado_credito);
                        const notif = normalizeNotifStatus(c.estado_notificacion);

                        const creditColor =
                          credit === "REFINANCIADO"
                            ? "secondary"
                            : credit === "DESEMBOLSADO"
                              ? "warning"
                              : "primary";
                        const notifColor =
                          notif === "Enviado" ? "success" : "warning";

                        return (
                          <TableRow key={c.referencia}>
                            <TableCell className="font-semibold min-w-[130px]">
                              <Input
                                aria-label={`Documento del estudiante ${c.nombre_estudiante}`}
                                value={idStudentByRef[c.referencia] ?? c.estudiante}
                                onPointerDown={(e) => e.stopPropagation()}
                                onClick={(e) => e.stopPropagation()}
                                onValueChange={(val) => {
                                  setidStudentByRef((prev) => ({ ...prev, [c.referencia]: val }));
                                }}
                                type="number"
                                variant="flat"
                              />
                            </TableCell>
                            <TableCell className="font-semibold">{c.nombre_estudiante}</TableCell>
                            <TableCell className="text-default-500">{c.linea_credito}</TableCell>
                            <TableCell className="font-semibold min-w-[130px]">
                              <Input
                                aria-label={`Total financiado de la referencia ${c.referencia}`}
                                value={totalFinancedByRef[c.referencia] ?? c.total_financiado}
                                onPointerDown={(e) => e.stopPropagation()}
                                onClick={(e) => e.stopPropagation()}
                                onValueChange={(val) => {
                                  settotalFinancedByRef((prev) => ({ ...prev, [c.referencia]: val }));
                                }}
                                type="number"
                                variant="flat"
                                endContent={
                                  <div className="pointer-events-none flex items-center">
                                    <span className="text-default-400 text-small">$</span>
                                  </div>
                                }
                              />
                            </TableCell>
                            <TableCell className="font-semibold">{formatCOP(c.valor_desembolso)}</TableCell>
                            <TableCell className="font-semibold">{formatCOP(c.cuota_inicial)}</TableCell>
                            <TableCell className="text-default-500">{c.numero_cuotas} meses</TableCell>
                            <TableCell className="text-default-500">{c.referencia}</TableCell>
                            <TableCell className="text-default-500">
                              <DatePicker
                                aria-label={`Fecha de aprobación de la referencia ${c.referencia}`}
                                value={approvedDateByRef[c.referencia] ?? getDateValue(c.fecha_aprobado)}
                                onChange={(val) => {
                                  if (!val) return;
                                  setApprovedDateByRef((prev) => ({
                                    ...prev,
                                    [c.referencia]: val as CalendarDate,
                                  }));
                                }}
                              />
                            </TableCell>
                            <TableCell className="text-default-500 min-w-[80px]">
                              <Input
                                aria-label={`Acierta de la referencia ${c.referencia}`}
                                value={aciertaByRef[c.referencia] ?? c.acierta}
                                onPointerDown={(e) => e.stopPropagation()}
                                onClick={(e) => e.stopPropagation()}
                                onValueChange={(val) => {
                                  setAciertaByRef((prev) => ({ ...prev, [c.referencia]: val }));
                                }}
                                type="number"
                                variant="flat"
                              />
                            </TableCell>
                            <TableCell>
                              <Chip size="sm" variant="faded" color={creditColor}>
                                {credit ?? c.estado_credito}
                              </Chip>
                            </TableCell>
                            <TableCell>
                              <Chip size="sm" variant="shadow" color={notifColor}>
                                {notif}
                              </Chip>
                            </TableCell>
                            <TableCell className="text-right">
                              <Button
                                isIconOnly
                                aria-label="Ver detalle del crédito"
                                size="sm"
                                radius="full"
                                variant="light"
                                endContent={<Icon name="visibility" className="text-lg" />}
                                onPress={() => selectCredit(c)}
                              />
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>

                  <div className="mt-4 flex items-center justify-between gap-3 text-sm text-default-500">
                    <span>
                      Mostrando {credits.length} de {creditsSeed.length} | Seleccionados {selectedCredits.length}
                    </span>
                  </div>
                </div>
              </div>
            </CardBody>
          </Card>

          <DetalleCredito isOpen={isOpen} onOpenChange={onOpenChange} detail={detail} />
        </section>

        {/* Right: Settings */}
        <section className="md:col-span-12 lg:col-span-4">
          <div className="mb-3">
            <h2 className="text-base font-semibold">Configuración de Envío</h2>
          </div>

          <div className="flex flex-col gap-2 sticky" style={{ top: '20px' }}>
            <PanelLineasDestino
              creditLine={creditLine}
              destinationParentId={destinationParentId}
              onDestinoChange={setDestinationParentId}
              onCargar={() => void searchCreditLine()}
              puedeCargar={puedeCargarLineas}
              cargando={operacion === "lineas"}
              bloqueado={loading}
            />

            <ResumenEnvio
              cantidad={totals.count}
              monto={totals.amount}
              destinationParentId={destinationParentId}
              listo={payload !== null}
              puedeEnviar={puedeEnviar}
              ocupado={loading}
              enviando={operacion === "consolidado" || operacion === "individual" ? operacion : null}
              onEnviar={(tipo) => void enviar(tipo)}
            />
          </div>
        </section>
      </div>
    </main>
  );
}
