import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { crearAlmacenes, respuestaToken } from "../../../../pruebas/apoyo";
import { ErrorAcceso } from "../../api/normalizar-error";
import {
  CLAVES_CACHE_CONSULTAS,
  CLAVES_SESION,
  CLAVE_API_KEY,
  ErrorAlmacenamiento,
  consumirSesionVencida,
  guardarApiKey,
  guardarSesion,
  leerSesion,
  limpiarSesion,
} from "./almacenamiento-sesion";
import { obtenerTokenAccesoVigente } from "./renovador-sesion";

const AHORA = 1_800_000_000_000;

describe("almacenamiento de la sesión", () => {
  test("access token y usuario en sessionStorage; refresh token en localStorage", () => {
    const almacenes = crearAlmacenes();
    guardarSesion(respuestaToken(), { ahora: AHORA, almacenes });

    assert.equal(almacenes.sesion.datos.get(CLAVES_SESION.tokenAcceso), "acceso-1");
    assert.equal(almacenes.local.datos.get(CLAVES_SESION.tokenRenovacion), "renovacion-1");
    assert.equal(almacenes.local.datos.has(CLAVES_SESION.tokenAcceso), false);
    assert.equal(almacenes.sesion.datos.has(CLAVES_SESION.tokenRenovacion), false);
    assert.equal(JSON.parse(almacenes.sesion.datos.get(CLAVES_SESION.usuario) ?? "{}").rol, "admin");
  });

  test("los vencimientos se calculan con los segundos devueltos, no con constantes", () => {
    const almacenes = crearAlmacenes();
    guardarSesion(
      respuestaToken({ token_acceso_expira_en: 1200, token_renovacion_expira_en: 3000 }),
      { ahora: AHORA, almacenes },
    );
    const sesion = leerSesion(almacenes);
    assert.equal(sesion.expiraAccesoEn, AHORA + 1_200_000);
    assert.equal(sesion.expiraRenovacionEn, AHORA + 3_000_000);
  });

  test("solo se guardan las claves previstas (sin contraseña ni OTP)", () => {
    const almacenes = crearAlmacenes();
    guardarSesion(respuestaToken(), { ahora: AHORA, almacenes });
    assert.deepEqual([...almacenes.sesion.datos.keys()].sort(), [
      CLAVES_SESION.entidadActiva,
      CLAVES_SESION.entidadOperacion,
      CLAVES_SESION.expiraAccesoEn,
      CLAVES_SESION.tokenAcceso,
      CLAVES_SESION.usuario,
    ]);
    assert.deepEqual([...almacenes.local.datos.keys()].sort(), [
      CLAVES_SESION.expiraRenovacionEn,
      CLAVES_SESION.tokenRenovacion,
    ]);
  });

  test("si una escritura falla no quedan tokens incompletos", () => {
    const almacenes = crearAlmacenes();
    almacenes.local.fallarEn.add(CLAVES_SESION.tokenRenovacion);
    assert.throws(() => guardarSesion(respuestaToken(), { ahora: AHORA, almacenes }), ErrorAlmacenamiento);
    assert.equal(almacenes.sesion.datos.size, 0);
    assert.equal(almacenes.local.datos.size, 0);
  });

  test("la sesión por cuenta y la API Key heredada no conviven", () => {
    const almacenes = crearAlmacenes();
    guardarApiKey("clave-heredada", almacenes);
    assert.equal(almacenes.local.datos.get(CLAVE_API_KEY), "clave-heredada");

    guardarSesion(respuestaToken(), { ahora: AHORA, almacenes });
    assert.equal(almacenes.local.datos.has(CLAVE_API_KEY), false);

    guardarApiKey("clave-heredada", almacenes);
    assert.equal(leerSesion(almacenes).tokenAcceso, null);
    assert.equal(leerSesion(almacenes).tokenRenovacion, null);
  });

  test("limpiar elimina toda la sesión", () => {
    const almacenes = crearAlmacenes();
    guardarSesion(respuestaToken(), { ahora: AHORA, almacenes });
    limpiarSesion(almacenes);
    assert.deepEqual(leerSesion(almacenes), {
      tokenAcceso: null,
      expiraAccesoEn: null,
      usuario: null,
      tokenRenovacion: null,
      expiraRenovacionEn: null,
    });
  });
});

describe("datos empresariales consultados", () => {
  /** Deja la caché que escribían versiones anteriores del dashboard. */
  function conCache(almacenes: ReturnType<typeof crearAlmacenes>) {
    for (const clave of CLAVES_CACHE_CONSULTAS) {
      almacenes.sesion.setItem(clave, '[{"holderName":"Dato personal"}]');
    }
  }

  function quedaCache(almacenes: ReturnType<typeof crearAlmacenes>) {
    return CLAVES_CACHE_CONSULTAS.some((clave) => almacenes.sesion.datos.has(clave));
  }

  test("cerrar la sesión no deja créditos de nadie en el navegador", () => {
    const almacenes = crearAlmacenes();
    guardarSesion(respuestaToken(), { ahora: AHORA, almacenes });
    conCache(almacenes);

    limpiarSesion(almacenes);
    assert.equal(quedaCache(almacenes), false);
  });

  test("entrar con otro usuario descarta lo que consultó el anterior", () => {
    const almacenes = crearAlmacenes();
    guardarSesion(respuestaToken(), { ahora: AHORA, almacenes });
    conCache(almacenes);

    const otro = respuestaToken();
    guardarSesion(
      {
        ...otro,
        usuario: { ...otro.usuario, id: "11111111-1111-4111-8111-111111111111" },
      },
      { ahora: AHORA, almacenes },
    );
    assert.equal(quedaCache(almacenes), false);
  });

  test("una renovación del mismo usuario no descarta nada", () => {
    const almacenes = crearAlmacenes();
    guardarSesion(respuestaToken(), { ahora: AHORA, almacenes });
    conCache(almacenes);

    guardarSesion(
      { ...respuestaToken(), token_acceso: "acceso-2" },
      { ahora: AHORA + 60_000, almacenes },
    );
    assert.equal(quedaCache(almacenes), true);
  });

  test("pasar al acceso heredado por API Key también los descarta", () => {
    const almacenes = crearAlmacenes();
    guardarSesion(respuestaToken(), { ahora: AHORA, almacenes });
    conCache(almacenes);

    guardarApiKey("clave-heredada", almacenes);
    assert.equal(quedaCache(almacenes), false);
  });
});

