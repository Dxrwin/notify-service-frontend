import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  CODIGO_ERROR_HEREDADO,
  CODIGO_RESPUESTA_INESPERADA,
  leerReintento,
  normalizarCampo,
  normalizarError,
} from "./normalizar-error";

function cabeceras(valores: Record<string, string>) {
  return new Headers(valores);
}

describe("normalizarError", () => {
  test("contrato uniforme: codigo, mensaje, id_seguimiento y detalles", () => {
    const error = normalizarError(422, {
      codigo: "ENTRADA_INVALIDA",
      mensaje: "La solicitud contiene datos inválidos.",
      id_seguimiento: "abc",
      detalles: [{ campo: "codigo_otp", mensaje: "String should match pattern", tipo: "string_pattern_mismatch" }],
    });
    assert.equal(error.estado, 422);
    assert.equal(error.codigo, "ENTRADA_INVALIDA");
    assert.equal(error.message, "La solicitud contiene datos inválidos.");
    assert.equal(error.idSeguimiento, "abc");
    assert.deepEqual(error.detalles, [
      { campo: "codigo_otp", mensaje: "String should match pattern", tipo: "string_pattern_mismatch" },
    ]);
  });

  test("`detalles` como objeto o null no rompe la normalización", () => {
    assert.deepEqual(normalizarError(502, { codigo: "ERROR_API_EXTERNA", mensaje: "m", id_seguimiento: "x", detalles: { resultados: [] } }).detalles, []);
    assert.deepEqual(normalizarError(401, { codigo: "CREDENCIALES_INVALIDAS", mensaje: "m", id_seguimiento: "x", detalles: null }).detalles, []);
  });

  test("contrato heredado: `detail` de texto", () => {
    const error = normalizarError(401, { detail: "API Key inválida." });
    assert.equal(error.codigo, CODIGO_ERROR_HEREDADO);
    assert.equal(error.message, "API Key inválida.");
    assert.equal(error.idSeguimiento, null);
  });

  test("contrato heredado: `detail` en lista se traduce a detalles por campo", () => {
    const error = normalizarError(422, {
      detail: [{ type: "missing", loc: ["body", "api_key"], msg: "Field required" }],
    });
    assert.equal(error.codigo, "ENTRADA_INVALIDA");
    assert.deepEqual(error.detalles, [{ campo: "api_key", mensaje: "Field required", tipo: "missing" }]);
  });

  test("cuerpo desconocido o vacío produce un mensaje seguro", () => {
    const error = normalizarError(500, null);
    assert.equal(error.codigo, CODIGO_RESPUESTA_INESPERADA);
    assert.ok(error.message.length > 0);
    assert.equal(normalizarError(503, "<html>").codigo, CODIGO_RESPUESTA_INESPERADA);
  });

  test("usa X-Request-ID como seguimiento si el cuerpo no lo trae", () => {
    const error = normalizarError(401, { detail: "API Key inválida." }, cabeceras({ "X-Request-ID": "req-1" }));
    assert.equal(error.idSeguimiento, "req-1");
  });

  test("lee Retry-After junto con el error", () => {
    const error = normalizarError(
      429,
      { codigo: "LIMITE_SOLICITUDES_EXCEDIDO", mensaje: "m", id_seguimiento: "x", detalles: null },
      cabeceras({ "Retry-After": "42" }),
    );
    assert.equal(error.reintentarEnSegundos, 42);
  });
});

describe("leerReintento", () => {
  test("segundos enteros, con mínimo de 1", () => {
    assert.equal(leerReintento(cabeceras({ "Retry-After": "60" })), 60);
    assert.equal(leerReintento(cabeceras({ "Retry-After": "0" })), 1);
  });

  test("fecha HTTP relativa al instante actual", () => {
    const ahora = Date.parse("2026-11-13T12:00:00Z");
    const valor = new Date(ahora + 90_000).toUTCString();
    assert.equal(leerReintento(cabeceras({ "Retry-After": valor }), ahora), 90);
  });

  test("ausente o ilegible devuelve null (el navegador puede ocultarla por CORS)", () => {
    assert.equal(leerReintento(cabeceras({})), null);
    assert.equal(leerReintento(cabeceras({ "Retry-After": "pronto" })), null);
    assert.equal(leerReintento(null), null);
  });
});

describe("normalizarCampo", () => {
  test("acepta nombre simple, ruta con puntos y `loc` de FastAPI", () => {
    assert.equal(normalizarCampo("correo"), "correo");
    assert.equal(normalizarCampo("body.codigo_entidad"), "codigo_entidad");
    assert.equal(normalizarCampo(["body", "api_key"]), "api_key");
    assert.equal(normalizarCampo(undefined), "");
  });
});
