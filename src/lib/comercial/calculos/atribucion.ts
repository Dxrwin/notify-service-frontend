// Nombres de asesor y universidad que el servidor no devolvió en la tabla.
//
// La tabla se pide sin enriquecer y el servidor completa los nombres con los
// formularios que tiene en memoria; si esa memoria venció, devuelve sólo los
// códigos («Asesor 2888 · No encontrado en el catálogo», «Universidad 17»)
// aunque el código sí exista. Eso es un dato perdido, no un código
// desconocido: se detecta y se completa con los catálogos que entregó el mismo
// backend (/asesores y /universidades). Nada se inventa: si el catálogo no
// tiene el código, o lo tiene repetido, la fila conserva su etiqueta.
import type { CreditoComercial, OpcionCatalogo } from "../../../types/comercial";
import { claveOpcion } from "../api/consulta";

export interface ResultadoAtribucion {
  creditos: CreditoComercial[];
  /** Filas cuyo nombre se perdió y se completó con el catálogo. */
  completadas: number;
  /** Filas que siguen sin nombre por falta de catálogo (no por código desconocido). */
  sinCatalogo: number;
}

const PERDIDA = new Set(["no_encontrado", "catalogo_no_disponible"]);

function indicePorCodigo(opciones: readonly OpcionCatalogo[]): Map<string, OpcionCatalogo | null> {
  // null marca un código repetido entre configuraciones: ambiguo, no se usa.
  const mapa = new Map<string, OpcionCatalogo | null>();
  for (const opcion of opciones) mapa.set(opcion.codigo, mapa.has(opcion.codigo) ? null : opcion);
  return mapa;
}

export function completarAtribucion(
  creditos: readonly CreditoComercial[],
  asesores: readonly OpcionCatalogo[] | null,
  universidades: readonly OpcionCatalogo[] | null,
): ResultadoAtribucion {
  const porPareja = new Map((asesores ?? []).map((opcion) => [claveOpcion(opcion), opcion]));
  const asesorPorCodigo = indicePorCodigo(asesores ?? []);
  const universidadPorCodigo = indicePorCodigo(universidades ?? []);
  let completadas = 0;
  let sinCatalogo = 0;

  const resultado = creditos.map((credito) => {
    let asesor = credito.asesor;
    let universidad = credito.universidad;
    let completada = false;
    let faltaCatalogo = false;

    if (PERDIDA.has(asesor.resolucion) && asesor.codigo) {
      const opcion = asesor.configuracion_id
        ? porPareja.get(claveOpcion({ codigo: asesor.codigo, configuracion_id: asesor.configuracion_id }))
        : asesorPorCodigo.get(asesor.codigo);
      if (opcion) {
        asesor = { ...asesor, nombre: opcion.nombre, configuracion_id: opcion.configuracion_id, resolucion: "resuelto" };
        completada = true;
      } else if (asesor.resolucion === "catalogo_no_disponible" || asesores === null) {
        faltaCatalogo = true;
      }
    }

    if (universidad && !universidad.nombre && universidad.codigo) {
      const opcion = universidadPorCodigo.get(universidad.codigo);
      if (opcion) {
        universidad = { ...universidad, nombre: opcion.nombre };
        completada = true;
      } else if (universidades === null) {
        faltaCatalogo = true;
      }
    }

    if (completada) completadas += 1;
    if (faltaCatalogo) sinCatalogo += 1;
    return completada ? { ...credito, asesor, universidad } : credito;
  });

  return { creditos: resultado, completadas, sinCatalogo };
}

// ── Orden «más antiguos primero» ────────────────────────────────────────────
//
// El servidor entrega el desglose sólo del más reciente al más antiguo. La
// página k en orden ascendente son las posiciones [total − k·s, total − (k−1)·s)
// del orden descendente, que caen en una o dos páginas del servidor.

export interface PlanPaginaAntigua {
  /** Páginas del servidor (orden descendente) que hay que pedir. */
  paginas: number[];
  /** Corte dentro de la concatenación de esas páginas. */
  desde: number;
  hasta: number;
}

export function planPaginaAntigua(pagina: number, tamano: number, total: number): PlanPaginaAntigua {
  if (total <= 0) return { paginas: [1], desde: 0, hasta: 0 };
  const fin = Math.max(0, total - (pagina - 1) * tamano);
  const inicio = Math.max(0, total - pagina * tamano);
  if (fin <= inicio) return { paginas: [1], desde: 0, hasta: 0 };
  const primera = Math.floor(inicio / tamano) + 1;
  const ultima = Math.floor((fin - 1) / tamano) + 1;
  const paginas = Array.from({ length: ultima - primera + 1 }, (_, i) => primera + i);
  const base = (primera - 1) * tamano;
  return { paginas, desde: inicio - base, hasta: fin - base };
}
