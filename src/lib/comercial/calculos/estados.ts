// Estados actuales de crédito que admite el filtro `estados`.
// Copia de STATUS_MAP (utils/build_json_credits.py): el backend rechaza con 422
// cualquier código fuera de esta lista.
export const ESTADOS_CREDITO: readonly { codigo: number; nombre: string }[] = [
  { codigo: 0, nombre: "Procesando" },
  { codigo: 1, nombre: "Pendiente" },
  { codigo: 2, nombre: "Aprobado" },
  { codigo: 3, nombre: "Rechazado" },
  { codigo: 4, nombre: "Fallido" },
  { codigo: 5, nombre: "Formalizado" },
  { codigo: 6, nombre: "Desembolsando" },
  { codigo: 7, nombre: "Desembolsado" },
  { codigo: 8, nombre: "Pagado" },
  { codigo: 9, nombre: "Desistido" },
  { codigo: 10, nombre: "Mora" },
  { codigo: 11, nombre: "No reclamado" },
  { codigo: 12, nombre: "Simulación" },
  { codigo: 13, nombre: "Incompleto" },
  { codigo: 14, nombre: "En verificación" },
  { codigo: 15, nombre: "Castigado" },
  { codigo: 16, nombre: "Pago pendiente" },
  { codigo: 17, nombre: "Esperando garantías" },
  { codigo: 18, nombre: "Refinanciando" },
  { codigo: 19, nombre: "Refinanciado" },
  { codigo: 20, nombre: "Contrapropuesta" },
  { codigo: 21, nombre: "Castigo contable" },
  { codigo: 22, nombre: "Esperando tarjeta de crédito" },
];

/** Lo que el backend usa si se omite `estados` con criterio de creación. */
export const ESTADOS_POR_DEFECTO_CREACION = [2, 6, 7];

export function nombreEstado(codigo: number): string {
  return ESTADOS_CREDITO.find((estado) => estado.codigo === codigo)?.nombre ?? `Estado ${codigo}`;
}
