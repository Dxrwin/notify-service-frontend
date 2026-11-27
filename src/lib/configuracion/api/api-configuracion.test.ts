// Lo que sale hacia el backend en Configuración: sólo JWT, sin entidad, sin
// identificadores de seguimiento, y un único reintento tras un 401.
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, test } from "node:test";
import { BASE_PRUEBA, simularFetch } from "../../../../pruebas/apoyo";
import { esErrorAcceso } from "../../api/normalizar-error";
import {
  actualizarPermisosPersonal,
  actualizarUsuario,
  campoDeFormulario,
  consultarUsuario,
  crearUsuario,
  listarRoles,
  listarUsuarios,
  normalizarErrorConfiguracion,
  reemplazarEntidadesUsuario,
  restablecerContrasenaUsuario,
  revocarSesionUsuario,
  type DependenciasConfiguracion,
} from "./api-configuracion";

const ID = "00000000-0000-4000-8000-000000000001";

const USUARIO = {
  id: ID,
  correo: "persona@ejemplo.com",
  nombre: "Usuario de prueba",
  codigo_rol: "personal",
  entidades: ["horizonte"],
  activo: 1,
  ultimo_acceso: null,
  cambio_contrasena_obligatorio: 1,
  fecha_creacion: "2026-11-19T15:00:00",
  fecha_actualizacion: "2026-11-19T15:00:00",
};

const LISTA = { elementos: [USUARIO], pagina: 1, tamano: 20, total: 1 };

function dependencias(cambios: Partial<DependenciasConfiguracion> = {}): DependenciasConfiguracion {
  return {
    obtenerToken: async () => "jwt-1",
    renovar: async () => "jwt-2",
    hayApiKey: () => false,
    sesionSigueGuardada: () => true,
    ...cambios,
  };
}

let basePrevia: string | undefined;
let restaurar: (() => void) | null = null;

beforeEach(() => {
  basePrevia = process.env.NEXT_PUBLIC_API_BASE_URL_DEMO;
  process.env.NEXT_PUBLIC_API_BASE_URL_DEMO = BASE_PRUEBA;
});

afterEach(() => {
  process.env.NEXT_PUBLIC_API_BASE_URL_DEMO = basePrevia;
  restaurar?.();
  restaurar = null;
});

function simular(respuestas: Parameters<typeof simularFetch>[0]) {
  const simulador = simularFetch(respuestas);
  restaurar = simulador.restaurar;
  return simulador.llamadas;
}

describe("cabeceras", () => {
  test("lleva el JWT y nada más: ni API Key, ni X-Entidad, ni X-Request-ID", async () => {
    const llamadas = simular([{ estado: 200, cuerpo: LISTA }]);
    await listarUsuarios({ pagina: 1, tamano: 20 }, undefined, dependencias());

    const cabeceras = llamadas[0].cabeceras;
    assert.equal(cabeceras.Authorization, "Bearer jwt-1");
    assert.equal(cabeceras.Accept, "application/json");
    for (const prohibida of ["X-Entidad", "X-Request-ID", "x-api-key", "API_KEY"]) {
      assert.equal(cabeceras[prohibida], undefined, prohibida);
    }
  });

  test("un GET no declara Content-Type ni manda cuerpo", async () => {
    const llamadas = simular([{ estado: 200, cuerpo: LISTA }]);
    await listarUsuarios({ pagina: 1, tamano: 20 }, undefined, dependencias());

    assert.equal(llamadas[0].cabeceras["Content-Type"], undefined);
    assert.equal(llamadas[0].cuerpoTexto, null);
  });

  test("revocar sesión es un POST sin cuerpo", async () => {
    const llamadas = simular([{ estado: 200, cuerpo: { mensaje: "La sesión del usuario fue revocada." } }]);
    const mensaje = await revocarSesionUsuario(ID, dependencias());

    assert.equal(llamadas[0].metodo, "POST");
    assert.equal(llamadas[0].url, `${BASE_PRUEBA}/v1/configuracion/usuarios/${ID}/revocar-sesion`);
    assert.equal(llamadas[0].cuerpoTexto, null);
    assert.equal(mensaje, "La sesión del usuario fue revocada.");
  });

  test("con API Key heredada no sale ninguna petición", async () => {
    const llamadas = simular([{ estado: 200, cuerpo: LISTA }]);

    await assert.rejects(
      listarUsuarios({ pagina: 1, tamano: 20 }, undefined, dependencias({ hayApiKey: () => true })),
      (error: unknown) => esErrorAcceso(error) && error.estado === 403,
    );
    assert.equal(llamadas.length, 0);
  });

  test("sin token no sale una petición anónima", async () => {
    const llamadas = simular([{ estado: 200, cuerpo: LISTA }]);

    await assert.rejects(
      listarRoles(undefined, dependencias({ obtenerToken: async () => null })),
      (error: unknown) => esErrorAcceso(error) && error.estado === 401,
    );
    assert.equal(llamadas.length, 0);
  });
});

