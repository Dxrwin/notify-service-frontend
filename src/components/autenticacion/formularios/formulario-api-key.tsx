"use client";

import React from "react";
import { Button, Form } from "@heroui/react";
import { ArrowRight, KeyRound, ShieldCheck } from "lucide-react";
import type { AlertaAcceso } from "@/src/lib/autenticacion/acceso/decisiones-error";
import estilos from "../acceso.module.css";
import { AlertaAutenticacion } from "../campos/alerta-autenticacion";
import { CLASES_BOTON_PRINCIPAL, CLASES_ICONO_CAMPO, CampoSecreto } from "../campos/elementos-campo";
import type { SolicitudFoco } from "../hooks/use-flujo-acceso";

interface PropsFormularioApiKey {
  apiKey: string;
  onApiKeyChange: (valor: string) => void;
  error: string | null;
  alerta: AlertaAcceso | null;
  enviando: boolean;
  foco: SolicitudFoco | null;
  onFocoAtendido: () => void;
  onEnviar: () => void;
}

/** Acceso heredado por API Key (POST /v1/auth/verify). Separado del acceso por cuenta. */
export function FormularioApiKey({
  apiKey,
  onApiKeyChange,
  error,
  alerta,
  enviando,
  foco,
  onFocoAtendido,
  onEnviar,
}: PropsFormularioApiKey) {
  // Identificador fijo (ver pantalla-acceso.tsx): evita diferencias de hidratación.
  const id = "acceso-heredado";
  const refApiKey = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (!foco || foco.campo !== "api_key") return;
    refApiKey.current?.focus();
    onFocoAtendido();
  }, [foco, onFocoAtendido]);

  return (
    <Form
      validationBehavior="aria"
      className="flex w-full flex-col items-stretch gap-5"
      onSubmit={(evento) => {
        evento.preventDefault();
        onEnviar();
      }}
    >
      {alerta ? <AlertaAutenticacion alerta={alerta} /> : null}

      <CampoSecreto
        ref={refApiKey}
        id={`${id}-api-key`}
        etiqueta="API Key"
        nombre="api_key"
        valor={apiKey}
        onValorChange={onApiKeyChange}
        error={error ?? undefined}
        placeholder="xxxx-xxxx-xxxx-xxxx"
        autoComplete="off"
        nombreDelDato="API Key"
        soloLectura={enviando}
        icono={<KeyRound aria-hidden="true" className={CLASES_ICONO_CAMPO} />}
      />

      <p className="flex items-start gap-2 rounded-2xl bg-[var(--login-primary-soft)] px-4 py-3 text-[13px] leading-5 text-[var(--login-text)]">
        <ShieldCheck
          aria-hidden="true"
          className="mt-0.5 h-4 w-4 shrink-0 text-[var(--login-primary-text)]"
        />
        <span>Acceso heredado disponible únicamente para One2Credit.</span>
      </p>

      <Button
        type="submit"
        color="primary"
        radius="full"
        className={`${CLASES_BOTON_PRINCIPAL} ${estilos.botonPrincipal} mt-1`}
        isLoading={enviando}
        endContent={enviando ? null : <ArrowRight aria-hidden="true" className="h-[18px] w-[18px]" />}
      >
        {enviando ? "Verificando…" : "Acceder"}
      </Button>
    </Form>
  );
}
