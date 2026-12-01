"use client";

// «Editar meta»: PUT /v1/comercial/cosechas/{id}/meta para la entidad en uso.
//
//  - La entidad viaja en `X-Entidad` y se muestra en el diálogo. No hay
//    controles para elegir otra: un admin sólo configura sus entidades.
//  - Se escribe en pesos con el formato habitual («5.000.000» o
//    «5.000.000,50»); se muestra cómo queda y se envía «5000000.00».
//  - Se rechazan negativos y más de dos decimales antes de enviar.
//  - Doble envío bloqueado; ante un error el formulario se conserva. Una
//    escritura nunca se reintenta sola.
import React from "react";
import { Button, Input, Modal, ModalBody, ModalContent, ModalFooter, ModalHeader } from "@heroui/react";
import { guardarMeta } from "@/src/lib/comercial/api/api-comercial";
import { decidirErrorCosecha, type DecisionCosecha } from "@/src/lib/comercial/api/errores-comercial";
import { etiquetaCosecha, leerMontoMeta, presentarMeta } from "@/src/lib/comercial/cosechas/cosechas";
import { formatearMonto } from "@/src/lib/comercial/presentacion/formato";
import { NOMBRES_ENTIDAD } from "@/src/lib/tema/entidad/tema-entidad";
import { notificaciones } from "@/src/lib/notificaciones/servicio-notificaciones";
import { esErrorContextoConsulta } from "@/src/lib/autenticacion/entidad/contexto-consulta";
import type { CodigoEntidad } from "@/src/types/autenticacion";
import type { Cosecha, MetaCosecha } from "@/src/types/comercial";
import { credencialComercial, useAtenderDecision } from "../hooks/use-cosechas";

/** «5000000.00» → «5.000.000» para empezar a editar. */
function aTexto(monto: string | null): string {
  if (monto === null) return "";
  const [entero, decimales = ""] = monto.split(".");
  const miles = entero.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return /^0*$/.test(decimales) ? miles : `${miles},${decimales}`;
}

export function ModalMeta({
  abierto,
  cosecha,
  entidad,
  montoActual,
  alCerrar,
  alGuardada,
  alPerderCosecha,
}: {
  abierto: boolean;
  cosecha: Cosecha;
  entidad: CodigoEntidad | null;
  montoActual: string | null;
  alCerrar: () => void;
  alGuardada: (meta: MetaCosecha) => void;
  alPerderCosecha: () => void;
}) {
  const [texto, setTexto] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [decision, setDecision] = React.useState<DecisionCosecha | null>(null);
  const [enviando, setEnviando] = React.useState(false);
  const enCurso = React.useRef(false);
  const atender = useAtenderDecision();
  // Tras un error el foco vuelve al campo (el botón deshabilitado lo soltó).
  const refCampo = React.useRef<HTMLInputElement>(null);
  const [reenfocar, setReenfocar] = React.useState(false);
  React.useEffect(() => {
    if (!reenfocar || enviando) return;
    refCampo.current?.focus();
    setReenfocar(false);
  }, [reenfocar, enviando]);

  React.useEffect(() => {
    if (!abierto) return;
    setTexto(aTexto(montoActual));
    setError(null);
    setDecision(null);
  }, [abierto, montoActual]);

  const lectura = texto.trim() === "" ? null : leerMontoMeta(texto);
  const vistaPrevia = lectura?.ok ? formatearMonto(lectura.monto, "COP") : null;

  const guardar = async () => {
    if (enCurso.current) return;
    const leida = leerMontoMeta(texto);
    if (!leida.ok) {
      setError(leida.error);
      return;
    }
    enCurso.current = true;
    setEnviando(true);
    setDecision(null);
    try {
      const { credencial } = await credencialComercial();
      const meta = await guardarMeta(cosecha.id, leida.monto, credencial);
      notificaciones.exito("Meta guardada", `${presentarMeta(meta.monto).texto} para la cosecha ${cosecha.codigo}.`);
      alGuardada(meta);
      alCerrar();
    } catch (fallo) {
      const nueva = atender(esErrorContextoConsulta(fallo) ? null : decidirErrorCosecha(fallo, "guardar_meta"), fallo);
      if (nueva?.campos.monto) setError(nueva.campos.monto);
      setDecision(nueva);
      if (nueva?.accion === "recargar_catalogo") alPerderCosecha();
      setReenfocar(true);
    } finally {
      enCurso.current = false;
      setEnviando(false);
    }
  };

  return (
    <Modal isOpen={abierto} onOpenChange={(abrir) => !abrir && !enviando && alCerrar()} isDismissable={!enviando} placement="center">
      <ModalContent>
        <form
          onSubmit={(evento) => {
            evento.preventDefault();
            void guardar();
          }}
        >
          <ModalHeader className="flex flex-col gap-1">
            <span>Editar meta</span>
            <span className="text-sm font-normal text-default-500">{etiquetaCosecha(cosecha)}</span>
          </ModalHeader>
          <ModalBody className="gap-4">
            <div className="rounded-2xl bg-default-50 px-4 py-3 text-sm dark:bg-default-100/40">
              <span className="text-default-500">Entidad: </span>
              <span className="font-medium">{entidad ? NOMBRES_ENTIDAD[entidad] : "Sin entidad"}</span>
              <p className="mt-1 text-xs text-default-500">La meta se guarda sólo para esta entidad. Cada entidad tiene la suya.</p>
            </div>
            <Input
              ref={refCampo}
              autoFocus
              label="Meta de cumplimiento (COP)"
              labelPlacement="outside"
              placeholder="5.000.000"
              inputMode="decimal"
              variant="bordered"
              radius="lg"
              value={texto}
              onValueChange={(valor) => {
                setTexto(valor);
                setError(null);
              }}
              startContent={<span className="text-sm text-default-400">COP</span>}
              // El motivo se ve mientras se escribe, no sólo al pulsar Guardar.
              isInvalid={Boolean(error) || (lectura !== null && !lectura.ok)}
              errorMessage={error ?? (lectura && !lectura.ok ? lectura.error : undefined)}
              description={
                vistaPrevia
                  ? `Se guardará como ${vistaPrevia}.`
                  : "Usa puntos para los miles y coma para los decimales (máximo dos)."
              }
            />
            {decision && (
              <p role="alert" className="rounded-xl bg-danger-50 px-3 py-2 text-sm text-danger-700 dark:bg-danger-500/10 dark:text-danger-500">
                <span className="font-medium">{decision.titulo}.</span> {decision.mensaje}
              </p>
            )}
          </ModalBody>
          <ModalFooter>
            <Button radius="full" variant="light" onPress={alCerrar} isDisabled={enviando}>
              Cancelar
            </Button>
            <Button radius="full" color="primary" type="submit" isLoading={enviando} isDisabled={lectura !== null && !lectura.ok}>
              Guardar meta
            </Button>
          </ModalFooter>
        </form>
      </ModalContent>
    </Modal>
  );
}