describe("renovación de la sesión", () => {
  function sesionGuardada(acceso = 3600, renovacion = 7200) {
    const almacenes = crearAlmacenes();
    guardarSesion(
      respuestaToken({ token_acceso_expira_en: acceso, token_renovacion_expira_en: renovacion }),
      { ahora: AHORA, almacenes },
    );
    return almacenes;
  }

  test("con el token vigente no se renueva", async () => {
    const almacenes = sesionGuardada();
    let renovaciones = 0;
    const token = await obtenerTokenAccesoVigente({
      almacenes,
      ahora: () => AHORA + 1000,
      renovar: async () => {
        renovaciones += 1;
        return respuestaToken();
      },
    });
    assert.equal(token, "acceso-1");
    assert.equal(renovaciones, 0);
  });

  test("a 60 s del vencimiento renueva una sola vez y sustituye ambos tokens", async () => {
    const almacenes = sesionGuardada();
    const instante = AHORA + 3_570_000; // faltan 30 s para vencer
    let renovaciones = 0;
    const dependencias = {
      almacenes,
      ahora: () => instante,
      renovar: async (tokenRenovacion: string) => {
        renovaciones += 1;
        assert.equal(tokenRenovacion, "renovacion-1");
        await new Promise((resolver) => setTimeout(resolver, 10));
        // El servidor devuelve el tiempo restante de la vigencia absoluta original.
        return respuestaToken({
          token_acceso: "acceso-2",
          token_renovacion: "renovacion-2",
          token_acceso_expira_en: 3600,
          token_renovacion_expira_en: 3630,
        });
      },
    };

    const [uno, dos, tres] = await Promise.all([
      obtenerTokenAccesoVigente(dependencias),
      obtenerTokenAccesoVigente(dependencias),
      obtenerTokenAccesoVigente(dependencias),
    ]);

    assert.equal(renovaciones, 1, "renovación single-flight");
    assert.deepEqual([uno, dos, tres], ["acceso-2", "acceso-2", "acceso-2"]);
    const sesion = leerSesion(almacenes);
    assert.equal(sesion.tokenAcceso, "acceso-2");
    assert.equal(sesion.tokenRenovacion, "renovacion-2");
    assert.equal(sesion.expiraRenovacionEn, instante + 3_630_000, "no amplía la vigencia absoluta");
  });

  test("sin access token en la pestaña pero con refresh vigente, restaura la sesión", async () => {
    const almacenes = sesionGuardada();
    almacenes.sesion.datos.clear();
    const token = await obtenerTokenAccesoVigente({
      almacenes,
      ahora: () => AHORA + 60_000,
      renovar: async () => respuestaToken({ token_acceso: "acceso-2", token_renovacion: "renovacion-2" }),
    });
    assert.equal(token, "acceso-2");
  });

  for (const estado of [401, 403, 503]) {
    test(`renovación ${estado}: limpia la sesión y deja el aviso de sesión vencida`, async () => {
      const almacenes = sesionGuardada();
      const token = await obtenerTokenAccesoVigente({
        almacenes,
        ahora: () => AHORA + 3_590_000,
        renovar: async () => {
          throw new ErrorAcceso({ estado, codigo: "ACCESO_NO_AUTORIZADO", mensaje: "m" });
        },
      });
      assert.equal(token, null);
      assert.equal(leerSesion(almacenes).tokenRenovacion, null);
      assert.equal(leerSesion(almacenes).tokenAcceso, null);
      assert.equal(consumirSesionVencida(almacenes), true);
      assert.equal(consumirSesionVencida(almacenes), false, "el aviso se muestra una sola vez");
    });
  }

  test("un fallo transitorio (500 o red) no destruye la sesión", async () => {
    const almacenes = sesionGuardada();
    const token = await obtenerTokenAccesoVigente({
      almacenes,
      ahora: () => AHORA + 3_590_000,
      renovar: async () => {
        throw new ErrorAcceso({ estado: 500, codigo: "ERROR_INTERNO", mensaje: "m" });
      },
    });
    assert.equal(token, "acceso-1");
    assert.equal(leerSesion(almacenes).tokenRenovacion, "renovacion-1");
  });

  test("refresh vencido: limpia y no llama al servidor", async () => {
    const almacenes = sesionGuardada();
    let renovaciones = 0;
    const token = await obtenerTokenAccesoVigente({
      almacenes,
      ahora: () => AHORA + 7_300_000,
      renovar: async () => {
        renovaciones += 1;
        return respuestaToken();
      },
    });
    assert.equal(token, null);
    assert.equal(renovaciones, 0);
    assert.equal(leerSesion(almacenes).tokenRenovacion, null);
  });

  test("sin sesión por cuenta devuelve null sin efectos", async () => {
    const almacenes = crearAlmacenes();
    assert.equal(await obtenerTokenAccesoVigente({ almacenes, ahora: () => AHORA }), null);
    assert.equal(consumirSesionVencida(almacenes), false);
  });
});
