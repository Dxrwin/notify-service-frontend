// El cambio de entidad es una operación del backend: aquí se comprueba que el
// frontend no toca nada hasta recibir un 200, que reemplaza la sesión completa
// cuando llega, y que un fallo conserva la entidad anterior.
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, test } from "node:test";
import {
  BASE_PRUEBA,
  crearAlmacenes,
  errorUniforme,
  ID_SEGUIMIENTO,
  respuestaToken,
  simularFetch,
} from "../../../pruebas/apoyo";
import { cambiarEntidad } from "../api/autenticacion-api";
import { ErrorAcceso, esErrorAcceso } from "../api/normalizar-error";
import type { CodigoEntidad, RespuestaToken, SeleccionEntidad } from "../../types/autenticacion";
import {
  CLAVE_API_KEY,
  CLAVES_SESION,
  guardarApiKey,
  guardarSesion,
} from "./almacenamiento-sesion";
import {
  CODIGO_CAMBIO_NO_DISPONIBLE,
  cambiarEntidadDeSesion,
} from "./cambio-entidad";
import { decidirErrorCambioEntidad } from "./decisiones-error";
import {
  CLAVES_CACHE_CONSULTAS,
  leerEntidadActiva,
  obtenerGeneracion,
  registrarPeticionEmpresarial,
} from "./entidad-activa";

const AHORA = 1_800_000_000_000;

function conSesion(
  entidadActiva: SeleccionEntidad,
  disponibles: CodigoEntidad[],
) {
  const almacenes = crearAlmacenes();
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
  for (const clave of CLAVES_CACHE_CONSULTAS) {
    almacenes.sesion.setItem(clave, '["dato de la entidad anterior"]');
  }
  return almacenes;
}

/** Respuesta de un cambio confirmado: tokens rotados y contexto nuevo. */
function sesionRotada(entidad: SeleccionEntidad, disponibles: CodigoEntidad[]): RespuestaToken {
  const token = respuestaToken();
  return {
    ...token,
    token_acceso: "acceso-rotado",
    token_renovacion: "renovacion-rotada",
    // El cambio conserva el vencimiento absoluto, así que el refresh dura menos.
    token_renovacion_expira_en: 5280,
    usuario: {
      ...token.usuario,
      entidad_activa: entidad,
      entidades_disponibles: disponibles,
    },
  };
}

describe("cambio de entidad confirmado", () => {
  test("reemplaza tokens y contexto, limpia la caché y avanza la generación", async () => {
    const almacenes = conSesion("one2credit", ["one2credit", "horizonte"]);
    const generacionPrevia = obtenerGeneracion();
    const pedidas: SeleccionEntidad[] = [];

    const confirmada = await cambiarEntidadDeSesion("horizonte", {
      almacenes,
      ahora: () => AHORA,
      obtenerToken: async () => "acceso-1",
      cambiar: async (token, codigo) => {
        assert.equal(token, "acceso-1");
        pedidas.push(codigo);
        return sesionRotada("horizonte", ["one2credit", "horizonte"]);
      },
    });

    assert.equal(confirmada, "horizonte");
    assert.deepEqual(pedidas, ["horizonte"]);
    assert.equal(almacenes.sesion.datos.get(CLAVES_SESION.tokenAcceso), "acceso-rotado");
    assert.equal(almacenes.local.datos.get(CLAVES_SESION.tokenRenovacion), "renovacion-rotada");
    assert.equal(leerEntidadActiva(almacenes), "horizonte");
    assert.equal(almacenes.sesion.datos.get(CLAVES_SESION.entidadOperacion), "horizonte");
    assert.equal(
      almacenes.local.datos.get(CLAVES_SESION.expiraRenovacionEn),
      String(AHORA + 5280 * 1000),
    );
    for (const clave of CLAVES_CACHE_CONSULTAS) {
      assert.equal(almacenes.sesion.datos.has(clave), false, clave);
    }
    assert.equal(obtenerGeneracion(), generacionPrevia + 1);
  });

  test("cancela las consultas de la entidad anterior que seguían en vuelo", async () => {
    const almacenes = conSesion("one2credit", ["one2credit", "horizonte"]);
    const enVuelo = new AbortController();
    registrarPeticionEmpresarial(enVuelo);

    await cambiarEntidadDeSesion("horizonte", {
      almacenes,
      obtenerToken: async () => "acceso-1",
      cambiar: async () => sesionRotada("horizonte", ["one2credit", "horizonte"]),
    });

    assert.equal(enVuelo.signal.aborted, true);
  });

  test("elegir la entidad en uso no gasta una rotación de tokens", async () => {
    const almacenes = conSesion("horizonte", ["one2credit", "horizonte"]);
    let llamadas = 0;

    const confirmada = await cambiarEntidadDeSesion("horizonte", {
      almacenes,
      obtenerToken: async () => "acceso-1",
      cambiar: async () => {
        llamadas += 1;
        return sesionRotada("horizonte", ["horizonte"]);
      },
    });

    assert.equal(confirmada, "horizonte");
    assert.equal(llamadas, 0);
    assert.equal(almacenes.sesion.datos.get(CLAVES_SESION.tokenAcceso), "acceso-1");
  });
});

