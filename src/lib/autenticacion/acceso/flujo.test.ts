import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { ID_SEGUIMIENTO } from "../../../../pruebas/apoyo";
import { ErrorAcceso, errorDeRed, type DatosErrorAcceso } from "../../api/normalizar-error";
import {
  ESPERA_REENVIO_SEGUNDOS,
  decidirErrorApiKey,
  decidirErrorCambioContrasena,
  decidirErrorCredenciales,
  decidirErrorReenvioOtp,
  decidirErrorVerificacionOtp,
} from "./decisiones-error";
import {
  ESTADO_INICIAL,
  estaOcupado,
  reducirEstadoLogin,
  vistaDeEstado,
  type AccionLogin,
  type EstadoLogin,
} from "./estado-login";
import {
  enmascararCorreo,
  esCodigoOtpValido,
  limpiarCodigoOtp,
  normalizarCorreo,
  validarCambioContrasena,
  validarCredenciales,
  validarNuevaContrasena,
} from "./validaciones";

function fallo(estado: number, codigo: string, extra: Partial<DatosErrorAcceso> = {}): ErrorAcceso {
  return new ErrorAcceso({ estado, codigo, mensaje: "mensaje del servidor", idSeguimiento: ID_SEGUIMIENTO, ...extra });
}

function aplicar(inicial: EstadoLogin, ...acciones: AccionLogin[]): EstadoLogin {
  return acciones.reduce(reducirEstadoLogin, inicial);
}

const OTP = { correo: "usuario@dominio.com", idDesafio: "desafio-1", entidad: "horizonte" } as const;
const CREDENCIALES: EstadoLogin = { tipo: "credenciales" };
const ENVIANDO: EstadoLogin = { tipo: "enviando_credenciales" };

describe("máquina de estados del acceso", () => {
  test("catálogo: carga, fallo y reintento", () => {
    assert.deepEqual(ESTADO_INICIAL, { tipo: "cargando_entidades" });
    assert.deepEqual(aplicar(ESTADO_INICIAL, { tipo: "catalogo_cargado" }), CREDENCIALES);

    const fallido = aplicar(ESTADO_INICIAL, { tipo: "catalogo_fallido", mensaje: "sin red" });
    assert.deepEqual(fallido, { tipo: "error_catalogo", mensaje: "sin red" });
    assert.deepEqual(
      aplicar(fallido, { tipo: "catalogo_solicitado" }, { tipo: "catalogo_cargado" }),
      CREDENCIALES,
    );
  });

  test("con el catálogo fallido no se pueden enviar credenciales", () => {
    const fallido: EstadoLogin = { tipo: "error_catalogo", mensaje: "sin red" };
    assert.equal(aplicar(fallido, { tipo: "credenciales_enviadas" }), fallido);
  });

  test("login 200 lleva a autenticado", () => {
    const final = aplicar(CREDENCIALES, { tipo: "credenciales_enviadas" }, { tipo: "sesion_iniciada" });
    assert.deepEqual(final, { tipo: "autenticado" });
    assert.equal(vistaDeEstado(final), "autenticado");
  });

  test("login 202 abre OTP y conserva correo, desafío y entidad", () => {
    const final = aplicar(CREDENCIALES, { tipo: "credenciales_enviadas" }, { tipo: "otp_requerido", ...OTP });
    assert.deepEqual(final, { tipo: "otp", ...OTP });
    assert.equal(vistaDeEstado(final), "otp");
  });

  test("un rechazo (401/403/422/5xx) vuelve a credenciales: nunca abre OTP", () => {
    const final = aplicar(CREDENCIALES, { tipo: "credenciales_enviadas" }, { tipo: "credenciales_rechazadas" });
    assert.deepEqual(final, CREDENCIALES);
    assert.equal(vistaDeEstado(final), "credenciales");
  });

  test("el desafío OTP solo se acepta como respuesta a un envío en curso", () => {
    assert.equal(aplicar(CREDENCIALES, { tipo: "otp_requerido", ...OTP }), CREDENCIALES);
    assert.equal(aplicar(ESTADO_INICIAL, { tipo: "otp_requerido", ...OTP }), ESTADO_INICIAL);
  });

  test("un segundo envío con una petición en curso se ignora (doble clic)", () => {
    const enviando = aplicar(CREDENCIALES, { tipo: "credenciales_enviadas" });
    assert.equal(aplicar(enviando, { tipo: "credenciales_enviadas" }), enviando);
    assert.equal(estaOcupado(enviando), true);

    const verificando = aplicar({ tipo: "otp", ...OTP }, { tipo: "verificacion_enviada" });
    assert.equal(aplicar(verificando, { tipo: "verificacion_enviada" }), verificando);
    assert.equal(aplicar(verificando, { tipo: "reenvio_solicitado" }), verificando);
  });

  test("OTP: verificación correcta, rechazo, reenvío y regreso", () => {
    const otp: EstadoLogin = { tipo: "otp", ...OTP };
    assert.deepEqual(aplicar(otp, { tipo: "verificacion_enviada" }, { tipo: "sesion_iniciada" }), {
      tipo: "autenticado",
    });
    assert.deepEqual(aplicar(otp, { tipo: "verificacion_enviada" }, { tipo: "verificacion_rechazada" }), otp);
    assert.deepEqual(aplicar(otp, { tipo: "reenvio_solicitado" }), { tipo: "reenviando_otp", ...OTP });
    assert.deepEqual(aplicar(otp, { tipo: "reenvio_solicitado" }, { tipo: "reenvio_finalizado" }), otp);
    assert.deepEqual(aplicar(otp, { tipo: "volver_a_credenciales" }), CREDENCIALES);
  });

  test("cambio de contraseña obligatorio: no pasa por autenticado", () => {
    const cambio = aplicar(ENVIANDO, { tipo: "cambio_contrasena_requerido", correo: OTP.correo });
    assert.deepEqual(cambio, { tipo: "cambio_contrasena", correo: OTP.correo });
    assert.equal(vistaDeEstado(cambio), "cambio_contrasena");
    assert.equal(aplicar(cambio, { tipo: "sesion_iniciada" }), cambio, "no puede abrir el dashboard");

    const actualizando = aplicar(cambio, { tipo: "contrasena_enviada" });
    assert.equal(actualizando.tipo, "actualizando_contrasena");
    assert.deepEqual(aplicar(actualizando, { tipo: "contrasena_rechazada" }), cambio);
    assert.deepEqual(aplicar(actualizando, { tipo: "volver_a_credenciales" }), CREDENCIALES);
  });
});

