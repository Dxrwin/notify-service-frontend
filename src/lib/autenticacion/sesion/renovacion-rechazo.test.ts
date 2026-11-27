// Tras un 401 de una petición protegida: una sola renovación compartida y
// nunca una renovación de más si otra petición ya la hizo.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { crearAlmacenes, respuestaToken } from "../../../../pruebas/apoyo";
import { CLAVES_SESION, guardarSesion, leerSesion } from "./almacenamiento-sesion";
import { renovarTrasRechazo } from "./renovador-sesion";

const AHORA = 1_800_000_000_000;

function conSesion() {
  const almacenes = crearAlmacenes();
  guardarSesion(respuestaToken(), { ahora: AHORA, almacenes });
  return almacenes;
}

describe("renovación tras un 401", () => {
  test("varias peticiones rechazadas a la vez producen una sola renovación", async () => {
    const almacenes = conSesion();
    let renovaciones = 0;
    const renovar = async () => {
      renovaciones += 1;
      await new Promise((resolver) => setTimeout(resolver, 10));
      return respuestaToken({ token_acceso: "acceso-2", token_renovacion: "renovacion-2" });
    };
    const dependencias = { almacenes, ahora: () => AHORA, renovar };

    const tokens = await Promise.all([
      renovarTrasRechazo("acceso-1", dependencias),
      renovarTrasRechazo("acceso-1", dependencias),
      renovarTrasRechazo("acceso-1", dependencias),
    ]);

    assert.equal(renovaciones, 1);
    assert.deepEqual(tokens, ["acceso-2", "acceso-2", "acceso-2"]);
  });

  test("si otra petición ya renovó, se reintenta con su token sin renovar", async () => {
    const almacenes = conSesion();
    let renovaciones = 0;

    const token = await renovarTrasRechazo("token-viejo", {
      almacenes,
      ahora: () => AHORA,
      renovar: async () => {
        renovaciones += 1;
        return respuestaToken();
      },
    });

    assert.equal(token, "acceso-1");
    assert.equal(renovaciones, 0);
  });

  test("renueva aunque el token rechazado pareciera vigente", async () => {
    const almacenes = conSesion();

    const token = await renovarTrasRechazo("acceso-1", {
      almacenes,
      ahora: () => AHORA,
      renovar: async () => respuestaToken({ token_acceso: "acceso-2", token_renovacion: "renovacion-2" }),
    });

    assert.equal(token, "acceso-2");
    assert.equal(leerSesion(almacenes).tokenRenovacion, "renovacion-2");
  });

  test("si el backend rechaza la renovación, se limpia la sesión", async () => {
    const almacenes = conSesion();
    const { ErrorAcceso } = await import("../../api/normalizar-error");

    const token = await renovarTrasRechazo("acceso-1", {
      almacenes,
      ahora: () => AHORA,
      renovar: async () => {
        throw new ErrorAcceso({ estado: 401, codigo: "ACCESO_NO_AUTORIZADO", mensaje: "x" });
      },
    });

    assert.equal(token, null);
    assert.equal(almacenes.sesion.datos.get(CLAVES_SESION.tokenAcceso), undefined);
  });

  test("si la renovación falla por red, la sesión se conserva", async () => {
    const almacenes = conSesion();
    const { errorDeRed } = await import("../../api/normalizar-error");

    const token = await renovarTrasRechazo("acceso-1", {
      almacenes,
      ahora: () => AHORA,
      renovar: async () => {
        throw errorDeRed();
      },
    });

    assert.equal(token, null);
    assert.equal(leerSesion(almacenes).tokenAcceso, "acceso-1");
  });
});
