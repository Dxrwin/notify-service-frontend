import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, test } from "node:test";
import {
  BASE_PRUEBA,
  ID_SEGUIMIENTO,
  errorUniforme,
  respuestaToken,
  simularFetch,
} from "../../../pruebas/apoyo";
import {
  cambiarContrasena,
  cerrarSesion,
  iniciarSesion,
  listarEntidades,
  reenviarOtp,
  renovarSesion,
  verificarApiKey,
  verificarOtp,
} from "./autenticacion-api";
import { CODIGO_ERROR_RED, CODIGO_RESPUESTA_INESPERADA, ErrorAcceso } from "./normalizar-error";

const CATALOGO = {
  entidades: [
    { codigo: "one2credit", nombre: "One2Credit", disponible: true },
    { codigo: "horizonte", nombre: "Horizonte SAS", disponible: true },
    { codigo: "coopreser", nombre: "Coopreser", disponible: false },
  ],
};
const DESAFIO = {
  requiere_otp: true,
  id_desafio_otp: "11111111-1111-4111-8111-111111111111",
  mensaje: "Debe validar el código enviado para continuar.",
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

let simulador: ReturnType<typeof simularFetch> | null = null;
let basePrevia: string | undefined;

beforeEach(() => {
  basePrevia = process.env.NEXT_PUBLIC_API_BASE_URL_DEMO;
  process.env.NEXT_PUBLIC_API_BASE_URL_DEMO = BASE_PRUEBA;
});

afterEach(() => {
  simulador?.restaurar();
  simulador = null;
  process.env.NEXT_PUBLIC_API_BASE_URL_DEMO = basePrevia;
});

async function capturarError(promesa: Promise<unknown>): Promise<ErrorAcceso> {
  try {
    await promesa;
  } catch (error) {
    assert.ok(error instanceof ErrorAcceso, "debe lanzar ErrorAcceso");
    return error;
  }
  assert.fail("la llamada debía fallar");
}

describe("catálogo de entidades", () => {
  test("usa la URL base configurada, sin autenticación y con X-Request-ID", async () => {
    simulador = simularFetch([{ estado: 200, cuerpo: CATALOGO }]);
    const entidades = await listarEntidades();

    assert.equal(simulador.llamadas[0].url, `${BASE_PRUEBA}/v1/autenticacion/entidades`);
    assert.equal(simulador.llamadas[0].metodo, "GET");
    assert.match(simulador.llamadas[0].cabeceras["X-Request-ID"], UUID);
    assert.equal(simulador.llamadas[0].cabeceras.Authorization, undefined);
    assert.equal(entidades.length, 3);
  });

  test("conserva las entidades no disponibles para mostrarlas deshabilitadas", async () => {
    simulador = simularFetch([{ estado: 200, cuerpo: CATALOGO }]);
    const entidades = await listarEntidades();
    assert.deepEqual(
      entidades.find((entidad) => entidad.codigo === "coopreser"),
      { codigo: "coopreser", nombre: "Coopreser", disponible: false },
    );
  });

  test("un 500 se convierte en error tipado con seguimiento", async () => {
    simulador = simularFetch([
      { estado: 500, cuerpo: errorUniforme("ERROR_PERSISTENCIA", "No fue posible completar la operación.") },
    ]);
    const error = await capturarError(listarEntidades());
    assert.equal(error.estado, 500);
    assert.equal(error.codigo, "ERROR_PERSISTENCIA");
    assert.equal(error.idSeguimiento, ID_SEGUIMIENTO);
  });

  test("un fallo de red se distingue de un error del servidor", async () => {
    simulador = simularFetch([{ estado: 0, red: true }]);
    const error = await capturarError(listarEntidades());
    assert.equal(error.estado, 0);
    assert.equal(error.codigo, CODIGO_ERROR_RED);
  });

  test("un cuerpo que no cumple el contrato no se acepta", async () => {
    simulador = simularFetch([{ estado: 200, cuerpo: { otra: "cosa" } }]);
    const error = await capturarError(listarEntidades());
    assert.equal(error.codigo, CODIGO_RESPUESTA_INESPERADA);
  });
});

describe("inicio de sesión", () => {
  test("200 devuelve la sesión; el correo viaja normalizado y la contraseña intacta", async () => {
    simulador = simularFetch([{ estado: 200, cuerpo: respuestaToken() }]);
    const resultado = await iniciarSesion({
      correo: "  Usuario@Dominio.COM ",
      contrasena: "  Clave @1 ",
      codigo_entidad: "horizonte",
    });

    assert.equal(resultado.tipo, "sesion");
    assert.equal(simulador.llamadas[0].url, `${BASE_PRUEBA}/v1/autenticacion/iniciar-sesion`);
    assert.equal(simulador.llamadas[0].metodo, "POST");
    assert.deepEqual(simulador.llamadas[0].cuerpo, {
      correo: "usuario@dominio.com",
      contrasena: "  Clave @1 ",
      codigo_entidad: "horizonte",
    });
  });

  test("202 devuelve el desafío OTP con su identificador", async () => {
    simulador = simularFetch([{ estado: 202, cuerpo: DESAFIO }]);
    const resultado = await iniciarSesion({
      correo: "usuario@dominio.com",
      contrasena: "x",
      codigo_entidad: "todas",
    });
    assert.equal(resultado.tipo, "otp");
    assert.equal(resultado.tipo === "otp" && resultado.desafio.id_desafio_otp, DESAFIO.id_desafio_otp);
  });

  test("se discrimina por estado HTTP antes que por la forma del cuerpo", async () => {
    const solicitud = { correo: "u@d.com", contrasena: "x", codigo_entidad: "horizonte" } as const;

    simulador = simularFetch([{ estado: 200, cuerpo: DESAFIO }]);
    assert.equal((await capturarError(iniciarSesion(solicitud))).codigo, CODIGO_RESPUESTA_INESPERADA);
    simulador.restaurar();

    simulador = simularFetch([{ estado: 202, cuerpo: respuestaToken() }]);
    assert.equal((await capturarError(iniciarSesion(solicitud))).codigo, CODIGO_RESPUESTA_INESPERADA);
  });

  test("un 401 nunca se interpreta como desafío OTP, aunque el cuerpo lo parezca", async () => {
    simulador = simularFetch([{ estado: 401, cuerpo: { ...DESAFIO, codigo: "CREDENCIALES_INVALIDAS", mensaje: "Las credenciales no son válidas." } }]);
    const error = await capturarError(
      iniciarSesion({ correo: "u@d.com", contrasena: "x", codigo_entidad: "horizonte" }),
    );
    assert.equal(error.estado, 401);
    assert.equal(error.codigo, "CREDENCIALES_INVALIDAS");
  });

  for (const [estado, codigo] of [
    [403, "USUARIO_INACTIVO"],
    [403, "ENTIDAD_NO_AUTORIZADA"],
    [403, "ENTIDAD_NO_ASIGNADA"],
    [500, "ERROR_INTERNO"],
    [503, "INTEGRACION_ENTIDAD_NO_CONFIGURADA"],
    [503, "ERROR_ENVIO_CORREO_OTP"],
  ] as const) {
    test(`${estado} ${codigo} conserva código y seguimiento`, async () => {
      simulador = simularFetch([{ estado, cuerpo: errorUniforme(codigo, "mensaje del servidor") }]);
      const error = await capturarError(
        iniciarSesion({ correo: "u@d.com", contrasena: "x", codigo_entidad: "horizonte" }),
      );
      assert.equal(error.estado, estado);
      assert.equal(error.codigo, codigo);
      assert.equal(error.idSeguimiento, ID_SEGUIMIENTO);
    });
  }

  test("422 expone los detalles por campo", async () => {
    simulador = simularFetch([
      {
        estado: 422,
        cuerpo: errorUniforme("ENTRADA_INVALIDA", "La solicitud contiene datos inválidos.", [
          { campo: "correo", mensaje: "value is not a valid email address", tipo: "value_error" },
          { campo: "codigo_entidad", mensaje: "Input should be...", tipo: "literal_error" },
        ]),
      },
    ]);
    const error = await capturarError(
      iniciarSesion({ correo: "u@d.com", contrasena: "x", codigo_entidad: "horizonte" }),
    );
    assert.deepEqual(error.detalles.map((detalle) => detalle.campo), ["correo", "codigo_entidad"]);
  });
});

describe("OTP", () => {
  test("el código con cero inicial viaja como texto de cinco dígitos", async () => {
    simulador = simularFetch([{ estado: 200, cuerpo: respuestaToken() }]);
    await verificarOtp({
      correo: "Usuario@Dominio.com",
      id_desafio_otp: DESAFIO.id_desafio_otp,
      codigo_otp: "01234",
    });

    const llamada = simulador.llamadas[0];
    assert.equal(llamada.url, `${BASE_PRUEBA}/v1/autenticacion/otp/verificar`);
    assert.deepEqual(llamada.cuerpo, {
      correo: "usuario@dominio.com",
      id_desafio_otp: DESAFIO.id_desafio_otp,
      codigo_otp: "01234",
    });
    assert.ok(llamada.cuerpoTexto?.includes('"codigo_otp":"01234"'), "no debe serializarse como número");
  });

  for (const codigo of ["CODIGO_OTP_INVALIDO", "CODIGO_OTP_EXPIRADO", "DESAFIO_OTP_INVALIDO"]) {
    test(`verificar: 401 ${codigo}`, async () => {
      simulador = simularFetch([{ estado: 401, cuerpo: errorUniforme(codigo, "mensaje") }]);
      const error = await capturarError(
        verificarOtp({ correo: "u@d.com", id_desafio_otp: DESAFIO.id_desafio_otp, codigo_otp: "00000" }),
      );
      assert.equal(error.codigo, codigo);
    });
  }

  test("reenviar: 202 con respuesta neutral", async () => {
    simulador = simularFetch([
      { estado: 202, cuerpo: { mensaje: "Si el desafío es válido, se enviará un nuevo código." } },
    ]);
    const respuesta = await reenviarOtp({ correo: "u@d.com", id_desafio_otp: DESAFIO.id_desafio_otp });
    assert.equal(respuesta.mensaje, "Si el desafío es válido, se enviará un nuevo código.");
    assert.deepEqual(simulador.llamadas[0].cuerpo, {
      correo: "u@d.com",
      id_desafio_otp: DESAFIO.id_desafio_otp,
    });
  });

  test("reenviar: 429 entrega los segundos de Retry-After", async () => {
    simulador = simularFetch([
      {
        estado: 429,
        cuerpo: errorUniforme("LIMITE_SOLICITUDES_EXCEDIDO", "Se alcanzó el límite de solicitudes."),
        cabeceras: { "Retry-After": "37" },
      },
    ]);
    const error = await capturarError(
      reenviarOtp({ correo: "u@d.com", id_desafio_otp: DESAFIO.id_desafio_otp }),
    );
    assert.equal(error.estado, 429);
    assert.equal(error.reintentarEnSegundos, 37);
  });
});

describe("sesión y cuenta", () => {
  test("renovar envía el refresh token en el cuerpo y devuelve el par nuevo", async () => {
    simulador = simularFetch([
      { estado: 200, cuerpo: respuestaToken({ token_acceso: "acceso-2", token_renovacion: "renovacion-2" }) },
    ]);
    const respuesta = await renovarSesion("renovacion-1");
    assert.deepEqual(simulador.llamadas[0].cuerpo, { token_renovacion: "renovacion-1" });
    assert.equal(respuesta.token_renovacion, "renovacion-2");
  });

  test("cerrar sesión usa Authorization: Bearer y no envía cuerpo", async () => {
    simulador = simularFetch([{ estado: 200, cuerpo: { mensaje: "La sesión se cerró correctamente." } }]);
    await cerrarSesion("acceso-1");
    assert.equal(simulador.llamadas[0].cabeceras.Authorization, "Bearer acceso-1");
    assert.equal(simulador.llamadas[0].cuerpoTexto, null);
  });

  test("cambio de contraseña usa PUT con el token de acceso", async () => {
    simulador = simularFetch([
      { estado: 200, cuerpo: { mensaje: "La contraseña se actualizó. Debe iniciar sesión nuevamente." } },
    ]);
    await cambiarContrasena("acceso-1", { contrasena_actual: "Clave@1", nueva_contrasena: "Nueva@2" });
    const llamada = simulador.llamadas[0];
    assert.equal(llamada.metodo, "PUT");
    assert.equal(llamada.url, `${BASE_PRUEBA}/v1/cuenta/mi-cuenta/contrasena`);
    assert.equal(llamada.cabeceras.Authorization, "Bearer acceso-1");
    assert.deepEqual(llamada.cuerpo, { contrasena_actual: "Clave@1", nueva_contrasena: "Nueva@2" });
  });
});

describe("API Key heredada", () => {
  test("200 con el contrato { ok, message }", async () => {
    simulador = simularFetch([{ estado: 200, cuerpo: { ok: true, message: "API Key válida." } }]);
    const respuesta = await verificarApiKey("clave");
    assert.deepEqual(respuesta, { ok: true, message: "API Key válida." });
    assert.equal(simulador.llamadas[0].url, `${BASE_PRUEBA}/v1/auth/verify`);
    assert.deepEqual(simulador.llamadas[0].cuerpo, { api_key: "clave" });
    assert.equal(simulador.llamadas[0].cabeceras.Authorization, undefined);
  });

  test("401 con `detail` de texto (sin `codigo`)", async () => {
    simulador = simularFetch([{ estado: 401, cuerpo: { detail: "API Key inválida." } }]);
    const error = await capturarError(verificarApiKey("mala"));
    assert.equal(error.estado, 401);
    assert.equal(error.message, "API Key inválida.");
  });

  test("422 con `detail` en lista de FastAPI", async () => {
    simulador = simularFetch([
      { estado: 422, cuerpo: { detail: [{ type: "missing", loc: ["body", "api_key"], msg: "Field required", input: {} }] } },
    ]);
    const error = await capturarError(verificarApiKey(""));
    assert.equal(error.codigo, "ENTRADA_INVALIDA");
    assert.deepEqual(error.detalles, [{ campo: "api_key", mensaje: "Field required", tipo: "missing" }]);
  });

  test("500 con `detail` de configuración", async () => {
    simulador = simularFetch([
      { estado: 500, cuerpo: { detail: "API_KEY no está configurada en el servidor." } },
    ]);
    const error = await capturarError(verificarApiKey("clave"));
    assert.equal(error.estado, 500);
    assert.equal(error.message, "API_KEY no está configurada en el servidor.");
  });
});
