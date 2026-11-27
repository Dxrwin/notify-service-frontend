"use client";

// Chips y resúmenes que se repiten en la tabla, las tarjetas y el detalle.
import type React from "react";
import { Chip } from "@heroui/react";
import { Globe2, Info } from "lucide-react";
import type { CodigoEntidad } from "@/src/types/autenticacion";
import type { EstadoEntidad, RolConfiguracion } from "@/src/types/configuracion";
import { NOMBRES_ENTIDAD } from "@/src/lib/tema/entidad/tema-entidad";
import { nombreRol, resumirAcceso } from "@/src/lib/configuracion/acceso/permisos";
import { ETIQUETAS_CAPACIDAD } from "@/src/lib/autenticacion/capacidades/capacidades";

const COLOR_ROL = {
  superAdmin: "secondary",
  admin: "primary",
  personal: "default",
} as const;

export function ChipRol({
  codigo,
  roles,
}: {
  codigo: string;
  roles: readonly RolConfiguracion[] | null;
}) {
  const color = COLOR_ROL[codigo as keyof typeof COLOR_ROL] ?? "default";
  return (
    <Chip size="sm" variant="flat" color={color} className="font-medium">
      {nombreRol(codigo, roles)}
    </Chip>
  );
}

export function ChipEstado({ activo }: { activo: 0 | 1 }) {
  return (
    <Chip
      size="sm"
      variant="dot"
      color={activo === 1 ? "success" : "danger"}
      className="border-none"
    >
      {activo === 1 ? "Activo" : "Inactivo"}
    </Chip>
  );
}

export function nombreEntidad(codigo: CodigoEntidad, catalogo: readonly EstadoEntidad[] | null): string {
  return catalogo?.find((entidad) => entidad.codigo === codigo)?.nombre ?? NOMBRES_ENTIDAD[codigo] ?? codigo;
}

export function ListaEntidades({
  codigoRol,
  entidades,
  catalogo,
}: {
  codigoRol: string;
  entidades: readonly CodigoEntidad[];
  catalogo: readonly EstadoEntidad[] | null;
}) {
  if (entidades.length === 0) {
    // Un superAdmin no necesita asignaciones: su acceso es global.
    if (codigoRol === "superAdmin") {
      return (
        <Chip size="sm" variant="flat" color="secondary" startContent={<Globe2 className="ml-1 h-3.5 w-3.5" aria-hidden />}>
          Acceso global
        </Chip>
      );
    }
    return <span className="text-xs text-warning-600 dark:text-warning-500">Sin entidades</span>;
  }
  return (
    <div className="flex flex-wrap gap-1">
      {entidades.map((codigo) => (
        <Chip key={codigo} size="sm" variant="bordered" className="border-default-200">
          {nombreEntidad(codigo, catalogo)}
        </Chip>
      ))}
    </div>
  );
}

/**
 * Lo que el rol del usuario le permite, tal como lo aplica el backend: el
 * «Acceso base» para todos y la administración sólo para superAdmin.
 * `roles` se conserva por compatibilidad con quien lo pasa; no se usa para
 * negar capacidades.
 */
export function ResumenPermisosUsuario({
  codigoRol,
  detallado = false,
}: {
  codigoRol: string;
  roles?: readonly RolConfiguracion[] | null;
  detallado?: boolean;
}) {
  const resumen = resumirAcceso(codigoRol);
  if (resumen.tipo === "desconocido") {
    return <span className="text-xs text-default-400">No disponible</span>;
  }
  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs text-default-600">
        {resumen.tipo === "global" ? "Acceso base y administración global" : "Acceso base"}
      </span>
      {detallado && (
        <div className="flex flex-wrap gap-1">
          {resumen.capacidades.map((capacidad) => (
            <Chip key={capacidad} size="sm" variant="flat" color="success">
              {ETIQUETAS_CAPACIDAD[capacidad].etiqueta}
            </Chip>
          ))}
        </div>
      )}
    </div>
  );
}

/** Nota neutra para explicar límites o efectos, sin tono de alerta. */
export function NotaInformativa({
  titulo,
  children,
  className = "",
}: {
  titulo: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`flex gap-3 rounded-medium border border-default-200 bg-default-50/80 p-3 text-sm dark:bg-default-100/40 ${className}`}
    >
      <Info className="mt-0.5 h-4 w-4 shrink-0 text-default-500" aria-hidden />
      <div className="flex flex-col gap-0.5">
        <p className="font-medium text-foreground">{titulo}</p>
        <div className="text-default-600">{children}</div>
      </div>
    </div>
  );
}
