import { useSyncExternalStore } from "react";

const sinSuscripcion = () => () => {};

/**
 * `false` en el servidor y durante la hidratación; `true` después, ya en el cliente.
 *
 * Para montar sólo en el cliente las partes con IDs de react-aria (pestañas,
 * etiquetas de campos). Con `next dev` la página llega por streaming y, si la
 * hidratación empieza antes de que termine, React a veces calcula otros
 * `useId` que el servidor (comprobado: 1 de cada 3–5 recargas en Comercial y
 * en el acceso). Montadas en el cliente, no hay HTML del servidor con el que
 * comparar. En producción (páginas estáticas) no ocurría.
 */
export function useMontadoEnCliente(): boolean {
  return useSyncExternalStore(sinSuscripcion, () => true, () => false);
}
