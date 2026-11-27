"use client";

// «Líneas asociadas»: carga las líneas de crédito (catálogo) y elige la de
// destino de la notificación. Cargar requiere `catalogos:consultar`.
import React from "react";
import { Button, Card, CardBody, CardHeader, Select, SelectItem, Tooltip } from "@heroui/react";
import { Icon } from "../icon/icon";
import type { CreditLine } from "@/src/lib/notificar/creditos";

const SUPERFICIE =
  "rounded-2xl border border-neutral-200/70 bg-white/80 shadow-sm backdrop-blur dark:border-neutral-800/70 dark:bg-neutral-950/60";

export function PanelLineasDestino({
  creditLine,
  destinationParentId,
  onDestinoChange,
  onCargar,
  puedeCargar,
  cargando,
  bloqueado,
}: {
  creditLine: CreditLine[];
  destinationParentId: string;
  onDestinoChange: (parentId: string) => void;
  onCargar: () => void;
  puedeCargar: boolean;
  /** Esta carga está en curso. */
  cargando: boolean;
  /** Otra operación está en curso. */
  bloqueado: boolean;
}) {
  return (
    <Card className={SUPERFICIE}>
      <CardHeader className="px-4 pt-4 pb-2">
        <p className="text-xs font-semibold tracking-wide text-default-500">LÍNEAS ASOCIADAS</p>
        {puedeCargar && (
          <Tooltip content="Cargar líneas de destino" placement="top" color="primary">
            <Button
              isIconOnly
              aria-label="Cargar líneas de crédito"
              radius="full"
              isDisabled={bloqueado}
              isLoading={cargando}
              variant="solid"
              color="primary"
              className="ms-auto"
              onPress={onCargar}
            >
              <Icon name="database_search" className="text-2xl" />
            </Button>
          </Tooltip>
        )}
      </CardHeader>

      <CardBody className="px-4 pb-4 pt-1">
        <p className="text-sm text-default-500 mb-4">
          {puedeCargar
            ? "Consulta las lineas de crédito y selecciona la linea de destino a la cual quieres notificar."
            : "Tu sesión no tiene habilitada la consulta de catálogos para cargar las líneas de destino."}
        </p>
        <Select
          className="w-full"
          variant="faded"
          label="Línea de destino"
          placeholder="Selecciona una línea"
          selectedKeys={destinationParentId ? [destinationParentId] : []}
          onSelectionChange={(keys) => {
            const val = Array.from(keys)[0] as string | undefined;
            onDestinoChange(val ?? "");
          }}
          isDisabled={bloqueado || creditLine.length === 0}
        >
          {creditLine.map((line) => (
            <SelectItem key={line.parentId} textValue={line.nombre}>
              {line.nombre}
            </SelectItem>
          ))}
        </Select>
      </CardBody>
    </Card>
  );
}
