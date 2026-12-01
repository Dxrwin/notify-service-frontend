// Capturas PNG de las gráficas para la exportación por componentes.
//
//  - Sólo el contenido visual: las superficies SVG de Recharts, los rótulos de
//    cada panel, un título con la moneda y la leyenda. Nunca botones,
//    esqueletos ni tooltips (son HTML fuera del SVG).
//  - Los estilos calculados se copian al SVG clonado: fuera de la página el
//    SVG no hereda el CSS del tema.
//  - PNG estático; si pasa de 16 megapíxeles o de 5 MiB se reduce la escala.
//  - Nada se sube a otro sitio: el PNG sale sólo en la petición multipart.
//
// Funciona sólo en el navegador (canvas, Image, XMLSerializer).
import { MAXIMO_BYTES_IMAGEN, escalaCaptura } from "./manifiesto";

export interface ElementoLeyenda {
  color: string;
  texto: string;
}

export interface Encabezado {
  titulo: string;
  subtitulo?: string;
  leyenda?: readonly ElementoLeyenda[];
}

const PROPIEDADES = [
  "fill",
  "fill-opacity",
  "stroke",
  "stroke-width",
  "stroke-opacity",
  "stroke-dasharray",
  "opacity",
  "font-family",
  "font-size",
  "font-weight",
  "text-anchor",
  "dominant-baseline",
  "visibility",
] as const;

const MARGEN = 20;
const FUENTE = "Inter, system-ui, -apple-system, 'Segoe UI', sans-serif";

function esOscuro(): boolean {
  return document.documentElement.classList.contains("dark");
}

function colores() {
  const oscuro = esOscuro();
  return {
    fondo: oscuro ? "#0a0a0a" : "#ffffff",
    texto: oscuro ? "#f4f4f5" : "#18181b",
    secundario: oscuro ? "#a1a1aa" : "#52525b",
    pista: oscuro ? "#27272a" : "#f4f4f5",
  };
}

/** Clona el SVG con sus estilos calculados en línea. */
function svgAutonomo(svg: SVGSVGElement, ancho: number, alto: number): string {
  const copia = svg.cloneNode(true) as SVGSVGElement;
  const originales = [svg, ...Array.from(svg.querySelectorAll("*"))];
  const copias = [copia, ...Array.from(copia.querySelectorAll("*"))];
  originales.forEach((original, i) => {
    const destino = copias[i] as SVGElement | undefined;
    if (!destino || !(original instanceof Element)) return;
    const calculado = getComputedStyle(original);
    const estilos = PROPIEDADES.map((p) => {
      const valor = calculado.getPropertyValue(p);
      return valor ? `${p}:${valor}` : "";
    }).filter(Boolean);
    destino.setAttribute("style", estilos.join(";"));
  });
  copia.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  copia.setAttribute("width", String(ancho));
  copia.setAttribute("height", String(alto));
  return new XMLSerializer().serializeToString(copia);
}

