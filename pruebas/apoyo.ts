// Utilidades compartidas por las pruebas del flujo de acceso.
import type { Almacen, Almacenes } from "../src/lib/autenticacion/sesion/almacenamiento-sesion";
import type { RespuestaToken } from "../src/types/autenticacion";

export const BASE_PRUEBA = "http://backend.prueba";
export const ID_SEGUIMIENTO = "643b76af-7b50-477f-bd68-06d73bf7d71e";

/** Las dos variables que puede leer `getBaseURL`, según cuál esté activa. */
const VARIABLES_BASE = ["NEXT_PUBLIC_API_BASE_URL_DEMO", "NEXT_PUBLIC_API_BASE_URL_PROD"] as const;

/**
 * Apunta `getBaseURL` al backend de prueba sin depender de cuál de las dos
 * variables esté descomentada en `http.client.ts`. Devuelve cómo restaurarlo.
 */
export function usarBaseDePrueba(): () => void {
  const previas = VARIABLES_BASE.map((nombre) => [nombre, process.env[nombre]] as const);
  for (const nombre of VARIABLES_BASE) process.env[nombre] = BASE_PRUEBA;
  return () => {
    for (const [nombre, valor] of previas) {
      if (valor === undefined) delete process.env[nombre];
      else process.env[nombre] = valor;
    }
  };
}

export interface AlmacenFalso extends Almacen {
  datos: Map<string, string>;
  /** Claves cuya escritura debe fallar (simula cuota agotada o modo privado). */
  fallarEn: Set<string>;
}

export function crearAlmacen(): AlmacenFalso {
  const datos = new Map<string, string>();
  const fallarEn = new Set<string>();
  return {
    datos,
    fallarEn,
    getItem: (clave) => datos.get(clave) ?? null,
    setItem: (clave, valor) => {
      if (fallarEn.has(clave)) throw new Error("QuotaExceededError");
      datos.set(clave, String(valor));
    },
    removeItem: (clave) => {
      datos.delete(clave);
    },
  };
}

export function crearAlmacenes(): Almacenes & { sesion: AlmacenFalso; local: AlmacenFalso } {
  return { sesion: crearAlmacen(), local: crearAlmacen() };
}

export function respuestaToken(cambios: Partial<RespuestaToken> = {}): RespuestaToken {
  return {
    token_acceso: "acceso-1",
    token_renovacion: "renovacion-1",
    tipo_token: "bearer",
    token_acceso_expira_en: 3600,
    token_renovacion_expira_en: 7200,
    usuario: {
      id: "00000000-0000-4000-8000-000000000000",
      correo: "usuario@dominio.com",
      nombre: "Nombre visible",
      rol: "admin",
      entidad_activa: "horizonte",
      entidades_disponibles: ["horizonte"],
      cambio_contrasena_obligatorio: 0,
    },
    ...cambios,
  };
}

export function errorUniforme(codigo: string, mensaje: string, detalles: unknown = null) {
  return { codigo, mensaje, id_seguimiento: ID_SEGUIMIENTO, detalles };
}

export interface LlamadaFetch {
  url: string;
  metodo: string;
  cabeceras: Record<string, string>;
  /** Cuerpo tal como viajó (texto JSON), para comprobar tipos exactos. */
  cuerpoTexto: string | null;
  cuerpo: unknown;
}

interface RespuestaSimulada {
  estado: number;
  cuerpo?: unknown;
  cabeceras?: Record<string, string>;
  /** Simula un fallo de red (fetch rechaza). */
  red?: boolean;
}

/**
 * Sustituye `fetch` por una cola de respuestas. Devuelve las llamadas
 * registradas y una función para restaurar el original.
 */
export function simularFetch(respuestas: RespuestaSimulada[]) {
  const original = globalThis.fetch;
  const llamadas: LlamadaFetch[] = [];
  let indice = 0;

  globalThis.fetch = (async (entrada: RequestInfo | URL, opciones: RequestInit = {}) => {
    const cuerpoTexto = typeof opciones.body === "string" ? opciones.body : null;
    llamadas.push({
      url: String(entrada),
      metodo: opciones.method ?? "GET",
      cabeceras: { ...(opciones.headers as Record<string, string>) },
      cuerpoTexto,
      cuerpo: cuerpoTexto ? JSON.parse(cuerpoTexto) : null,
    });
    const respuesta = respuestas[Math.min(indice, respuestas.length - 1)];
    indice += 1;
    if (respuesta.red) throw new TypeError("Failed to fetch");
    return new Response(respuesta.cuerpo === undefined ? null : JSON.stringify(respuesta.cuerpo), {
      status: respuesta.estado,
      headers: { "content-type": "application/json", ...(respuesta.cabeceras ?? {}) },
    });
  }) as typeof fetch;

  return {
    llamadas,
    restaurar: () => {
      globalThis.fetch = original;
    },
  };
}
