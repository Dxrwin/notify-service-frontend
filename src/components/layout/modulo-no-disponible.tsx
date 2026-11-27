"use client";

// Se muestra en lugar de un módulo para el que la sesión no tiene capacidad,
// por ejemplo al entrar con un enlace guardado. Sólo es presentación: el
// backend autoriza cada operación.
import { Button, Card, CardBody } from "@heroui/react";
import Link from "next/link";
import { EyeOff } from "lucide-react";
import { MODULOS, type CodigoModulo } from "@/src/lib/configuracion/acceso/modulos";

export function ModuloNoDisponible({
  modulo,
  visibles,
}: {
  modulo: CodigoModulo;
  visibles: readonly CodigoModulo[];
}) {
  const nombre = MODULOS.find((candidato) => candidato.codigo === modulo)?.etiqueta ?? "Este módulo";
  const alternativa = MODULOS.find((candidato) => visibles.includes(candidato.codigo));
  return (
    <div className="mx-auto w-full max-w-[1800px] px-4 pb-10 pt-6 md:px-6 md:pl-[calc(var(--ancho-barra)+24px)]">
      <Card className="mx-auto max-w-xl border border-default-200/70 bg-white/80 backdrop-blur dark:bg-neutral-950/60" shadow="none">
        <CardBody className="flex flex-col items-center gap-3 px-6 py-14 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-default-100 text-default-500">
            <EyeOff className="h-6 w-6" aria-hidden />
          </div>
          <h2 className="text-lg font-semibold">{nombre} no está disponible</h2>
          <p className="max-w-md text-sm text-default-500">
            Tu sesión no tiene habilitadas las acciones de este módulo. Si crees que es un error, vuelve a iniciar
            sesión o comunícate con un superadministrador.
          </p>
          {alternativa && (
            <Button as={Link} href={alternativa.ruta} variant="flat" className="mt-2">
              Ir a {alternativa.etiqueta}
            </Button>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
