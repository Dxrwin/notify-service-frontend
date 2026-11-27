"use client";

// Límite de errores de un componente de Colocación. Si pintar sus datos falla
// (datos con una forma inesperada, un módulo de gráficas que no cargó…), el
// resto de la pantalla sigue en pie: este componente se marca, se avisa en el
// resumen de fallos y se reintenta solo, como máximo 3 veces (1, 2 y 4 s),
// pidiendo de nuevo sus datos. Después queda el botón «Reintentar».
// El mensaje al usuario es natural: nunca el error técnico.
import React from "react";
import { Button, Spinner } from "@heroui/react";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { MAXIMO_REINTENTOS_COMPONENTE, esperaReintento } from "@/src/lib/comercial/api/preparacion";
import { SUPERFICIE_TARJETA } from "../../compartidos/piezas";
import type { ComponenteColocacion } from "../../hooks/use-colocacion";

interface Props {
  id: ComponenteColocacion;
  titulo: string;
  /** Registra (mensaje) o retira (null) el fallo en el resumen. */
  alFallar: (id: ComponenteColocacion, mensaje: string | null) => void;
  /** Pide de nuevo los datos del componente, sin volver a montar este límite. */
  alReintentar: () => void;
  className?: string;
  children: React.ReactNode;
}

interface Estado {
  fallo: boolean;
  intentos: number;
}

export class LimiteRender extends React.Component<Props, Estado> {
  state: Estado = { fallo: false, intentos: 0 };
  private temporizador: ReturnType<typeof setTimeout> | null = null;

  static getDerivedStateFromError(): Partial<Estado> {
    return { fallo: true };
  }

  componentDidCatch() {
    this.props.alFallar(this.props.id, "No se pudo mostrar");
    if (this.state.intentos < MAXIMO_REINTENTOS_COMPONENTE) {
      this.temporizador = setTimeout(() => this.reintentar(true), esperaReintento(this.state.intentos));
    }
  }

  componentWillUnmount() {
    if (this.temporizador) clearTimeout(this.temporizador);
  }

  private reintentar = (automatico: boolean) => {
    if (this.temporizador) clearTimeout(this.temporizador);
    this.temporizador = null;
    this.props.alFallar(this.props.id, null);
    this.setState((previo) => ({ fallo: false, intentos: automatico ? previo.intentos + 1 : 0 }));
    this.props.alReintentar();
  };

  render() {
    if (!this.state.fallo) return this.props.children;
    const { titulo, className = "" } = this.props;
    const reintentando = this.state.intentos < MAXIMO_REINTENTOS_COMPONENTE;
    return (
      <section
        className={`${SUPERFICIE_TARJETA} flex min-w-0 flex-col items-center gap-3 px-6 py-10 text-center ring-2 ring-danger/45 ${className}`}
        role="alert"
        data-fallo="render"
        aria-label={titulo}
      >
        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-danger-50 text-danger dark:bg-danger-500/15">
          <AlertTriangle className="h-5 w-5" aria-hidden />
        </span>
        <p className="font-medium">No pudimos mostrar {titulo.charAt(0).toLowerCase() + titulo.slice(1)}</p>
        <p className="max-w-md text-sm text-default-500">
          Los datos llegaron incompletos o con un formato inesperado. El resto de la pantalla sigue disponible.
        </p>
        {reintentando ? (
          <div className="flex items-center gap-2 text-sm text-default-600" aria-live="polite">
            <Spinner size="sm" />
            Reintentando ({this.state.intentos + 1} de {MAXIMO_REINTENTOS_COMPONENTE})…
          </div>
        ) : (
          <Button
            size="sm"
            radius="full"
            variant="flat"
            color="danger"
            onPress={() => this.reintentar(false)}
            startContent={<RefreshCw className="h-4 w-4" aria-hidden />}
          >
            Reintentar
          </Button>
        )}
      </section>
    );
  }
}
