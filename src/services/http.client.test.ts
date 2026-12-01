// El cliente compartido es el único punto donde se adjunta la entidad, así que
// aquí se comprueba qué cabeceras salen realmente hacia el backend.
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, test } from "node:test";
import { BASE_PRUEBA, crearAlmacenes, respuestaToken, simularFetch, usarBaseDePrueba } from "../../pruebas/apoyo";
import {
  CLAVES_SESION,
  guardarApiKey,
  guardarSesion,
} from "../lib/autenticacion/sesion/almacenamiento-sesion";
import { cancelarPeticionesEmpresariales } from "../lib/autenticacion/entidad/entidad-activa";
import type { CodigoEntidad, SeleccionEntidad } from "../types/autenticacion";
import { httpRequest } from "./http.client";

const AHORA = Date.now();

let restaurarBase: (() => void) | null = null;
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

// Con `window` simulado la renovación abriría un BroadcastChannel real, que
// mantiene vivo el proceso de Node: aquí no hay otras pestañas que avisar.
const canalOriginal = globalThis.BroadcastChannel;

beforeEach(() => {
  restaurarBase = usarBaseDePrueba();
  // Sin esto, el canal abierto deja el proceso de Node colgado al terminar.
  Object.defineProperty(globalThis, "BroadcastChannel", { value: undefined, configurable: true, writable: true });
  montarNavegador();
});

afterEach(() => {
  restaurarBase?.();
  restaurarBase = null;
  Object.defineProperty(globalThis, "BroadcastChannel", { value: canalOriginal, configurable: true, writable: true });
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

describe("401 de una sesión por cuenta", () => {
  test("renueva una sola vez y reintenta únicamente la petición rechazada", async () => {
    abrirSesion("horizonte", ["horizonte"]);
    const simulador = simularFetch([
      { estado: 401, cuerpo: { codigo: "ACCESO_NO_AUTORIZADO", mensaje: "Sesión no válida." } },
      { estado: 200, cuerpo: respuestaToken({ token_acceso: "acceso-2", token_renovacion: "renovacion-2" }) },
      { estado: 200, cuerpo: { ok: true, total: 1, universidad: "U" } },
    ]);
    try {
      const respuesta = await httpRequest<{ ok: boolean }>({
        method: "POST",
        path: "/v1/notify/consolidated-excel",
        body: { parentId: "p", credits: [] },
      });
      assert.equal(respuesta.ok, true);
      const rutas = simulador.llamadas.map((llamada) => `${llamada.metodo} ${new URL(llamada.url).pathname}`);
      assert.deepEqual(rutas, [
        "POST /v1/notify/consolidated-excel",
        "POST /v1/autenticacion/renovar-sesion",
        "POST /v1/notify/consolidated-excel",
      ]);
      assert.deepEqual(simulador.llamadas[1].cuerpo, { token_renovacion: "renovacion-1" });
      assert.equal(simulador.llamadas[2].cabeceras["Authorization"], "Bearer acceso-2");
      assert.equal(simulador.llamadas[2].cabeceras["X-Entidad"], "horizonte");
      assert.equal(simulador.llamadas[2].cuerpoTexto, simulador.llamadas[0].cuerpoTexto);
      // Se guardan ambos tokens nuevos.
      assert.equal(almacenes.sesion.datos.get(CLAVES_SESION.tokenAcceso), "acceso-2");
      assert.equal(almacenes.local.datos.get(CLAVES_SESION.tokenRenovacion), "renovacion-2");
    } finally {
      simulador.restaurar();
    }
  });

  test("si el reintento vuelve a recibir 401 no hay un segundo ciclo", async () => {
    abrirSesion("horizonte", ["horizonte"]);
    const simulador = simularFetch([
      { estado: 401, cuerpo: { codigo: "ACCESO_NO_AUTORIZADO", mensaje: "No." } },
      { estado: 200, cuerpo: respuestaToken({ token_acceso: "acceso-2", token_renovacion: "renovacion-2" }) },
      { estado: 401, cuerpo: { codigo: "ACCESO_NO_AUTORIZADO", mensaje: "No." } },
    ]);
    try {
      await assert.rejects(httpRequest({ method: "GET", path: "/v1/kuenta/receivables" }), (error: { status?: number }) => error.status === 401);
      assert.equal(simulador.llamadas.length, 3);
    } finally {
      simulador.restaurar();
    }
  });

  test("si la renovación se rechaza, se limpia la sesión y no se reintenta", async () => {
    abrirSesion("horizonte", ["horizonte"]);
    const simulador = simularFetch([
      { estado: 401, cuerpo: { codigo: "ACCESO_NO_AUTORIZADO", mensaje: "No." } },
      { estado: 401, cuerpo: { codigo: "TOKEN_RENOVACION_INVALIDO", mensaje: "No." } },
    ]);
    try {
      await assert.rejects(httpRequest({ method: "GET", path: "/v1/kuenta/receivables" }));
      assert.equal(simulador.llamadas.length, 2);
      assert.equal(almacenes.sesion.datos.has(CLAVES_SESION.tokenAcceso), false);
    } finally {
      simulador.restaurar();
    }
  });

  test("con API Key no se intenta renovar", async () => {
    guardarApiKey("clave-heredada", almacenes);
    const simulador = simularFetch([{ estado: 401, cuerpo: { detail: "API Key inválida." } }]);
    try {
      await assert.rejects(httpRequest({ method: "GET", path: "/v1/kuenta/receivables/custom" }));
      assert.equal(simulador.llamadas.length, 1);
    } finally {
      simulador.restaurar();
    }
  });

  test("un fallo de red en un envío no se reintenta (evita duplicar correos)", async () => {
    abrirSesion("horizonte", ["horizonte"]);
    const simulador = simularFetch([{ estado: 0, red: true }]);
    try {
      await assert.rejects(httpRequest({ method: "POST", path: "/v1/notify/individual-batch", body: [] }));
      assert.equal(simulador.llamadas.length, 1);
    } finally {
      simulador.restaurar();
    }
  });
});