describe("cuerpos exactos", () => {
  test("PATCH de desactivación manda el entero 0, no false", async () => {
    const llamadas = simular([{ estado: 200, cuerpo: { ...USUARIO, activo: 0 } }]);
    await actualizarUsuario(ID, { activo: 0 }, dependencias());

    assert.equal(llamadas[0].metodo, "PATCH");
    assert.equal(llamadas[0].cuerpoTexto, '{"activo":0}');
  });

  test("vaciar entidades manda la lista vacía explícita", async () => {
    const llamadas = simular([{ estado: 200, cuerpo: { ...USUARIO, entidades: [] } }]);
    await reemplazarEntidadesUsuario(ID, [], dependencias());

    assert.equal(llamadas[0].metodo, "PUT");
    assert.equal(llamadas[0].cuerpoTexto, '{"codigos_entidad":[]}');
  });

  test("retirar todos los permisos manda la lista vacía explícita", async () => {
    const llamadas = simular([
      { estado: 200, cuerpo: { codigo: "personal", nombre: "Personal", permisos: [], activo: 1 } },
    ]);
    await actualizarPermisosPersonal([], dependencias());

    assert.equal(llamadas[0].url, `${BASE_PRUEBA}/v1/configuracion/roles/personal/permisos`);
    assert.equal(llamadas[0].cuerpoTexto, '{"permisos":[]}');
  });

  test("restablecer contraseña no envía la confirmación local", async () => {
    const llamadas = simular([
      { estado: 200, cuerpo: { mensaje: "La contraseña fue restablecida y la sesión anterior quedó revocada." } },
    ]);
    await restablecerContrasenaUsuario(
      ID,
      { nueva_contrasena: "Temporal@2", cambio_contrasena_obligatorio: 1 },
      dependencias(),
    );

    assert.deepEqual(Object.keys(llamadas[0].cuerpo as object).sort(), [
      "cambio_contrasena_obligatorio",
      "nueva_contrasena",
    ]);
  });

  test("el UUID se codifica en la ruta", async () => {
    const llamadas = simular([{ estado: 200, cuerpo: USUARIO }]);
    await consultarUsuario("a/b?c", undefined, dependencias());

    assert.equal(llamadas[0].url, `${BASE_PRUEBA}/v1/configuracion/usuarios/a%2Fb%3Fc`);
  });
});

describe("renovación tras 401", () => {
  test("renueva una vez y reintenta con el token nuevo", async () => {
    const llamadas = simular([
      { estado: 401, cuerpo: { codigo: "ACCESO_NO_AUTORIZADO", mensaje: "x", detalles: null } },
      { estado: 200, cuerpo: LISTA },
    ]);
    let renovaciones = 0;
    const lista = await listarUsuarios(
      { pagina: 1, tamano: 20 },
      undefined,
      dependencias({
        renovar: async (rechazado) => {
          renovaciones += 1;
          assert.equal(rechazado, "jwt-1");
          return "jwt-2";
        },
      }),
    );

    assert.equal(renovaciones, 1);
    assert.equal(llamadas.length, 2);
    assert.equal(llamadas[1].cabeceras.Authorization, "Bearer jwt-2");
    assert.equal(lista.total, 1);
  });

  test("un segundo 401 no provoca otra renovación: nunca en bucle", async () => {
    const llamadas = simular([
      { estado: 401, cuerpo: { codigo: "ACCESO_NO_AUTORIZADO", mensaje: "x", detalles: null } },
    ]);
    let renovaciones = 0;

    await assert.rejects(
      listarRoles(undefined, dependencias({ renovar: async () => { renovaciones += 1; return "jwt-2"; } })),
      (error: unknown) => esErrorAcceso(error) && error.estado === 401,
    );
    assert.equal(renovaciones, 1);
    assert.equal(llamadas.length, 2);
  });

  test("si la renovación cierra la sesión, el error es 401 para volver al login", async () => {
    simular([{ estado: 401, cuerpo: { codigo: "ACCESO_NO_AUTORIZADO", mensaje: "x", detalles: null } }]);

    await assert.rejects(
      listarRoles(undefined, dependencias({ renovar: async () => null, sesionSigueGuardada: () => false })),
      (error: unknown) => esErrorAcceso(error) && error.estado === 401,
    );
  });

  test("si la renovación falló por red, no se echa al usuario", async () => {
    simular([{ estado: 401, cuerpo: { codigo: "ACCESO_NO_AUTORIZADO", mensaje: "x", detalles: null } }]);

    await assert.rejects(
      listarRoles(undefined, dependencias({ renovar: async () => null, sesionSigueGuardada: () => true })),
      (error: unknown) => esErrorAcceso(error) && error.estado === 0,
    );
  });

  test("un 401 de una petición ya cancelada no renueva la sesión", async () => {
    simular([{ estado: 401, cuerpo: { codigo: "ACCESO_NO_AUTORIZADO", mensaje: "x", detalles: null } }]);
    const control = new AbortController();
    let renovaciones = 0;
    const promesa = listarRoles(
      control.signal,
      dependencias({
        obtenerToken: async () => {
          control.abort();
          return "jwt-1";
        },
        renovar: async () => {
          renovaciones += 1;
          return "jwt-2";
        },
      }),
    );

    await assert.rejects(promesa, (error: unknown) => (error as Error).name === "AbortError");
    assert.equal(renovaciones, 0);
  });

  test("una escritura que falla por red no se reintenta", async () => {
    const llamadas = simular([{ estado: 0, red: true }]);

    await assert.rejects(
      crearUsuario(
        {
          correo: "persona@ejemplo.com",
          nombre: "Usuario",
          contrasena: "Temporal@1",
          codigo_rol: "personal",
          codigos_entidad: ["horizonte"],
          activo: 1,
        },
        dependencias(),
      ),
      (error: unknown) => esErrorAcceso(error) && error.estado === 0,
    );
    assert.equal(llamadas.length, 1);
  });

  test("una escritura con 500 no se reintenta", async () => {
    const llamadas = simular([
      { estado: 500, cuerpo: { codigo: "ERROR_PERSISTENCIA", mensaje: "No fue posible completar la operación.", detalles: null } },
    ]);

    await assert.rejects(actualizarUsuario(ID, { nombre: "Otro" }, dependencias()));
    assert.equal(llamadas.length, 1);
  });
});

