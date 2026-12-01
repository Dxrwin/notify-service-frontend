"use client";

// «Configurar cosechas»: el catálogo común de todas las entidades.
//
//  - Crear: POST /v1/comercial/cosechas (201).
//  - Editar: PUT /v1/comercial/cosechas/{id} con el cuerpo completo (200),
//    después de confirmar: «Cambiar estas fechas afectará las próximas
//    consultas de todas las entidades».
//  - Al guardar se invalida el catálogo y los avances: las dos pestañas lo
//    vuelven a leer y la cosecha elegida se recalcula si cambiaron sus fechas.
//  - Doble envío bloqueado, el formulario se conserva ante un error y una
//    escritura nunca se reintenta sola.
import React from "react";
import {
  Button,
  Chip,
  DatePicker,
  Input,
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader,
} from "@heroui/react";
import { parseDate, type DateValue } from "@internationalized/date";
import { AlertTriangle, Pencil, Plus } from "lucide-react";
import { crearCosecha, editarCosecha } from "@/src/lib/comercial/api/api-comercial";
import { decidirErrorCosecha, type DecisionCosecha } from "@/src/lib/comercial/api/errores-comercial";
import {
  AVISO_EDITAR_COSECHA,
  ETIQUETA_ESTADO_COSECHA,
  estadoCosecha,
  validarCosecha,
  type CampoCosecha,
  type FormularioCosecha,
} from "@/src/lib/comercial/cosechas/cosechas";
import { formatearRango } from "@/src/lib/comercial/calculos/calendario";
import { notificaciones } from "@/src/lib/notificaciones/servicio-notificaciones";
import { esErrorContextoConsulta } from "@/src/lib/autenticacion/entidad/contexto-consulta";
import type { Cosecha } from "@/src/types/comercial";
import { credencialComercial, invalidarCosechas, useAtenderDecision } from "../hooks/use-cosechas";
import { vaciarAvances } from "../hooks/use-cumplimiento";

type Vista = { tipo: "lista" } | { tipo: "crear" } | { tipo: "editar"; cosecha: Cosecha; confirmar: boolean };

const VACIO: FormularioCosecha = { codigo: "", fecha_desde: "", fecha_hasta: "" };

