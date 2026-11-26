// El cliente compartido es el único punto donde se adjunta la entidad, así que
// aquí se comprueba qué cabeceras salen realmente hacia el backend.
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, test } from "node:test";
import { BASE_PRUEBA, crearAlmacenes, respuestaToken, simularFetch } from "../../pruebas/apoyo";
import {
  CLAVES_SESION,
  guardarApiKey,
  guardarSesion,
} from "../lib/autenticacion/almacenamiento-sesion";
import { cancelarPeticionesEmpresariales } from "../lib/autenticacion/entidad-activa";
import type { CodigoEntidad, SeleccionEntidad } from "../types/autenticacion";
import { httpRequest } from "./http.client";

const AHORA = Date.now();

let basePrevia: string | undefined;
let almacenes = crearAlmacenes();

/** Expone los almacenes falsos como si fueran los del navegador. */
function montarNavegador() {
  almacenes = crearAlmacenes();
  Object.assign(globalThis, {
    window: { sessionStorage: almacenes.sesion, localStorage: almacenes.local },
    localStorage: almacenes.local,
  });
}

function abrirSesion(
  entidadActiva: SeleccionEntidad,
  disponibles: CodigoEntidad[],
): void {
  const token = respuestaToken();
  guardarSesion(
    {
      ...token,
      usuario: {
        ...token.usuario,
        entidad_activa: entidadActiva,
        entidades_disponibles: disponibles,
      },
    },
    { ahora: AHORA, almacenes },
  );
}

beforeEach(() => {
  basePrevia = process.env.NEXT_PUBLIC_API_BASE_URL_DEMO;
  process.env.NEXT_PUBLIC_API_BASE_URL_DEMO = BASE_PRUEBA;
  montarNavegador();
});

afterEach(() => {
  process.env.NEXT_PUBLIC_API_BASE_URL_DEMO = basePrevia;
  Reflect.deleteProperty(globalThis, "window");
  Reflect.deleteProperty(globalThis, "localStorage");
});

async function consultar() {
  const simulador = simularFetch([{ estado: 200, cuerpo: { data: { credits: [] } } }]);
  try {
    await httpRequest({ method: "GET", path: "/v1/kuenta/receivables", query: { q: "" } });
    return simulador.llamadas[0];
  } finally {
    simulador.restaurar();
  }
}

describe("cabeceras que envía el cliente compartido", () => {
  test("sesión con entidad concreta: adjunta el token y esa entidad", async () => {
    abrirSesion("horizonte", ["horizonte"]);
    const llamada = await consultar();

    assert.equal(llamada.cabeceras["X-Entidad"], "horizonte");
    assert.equal(llamada.cabeceras["Authorization"], "Bearer acceso-1");
    assert.equal(llamada.url, `${BASE_PRUEBA}/v1/kuenta/receivables?q=`);
  });

  test('sesión "todas": adjunta la entidad elegida, nunca el valor "todas"', async () => {
    abrirSesion("todas", ["one2credit", "horizonte"]);
    almacenes.sesion.setItem(CLAVES_SESION.entidadOperacion, "horizonte");
    const llamada = await consultar();

    assert.equal(llamada.cabeceras["X-Entidad"], "horizonte");
  });

  test("API Key heredada: no adjunta la entidad, el backend fuerza One2Credit", async () => {
    guardarApiKey("clave-heredada", almacenes);
    const llamada = await consultar();

    assert.equal(llamada.cabeceras["X-Entidad"], undefined);
    assert.equal(llamada.cabeceras["x-api-key"], "clave-heredada");
  });

  test("sin sesión no se adjunta ni token ni entidad", async () => {
    const llamada = await consultar();

    assert.equal(llamada.cabeceras["X-Entidad"], undefined);
    assert.equal(llamada.cabeceras["Authorization"], undefined);
  });

  test("una llamada puede forzar su propia entidad", async () => {
    abrirSesion("todas", ["one2credit", "horizonte"]);
    const simulador = simularFetch([{ estado: 200, cuerpo: {} }]);
    try {
      await httpRequest({ method: "GET", path: "/v1/product-lines", entidad: "coopreser" });
      assert.equal(simulador.llamadas[0].cabeceras["X-Entidad"], "coopreser");
    } finally {
      simulador.restaurar();
    }
  });

  test("una llamada puede suprimir la entidad para pedir la respuesta agregada", async () => {
    abrirSesion("todas", ["one2credit", "horizonte"]);
    const simulador = simularFetch([{ estado: 200, cuerpo: {} }]);
    try {
      await httpRequest({ method: "GET", path: "/v1/product-lines", entidad: null });
      assert.equal(simulador.llamadas[0].cabeceras["X-Entidad"], undefined);
    } finally {
      simulador.restaurar();
    }
  });
});

describe("cancelación de las consultas al cambiar de entidad", () => {
  /** `fetch` que no resuelve nunca: solo rechaza si abortan su señal. */
  function fetchQueCuelga(senales: AbortSignal[]) {
    return (async (_entrada: RequestInfo | URL, opciones: RequestInit = {}) =>
      new Promise<Response>((_resolver, rechazar) => {
        if (opciones.signal) {
          senales.push(opciones.signal);
          opciones.signal.addEventListener("abort", () => rechazar(new Error("AbortError")));
        }
      })) as typeof fetch;
  }

  test("una consulta empresarial en vuelo se aborta", async () => {
    abrirSesion("horizonte", ["horizonte"]);
    const original = globalThis.fetch;
    const senales: AbortSignal[] = [];
    globalThis.fetch = fetchQueCuelga(senales);

    try {
      const peticion = httpRequest({ method: "GET", path: "/v1/kuenta/receivables" });
      await new Promise((listo) => setImmediate(listo));
      cancelarPeticionesEmpresariales();

      await assert.rejects(peticion);
      assert.equal(senales.length, 1);
      assert.equal(senales[0].aborted, true);
    } finally {
      globalThis.fetch = original;
    }
  });

  test("una llamada sin entidad no queda registrada y no se aborta", async () => {
    guardarApiKey("clave-heredada", almacenes);
    const original = globalThis.fetch;
    const senales: AbortSignal[] = [];
    globalThis.fetch = fetchQueCuelga(senales);

    try {
      void httpRequest({ method: "GET", path: "/v1/kuenta/receivables" }).catch(() => {});
      await new Promise((listo) => setImmediate(listo));
      cancelarPeticionesEmpresariales();

      assert.equal(senales.length, 0);
    } finally {
      globalThis.fetch = original;
    }
  });
});
