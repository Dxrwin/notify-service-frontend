"use client";

import React from "react";
import { Button, Form, InputOtp } from "@heroui/react";
import { ArrowLeft, ArrowRight, Building2, CircleAlert, RefreshCw } from "lucide-react";
import type { AlertaAcceso } from "@/src/lib/autenticacion/acceso/decisiones-error";
import {
  LONGITUD_OTP,
  enmascararCorreo,
  limpiarCodigoOtp,
} from "@/src/lib/autenticacion/acceso/validaciones";
import estilos from "../acceso.module.css";
import { AlertaAutenticacion } from "../campos/alerta-autenticacion";
import { CLASES_BOTON_PRINCIPAL, EtiquetaCampo, MensajeError } from "../campos/elementos-campo";
import type { SolicitudFoco } from "../hooks/use-flujo-acceso";

interface PropsFormularioOtp {
  correo: string;
  nombreEntidad: string;
  codigo: string;
  onCodigoChange: (codigo: string) => void;
  errorCodigo: string | null;
  alerta: AlertaAcceso | null;
  verificando: boolean;
  reenviando: boolean;
  /** El código venció: verificar queda deshabilitado hasta reenviar. */
  expirado: boolean;
  segundosReenvio: number;
  /** Aviso visible bajo el reenvío (por ejemplo, límite de envíos). */
  notaReenvio: string | null;
  /** Texto para lectores de pantalla; cambia solo en eventos, no cada segundo. */
  mensajeVivo: string;
  foco: SolicitudFoco | null;
  onFocoAtendido: () => void;
  onVerificar: () => void;
  onReenviar: () => void;
  onVolver: () => void;
}

function formatoContador(segundos: number): string {
  const minutos = Math.floor(segundos / 60);
  const resto = segundos % 60;
  return `${String(minutos).padStart(2, "0")}:${String(resto).padStart(2, "0")}`;
}

