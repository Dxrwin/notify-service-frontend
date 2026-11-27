"use client";

// Detalle de un crédito de Notificar universidades (sólo lectura).
import React from "react";
import {
  Button,
  Chip,
  Listbox,
  ListboxItem,
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader,
  ScrollShadow,
} from "@heroui/react";
import type { CreditRow } from "@/src/lib/notificar/creditos";

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
  <div className="flex w-full items-center justify-between gap-4">
    <span className="text-xs font-semibold tracking-wide text-default-500">
      {label}
    </span>
    <span className="min-w-0 text-right text-sm font-medium text-neutral-900 dark:text-neutral-50">
      {value}
    </span>
  </div>
);
}

export function DetalleCredito({
isOpen,
onOpenChange,
detail,
}: {
isOpen: boolean;
onOpenChange: (abierto: boolean) => void;
detail: CreditRow;
}) {
return (
    <Modal isOpen={isOpen} onOpenChange={onOpenChange} size="2xl">
      <ModalContent>
        {(onClose) => (
          <>
            <ModalHeader className="flex flex-col gap-1">Detalle de credito {detail?.referencia}</ModalHeader>
            <ModalBody>
              <ScrollShadow className="h-[400px]">
                <Listbox
                  aria-label="Detalle del crédito"
                  className="px-2 pb-3"
                  selectionMode="none"
                  itemClasses={{
                    base: [
                      "rounded-xl",
                      "px-3",
                      "py-2.5",
                      "bg-transparent",
                      "pointer-events-none",
                      "border-b border-neutral-200/70 dark:border-neutral-800/70", // ✅ separador visual
                    ].join(" "),
                  }}
                >
                  <ListboxItem key="documento_estudiante">
                    <Row label="DOCUMENTO ESTUDIANTE" value={detail?.estudiante ?? "-"} />
                  </ListboxItem>

                  <ListboxItem key="nombre">
                    <Row label="ESTUDIANTE" value={detail?.nombre_estudiante ?? "-"} />
                  </ListboxItem>

                  <ListboxItem key="linea">
                    <Row label="LÍNEA DE CRÉDITO" value={detail?.linea_credito ?? "-"} />
                  </ListboxItem>

                  <ListboxItem key="referencia">
                    <Row label="REFERENCIA" value={detail?.referencia ?? "-"} />
                  </ListboxItem>

                  <ListboxItem key="valor">
                    <Row label="VALOR DESEMBOLSO" value={detail?.valor_desembolso ?? "-"} />
                  </ListboxItem>

                  <ListboxItem key="total">
                    <Row label="TOTAL FINANCIADO" value={detail?.total_financiado ?? "-"} />
                  </ListboxItem>

                  <ListboxItem key="cuota">
                    <Row label="CUOTA INICIAL" value={detail?.cuota_inicial ?? "-"} />
                  </ListboxItem>

                  <ListboxItem key="cuotas">
                    <Row label="NÚMERO CUOTAS" value={detail?.numero_cuotas ?? "-"} />
                  </ListboxItem>

                  <ListboxItem key="plazo">
                    <Row label="PLAZO (DÍAS)" value={detail?.plazo_dias ?? "-"} />
                  </ListboxItem>

                  <ListboxItem key="titular">
                    <Row label="TITULAR" value={detail?.titular ?? "-"} />
                  </ListboxItem>

                  <ListboxItem key="cedula">
                    <Row label="CÉDULA TITULAR" value={detail?.cedula_titular ?? "-"} />
                  </ListboxItem>

                  <ListboxItem key="aprobado">
                    <Row label="FECHA APROBADO" value={detail?.fecha_aprobado ?? "-"} />
                  </ListboxItem>

                  <ListboxItem key="estado_credito">
                    <Row
                      label="ESTADO CRÉDITO"
                      value={
                        <Chip size="sm" variant="faded" color={
                          detail?.estado_credito === "7"
                            ? "warning" : detail?.estado_credito === "6" ? "primary" : "secondary"}
                          className="ml-auto">
                          {detail?.estado_credito == "7" ? "DESEMBOLSADO" : detail?.estado_credito == "6" ? "DESEMBOLSANDO" : "REFINANCIADO" }
                        </Chip>
                      }
                    />
                  </ListboxItem>

                  <ListboxItem key="estado_notif">
                    <Row
                      label="NOTIFICACIÓN"
                      value={
                        <Chip
                          size="sm"
                          variant="shadow"
                          color={
                            detail?.estado_notificacion === "Enviado" ? "success" : "warning"
                          }
                          className="ml-auto"
                        >
                          {detail?.estado_notificacion ?? "-"}
                        </Chip>
                      }
                    />
                  </ListboxItem>

                  <ListboxItem key="acierta">
                    <Row label="ACIERTA" value={detail?.acierta ?? "-"} />
                  </ListboxItem>

                  <ListboxItem key="parentId">
                    <Row label="PARENT ID" value={detail?.parentId ?? "-"} />
                  </ListboxItem>

                  <ListboxItem
                    key="estudiante"
                    className="border-b-0"
                  >
                    <Row label="ID ESTUDIANTE" value={detail?.estudiante ?? "-"} />
                  </ListboxItem>
                </Listbox>
              </ScrollShadow>
            </ModalBody>
            <ModalFooter>
              <Button color="danger" variant="light" onPress={onClose}>
                Cerrar
              </Button>
            </ModalFooter>
          </>
        )}
      </ModalContent>
    </Modal>
  );
}