function cargarImagen(svgTexto: string): Promise<HTMLImageElement> {
  return new Promise((resolver, rechazar) => {
    const imagen = new Image();
    imagen.onload = () => resolver(imagen);
    imagen.onerror = () => rechazar(new Error("No se pudo preparar la imagen de la gráfica."));
    imagen.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgTexto)}`;
  });
}

function aBlob(lienzo: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolver, rechazar) => {
    lienzo.toBlob((blob) => (blob ? resolver(blob) : rechazar(new Error("No se pudo generar la imagen."))), "image/png");
  });
}

function altoEncabezado(encabezado: Encabezado): number {
  return 26 + (encabezado.subtitulo ? 20 : 0) + 10;
}

function altoLeyenda(encabezado: Encabezado, ancho: number): number {
  if (!encabezado.leyenda?.length) return 0;
  const porFila = Math.max(1, Math.floor((ancho - 2 * MARGEN) / 220));
  return 12 + Math.ceil(encabezado.leyenda.length / porFila) * 22;
}

function dibujarEncabezado(ctx: CanvasRenderingContext2D, encabezado: Encabezado, c: ReturnType<typeof colores>) {
  ctx.fillStyle = c.texto;
  ctx.font = `600 18px ${FUENTE}`;
  ctx.textBaseline = "top";
  ctx.fillText(encabezado.titulo, MARGEN, MARGEN);
  if (encabezado.subtitulo) {
    ctx.fillStyle = c.secundario;
    ctx.font = `400 13px ${FUENTE}`;
    ctx.fillText(encabezado.subtitulo, MARGEN, MARGEN + 26);
  }
}

function dibujarLeyenda(ctx: CanvasRenderingContext2D, encabezado: Encabezado, y: number, ancho: number, c: ReturnType<typeof colores>) {
  if (!encabezado.leyenda?.length) return;
  const porFila = Math.max(1, Math.floor((ancho - 2 * MARGEN) / 220));
  ctx.font = `400 13px ${FUENTE}`;
  ctx.textBaseline = "middle";
  encabezado.leyenda.forEach((elemento, i) => {
    const x = MARGEN + (i % porFila) * 220;
    const fila = y + 12 + Math.floor(i / porFila) * 22 + 8;
    ctx.fillStyle = elemento.color;
    ctx.fillRect(x, fila - 5, 10, 10);
    ctx.fillStyle = c.texto;
    const texto = elemento.texto.length > 30 ? `${elemento.texto.slice(0, 29)}…` : elemento.texto;
    ctx.fillText(texto, x + 16, fila);
  });
}

/** Lienzo a la escala dada; si el PNG pasa de 5 MiB se repite más pequeño. */
async function renderizar(
  ancho: number,
  alto: number,
  dibujar: (ctx: CanvasRenderingContext2D) => Promise<void> | void,
): Promise<Blob> {
  let escala = escalaCaptura(ancho, alto);
  for (let intento = 0; intento < 4; intento += 1) {
    const lienzo = document.createElement("canvas");
    lienzo.width = Math.round(ancho * escala);
    lienzo.height = Math.round(alto * escala);
    const ctx = lienzo.getContext("2d");
    if (!ctx) throw new Error("El navegador no permite generar imágenes.");
    ctx.scale(escala, escala);
    await dibujar(ctx);
    const blob = await aBlob(lienzo);
    if (blob.size <= MAXIMO_BYTES_IMAGEN) return blob;
    escala *= 0.7;
  }
  throw new Error("La imagen de la gráfica es demasiado grande.");
}

/**
 * Captura las gráficas SVG de un contenedor, en su disposición actual (una
 * encima de otra o lado a lado). Los elementos con `data-captura-texto` se
 * dibujan como rótulos en su posición.
 */
export async function capturarGraficas(contenedor: HTMLElement, encabezado: Encabezado): Promise<Blob> {
  const base = contenedor.getBoundingClientRect();
  const superficies = Array.from(contenedor.querySelectorAll<SVGSVGElement>("svg.recharts-surface")).filter((svg) => {
    const r = svg.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  });
  if (superficies.length === 0) throw new Error("La gráfica todavía no está dibujada.");
  const rotulos = Array.from(contenedor.querySelectorAll<HTMLElement>("[data-captura-texto]"));

  const piezas = await Promise.all(
    superficies.map(async (svg) => {
      const r = svg.getBoundingClientRect();
      return {
        x: r.left - base.left,
        y: r.top - base.top,
        ancho: r.width,
        alto: r.height,
        imagen: await cargarImagen(svgAutonomo(svg, r.width, r.height)),
      };
    }),
  );
  const textos = rotulos.map((el) => {
    const r = el.getBoundingClientRect();
    return { x: r.left - base.left, y: r.top - base.top, texto: el.textContent?.trim() ?? "" };
  });

  const minY = Math.min(...piezas.map((p) => p.y), ...textos.map((t) => t.y));
  const anchoContenido = Math.max(...piezas.map((p) => p.x + p.ancho), 320);
  const altoContenido = Math.max(...piezas.map((p) => p.y + p.alto)) - minY;
  const ancho = Math.ceil(anchoContenido + 2 * MARGEN);
  const superior = MARGEN + altoEncabezado(encabezado);
  const leyenda = altoLeyenda(encabezado, ancho);
  const alto = Math.ceil(superior + altoContenido + leyenda + MARGEN);
  const c = colores();

  return renderizar(ancho, alto, (ctx) => {
    ctx.fillStyle = c.fondo;
    ctx.fillRect(0, 0, ancho, alto);
    dibujarEncabezado(ctx, encabezado, c);
    ctx.font = `500 12px ${FUENTE}`;
    ctx.fillStyle = c.secundario;
    ctx.textBaseline = "top";
    for (const t of textos) ctx.fillText(t.texto, MARGEN + t.x, superior + t.y - minY);
    for (const p of piezas) ctx.drawImage(p.imagen, MARGEN + p.x, superior + p.y - minY, p.ancho, p.alto);
    dibujarLeyenda(ctx, encabezado, superior + altoContenido, ancho, c);
  });
}

export interface FilaCaptura {
  nombre: string;
  /** Texto de la cantidad («12»). */
  cantidad: string;
  /** Largo de la barra relativo al mayor (0–1). */
  proporcion: number;
  detalle?: string;
}

/** Barras horizontales del reparto, dibujadas desde sus filas (el reparto es HTML). */
export async function dibujarRanking(encabezado: Encabezado, filas: readonly FilaCaptura[], color: string): Promise<Blob> {
  const ancho = 760;
  const altoFila = 44;
  const superior = MARGEN + altoEncabezado(encabezado);
  const alto = superior + Math.max(1, filas.length) * altoFila + MARGEN;
  const c = colores();
  return renderizar(ancho, alto, (ctx) => {
    ctx.fillStyle = c.fondo;
    ctx.fillRect(0, 0, ancho, alto);
    dibujarEncabezado(ctx, encabezado, c);
    const pista = ancho - 2 * MARGEN;
    filas.forEach((fila, i) => {
      const y = superior + i * altoFila;
      ctx.textBaseline = "top";
      ctx.font = `500 13px ${FUENTE}`;
      ctx.fillStyle = c.texto;
      const nombre = fila.nombre.length > 70 ? `${fila.nombre.slice(0, 69)}…` : fila.nombre;
      ctx.fillText(nombre, MARGEN, y);
      ctx.textAlign = "right";
      ctx.fillText(fila.cantidad, ancho - MARGEN, y);
      ctx.textAlign = "left";
      ctx.fillStyle = c.pista;
      ctx.fillRect(MARGEN, y + 19, pista, 8);
      ctx.fillStyle = color;
      ctx.fillRect(MARGEN, y + 19, Math.max(2, pista * Math.min(1, Math.max(0, fila.proporcion))), 8);
      if (fila.detalle) {
        ctx.font = `400 11px ${FUENTE}`;
        ctx.fillStyle = c.secundario;
        ctx.fillText(fila.detalle, MARGEN, y + 30);
      }
    });
  });
}
