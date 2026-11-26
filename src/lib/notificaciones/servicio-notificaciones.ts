// Adaptador local de notificaciones transitorias sobre sileo@0.1.4.
// API real del paquete instalado: sileo.success|info|warning|error({ title,
// description, duration, button }) y <Toaster /> (montado en app/providers.tsx).
// Los formularios dependen de esta interfaz, no de la librería.
import { sileo } from "sileo";

export interface ServicioNotificaciones {
  exito(titulo: string, descripcion?: string): void;
  informacion(titulo: string, descripcion?: string): void;
  advertencia(titulo: string, descripcion?: string): void;
  error(titulo: string, descripcion?: string): void;
}

const DURACION_BREVE_MS = 4000;
const DURACION_ESTANDAR_MS = 6000;
const DURACION_ERROR_MS = 12000;

export const notificaciones: ServicioNotificaciones = {
  exito(titulo, descripcion) {
    sileo.success({ title: titulo, description: descripcion, duration: DURACION_BREVE_MS });
  },
  informacion(titulo, descripcion) {
    sileo.info({ title: titulo, description: descripcion, duration: DURACION_ESTANDAR_MS });
  },
  advertencia(titulo, descripcion) {
    sileo.warning({ title: titulo, description: descripcion, duration: DURACION_ESTANDAR_MS });
  },
  error(titulo, descripcion) {
    sileo.error({ title: titulo, description: descripcion, duration: DURACION_ERROR_MS });
  },
};
