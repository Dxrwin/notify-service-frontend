"use client";

// «Resumen de envío»: totales de la selección y los dos envíos (consolidado e
// individual). Los botones existen sólo con `notificaciones:enviar`, piden
// confirmación y quedan bloqueados mientras hay una operación en curso.
import React from "react";
import { Button, Card, CardBody, Chip, Divider, Popover, PopoverContent, PopoverTrigger } from "@heroui/react";
import { Icon } from "../icon/icon";
import { formatCOP } from "@/src/lib/notificar/creditos";

export type TipoEnvio = "consolidado" | "individual";

function BotonConfirmado({
  texto,
  pregunta,
  variante,
  deshabilitado,
  cargando,
  onConfirmar,
}: {
  texto: string;
  pregunta: string;
  variante: "principal" | "secundario";
  deshabilitado: boolean;
  cargando: boolean;
  onConfirmar: () => void;
}) {
  const [abierto, setAbierto] = React.useState(false);
  return (
    <Popover showArrow offset={20} placement="bottom" isOpen={abierto} onOpenChange={setAbierto}>
      <PopoverTrigger>
        <Button
          className={
            variante === "principal"
              ? "w-full rounded-xl bg-white text-[#6D28D9] hover:bg-white/90"
              : "w-full rounded-xl mt-3 text-white border-white"
          }
          radius="lg"
          variant={variante === "principal" ? "solid" : "bordered"}
          size="lg"
          isDisabled={deshabilitado}
          isLoading={cargando}
          endContent={cargando ? undefined : <Icon name="arrow_forward" className="text-xl" />}
        >
          {texto}
        </Button>
      </PopoverTrigger>
      <PopoverContent>
        <div className="px-1 py-2 max-w-[250px]">
          <div className="text-small">{pregunta}</div>
          <div className="flex gap-2 justify-end mt-4">
            <Button
              color="primary"
              onPress={() => {
                setAbierto(false);
                onConfirmar();
              }}
            >
              Confirmar
            </Button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}

export function ResumenEnvio({
  cantidad,
  monto,
  destinationParentId,
  listo,
  puedeEnviar,
  ocupado,
  enviando,
  onEnviar,
}: {
  cantidad: number;
  monto: number;
  destinationParentId: string;
  /** Hay créditos seleccionados y línea de destino. */
  listo: boolean;
  puedeEnviar: boolean;
  /** Alguna operación está en curso. */
  ocupado: boolean;
  enviando: TipoEnvio | null;
  onEnviar: (tipo: TipoEnvio) => void;
}) {
  return (
    <Card className="rounded-2xl overflow-hidden border-0 bg-gradient-to-br from-[#6D28D9] to-[#fe2c55ff] text-white shadow-xl">
      <CardBody className="p-5">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm/5 font-semibold">Resumen de Envío</p>
            <p className="mt-1 text-xs/5 text-white/80">Total Créditos</p>
          </div>
          <Chip className="bg-white/15 text-white" variant="flat">
            {cantidad}
          </Chip>
        </div>

        <div className="mt-4 flex items-end justify-between gap-4">
          <div>
            <p className="text-4xl font-semibold leading-none">{cantidad}</p>
            <p className="mt-1 text-sm text-white/90">Seleccionados</p>
          </div>
          <div className="text-right">
            <p className="text-xs text-white/80">Monto total</p>
            <p className="text-lg font-semibold">{formatCOP(monto)}</p>
          </div>
        </div>

        <Divider className="my-5 bg-white/20" />

        <div className="mb-3 text-xs text-white/85">
          <p>
            <span className="font-semibold">Destino:</span>{" "}
            {destinationParentId ? destinationParentId : "Sin seleccionar"}
          </p>
        </div>

        {puedeEnviar ? (
          <>
            <BotonConfirmado
              texto="Enviar consolidado"
              pregunta="¿Seguro que desea enviar el consolidado?"
              variante="principal"
              deshabilitado={!listo || ocupado}
              cargando={enviando === "consolidado"}
              onConfirmar={() => onEnviar("consolidado")}
            />
            <BotonConfirmado
              texto="Enviar por separado"
              pregunta="¿Seguro que desea enviar los correos por separado?"
              variante="secundario"
              deshabilitado={!listo || ocupado}
              cargando={enviando === "individual"}
              onConfirmar={() => onEnviar("individual")}
            />
            {!listo && (
              <p className="mt-3 text-xs text-white/80">
                Selecciona al menos un crédito y una línea de destino para enviar.
              </p>
            )}
          </>
        ) : (
          <p className="text-xs text-white/85">Tu sesión no tiene habilitado el envío de notificaciones.</p>
        )}
      </CardBody>
    </Card>
  );
}