describe("decisiones ante errores de credenciales", () => {
  test("401: alerta genérica que no revela qué dato falló y limpia la contraseña", () => {
    const decision = decidirErrorCredenciales(fallo(401, "CREDENCIALES_INVALIDAS"));
    assert.equal(decision.alerta?.tono, "error");
    assert.match(decision.alerta?.descripcion ?? "", /correo o la contraseña/);
    assert.deepEqual(decision.errores, {});
    assert.equal(decision.limpiarContrasena, true);
    assert.equal(decision.bloquearCorreo, false);
    assert.equal(decision.notificacion, null);
  });

  test("403 USUARIO_INACTIVO: alerta persistente y bloqueo de nuevos envíos", () => {
    const decision = decidirErrorCredenciales(fallo(403, "USUARIO_INACTIVO"));
    assert.equal(decision.bloquearCorreo, true);
    assert.equal(decision.alerta?.titulo, "Cuenta inactiva");
  });

  test("403 ENTIDAD_NO_AUTORIZADA: error en el selector, sin alerta duplicada", () => {
    const decision = decidirErrorCredenciales(fallo(403, "ENTIDAD_NO_AUTORIZADA"));
    assert.ok(decision.errores.codigo_entidad);
    assert.equal(decision.alerta, null);
    assert.equal(decision.limpiarContrasena, true);
    assert.equal(decision.bloquearCorreo, false);
  });

  test("403 ENTIDAD_NO_ASIGNADA: alerta de configuración administrativa", () => {
    const decision = decidirErrorCredenciales(fallo(403, "ENTIDAD_NO_ASIGNADA"));
    assert.equal(decision.alerta?.tono, "advertencia");
    assert.deepEqual(decision.errores, {});
  });

  test("422: cada detalle se asocia a su control con texto en español", () => {
    const decision = decidirErrorCredenciales(
      fallo(422, "ENTRADA_INVALIDA", {
        detalles: [
          { campo: "correo", mensaje: "value is not a valid email address", tipo: "value_error" },
          { campo: "contrasena", mensaje: "String should have at least 1 character", tipo: "string_too_short" },
          { campo: "codigo_entidad", mensaje: "Input should be...", tipo: "literal_error" },
        ],
      }),
    );
    assert.deepEqual(Object.keys(decision.errores).sort(), ["codigo_entidad", "contrasena", "correo"]);
    assert.doesNotMatch(decision.errores.correo ?? "", /valid email/);
    assert.equal(decision.alerta, null);
  });

  test("422 sin campos conocidos: alerta general", () => {
    const decision = decidirErrorCredenciales(
      fallo(422, "ENTRADA_INVALIDA", { detalles: [{ campo: "otro", mensaje: "x", tipo: "y" }] }),
    );
    assert.deepEqual(decision.errores, {});
    assert.ok(decision.alerta);
  });

  test("429: informa la espera indicada por Retry-After", () => {
    const decision = decidirErrorCredenciales(
      fallo(429, "LIMITE_SOLICITUDES_EXCEDIDO", { reintentarEnSegundos: 45 }),
    );
    assert.match(decision.alerta?.descripcion ?? "", /45 segundos/);
  });

  test("503 INTEGRACION_ENTIDAD_NO_CONFIGURADA: marca la entidad como no disponible", () => {
    const decision = decidirErrorCredenciales(fallo(503, "INTEGRACION_ENTIDAD_NO_CONFIGURADA"));
    assert.equal(decision.marcarEntidadNoDisponible, true);
    assert.ok(decision.errores.codigo_entidad);
  });

  test("503 ERROR_ENVIO_CORREO_OTP: avisa sin simular un envío exitoso", () => {
    const decision = decidirErrorCredenciales(fallo(503, "ERROR_ENVIO_CORREO_OTP"));
    assert.equal(decision.alerta?.tono, "advertencia");
  });

  for (const [estado, codigo] of [
    [500, "ERROR_INTERNO"],
    [500, "ERROR_PERSISTENCIA"],
    [500, "ERROR_CONFIGURACION_SERVIDOR"],
    [503, "OTRO_ERROR_DE_SERVICIO"],
  ] as const) {
    test(`${estado} ${codigo}: notificación técnica, sin alerta en la tarjeta`, () => {
      const decision = decidirErrorCredenciales(fallo(estado, codigo));
      assert.equal(decision.notificacion?.titulo, "No fue posible completar la operación");
      assert.equal(decision.alerta, null);
    });
  }

  test("error de red: notificación propia del cliente", () => {
    const decision = decidirErrorCredenciales(errorDeRed());
    assert.equal(decision.notificacion?.titulo, "Sin conexión con el servidor");
  });

  test("ningún error se muestra a la vez como alerta y como notificación", () => {
    const codigos: Array<[number, string]> = [
      [401, "CREDENCIALES_INVALIDAS"], [403, "USUARIO_INACTIVO"], [403, "ENTIDAD_NO_AUTORIZADA"],
      [403, "ENTIDAD_NO_ASIGNADA"], [422, "ENTRADA_INVALIDA"], [429, "LIMITE_SOLICITUDES_EXCEDIDO"],
      [500, "ERROR_INTERNO"], [503, "INTEGRACION_ENTIDAD_NO_CONFIGURADA"], [503, "ERROR_ENVIO_CORREO_OTP"],
    ];
    for (const [estado, codigo] of codigos) {
      const decision = decidirErrorCredenciales(fallo(estado, codigo));
      assert.ok(!(decision.alerta && decision.notificacion), `${codigo} duplica canales`);
    }
  });

  test("ningún texto mostrado al usuario expone el identificador de seguimiento", () => {
    const codigos: Array<[number, string]> = [
      [401, "CREDENCIALES_INVALIDAS"], [403, "USUARIO_INACTIVO"], [403, "ENTIDAD_NO_AUTORIZADA"],
      [403, "ENTIDAD_NO_ASIGNADA"], [422, "ENTRADA_INVALIDA"], [429, "LIMITE_SOLICITUDES_EXCEDIDO"],
      [500, "ERROR_INTERNO"], [503, "INTEGRACION_ENTIDAD_NO_CONFIGURADA"], [503, "ERROR_ENVIO_CORREO_OTP"],
    ];
    for (const [estado, codigo] of codigos) {
      const decision = decidirErrorCredenciales(fallo(estado, codigo));
      const textos = [
        decision.alerta?.titulo, decision.alerta?.descripcion,
        decision.notificacion?.titulo, decision.notificacion?.descripcion,
        ...Object.values(decision.errores),
      ];
      for (const texto of textos) {
        assert.ok(!(texto ?? "").includes(ID_SEGUIMIENTO), `${codigo} muestra el identificador`);
      }
      assert.ok(!("idSeguimiento" in (decision.alerta ?? {})), `${codigo} adjunta el identificador`);
      assert.ok(!("idSeguimiento" in (decision.notificacion ?? {})), `${codigo} adjunta el identificador`);
    }
  });
});

