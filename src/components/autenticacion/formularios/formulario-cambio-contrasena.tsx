"use client";

import React from "react";
import { Button, Form } from "@heroui/react";
import { ArrowLeft, ArrowRight, LockKeyhole } from "lucide-react";
import type { AlertaAcceso } from "@/src/lib/autenticacion/acceso/decisiones-error";
import {
  SIMBOLOS_PERMITIDOS,
  type CampoCambioContrasena,
  type ErroresCampo,
} from "@/src/lib/autenticacion/acceso/validaciones";
import estilos from "../acceso.module.css";
import { AlertaAutenticacion } from "../campos/alerta-autenticacion";
import { CLASES_BOTON_PRINCIPAL, CLASES_ICONO_CAMPO, CampoSecreto } from "../campos/elementos-campo";
import type { SolicitudFoco } from "../hooks/use-flujo-acceso";

export interface ValoresFormularioCambio {
  contrasenaActual: string;
  nuevaContrasena: string;
  confirmacion: string;
}

interface PropsFormularioCambioContrasena {
  errores: ErroresCampo<CampoCambioContrasena>;
  alerta: AlertaAcceso | null;
  enviando: boolean;
  foco: SolicitudFoco | null;
  onFocoAtendido: () => void;
  onEnviar: (valores: ValoresFormularioCambio) => void;
  onCancelar: () => void;
}

/**
 * Cambio obligatorio de contraseña (PUT /v1/cuenta/mi-cuenta/contrasena).
 * Se resuelve dentro de la tarjeta de acceso: mientras esté pendiente no se
 * persiste la sesión ni se abre el dashboard.
 */
export function FormularioCambioContrasena({
  errores,
  alerta,
  enviando,
  foco,
  onFocoAtendido,
  onEnviar,
  onCancelar,
}: PropsFormularioCambioContrasena) {
  // Identificador fijo (ver pantalla-acceso.tsx): evita diferencias de hidratación.
  const id = "acceso-cambio";
  const [contrasenaActual, setContrasenaActual] = React.useState("");
  const [nuevaContrasena, setNuevaContrasena] = React.useState("");
  const [confirmacion, setConfirmacion] = React.useState("");
  const refActual = React.useRef<HTMLInputElement>(null);
  const refNueva = React.useRef<HTMLInputElement>(null);
  const refConfirmacion = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (!foco) return;
    if (foco.campo === "contrasena_actual") refActual.current?.focus();
    else if (foco.campo === "nueva_contrasena") refNueva.current?.focus();
    else if (foco.campo === "confirmacion") refConfirmacion.current?.focus();
    else return;
    onFocoAtendido();
  }, [foco, onFocoAtendido]);

  const icono = <LockKeyhole aria-hidden="true" className={CLASES_ICONO_CAMPO} />;

  return (
    <Form
      validationBehavior="aria"
      className="flex w-full flex-col items-stretch gap-5"
      onSubmit={(evento) => {
        evento.preventDefault();
        onEnviar({ contrasenaActual, nuevaContrasena, confirmacion });
      }}
    >
      <p className="text-sm leading-6 text-[var(--login-muted)]">
        Tu cuenta requiere una contraseña nueva antes de continuar. Al guardarla deberás iniciar
        sesión otra vez.
      </p>

      {alerta ? <AlertaAutenticacion alerta={alerta} /> : null}

      <CampoSecreto
        ref={refActual}
        id={`${id}-actual`}
        etiqueta="Contraseña actual"
        nombre="contrasena_actual"
        valor={contrasenaActual}
        onValorChange={setContrasenaActual}
        error={errores.contrasena_actual}
        autoComplete="current-password"
        nombreDelDato="contraseña actual"
        soloLectura={enviando}
        icono={icono}
      />
      <CampoSecreto
        ref={refNueva}
        id={`${id}-nueva`}
        etiqueta="Nueva contraseña"
        nombre="nueva_contrasena"
        valor={nuevaContrasena}
        onValorChange={setNuevaContrasena}
        error={errores.nueva_contrasena}
        autoComplete="new-password"
        nombreDelDato="nueva contraseña"
        soloLectura={enviando}
        icono={icono}
        descripcion={`De 6 a 12 caracteres, sin espacios, con al menos una mayúscula y un símbolo (${SIMBOLOS_PERMITIDOS}).`}
      />
      <CampoSecreto
        ref={refConfirmacion}
        id={`${id}-confirmacion`}
        etiqueta="Confirmar nueva contraseña"
        nombre="confirmacion"
        valor={confirmacion}
        onValorChange={setConfirmacion}
        error={errores.confirmacion}
        autoComplete="new-password"
        nombreDelDato="confirmación de contraseña"
        soloLectura={enviando}
        icono={icono}
      />

      <Button
        type="submit"
        color="primary"
        radius="full"
        className={`${CLASES_BOTON_PRINCIPAL} ${estilos.botonPrincipal} mt-1`}
        isLoading={enviando}
        endContent={enviando ? null : <ArrowRight aria-hidden="true" className="h-[18px] w-[18px]" />}
      >
        {enviando ? "Guardando…" : "Actualizar contraseña"}
      </Button>

      <Button
        type="button"
        radius="full"
        variant="light"
        className="h-11 w-full text-sm font-medium text-[var(--login-muted)]"
        isDisabled={enviando}
        startContent={<ArrowLeft aria-hidden="true" className="h-4 w-4" />}
        onPress={onCancelar}
      >
        Cancelar y volver al inicio de sesión
      </Button>
    </Form>
  );
}
