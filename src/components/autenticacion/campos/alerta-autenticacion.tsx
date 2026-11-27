"use client";

import React from "react";
import { Alert } from "@heroui/react";
import { CircleAlert, ShieldCheck } from "lucide-react";
import type { AlertaAcceso, TonoAlerta } from "@/src/lib/autenticacion/acceso/decisiones-error";

const ESTILOS: Record<TonoAlerta, { base: string; texto: string }> = {
  error: {
    base: "bg-[var(--login-danger-soft)] dark:bg-[var(--login-danger-soft)] border-[color:var(--login-danger-border)]",
    texto: "text-[var(--login-danger)]",
  },
  advertencia: {
    base: "bg-[var(--login-warning-soft)] dark:bg-[var(--login-warning-soft)] border-[color:var(--login-warning-border)]",
    texto: "text-[var(--login-warning)]",
  },
  informacion: {
    base: "bg-[var(--login-primary-soft)] dark:bg-[var(--login-primary-soft)] border-[color:var(--login-info-border)]",
    texto: "text-[var(--login-primary-text)]",
  },
};

/**
 * Alerta persistente dentro de la tarjeta: credenciales, cuenta, entidad y
 * avisos del flujo. Combina icono, título y texto; nunca solo color.
 */
export function AlertaAutenticacion({
  alerta,
  accion,
}: {
  alerta: AlertaAcceso;
  accion?: React.ReactNode;
}) {
  const estilo = ESTILOS[alerta.tono];
  const Icono = alerta.tono === "informacion" ? ShieldCheck : CircleAlert;

  return (
    <Alert
      hideIconWrapper
      icon={<Icono aria-hidden="true" />}
      title={alerta.titulo}
      description={
        <>
          <span className="block">{alerta.descripcion}</span>
          {accion ? <span className="mt-2 block">{accion}</span> : null}
        </>
      }
      classNames={{
        base: `items-start rounded-2xl border px-4 py-3 ${estilo.base} ${estilo.texto}`,
        iconWrapper: "mt-0.5 h-5 w-5",
        alertIcon: "h-5 w-5 fill-none",
        mainWrapper: "ms-3 min-h-0 gap-0.5",
        title: "text-sm font-semibold leading-5",
        description: "text-[13px] leading-5",
      }}
    />
  );
}