describe("decisiones ante errores de OTP", () => {
  test("código inválido: limpia el código y permite otro intento", () => {
    const decision = decidirErrorVerificacionOtp(fallo(401, "CODIGO_OTP_INVALIDO"));
    assert.ok(decision.errorCodigo);
    assert.equal(decision.limpiarCodigo, true);
    assert.equal(decision.codigoExpirado, false);
    assert.equal(decision.volverConCredenciales, null);
  });

  test("código expirado: ofrece reenvío", () => {
    const decision = decidirErrorVerificacionOtp(fallo(401, "CODIGO_OTP_EXPIRADO"));
    assert.equal(decision.codigoExpirado, true);
    assert.match(decision.errorCodigo ?? "", /Reenviar código/);
  });

  test("desafío inválido: vuelve al login con aviso", () => {
    const decision = decidirErrorVerificacionOtp(fallo(401, "DESAFIO_OTP_INVALIDO"));
    assert.ok(decision.volverConCredenciales?.alerta);
  });

  test("usuario inactivo durante OTP: detiene el flujo y bloquea", () => {
    const decision = decidirErrorVerificacionOtp(fallo(403, "USUARIO_INACTIVO"));
    assert.equal(decision.volverConCredenciales?.bloquearCorreo, true);
  });

  test("entidad no autorizada durante OTP: vuelve al selector", () => {
    const decision = decidirErrorVerificacionOtp(fallo(403, "ENTIDAD_NO_AUTORIZADA"));
    assert.ok(decision.volverConCredenciales?.errores.codigo_entidad);
  });

  test("422 del código: error en línea; 422 de datos internos: vuelve al login", () => {
    const delCodigo = decidirErrorVerificacionOtp(
      fallo(422, "ENTRADA_INVALIDA", { detalles: [{ campo: "codigo_otp", mensaje: "x", tipo: "y" }] }),
    );
    assert.match(delCodigo.errorCodigo ?? "", /5 dígitos/);
    assert.equal(delCodigo.volverConCredenciales, null);

    const interno = decidirErrorVerificacionOtp(
      fallo(422, "ENTRADA_INVALIDA", { detalles: [{ campo: "id_desafio_otp", mensaje: "x", tipo: "y" }] }),
    );
    assert.ok(interno.volverConCredenciales);
  });

  test("503 de integración en OTP (no declarado en OpenAPI): vuelve al login", () => {
    const decision = decidirErrorVerificacionOtp(fallo(503, "INTEGRACION_ENTIDAD_NO_CONFIGURADA"));
    assert.ok(decision.volverConCredenciales?.alerta);
  });

  test("reenvío 429: el contador usa Retry-After", () => {
    const decision = decidirErrorReenvioOtp(
      fallo(429, "LIMITE_SOLICITUDES_EXCEDIDO", { reintentarEnSegundos: 37 }),
    );
    assert.equal(decision.esperaReenvioSegundos, 37);
    assert.equal(decision.notificacion, null);
  });

  test("reenvío 429 sin cabecera legible: respaldo de 60 s", () => {
    const decision = decidirErrorReenvioOtp(fallo(429, "LIMITE_SOLICITUDES_EXCEDIDO"));
    assert.equal(decision.esperaReenvioSegundos, ESPERA_REENVIO_SEGUNDOS);
    assert.equal(ESPERA_REENVIO_SEGUNDOS, 60);
  });

  test("reenvío 503: se mantiene la vista OTP con aviso", () => {
    const decision = decidirErrorReenvioOtp(fallo(503, "ERROR_ENVIO_CORREO_OTP"));
    assert.equal(decision.volverConCredenciales, null);
    assert.equal(decision.alerta?.tono, "advertencia");
  });

  test("500 en verificación o reenvío: se notifica el fallo técnico", () => {
    assert.ok(decidirErrorVerificacionOtp(fallo(500, "ERROR_INTERNO")).notificacion);
    assert.ok(decidirErrorReenvioOtp(fallo(500, "ERROR_INTERNO")).notificacion);
  });
});

