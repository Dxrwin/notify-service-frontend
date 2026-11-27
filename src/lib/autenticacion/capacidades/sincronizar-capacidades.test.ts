// GET /v1/cuenta/mi-cuenta actualiza las capacidades guardadas, sin tocar nada más.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { crearAlmacenes, respuestaToken } from "../../../../pruebas/apoyo";
import type { CuentaPropia } from "../../../types/autenticacion";
import { CLAVES_SESION, guardarApiKey, guardarSesion, leerSesion } from "../sesion/almacenamiento-sesion";
import { suscribirCapacidades } from "./capacidades";
import { sincronizarCapacidades } from "./sincronizar-capacidades";

const ID = "00000000-0000-4000-8000-000000000000";

function cuenta(cambios: Partial<CuentaPropia> = {}): CuentaPropia {
  return {
    id: ID,
    correo: "usuario@dominio.com",
    nombre: "Nombre visible",
    rol: "personal",
    activo: 1,
    ultimo_acceso: null,
    cambio_contrasena_obligatorio: 0,
    permisos_rol: [],
    permisos_efectivos: ["kuenta:consultar", "notificaciones:enviar"],
    ...cambios,
  };
}

describe("sincronización de capacidades", () => {
  test("guarda permisos_efectivos y permisos_rol de la cuenta y avisa", async () => {
    const almacenes = crearAlmacenes();
    guardarSesion(respuestaToken(), { almacenes });
    const acceso = almacenes.sesion.datos.get(CLAVES_SESION.tokenAcceso);
    let avisos = 0;
    const soltar = suscribirCapacidades(() => {
      avisos += 1;
    });
    try {
      const cambio = await sincronizarCapacidades(undefined, {
        almacenes,
        obtenerToken: async () => "acceso-1",
        consultar: async (token) => {
          assert.equal(token, "acceso-1");
          return cuenta();
        },
      });
      assert.equal(cambio, true);
      assert.equal(avisos, 1);
      const usuario = leerSesion(almacenes).usuario;
      assert.deepEqual(usuario?.permisos_efectivos, ["kuenta:consultar", "notificaciones:enviar"]);
      assert.equal(usuario?.entidad_activa, "horizonte");
      assert.equal(almacenes.sesion.datos.get(CLAVES_SESION.tokenAcceso), acceso);
    } finally {
      soltar();
    }
  });

  test("otra cuenta, un error o la API Key no tocan nada", async () => {
    const almacenes = crearAlmacenes();
    guardarSesion(respuestaToken(), { almacenes });
    assert.equal(
      await sincronizarCapacidades(undefined, { almacenes, obtenerToken: async () => "t", consultar: async () => cuenta({ id: "otra" }) }),
      false,
    );
    assert.equal(
      await sincronizarCapacidades(undefined, {
        almacenes,
        obtenerToken: async () => "t",
        consultar: async () => {
          throw new TypeError("Failed to fetch");
        },
      }),
      false,
    );
    assert.equal(leerSesion(almacenes).usuario?.permisos_efectivos, undefined);

    const conClave = crearAlmacenes();
    guardarApiKey("clave", conClave);
    let consultada = false;
    await sincronizarCapacidades(undefined, {
      almacenes: conClave,
      obtenerToken: async () => "t",
      consultar: async () => {
        consultada = true;
        return cuenta();
      },
    });
    assert.equal(consultada, false);
  });
});