export function ModalCosechas({
  abierto,
  cosechas,
  hoy,
  alCerrar,
}: {
  abierto: boolean;
  cosechas: readonly Cosecha[] | null;
  hoy: string;
  alCerrar: () => void;
}) {
  const [vista, setVista] = React.useState<Vista>({ tipo: "lista" });
  const [formulario, setFormulario] = React.useState<FormularioCosecha>(VACIO);
  // Valor propio de cada selector de fecha. Mientras se escribe el año pasa por
  // fechas intermedias («0002-10-01»); si se derivara del texto validado, el
  // selector recibiría null y borraría mes y día.
  const [fechas, setFechas] = React.useState<{ desde: DateValue | null; hasta: DateValue | null }>({ desde: null, hasta: null });
  const [errores, setErrores] = React.useState<Partial<Record<CampoCosecha, string>>>({});
  const [decision, setDecision] = React.useState<DecisionCosecha | null>(null);
  const [enviando, setEnviando] = React.useState(false);
  const enCurso = React.useRef(false);
  const atender = useAtenderDecision();
  // Mientras se guarda, el botón queda deshabilitado y el navegador suelta el
  // foco al documento (fuera del diálogo, donde Escape ya no llega). Después de
  // cada envío se lleva el foco a un sitio útil dentro del diálogo.
  const refCodigo = React.useRef<HTMLInputElement>(null);
  const refAviso = React.useRef<HTMLParagraphElement>(null);
  const refNueva = React.useRef<HTMLButtonElement>(null);
  const [enfocar, setEnfocar] = React.useState<"codigo" | "aviso" | "nueva" | null>(null);
  React.useEffect(() => {
    if (!enfocar || enviando) return;
    const destino = enfocar === "codigo" ? refCodigo.current : enfocar === "aviso" ? refAviso.current : refNueva.current;
    destino?.focus();
    setEnfocar(null);
  }, [enfocar, enviando, vista]);

  // Se vuelve a la lista al CERRAR, no al abrir: si se cambiara de vista ya
  // abierto, el campo con foco desaparecería y el foco caería al documento.
  React.useEffect(() => {
    if (abierto) return;
    setVista({ tipo: "lista" });
    setDecision(null);
  }, [abierto]);

  const abrirFormulario = (destino: Vista) => {
    setVista(destino);
    setFormulario(
      destino.tipo === "editar"
        ? { codigo: destino.cosecha.codigo, fecha_desde: destino.cosecha.fecha_desde, fecha_hasta: destino.cosecha.fecha_hasta }
        : VACIO,
    );
    setFechas(
      destino.tipo === "editar"
        ? { desde: parseDate(destino.cosecha.fecha_desde), hasta: parseDate(destino.cosecha.fecha_hasta) }
        : { desde: null, hasta: null },
    );
    setErrores({});
    setDecision(null);
  };

  const cambiar = (cambios: Partial<FormularioCosecha>) => {
    setFormulario((previo) => ({ ...previo, ...cambios }));
    setErrores((previos) => {
      const siguientes = { ...previos };
      for (const campo of Object.keys(cambios) as CampoCosecha[]) delete siguientes[campo];
      return siguientes;
    });
  };

  const guardar = async () => {
    if (enCurso.current || vista.tipo === "lista") return;
    const encontrados = validarCosecha(formulario);
    setErrores(encontrados);
    if (Object.keys(encontrados).length > 0) {
      if (encontrados.codigo) setEnfocar("codigo");
      return;
    }
    // Editar exige leer el aviso y confirmarlo antes de enviar.
    if (vista.tipo === "editar" && !vista.confirmar) {
      setVista({ ...vista, confirmar: true });
      return;
    }
    enCurso.current = true;
    setEnviando(true);
    setDecision(null);
    const datos = { ...formulario, codigo: formulario.codigo.trim() };
    try {
      const { credencial } = await credencialComercial();
      const guardada =
        vista.tipo === "editar"
          ? await editarCosecha(vista.cosecha.id, datos, credencial)
          : await crearCosecha(datos, credencial);
      // El catálogo y los informes de la selección activa se vuelven a leer.
      vaciarAvances();
      invalidarCosechas();
      notificaciones.exito(
        vista.tipo === "editar" ? "Cosecha actualizada" : "Cosecha creada",
        `${guardada.codigo} · ${formatearRango(guardada.fecha_desde, guardada.fecha_hasta)}`,
      );
      setVista({ tipo: "lista" });
      setEnfocar("nueva");
    } catch (fallo) {
      const nueva = atender(esErrorContextoConsulta(fallo) ? null : decidirErrorCosecha(fallo, "guardar_cosecha"), fallo);
      setDecision(nueva);
      if (nueva) setErrores((previos) => ({ ...previos, ...(nueva.campos as Partial<Record<CampoCosecha, string>>) }));
      if (nueva?.accion === "recargar_catalogo") invalidarCosechas();
      // Se vuelve al formulario, con lo escrito, para corregir.
      if (vista.tipo === "editar") setVista({ ...vista, confirmar: false });
      setEnfocar(nueva?.campos.codigo ? "codigo" : "aviso");
    } finally {
      enCurso.current = false;
      setEnviando(false);
    }
  };

  return (
    <Modal
      isOpen={abierto}
      onOpenChange={(abrir) => !abrir && !enviando && alCerrar()}
      isDismissable={!enviando}
      size="2xl"
      scrollBehavior="inside"
      placement="center"
      classNames={{ base: "max-sm:m-0 max-sm:h-[100dvh] max-sm:max-h-[100dvh] max-sm:rounded-none" }}
    >
      <ModalContent>
        <ModalHeader className="flex flex-col gap-1">
          <span>Configurar cosechas</span>
          <span className="text-sm font-normal text-default-500">
            Las cosechas son comunes a todas las entidades. Cada entidad fija su propia meta.
          </span>
        </ModalHeader>

        {vista.tipo === "lista" ? (
          <>
            <ModalBody>
              {cosechas === null ? (
                <p className="text-sm text-default-500">Cargando cosechas…</p>
              ) : cosechas.length === 0 ? (
                <p className="text-sm text-default-500">No hay cosechas configuradas.</p>
              ) : (
                <ul className="flex flex-col divide-y divide-default-100" aria-label="Cosechas configuradas">
                  {cosechas.map((cosecha) => {
                    const estado = estadoCosecha(cosecha, hoy);
                    return (
                      <li key={cosecha.id} className="flex items-center justify-between gap-3 py-2.5">
                        <span className="flex min-w-0 flex-col">
                          <span className="flex items-center gap-2 font-medium">
                            {cosecha.codigo}
                            {estado !== "cerrada" && (
                              <Chip size="sm" variant="flat" color={estado === "futura" ? "default" : "primary"}>
                                {ETIQUETA_ESTADO_COSECHA[estado]}
                              </Chip>
                            )}
                          </span>
                          <span className="text-sm text-default-500">{formatearRango(cosecha.fecha_desde, cosecha.fecha_hasta)}</span>
                        </span>
                        <Button
                          size="sm"
                          radius="full"
                          variant="flat"
                          startContent={<Pencil className="h-3.5 w-3.5" aria-hidden />}
                          aria-label={`Editar la cosecha ${cosecha.codigo}`}
                          onPress={() => abrirFormulario({ tipo: "editar", cosecha, confirmar: false })}
                        >
                          Editar
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </ModalBody>
            <ModalFooter>
              <Button radius="full" variant="light" onPress={alCerrar}>
                Cerrar
              </Button>
              <Button ref={refNueva} radius="full" color="primary" startContent={<Plus className="h-4 w-4" aria-hidden />} onPress={() => abrirFormulario({ tipo: "crear" })}>
                Nueva cosecha
              </Button>
            </ModalFooter>
          </>
        ) : (
          <form
            onSubmit={(evento) => {
              evento.preventDefault();
              void guardar();
            }}
          >
            <ModalBody className="gap-4">
              <h3 className="text-sm font-semibold">{vista.tipo === "editar" ? `Editar ${vista.cosecha.codigo}` : "Nueva cosecha"}</h3>
              {vista.tipo === "editar" && vista.confirmar ? (
                <div role="alert" className="flex items-start gap-2 rounded-2xl border border-warning-200 bg-warning-50 px-4 py-3 text-sm dark:border-warning-500/30 dark:bg-warning-500/10">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden />
                  <span>
                    <span className="font-medium">{AVISO_EDITAR_COSECHA}.</span>{" "}
                    Quedará como {formulario.codigo.trim()} · {formatearRango(formulario.fecha_desde, formulario.fecha_hasta)}.
                  </span>
                </div>
              ) : (
                <>
                  <Input
                    ref={refCodigo}
                    autoFocus
                    label="Código"
                    labelPlacement="outside"
                    placeholder="2027-1"
                    variant="bordered"
                    radius="lg"
                    maxLength={30}
                    value={formulario.codigo}
                    onValueChange={(codigo) => cambiar({ codigo })}
                    isInvalid={Boolean(errores.codigo)}
                    errorMessage={errores.codigo}
                    description="Letras, números, guion o guion bajo. Debe ser único."
                  />
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <DatePicker
                      label="Desde"
                      labelPlacement="outside"
                      variant="bordered"
                      radius="lg"
                      showMonthAndYearPickers
                      value={fechas.desde}
                      onChange={(valor) => {
                        setFechas((previas) => ({ ...previas, desde: valor }));
                        cambiar({ fecha_desde: valor ? valor.toString() : "" });
                      }}
                      isInvalid={Boolean(errores.fecha_desde)}
                      errorMessage={errores.fecha_desde}
                    />
                    <DatePicker
                      label="Hasta"
                      labelPlacement="outside"
                      variant="bordered"
                      radius="lg"
                      showMonthAndYearPickers
                      value={fechas.hasta}
                      onChange={(valor) => {
                        setFechas((previas) => ({ ...previas, hasta: valor }));
                        cambiar({ fecha_hasta: valor ? valor.toString() : "" });
                      }}
                      isInvalid={Boolean(errores.fecha_hasta)}
                      errorMessage={errores.fecha_hasta}
                      description="Inclusiva. Puede ser futura."
                    />
                  </div>
                </>
              )}
              {decision && (
                <p ref={refAviso} tabIndex={-1} role="alert" className="rounded-xl bg-danger-50 px-3 py-2 text-sm text-danger-700 dark:bg-danger-500/10 dark:text-danger-500">
                  <span className="font-medium">{decision.titulo}.</span> {decision.mensaje}
                </p>
              )}
            </ModalBody>
            <ModalFooter>
              <Button
                radius="full"
                variant="light"
                isDisabled={enviando}
                onPress={() =>
                  vista.tipo === "editar" && vista.confirmar ? setVista({ ...vista, confirmar: false }) : setVista({ tipo: "lista" })
                }
              >
                Volver
              </Button>
              <Button radius="full" color="primary" type="submit" isLoading={enviando}>
                {vista.tipo === "crear" ? "Crear cosecha" : vista.confirmar ? "Confirmar y guardar" : "Guardar cambios"}
              </Button>
            </ModalFooter>
          </form>
        )}
      </ModalContent>
    </Modal>
  );
}