describe("decisiones del acceso heredado y del cambio de contraseña", () => {
  test("API Key: 401 alerta, 422 campo, 500 notificación", () => {
    assert.ok(decidirErrorApiKey(fallo(401, "ERROR_HEREDADO")).alerta);
    assert.ok(decidirErrorApiKey(fallo(422, "ENTRADA_INVALIDA")).errorCampo);
    const tecnico = decidirErrorApiKey(fallo(500, "ERROR_HEREDADO"));
    assert.ok(tecnico.notificacion);
    assert.equal(tecnico.alerta, null);
  });

  test("cambio de contraseña: actual incorrecta, política y sesión vencida", () => {
    assert.ok(decidirErrorCambioContrasena(fallo(401, "CREDENCIALES_INVALIDAS")).errores.contrasena_actual);
    assert.equal(
      decidirErrorCambioContrasena(
        fallo(400, "VALIDACION_NEGOCIO", { mensaje: "La contraseña debe contener al menos una mayúscula." }),
      ).errores.nueva_contrasena,
      "La contraseña debe contener al menos una mayúscula.",
    );
    assert.ok(decidirErrorCambioContrasena(fallo(401, "ACCESO_NO_AUTORIZADO")).volverConCredenciales);
  });
});

describe("validaciones y transformaciones", () => {
  test("el correo se recorta y pasa a minúsculas", () => {
    assert.equal(normalizarCorreo("  Usuario@Dominio.COM "), "usuario@dominio.com");
  });

  test("el OTP se conserva como texto con ceros iniciales", () => {
    assert.equal(limpiarCodigoOtp("01234"), "01234");
    assert.equal(limpiarCodigoOtp("0 1-2 3 4 5"), "01234");
    assert.equal(esCodigoOtpValido("01234"), true);
    assert.equal(esCodigoOtpValido("00000"), true);
    assert.equal(esCodigoOtpValido("1234"), false);
    assert.equal(esCodigoOtpValido("12a45"), false);
  });

  test("el correo se muestra enmascarado", () => {
    assert.equal(enmascararCorreo("maria.lopez@dominio.com"), "m•••@dominio.com");
  });

  test("el login no aplica la política 6–12 ni recorta la contraseña", () => {
    const base = { correo: "u@d.com", entidad: "horizonte" } as const;
    assert.deepEqual(validarCredenciales({ ...base, contrasena: "una-clave-heredada-muy-larga" }), {});
    assert.deepEqual(validarCredenciales({ ...base, contrasena: " " }), {});
    assert.ok(validarCredenciales({ ...base, contrasena: "" }).contrasena);
    assert.ok(validarCredenciales({ ...base, contrasena: "x".repeat(129) }).contrasena);
  });

  test("credenciales: correo inválido y entidad obligatoria", () => {
    const errores = validarCredenciales({ correo: "usuario.admin_invalido@", contrasena: "x", entidad: "" });
    assert.ok(errores.correo);
    assert.ok(errores.codigo_entidad);
  });

  test("política de la nueva contraseña (igual a la del backend)", () => {
    const correo = "usuario@dominio.com";
    assert.equal(validarNuevaContrasena("Nueva@2", correo), null);
    assert.match(validarNuevaContrasena("Ab@1", correo) ?? "", /6 y 12/);
    assert.match(validarNuevaContrasena("Abcdefghijkl@1", correo) ?? "", /6 y 12/);
    assert.match(validarNuevaContrasena("Nueva @2", correo) ?? "", /espacios/);
    assert.match(validarNuevaContrasena("nueva@22", correo) ?? "", /mayúscula/);
    assert.match(validarNuevaContrasena("Nueva222", correo) ?? "", /símbolo/);
  });

  test("cambio de contraseña: confirmación y diferencia con la actual", () => {
    const base = { correo: "u@d.com", contrasenaActual: "Clave@1" };
    assert.ok(validarCambioContrasena({ ...base, nuevaContrasena: "Nueva@2", confirmacion: "Nueva@3" }).confirmacion);
    assert.ok(validarCambioContrasena({ ...base, nuevaContrasena: "Clave@1", confirmacion: "Clave@1" }).nueva_contrasena);
    assert.deepEqual(validarCambioContrasena({ ...base, nuevaContrasena: "Nueva@2", confirmacion: "Nueva@2" }), {});
  });
});
