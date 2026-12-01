// Espera a que una gráfica pueda capturarse: datos cargados y animaciones
// terminadas (Recharts anima ~0,5 s tras cada cambio). Así la imagen nunca
// muestra un esqueleto ni barras a medio crecer.

/** Las animaciones más largas del módulo duran 550 ms; se deja margen. */
const ASENTAR_MS = 700;
const LIMITE_MS = 15_000;

function cuadro(): Promise<void> {
  return new Promise((resolver) => requestAnimationFrame(() => requestAnimationFrame(() => resolver())));
}

export async function esperarGrafica(lista: () => boolean, ultimoCambio: () => number): Promise<void> {
  const inicio = Date.now();
  while (!lista() || Date.now() - ultimoCambio() < ASENTAR_MS) {
    if (Date.now() - inicio > LIMITE_MS) throw new Error("La gráfica no terminó de cargar. Inténtalo de nuevo en unos segundos.");
    await new Promise((resolver) => setTimeout(resolver, 100));
  }
  await cuadro();
}
