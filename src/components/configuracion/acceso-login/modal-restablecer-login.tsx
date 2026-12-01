"use client";

// Confirmación de «Restablecer login».
//
// Dice exactamente qué hace y qué no toca, para que nadie espere una
// contraseña nueva: no se pide ni se muestra ninguna. El doble envío está
// bloqueado por `useEnvio`; un fallo sin respuesta clara no se reintenta solo.
import React from "react";
import { restablecerLoginUsuario } from "@/src/lib/configuracion/api/api-configuracion";
import { notificaciones } from "@/src/lib/notificaciones/servicio-notificaciones";
import type { LoginRestablecido } from "@/src/types/configuracion";
import { AvisoDecision, ModalFormulario, useEnvio } from "../compartidos/piezas-modal";
import type { ManejarError } from "../hooks/use-manejo-errores";

/** Lo mínimo que hace falta para confirmar: sirve igual al listado y a la tabla de usuarios. */
export interface ObjetivoRestablecer {
  id: string;
  nombre: string;
  correo: string;
}

export const EFECTO_RESTABLECER =
  "Se reiniciarán los intentos de acceso y se cancelará el código OTP pendiente. La contraseña y las sesiones abiertas se conservarán.";

export function ModalRestablecerLogin({
  abierto,
  objetivo,
  alCerrar,
  alRestablecer,
  alRefrescar,
  manejar,
}: {
  abierto: boolean;
  objetivo: ObjetivoRestablecer;
  alCerrar: () => void;
  /** Se llama con el estado final que confirmó el backend. */
  alRestablecer: (resultado: LoginRestablecido) => void;
  alRefrescar: () => void;
  manejar: ManejarError;
}) {
  const { enviando, decision, enviar } = useEnvio(manejar, "restablecer_login", alRefrescar);

  const confirmar = async () => {
    const resultado = await enviar(() => restablecerLoginUsuario(objetivo.id));
    if (!resultado.ok) return;
    notificaciones.exito("Login restablecido", `${objetivo.nombre} · ${objetivo.correo}`);
    alRestablecer(resultado.valor);
  };

  return (
    <ModalFormulario
      abierto={abierto}
      alCerrar={alCerrar}
      titulo="Restablecer login"
      subtitulo={
        <span>
          <span className="font-medium text-foreground">{objetivo.nombre}</span>
          <span className="text-default-500"> · {objetivo.correo}</span>
        </span>
      }
      enviando={enviando}
      textoConfirmar="Restablecer login"
      colorConfirmar="primary"
      tamano="md"
      alConfirmar={() => void confirmar()}
    >
      <AvisoDecision decision={decision} />
      <p className="text-sm text-default-600">{EFECTO_RESTABLECER}</p>
      <p className="text-sm text-default-500">
        Después podrá entrar con la contraseña que ya tiene; no necesita usar el código que quedó pendiente.
      </p>
    </ModalFormulario>
  );
}
