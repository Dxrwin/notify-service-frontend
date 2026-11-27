"use client";

// Preferencias visuales del usuario en sesión, como almacén externo de React.
//  - Sin sesión por cuenta (API Key heredada o sin sesión) no hay preferencias:
//    devuelve null y se ve la aplicación de siempre.
//  - Guardar escribe localStorage (por usuario) y la copia de la sesión, y
//    avisa a la pestaña. Otras pestañas del mismo usuario se enteran por el
//    evento `storage` y actualizan su copia.
import { useCallback, useMemo, useSyncExternalStore } from "react";
import { almacenesNavegador, leerApiKey, leerSesion } from "../../autenticacion/sesion/almacenamiento-sesion";
import {
  clavePreferenciasLocal,
  guardarPreferencias,
  leerPreferencias,
  normalizarPreferencias,
  type PreferenciasVisuales,
} from "./preferencias";

const EVENTO = "one2notify:preferencias";
/** Instantánea del servidor y de la hidratación: todavía no se sabe nada. */
const SIN_HIDRATAR = "__sin_hidratar__";

function usuarioEnSesion(): string | null {
  if (leerApiKey()) return null;
  return leerSesion().usuario?.id ?? null;
}

/** Instantánea estable (texto) para useSyncExternalStore. */
function instantanea(): string {
  const almacenes = almacenesNavegador();
  const usuario = usuarioEnSesion();
  if (!almacenes || !usuario) return "";
  return JSON.stringify(leerPreferencias(almacenes, usuario));
}

function suscribir(avisar: () => void): () => void {
  const alAlmacen = (evento: StorageEvent) => {
    const usuario = usuarioEnSesion();
    const almacenes = almacenesNavegador();
    if (!usuario || !almacenes || evento.key !== clavePreferenciasLocal(usuario) || !evento.newValue) return;
    // Otra pestaña del mismo usuario cambió sus preferencias: se adoptan aquí.
    try {
      guardarPreferencias(almacenes, usuario, normalizarPreferencias(JSON.parse(evento.newValue)));
    } catch {
      return;
    }
    avisar();
  };
  window.addEventListener(EVENTO, avisar);
  window.addEventListener("storage", alAlmacen);
  return () => {
    window.removeEventListener(EVENTO, avisar);
    window.removeEventListener("storage", alAlmacen);
  };
}

/** Lee las preferencias del usuario en sesión (null si no hay cuenta). */
export function preferenciasEnSesion(): PreferenciasVisuales | null {
  const texto = instantanea();
  return texto ? normalizarPreferencias(JSON.parse(texto)) : null;
}

/** Aplica un cambio y lo guarda. No hace nada sin sesión por cuenta. */
export function actualizarPreferencias(cambio: (actuales: PreferenciasVisuales) => PreferenciasVisuales): void {
  const almacenes = almacenesNavegador();
  const usuario = usuarioEnSesion();
  if (!almacenes || !usuario) return;
  guardarPreferencias(almacenes, usuario, cambio(leerPreferencias(almacenes, usuario)));
  window.dispatchEvent(new Event(EVENTO));
}

export function usePreferenciasVisuales() {
  // En el servidor y al hidratar no se conoce la sesión: «sin hidratar».
  const texto = useSyncExternalStore(suscribir, instantanea, () => SIN_HIDRATAR);
  const hidratado = texto !== SIN_HIDRATAR;
  const preferencias = useMemo(
    () => (hidratado && texto ? normalizarPreferencias(JSON.parse(texto)) : null),
    [hidratado, texto],
  );
  const actualizar = useCallback(
    (cambio: (actuales: PreferenciasVisuales) => PreferenciasVisuales) => actualizarPreferencias(cambio),
    [],
  );
  return { preferencias, hidratado, actualizar };
}