describe("errores y respuestas", () => {
  test("el error conserva código y mensaje, pero nunca un identificador de seguimiento", () => {
    const error = normalizarErrorConfiguracion(409, {
      codigo: "CONFLICTO_DATOS",
      mensaje: "Ya existe un usuario con ese correo.",
      id_seguimiento: "643b76af-7b50-477f-bd68-06d73bf7d71e",
      detalles: null,
    });

    assert.equal(error.codigo, "CONFLICTO_DATOS");
    assert.equal(error.message, "Ya existe un usuario con ese correo.");
    assert.equal(error.idSeguimiento, null);
  });

  test("los detalles de 422 señalan el campo del formulario, no el índice", () => {
    const error = normalizarErrorConfiguracion(422, {
      codigo: "ENTRADA_INVALIDA",
      mensaje: "La solicitud contiene datos inválidos.",
      detalles: [
        { campo: "codigos_entidad.0", mensaje: "Input should be ...", tipo: "enum" },
        { campo: "query.activo", mensaje: "...", tipo: "less_than_equal" },
        { campo: "path.usuario_id", mensaje: "...", tipo: "uuid_parsing" },
      ],
    });

    assert.deepEqual(
      error.detalles.map((detalle) => detalle.campo),
      ["codigos_entidad", "activo", "usuario_id"],
    );
  });

  test("campoDeFormulario descarta prefijos de ubicación e índices", () => {
    assert.equal(campoDeFormulario("body.correo"), "correo");
    assert.equal(campoDeFormulario(["body", "codigos_entidad", 1]), "codigos_entidad");
    assert.equal(campoDeFormulario(""), "");
  });

  test("una respuesta fuera de contrato no se pinta a medias", async () => {
    simular([{ estado: 200, cuerpo: { data: [USUARIO] } }]);

    await assert.rejects(
      listarUsuarios({ pagina: 1, tamano: 20 }, undefined, dependencias()),
      (error: unknown) => esErrorAcceso(error) && error.codigo === "RESPUESTA_INESPERADA",
    );
  });

  test("un binario que llega como booleano se rechaza", async () => {
    simular([{ estado: 200, cuerpo: { ...USUARIO, activo: true } }]);

    await assert.rejects(consultarUsuario(ID, undefined, dependencias()));
  });

  test("roles llega como array directo", async () => {
    simular([
      {
        estado: 200,
        cuerpo: [
          { codigo: "superAdmin", nombre: "Superadministrador", permisos: ["*"], activo: 1 },
          { codigo: "personal", nombre: "Personal", permisos: ["kuenta:consultar"], activo: 1 },
        ],
      },
    ]);

    const roles = await listarRoles(undefined, dependencias());
    assert.equal(roles.length, 2);
  });
});
