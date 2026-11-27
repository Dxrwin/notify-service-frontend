"use client";

// Base común de los formularios en modal: estructura, envío protegido contra
// doble clic y aviso de error dentro del propio formulario.
import React from "react";
import {
  Alert,
  Button,
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader,
} from "@heroui/react";
import type {
  DecisionError,
  OperacionConfiguracion,
} from "@/src/lib/configuracion/api/errores-configuracion";
import type { ManejarError } from "../hooks/use-manejo-errores";

export type ResultadoEnvio<T> =
  | { ok: true; valor: T }
  /** `campos`: errores del servidor por campo, para pintarlos en el formulario. */
  | { ok: false; campos: Record<string, string> };

/**
 * Ejecuta una escritura una sola vez aunque se pulse dos veces.
 * Si falla, el error queda en el formulario (no en una notificación aparte) y,
 * cuando la decisión lo pide, se vuelven a consultar los datos.
 */
export function useEnvio(
  manejar: ManejarError,
  operacion: OperacionConfiguracion,
  alRefrescar: () => void,
) {
  const [enviando, setEnviando] = React.useState(false);
  const [decision, setDecision] = React.useState<DecisionError | null>(null);
  const enCurso = React.useRef(false);

  /**
   * `alFallar` recibe los errores por campo del servidor. Se llama antes de
   * soltar el estado de envío para que ambos se pinten en el mismo render y
   * el foco pueda ir directo al campo con error.
   */
  const enviar = React.useCallback(
    async <T,>(
      accion: () => Promise<T>,
      alFallar?: (campos: Record<string, string>) => void,
    ): Promise<ResultadoEnvio<T>> => {
      if (enCurso.current) return { ok: false, campos: {} };
      enCurso.current = true;
      setEnviando(true);
      setDecision(null);
      try {
        return { ok: true, valor: await accion() };
      } catch (error) {
        const nueva = manejar(error, operacion);
        const campos = nueva?.campos ?? {};
        if (nueva) {
          setDecision(nueva);
          alFallar?.(campos);
          if (nueva.accion === "refrescar") alRefrescar();
        }
        return { ok: false, campos };
      } finally {
        enCurso.current = false;
        setEnviando(false);
      }
    },
    [alRefrescar, manejar, operacion],
  );

  const reiniciar = React.useCallback(() => setDecision(null), []);

  return { enviando, decision, enviar, reiniciar };
}

/**
 * Aviso general del formulario. Si el mensaje ya se ve junto a un campo, aquí
 * sólo se señala: el mismo error no se repite dos veces.
 */
export function AvisoDecision({ decision }: { decision: DecisionError | null }) {
  if (!decision) return null;
  const repetido = Object.values(decision.campos).includes(decision.mensaje);
  return (
    <Alert
      color={decision.tono === "advertencia" ? "warning" : "danger"}
      title={decision.titulo}
      description={repetido ? "Revisa el campo marcado." : decision.mensaje}
      variant="flat"
      role="alert"
    />
  );
}

interface ModalFormularioProps {
  abierto: boolean;
  /** Se ignora mientras se guarda, para no cortar una escritura a medias. */
  alCerrar: () => void;
  titulo: string;
  subtitulo?: React.ReactNode;
  enviando: boolean;
  textoConfirmar: string;
  colorConfirmar?: "primary" | "danger" | "warning";
  confirmarDeshabilitado?: boolean;
  alConfirmar: () => void;
  tamano?: "md" | "lg" | "xl";
  children: React.ReactNode;
}

export function ModalFormulario({
  abierto,
  alCerrar,
  titulo,
  subtitulo,
  enviando,
  textoConfirmar,
  colorConfirmar = "primary",
  confirmarDeshabilitado = false,
  alConfirmar,
  tamano = "lg",
  children,
}: ModalFormularioProps) {
  const formulario = React.useRef<HTMLFormElement>(null);
  const enviandoAntes = React.useRef(enviando);

  // Mientras guarda, HeroUI deshabilita el botón y el foco cae al <body>: el
  // teclado quedaría fuera del formulario. Al terminar, si el modal sigue
  // abierto (hubo error), el foco vuelve al primer campo con error o al botón.
  React.useEffect(() => {
    const termino = enviandoAntes.current && !enviando;
    enviandoAntes.current = enviando;
    if (!termino || !abierto) return;
    const cuadro = requestAnimationFrame(() => {
      const form = formulario.current;
      if (!form) return;
      const campo = form.querySelector<HTMLElement>('input[aria-invalid="true"]');
      if (campo) {
        campo.focus();
        return;
      }
      // Error sin campo: el aviso está arriba; se lleva a la vista y el foco
      // se queda en el formulario sin saltar al pie.
      form.querySelector<HTMLElement>('[role="alert"]')?.scrollIntoView({ block: "nearest", behavior: "smooth" });
      if (!form.contains(document.activeElement)) {
        form.querySelector<HTMLElement>('button[type="submit"]')?.focus({ preventScroll: true });
      }
    });
    return () => cancelAnimationFrame(cuadro);
  }, [enviando, abierto]);

  return (
    <Modal
      isOpen={abierto}
      onOpenChange={(abrir) => {
        if (!abrir && !enviando) alCerrar();
      }}
      isDismissable={!enviando}
      isKeyboardDismissDisabled={enviando}
      hideCloseButton={enviando}
      size={tamano}
      placement="center"
      scrollBehavior="inside"
      backdrop="blur"
      classNames={{ base: "max-h-[90dvh] mx-4 sm:mx-6", body: "py-2" }}
    >
      <ModalContent>
        <form
          ref={formulario}
          className="flex min-h-0 flex-1 flex-col"
          noValidate
          onSubmit={(evento) => {
            evento.preventDefault();
            if (!confirmarDeshabilitado && !enviando) alConfirmar();
          }}
        >
          <ModalHeader className="flex flex-col gap-1">
            <span>{titulo}</span>
            {subtitulo && <span className="text-sm font-normal text-default-500">{subtitulo}</span>}
          </ModalHeader>
          <ModalBody className="flex flex-col gap-4">{children}</ModalBody>
          <ModalFooter>
            <Button variant="light" onPress={alCerrar} isDisabled={enviando}>
              Cancelar
            </Button>
            <Button
              type="submit"
              color={colorConfirmar}
              isLoading={enviando}
              isDisabled={confirmarDeshabilitado || enviando}
            >
              {textoConfirmar}
            </Button>
          </ModalFooter>
        </form>
      </ModalContent>
    </Modal>
  );
}