/** Continuación del acceso tras un HTTP 202: código OTP de cinco dígitos. */
export function FormularioOtp({
  correo,
  nombreEntidad,
  codigo,
  onCodigoChange,
  errorCodigo,
  alerta,
  verificando,
  reenviando,
  expirado,
  segundosReenvio,
  notaReenvio,
  mensajeVivo,
  foco,
  onFocoAtendido,
  onVerificar,
  onReenviar,
  onVolver,
}: PropsFormularioOtp) {
  // Identificador fijo (ver pantalla-acceso.tsx): evita diferencias de hidratación.
  const id = "acceso-otp";
  const refCodigo = React.useRef<HTMLInputElement>(null);
  const ocupado = verificando || reenviando;
  const idEtiqueta = `${id}-etiqueta`;
  const idAyuda = `${id}-ayuda`;

  React.useEffect(() => {
    if (!foco || foco.campo !== "codigo_otp") return;
    refCodigo.current?.focus();
    onFocoAtendido();
  }, [foco, onFocoAtendido]);

  return (
    <Form
      validationBehavior="aria"
      className="flex w-full flex-col items-stretch gap-5"
      onSubmit={(evento) => {
        evento.preventDefault();
        onVerificar();
      }}
    >
      <div className="flex flex-col gap-3 text-sm leading-6 text-[var(--login-muted)]">
        <p>
          Por seguridad necesitamos confirmar tu identidad. Ingresa el código temporal de{" "}
          <strong className="font-semibold text-[var(--login-text)]">{LONGITUD_OTP} dígitos</strong>{" "}
          enviado al correo{" "}
          <strong className="break-words font-semibold text-[var(--login-text)]">
            {enmascararCorreo(correo)}
          </strong>
          .
        </p>
        <p className="flex items-start gap-2">
          <Building2
            aria-hidden="true"
            className="mt-[3px] h-4 w-4 shrink-0 text-[var(--login-primary-text)]"
          />
          <span>
            Entidad seleccionada:{" "}
            <strong className="font-semibold text-[var(--login-text)]">{nombreEntidad}</strong>
          </span>
        </p>
      </div>

      {alerta ? <AlertaAutenticacion alerta={alerta} /> : null}

      <div>
        <EtiquetaCampo id={idEtiqueta} requerido>
          Código de {LONGITUD_OTP} dígitos
        </EtiquetaCampo>
        <InputOtp
          ref={refCodigo}
          name="codigo_otp"
          length={LONGITUD_OTP}
          value={codigo}
          onValueChange={(valor) => onCodigoChange(limpiarCodigoOtp(valor))}
          pasteTransformer={limpiarCodigoOtp}
          allowedKeys="^[0-9]*$"
          inputMode="numeric"
          autoComplete="one-time-code"
          autoFocus
          aria-labelledby={idEtiqueta}
          aria-describedby={idAyuda}
          isRequired
          isReadOnly={ocupado}
          validationBehavior="aria"
          isInvalid={Boolean(errorCodigo)}
          errorMessage={errorCodigo ? <MensajeError>{errorCodigo}</MensajeError> : undefined}
          variant="bordered"
          fullWidth
          classNames={{
            base: "w-full",
            segmentWrapper: "w-full gap-2 py-0 sm:gap-3",
            segment: [
              "h-14 w-auto min-w-0 flex-1 rounded-2xl border text-2xl font-semibold shadow-none sm:h-16",
              "border-[color:var(--login-border)] bg-[var(--login-surface)] text-[var(--login-text)]",
              "hover:bg-[var(--login-field)]",
              "data-[active=true]:scale-100 data-[active=true]:border-[color:var(--login-focus)]",
              "data-[active=true]:bg-[var(--login-primary-soft)]",
              "data-[active=true]:ring-2 data-[active=true]:ring-[color:var(--login-focus)]/30",
              "group-data-[invalid=true]:border-[color:var(--login-danger)]",
              "transition-colors motion-reduce:transition-none",
            ].join(" "),
            caret: "bg-[var(--login-focus)]",
            helperWrapper: "mt-2 px-1 font-normal",
            errorMessage: "text-xs leading-4",
          }}
        />
        <p id={idAyuda} className="mt-2 flex items-start gap-1.5 px-1 text-xs leading-5 text-[var(--login-muted)]">
          <CircleAlert aria-hidden="true" className="mt-[3px] h-3.5 w-3.5 shrink-0" />
          <span>
            El código vence en 5 minutos y es de un solo uso. Incluye los ceros iniciales si los
            tiene (por ejemplo, 01234).
          </span>
        </p>
      </div>

      <Button
        type="submit"
        color="primary"
        radius="full"
        className={`${CLASES_BOTON_PRINCIPAL} ${estilos.botonPrincipal}`}
        isLoading={verificando}
        isDisabled={expirado || reenviando}
        endContent={
          verificando ? null : <ArrowRight aria-hidden="true" className="h-[18px] w-[18px]" />
        }
      >
        {verificando ? "Verificando…" : "Verificar código"}
      </Button>

      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-2">
          <Button
            type="button"
            radius="full"
            variant="light"
            className="h-11 px-4 text-sm font-semibold text-[var(--login-primary-text)] data-[disabled=true]:text-[var(--login-muted)]"
            isLoading={reenviando}
            isDisabled={segundosReenvio > 0 || verificando}
            startContent={
              reenviando ? null : <RefreshCw aria-hidden="true" className="h-4 w-4" />
            }
            onPress={onReenviar}
          >
            Reenviar código
          </Button>
          {segundosReenvio > 0 ? (
            <span
              aria-hidden="true"
              className="rounded-full bg-[var(--login-field)] px-3 py-1.5 text-xs font-medium tabular-nums text-[var(--login-muted)]"
            >
              Disponible en {formatoContador(segundosReenvio)}
            </span>
          ) : null}
        </div>
        {notaReenvio ? (
          <p className="flex items-start justify-center gap-1.5 text-center text-xs leading-5 text-[var(--login-warning)]">
            <CircleAlert aria-hidden="true" className="mt-[3px] h-3.5 w-3.5 shrink-0" />
            <span>{notaReenvio}</span>
          </p>
        ) : null}
        <p role="status" aria-live="polite" className="sr-only">
          {mensajeVivo}
        </p>
      </div>

      <div className="border-t border-[color:var(--login-border)] pt-3">
        <Button
          type="button"
          radius="full"
          variant="light"
          className="h-11 w-full text-sm font-medium text-[var(--login-muted)]"
          isDisabled={ocupado}
          startContent={<ArrowLeft aria-hidden="true" className="h-4 w-4" />}
          onPress={onVolver}
        >
          Volver a ingresar credenciales
        </Button>
      </div>
    </Form>
  );
}
