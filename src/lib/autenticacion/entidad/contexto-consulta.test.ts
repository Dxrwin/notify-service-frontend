// El contexto decide si se puede preguntar y sobre qué entidad. Si no se puede,
// no debe salir ninguna petición hacia el backend.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { crearAlmacenes, respuestaToken } from "../../../../pruebas/apoyo";
import type { CodigoEntidad, RolUsuario, SeleccionEntidad } from "../../../types/autenticacion";
import { CLAVES_SESION, guardarApiKey, guardarSesion } from "../sesion/almacenamiento-sesion";
import {
  CODIGO_ENTIDAD_NO_AUTORIZADA,
  CODIGO_ROL_DESCONOCIDO,
  CODIGO_SESION_VENCIDA,
  CODIGO_SIN_ENTIDAD,
  CODIGO_SIN_SESION,
  esErrorContextoConsulta,
  exigirContextoConsulta,
} from "./contexto-consulta";

const AHORA = 1_800_000_000_000;
const CON_TOKEN = async () => "acceso-1";

function conSesion(
  rol: RolUsuario,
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
        rol,
        entidad_activa: entidadActiva,
        entidades_disponibles: disponibles,
      },
    },
    { ahora: AHORA, almacenes },
  );
  return almacenes;
}

/** Comprueba que el fallo es de contexto y trae el código esperado. */
function esperarCodigo(codigo: string) {
  return (error: unknown) => esErrorContextoConsulta(error) && error.codigo === codigo;
}

describe("contexto válido", () => {
  for (const rol of ["superAdmin", "admin", "personal"] as const) {
    test(`rol ${rol} con entidad concreta consulta sobre esa entidad`, async () => {
      const almacenes = conSesion(rol, "horizonte", ["one2credit", "horizonte"]);
      const contexto = await exigirContextoConsulta({ almacenes, obtenerToken: CON_TOKEN });

      assert.deepEqual(contexto, { entidad: "horizonte", heredado: false, rol });
    });
  }

  test('sesión "todas" consulta sobre la entidad en uso, nunca sobre "todas"', async () => {
    const almacenes = conSesion("superAdmin", "todas", ["coopreser", "horizonte"]);
    const contexto = await exigirContextoConsulta({ almacenes, obtenerToken: CON_TOKEN });

    assert.equal(contexto.entidad, "coopreser");
    assert.notEqual(contexto.entidad, "todas");
  });

  test("API Key heredada: sin entidad, el backend fuerza One2Credit", async () => {
    const almacenes = crearAlmacenes();
    guardarApiKey("clave-heredada", almacenes);
    const contexto = await exigirContextoConsulta({ almacenes, obtenerToken: CON_TOKEN });

    assert.deepEqual(contexto, { entidad: null, heredado: true, rol: null });
  });

  test("el acceso heredado no exige token de sesión", async () => {
    const almacenes = crearAlmacenes();
    guardarApiKey("clave-heredada", almacenes);
    let pedido = false;

    await exigirContextoConsulta({
      almacenes,
      obtenerToken: async () => {
        pedido = true;
        return null;
      },
    });
    assert.equal(pedido, false);
  });
});

describe("contexto que impide consultar", () => {
  test("sin sesión no se pregunta nada", async () => {
    await assert.rejects(
      exigirContextoConsulta({ almacenes: crearAlmacenes(), obtenerToken: CON_TOKEN }),
      esperarCodigo(CODIGO_SIN_SESION),
    );
  });

  test("un rol que no existe en el contrato se rechaza", async () => {
    const almacenes = conSesion("admin", "horizonte", ["horizonte"]);
    const usuario = JSON.parse(almacenes.sesion.datos.get(CLAVES_SESION.usuario) as string);
    almacenes.sesion.setItem(
      CLAVES_SESION.usuario,
      JSON.stringify({ ...usuario, rol: "invitado" }),
    );

    await assert.rejects(
      exigirContextoConsulta({ almacenes, obtenerToken: CON_TOKEN }),
      esperarCodigo(CODIGO_ROL_DESCONOCIDO),
    );
  });

  test("sin entidad en uso se rechaza", async () => {
    const almacenes = conSesion("admin", "horizonte", ["horizonte"]);
    almacenes.sesion.removeItem(CLAVES_SESION.entidadOperacion);

    await assert.rejects(
      exigirContextoConsulta({ almacenes, obtenerToken: CON_TOKEN }),
      esperarCodigo(CODIGO_SIN_ENTIDAD),
    );
  });

  test("una entidad fuera de las autorizadas se rechaza antes del 403", async () => {
    const almacenes = conSesion("superAdmin", "todas", ["horizonte"]);
    almacenes.sesion.setItem(CLAVES_SESION.entidadOperacion, "coopreser");

    await assert.rejects(
      exigirContextoConsulta({ almacenes, obtenerToken: CON_TOKEN }),
      esperarCodigo(CODIGO_ENTIDAD_NO_AUTORIZADA),
    );
  });

  test("se puede operar sobre otra entidad asignada distinta de la del login", async () => {
    // El backend autoriza por X-Entidad y asignaciones vigentes, no por el JWT.
    const almacenes = conSesion("personal", "horizonte", ["one2credit", "horizonte"]);
    almacenes.sesion.setItem(CLAVES_SESION.entidadOperacion, "one2credit");

    const contexto = await exigirContextoConsulta({ almacenes, obtenerToken: CON_TOKEN });
    assert.equal(contexto.entidad, "one2credit");
  });

  test("sin token vigente no se envía una petición sin Authorization", async () => {
    const almacenes = conSesion("admin", "horizonte", ["horizonte"]);

    await assert.rejects(
      exigirContextoConsulta({ almacenes, obtenerToken: async () => null }),
      esperarCodigo(CODIGO_SESION_VENCIDA),
    );
  });

  test("ningún mensaje expone tokens, correos ni identificadores", async () => {
    const almacenes = conSesion("admin", "horizonte", ["horizonte"]);
    almacenes.sesion.removeItem(CLAVES_SESION.entidadOperacion);

    await exigirContextoConsulta({ almacenes, obtenerToken: CON_TOKEN }).then(
      () => assert.fail("debía rechazar"),
      (error: unknown) => {
        assert.ok(esErrorContextoConsulta(error));
        assert.ok(!error.message.includes("acceso-1"));
        assert.ok(!error.message.includes("usuario@dominio.com"));
        assert.ok(!error.message.includes(respuestaToken().usuario.id));
      },
    );
  });
});