describe("cambio de entidad rechazado", () => {
  test("un 403 conserva la sesión, la entidad y la caché", async () => {
    const almacenes = conSesion("one2credit", ["one2credit"]);
    const generacionPrevia = obtenerGeneracion();

    await assert.rejects(
      cambiarEntidadDeSesion("horizonte", {
        almacenes,
        obtenerToken: async () => "acceso-1",
        cambiar: async () => {
          throw new ErrorAcceso({
            estado: 403,
            codigo: "ENTIDAD_NO_AUTORIZADA",
            mensaje: "No tienes acceso a esa entidad.",
          });
        },
      }),
      (error: unknown) => esErrorAcceso(error) && error.codigo === "ENTIDAD_NO_AUTORIZADA",
    );

    assert.equal(almacenes.sesion.datos.get(CLAVES_SESION.tokenAcceso), "acceso-1");
    assert.equal(leerEntidadActiva(almacenes), "one2credit");
    assert.equal(obtenerGeneracion(), generacionPrevia);
    for (const clave of CLAVES_CACHE_CONSULTAS) {
      assert.equal(almacenes.sesion.datos.has(clave), true, clave);
    }
  });

  test("un 401 cierra la sesión y deja la marca de sesión vencida", async () => {
    const almacenes = conSesion("one2credit", ["one2credit", "horizonte"]);

    await assert.rejects(
      cambiarEntidadDeSesion("horizonte", {
        almacenes,
        obtenerToken: async () => "acceso-1",
        cambiar: async () => {
          throw new ErrorAcceso({
            estado: 401,
            codigo: "ACCESO_NO_AUTORIZADO",
            mensaje: "Sesión inválida.",
          });
        },
      }),
    );

    assert.equal(almacenes.sesion.datos.has(CLAVES_SESION.tokenAcceso), false);
    assert.equal(almacenes.local.datos.has(CLAVES_SESION.tokenRenovacion), false);
    assert.equal(almacenes.sesion.datos.get(CLAVES_SESION.sesionVencida), "1");
  });

  test("sin token utilizable no se llama al backend", async () => {
    const almacenes = conSesion("one2credit", ["one2credit", "horizonte"]);
    let llamadas = 0;

    await assert.rejects(
      cambiarEntidadDeSesion("horizonte", {
        almacenes,
        obtenerToken: async () => null,
        cambiar: async () => {
          llamadas += 1;
          return sesionRotada("horizonte", ["horizonte"]);
        },
      }),
      (error: unknown) => esErrorAcceso(error) && error.estado === 401,
    );
    assert.equal(llamadas, 0);
  });

  test("el acceso heredado por API Key no puede cambiar de entidad", async () => {
    const almacenes = crearAlmacenes();
    guardarApiKey("clave-heredada", almacenes);
    let llamadas = 0;

    await assert.rejects(
      cambiarEntidadDeSesion("horizonte", {
        almacenes,
        obtenerToken: async () => "acceso-1",
        cambiar: async () => {
          llamadas += 1;
          return sesionRotada("horizonte", ["horizonte"]);
        },
      }),
      (error: unknown) => esErrorAcceso(error) && error.codigo === CODIGO_CAMBIO_NO_DISPONIBLE,
    );
    assert.equal(llamadas, 0);
    assert.equal(almacenes.local.datos.get(CLAVE_API_KEY), "clave-heredada");
  });

  test("si el navegador no puede guardar, la sesión se cierra por completo", async () => {
    const almacenes = conSesion("one2credit", ["one2credit", "horizonte"]);
    almacenes.sesion.fallarEn.add(CLAVES_SESION.usuario);

    await assert.rejects(
      cambiarEntidadDeSesion("horizonte", {
        almacenes,
        obtenerToken: async () => "acceso-1",
        cambiar: async () => sesionRotada("horizonte", ["one2credit", "horizonte"]),
      }),
      (error: unknown) => esErrorAcceso(error) && error.estado === 0,
    );

    assert.equal(almacenes.sesion.datos.has(CLAVES_SESION.tokenAcceso), false);
    assert.equal(almacenes.sesion.datos.get(CLAVES_SESION.sesionVencida), "1");
  });
});

