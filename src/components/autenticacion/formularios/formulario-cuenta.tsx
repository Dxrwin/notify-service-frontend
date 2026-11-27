"use client";

import React from "react";
import { Button, Form, Input } from "@heroui/react";
import { ArrowRight, CircleAlert, LockKeyhole, Mail } from "lucide-react";
import type { AlertaAcceso } from "@/src/lib/autenticacion/acceso/decisiones-error";
import type { CampoCuenta, ErroresCampo } from "@/src/lib/autenticacion/acceso/validaciones";
import type { EntidadPublica, SeleccionEntidad } from "@/src/types/autenticacion";
import estilos from "../acceso.module.css";
import { AlertaAutenticacion } from "../campos/alerta-autenticacion";
import {
  CLASES_BOTON_PRINCIPAL,
  CLASES_ICONO_CAMPO,
  CLASES_INPUT,
  CampoSecreto,
  EtiquetaCampo,
  MensajeError,
} from "../campos/elementos-campo";
import { SelectorEntidad, type EstadoCatalogo } from "../campos/selector-entidad";
import type { SolicitudFoco } from "../hooks/use-flujo-acceso";

interface PropsFormularioCuenta {
  entidades: readonly EntidadPublica[];
  noDisponibles: ReadonlySet<string>;
  catalogo: EstadoCatalogo;
  mensajeCatalogo: string | null;
  onReintentarCatalogo: () => void;
  correo: string;
  onCorreoChange: (valor: string) => void;
  contrasena: string;
  onContrasenaChange: (valor: string) => void;
  entidad: SeleccionEntidad | "";
  onEntidadChange: (valor: SeleccionEntidad | "") => void;
  errores: ErroresCampo<CampoCuenta>;
  alerta: AlertaAcceso | null;
  enviando: boolean;
  /** Cuenta inactiva: no se permiten más envíos para este correo. */
  bloqueado: boolean;
  foco: SolicitudFoco | null;
  onFocoAtendido: () => void;
  onEnviar: () => void;
}

/** Acceso por cuenta: correo, contraseña y entidad. */
export function FormularioCuenta({
  entidades,
  noDisponibles,
  catalogo,
  mensajeCatalogo,
  onReintentarCatalogo,
  correo,
  onCorreoChange,
  contrasena,
  onContrasenaChange,
  entidad,
  onEntidadChange,
  errores,
  alerta,
  enviando,
  bloqueado,
  foco,
  onFocoAtendido,
  onEnviar,
}: PropsFormularioCuenta) {
  // Identificador fijo (ver pantalla-acceso.tsx): evita diferencias de hidratación.
  const id = "acceso-cuenta";
  const refCorreo = React.useRef<HTMLInputElement>(null);
  const refContrasena = React.useRef<HTMLInputElement>(null);
  const refFormulario = React.useRef<HTMLFormElement>(null);

  React.useEffect(() => {
    if (!foco) return;
    let destino: HTMLElement | null | undefined = null;
    if (foco.campo === "correo") destino = refCorreo.current;
    else if (foco.campo === "contrasena") destino = refContrasena.current;
    else if (foco.campo === "codigo_entidad") {
      destino = refFormulario.current?.querySelector<HTMLElement>(
        '[data-campo="codigo_entidad"] button[data-slot="trigger"]',
      );
    } else return;
    destino?.focus();
    onFocoAtendido();
  }, [foco, onFocoAtendido]);

  const idCorreo = `${id}-correo`;

  return (
    <Form
      ref={refFormulario}
      validationBehavior="aria"
      className="flex w-full flex-col items-stretch gap-5"
      onSubmit={(evento) => {
        evento.preventDefault();
        onEnviar();
      }}
    >
      {alerta ? <AlertaAutenticacion alerta={alerta} /> : null}

      <div>
        <EtiquetaCampo id={`${idCorreo}-etiqueta`} htmlFor={idCorreo} requerido>
          Correo electrónico
        </EtiquetaCampo>
        <Input
          ref={refCorreo}
          id={idCorreo}
          name="correo"
          aria-labelledby={`${idCorreo}-etiqueta`}
          type="email"
          inputMode="email"
          value={correo}
          onValueChange={onCorreoChange}
          placeholder="usuario@entidad.com"
          autoComplete="email"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck="false"
          variant="flat"
          isRequired
          isReadOnly={enviando}
          validationBehavior="aria"
          isInvalid={Boolean(errores.correo)}
          errorMessage={errores.correo ? <MensajeError>{errores.correo}</MensajeError> : undefined}
          classNames={CLASES_INPUT}
          startContent={<Mail aria-hidden="true" className={CLASES_ICONO_CAMPO} />}
          endContent={
            errores.correo ? (
              <CircleAlert
                aria-hidden="true"
                className="h-[18px] w-[18px] shrink-0 text-[var(--login-danger)]"
              />
            ) : null
          }
        />
      </div>

      <CampoSecreto
        ref={refContrasena}
        id={`${id}-contrasena`}
        etiqueta="Contraseña"
        nombre="contrasena"
        valor={contrasena}
        onValorChange={onContrasenaChange}
        error={errores.contrasena}
        placeholder="Ingresa tu contraseña"
        autoComplete="current-password"
        nombreDelDato="contraseña"
        soloLectura={enviando}
        icono={<LockKeyhole aria-hidden="true" className={CLASES_ICONO_CAMPO} />}
      />

      <SelectorEntidad
        id={`${id}-entidad`}
        entidades={entidades}
        noDisponibles={noDisponibles}
        catalogo={catalogo}
        mensajeCatalogo={mensajeCatalogo}
        valor={entidad}
        onValorChange={onEntidadChange}
        error={errores.codigo_entidad}
        deshabilitado={enviando}
        onReintentar={onReintentarCatalogo}
      />

      <Button
        type="submit"
        color="primary"
        radius="full"
        className={`${CLASES_BOTON_PRINCIPAL} ${estilos.botonPrincipal} mt-1`}
        isLoading={enviando}
        isDisabled={catalogo !== "listo" || bloqueado}
        endContent={enviando ? null : <ArrowRight aria-hidden="true" className="h-[18px] w-[18px]" />}
      >
        {enviando ? "Verificando…" : "Acceder"}
      </Button>
    </Form>
  );
}
