// Adaptador local de notificaciones transitorias sobre el toast de HeroUI
// (`addToast`, con <ToastProvider /> montado en app/providers.tsx). Es el único
// sistema de avisos de la aplicación: `services/alert.service.ts` usa el mismo.
// Los formularios dependen de esta interfaz, no de la librería.
import { addToast } from "@heroui/react";

export interface ServicioNotificaciones {
  exito(titulo: string, descripcion?: string): void;
  informacion(titulo: string, descripcion?: string): void;
  advertencia(titulo: string, descripcion?: string): void;
  error(titulo: string, descripcion?: string): void;
}

const DURACION_BREVE_MS = 4000;
const DURACION_ESTANDAR_MS = 6000;
const DURACION_ERROR_MS = 12000;

type Color = "success" | "primary" | "warning" | "danger";

function mostrar(color: Color, titulo: string, descripcion: string | undefined, timeout: number): void {
  addToast({
    title: titulo,
    description: descripcion,
    color,
    variant: "flat",
    timeout,
    shouldShowTimeoutProgress: true,
  });
}

export const notificaciones: ServicioNotificaciones = {
  exito(titulo, descripcion) {
    mostrar("success", titulo, descripcion, DURACION_BREVE_MS);
  },
  informacion(titulo, descripcion) {
    mostrar("primary", titulo, descripcion, DURACION_ESTANDAR_MS);
  },
  advertencia(titulo, descripcion) {
    mostrar("warning", titulo, descripcion, DURACION_ESTANDAR_MS);
  },
  error(titulo, descripcion) {
    mostrar("danger", titulo, descripcion, DURACION_ERROR_MS);
  },
};