describe("presentación del error de cambio de entidad", () => {
  const CASOS: Array<[string, number]> = [
    ["ENTIDAD_NO_AUTORIZADA", 403],
    ["ENTIDAD_NO_ASIGNADA", 403],
    ["USUARIO_INACTIVO", 403],
    ["INTEGRACION_ENTIDAD_NO_CONFIGURADA", 503],
    ["ENTRADA_INVALIDA", 422],
    ["ERROR_PERSISTENCIA", 500],
    ["ERROR_INTERNO", 500],
    ["ACCESO_NO_AUTORIZADO", 401],
  ];

  test("ningún mensaje expone el identificador de seguimiento", () => {
    for (const [codigo, estado] of CASOS) {
      const decision = decidirErrorCambioEntidad(
        new ErrorAcceso({ estado, codigo, mensaje: "Mensaje del backend.", idSeguimiento: ID_SEGUIMIENTO }),
      );
      const texto = `${decision.titulo} ${decision.descripcion}`;
      assert.ok(!texto.includes(ID_SEGUIMIENTO), codigo);
      assert.ok(decision.titulo !== "" && decision.descripcion !== "", codigo);
      assert.ok(!Object.hasOwn(decision, "idSeguimiento"), codigo);
    }
  });

  test("solo 401 y la cuenta inactiva mandan al login", () => {
    for (const [codigo, estado] of CASOS) {
      const decision = decidirErrorCambioEntidad(
        new ErrorAcceso({ estado, codigo, mensaje: "Mensaje del backend." }),
      );
      const deberiaCerrar = codigo === "ACCESO_NO_AUTORIZADO" || codigo === "USUARIO_INACTIVO";
      assert.equal(decision.cerrarSesion, deberiaCerrar, codigo);
    }
  });

  test("un 503 de integración marca la entidad para deshabilitarla", () => {
    const decision = decidirErrorCambioEntidad(
      new ErrorAcceso({
        estado: 503,
        codigo: "INTEGRACION_ENTIDAD_NO_CONFIGURADA",
        mensaje: "No configurada.",
      }),
    );
    assert.equal(decision.deshabilitarEntidad, true);
    assert.equal(decision.cerrarSesion, false);
  });
});

describe("POST /v1/autenticacion/cambiar-entidad", () => {
  let basePrevia: string | undefined;

  beforeEach(() => {
    basePrevia = process.env.NEXT_PUBLIC_API_BASE_URL_DEMO;
    process.env.NEXT_PUBLIC_API_BASE_URL_DEMO = BASE_PRUEBA;
  });

  afterEach(() => {
    process.env.NEXT_PUBLIC_API_BASE_URL_DEMO = basePrevia;
  });

  test("manda la entidad en el cuerpo, con el JWT y sin cabecera X-Entidad", async () => {
    const simulador = simularFetch([
      { estado: 200, cuerpo: sesionRotada("horizonte", ["one2credit", "horizonte"]) },
    ]);
    try {
      const sesion = await cambiarEntidad("jwt-actual", { codigo_entidad: "horizonte" });
      const llamada = simulador.llamadas[0];

      assert.equal(llamada.url, `${BASE_PRUEBA}/v1/autenticacion/cambiar-entidad`);
      assert.equal(llamada.metodo, "POST");
      assert.deepEqual(llamada.cuerpo, { codigo_entidad: "horizonte" });
      assert.equal(llamada.cabeceras["Authorization"], "Bearer jwt-actual");
      assert.equal(llamada.cabeceras["X-Entidad"], undefined);
      assert.equal(sesion.usuario.entidad_activa, "horizonte");
    } finally {
      simulador.restaurar();
    }
  });

  test("un 503 se normaliza con su código y no entrega sesión", async () => {
    const simulador = simularFetch([
      {
        estado: 503,
        cuerpo: errorUniforme(
          "INTEGRACION_ENTIDAD_NO_CONFIGURADA",
          "La integración no está configurada.",
          { entidad: "coopreser" },
        ),
      },
    ]);
    try {
      await assert.rejects(
        cambiarEntidad("jwt-actual", { codigo_entidad: "coopreser" }),
        (error: unknown) =>
          esErrorAcceso(error) &&
          error.estado === 503 &&
          error.codigo === "INTEGRACION_ENTIDAD_NO_CONFIGURADA",
      );
    } finally {
      simulador.restaurar();
    }
  });
});
