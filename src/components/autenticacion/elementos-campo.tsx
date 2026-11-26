"use client";

import React from "react";
import { Button, Input } from "@heroui/react";
import { CircleAlert, Eye, EyeOff } from "lucide-react";

/** Clases comunes de los Input de HeroUI dentro de la tarjeta de acceso. */
export const CLASES_INPUT = {
  base: "w-full",
  inputWrapper: [
    "h-12 min-h-12 rounded-full border border-transparent px-4 shadow-none",
    "transition-colors motion-reduce:transition-none",
    "group-data-[focus=true]:border-[color:var(--login-focus)]",
    "group-data-[focus=true]:bg-[var(--login-surface)]",
    "group-data-[invalid=true]:border-[color:var(--login-danger)]",
  ].join(" "),
  innerWrapper: "min-w-0",
  input: "min-w-0 text-[15px] text-[var(--login-text)] placeholder:text-[var(--login-muted)]",
  helperWrapper: "px-1 pb-0 pt-1.5",
  errorMessage: "text-xs leading-4",
};

export const CLASES_BOTON_PRINCIPAL =
  "h-12 w-full text-[15px] font-semibold data-[hover=true]:bg-[var(--login-primary-hover)] data-[hover=true]:opacity-100";

export const CLASES_ICONO_CAMPO = "h-[18px] w-[18px] shrink-0 text-[var(--login-muted)]";

/** Etiqueta visible sobre el control, con indicador de requerido y texto lateral opcional. */
export function EtiquetaCampo({
  id,
  htmlFor,
  requerido = false,
  lateral,
  children,
}: {
  id: string;
  htmlFor?: string;
  requerido?: boolean;
  lateral?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="mb-2 flex items-center justify-between gap-3">
      <label
        id={id}
        htmlFor={htmlFor}
        className="text-[13px] font-semibold leading-5 text-[var(--login-text)]"
      >
        {children}
        {requerido ? (
          <span aria-hidden="true" className="ml-1 text-[var(--login-primary-text)]">
            *
          </span>
        ) : null}
      </label>
      {lateral}
    </div>
  );
}

/** Mensaje de error de campo: icono + texto, para no depender solo del color. */
export function MensajeError({ children }: { children: React.ReactNode }) {
  return (
    <span className="flex items-start gap-1.5">
      <CircleAlert aria-hidden="true" className="mt-px h-3.5 w-3.5 shrink-0" />
      <span>{children}</span>
    </span>
  );
}

interface PropsCampoSecreto {
  ref?: React.Ref<HTMLInputElement>;
  id: string;
  etiqueta: string;
  nombre: string;
  valor: string;
  onValorChange: (valor: string) => void;
  error?: string;
  placeholder?: string;
  autoComplete: string;
  icono: React.ReactNode;
  /** Sustantivo para el botón: «Mostrar contraseña», «Ocultar API Key»… */
  nombreDelDato: string;
  soloLectura?: boolean;
  descripcion?: React.ReactNode;
  lateral?: React.ReactNode;
}

/** Campo enmascarado con botón accesible para mostrar u ocultar el valor. */
export function CampoSecreto({
  ref,
  id,
  etiqueta,
  nombre,
  valor,
  onValorChange,
  error,
  placeholder,
  autoComplete,
  icono,
  nombreDelDato,
  soloLectura = false,
  descripcion,
  lateral,
}: PropsCampoSecreto) {
  const [visible, setVisible] = React.useState(false);
  const idEtiqueta = `${id}-etiqueta`;

  return (
    <div>
      <EtiquetaCampo id={idEtiqueta} htmlFor={id} requerido lateral={lateral}>
        {etiqueta}
      </EtiquetaCampo>
      <Input
        ref={ref}
        id={id}
        name={nombre}
        aria-labelledby={idEtiqueta}
        type={visible ? "text" : "password"}
        value={valor}
        onValueChange={onValorChange}
        placeholder={placeholder}
        autoComplete={autoComplete}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck="false"
        variant="flat"
        isRequired
        isReadOnly={soloLectura}
        validationBehavior="aria"
        isInvalid={Boolean(error)}
        errorMessage={error ? <MensajeError>{error}</MensajeError> : undefined}
        description={descripcion}
        classNames={{ ...CLASES_INPUT, description: "text-xs leading-4 text-[var(--login-muted)]" }}
        startContent={icono}
        endContent={
          <Button
            isIconOnly
            type="button"
            size="sm"
            radius="full"
            variant="light"
            aria-label={`${visible ? "Ocultar" : "Mostrar"} ${nombreDelDato}`}
            aria-pressed={visible}
            className="-mr-2 h-9 w-9 min-w-9 text-[var(--login-muted)]"
            onPress={() => setVisible((actual) => !actual)}
          >
            {visible ? (
              <EyeOff aria-hidden="true" className="h-[18px] w-[18px]" />
            ) : (
              <Eye aria-hidden="true" className="h-[18px] w-[18px]" />
            )}
          </Button>
        }
      />
    </div>
  );
}
