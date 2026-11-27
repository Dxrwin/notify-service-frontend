// Notificar universidades: cuerpos enviados (contrato vigente) y mensajes de error.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { parseDate } from "@internationalized/date";
import { ErrorContextoConsulta } from "../autenticacion/entidad/contexto-consulta";
import { buildIndividualPayloads, buildPayload, getStatusQueryValue, type CreditRow } from "./creditos";
import { camposPorCorregir, describirErrorNotificar } from "./errores-notificar";

const CREDITO: CreditRow = {
  id_credito: "c-1",
  valor_desembolso: "1000",
  referencia: "REF-1",
  linea_credito: "Línea A",
  total_financiado: "1200",
  cuota_inicial: "200",
  numero_cuotas: 6,
  plazo_dias: 180,
  cedula_titular: "100",
  titular: "Titular Sintético",
  estudiante: "200",
  nombre_estudiante: "Estudiante Sintético",
  acierta: "700",
  fecha_aprobado: "2026-10-01",
  parentId: "origen",
  estado_credito: "7",
  estado_notificacion: "Pendiente",
};

describe("cuerpos de envío", () => {
  test("consolidado: { parentId, credits } con los ajustes manuales", () => {
    const cuerpo = buildPayload(
      "destino",
      [CREDITO],
      { "REF-1": parseDate("2026-10-05") },
      { "REF-1": "750" },
      {},
      {},
    );
    assert.equal(cuerpo.parentId, "destino");
    assert.deepEqual(Object.keys(cuerpo), ["parentId", "credits"]);
    assert.equal(cuerpo.credits[0].fecha_aprobado, "2026-10-05");
    assert.equal(cuerpo.credits[0].acierta, "750");
    assert.equal(cuerpo.credits[0].total_financiado, "1200");
    assert.equal(cuerpo.credits[0].estado, "7");
    assert.equal(cuerpo.credits[0].numero_cuotas, "6");
  });

  test("individual: lista de créditos, cada uno con su parentId y los mismos campos", () => {
    const lista = buildIndividualPayloads("destino", [CREDITO], {}, {}, { "REF-1": "1300" }, { "REF-1": "201" });
    assert.equal(lista.length, 1);
    assert.deepEqual(Object.keys(lista[0]), [
      "id_credito",
      "valor_desembolso",
      "referencia",
      "linea_credito",
      "total_financiado",
      "cuota_inicial",
      "numero_cuotas",
      "plazo_dias",
      "cedula_titular",
      "titular",
      "estudiante",
      "nombre_estudiante",
      "acierta",
      "estado",
      "parentId",
      "fecha_aprobado",
    ]);
    assert.equal(lista[0].parentId, "destino");
    assert.equal(lista[0].total_financiado, "1300");
    assert.equal(lista[0].estudiante, "201");
  });

  test("estados del listado en el orden del contrato (19,6,7)", () => {
    assert.equal(getStatusQueryValue(["DESEMBOLSADO", "REFINANCIADO", "DESEMBOLSANDO"]), "19,6,7");
  });
});

describe("mensajes de error", () => {
  const http = (status: number, data: unknown = null) => ({ status, data });

  test("401 con sesión: volver a entrar; con API Key: la clave no es válida", () => {
    assert.equal(describirErrorNotificar(http(401), "consulta")?.volverAlLogin, true);
    const conClave = describirErrorNotificar(http(401), "consulta", true);
    assert.equal(conClave?.volverAlLogin, false);
    assert.match(conClave?.mensaje ?? "", /API Key/);
  });

  test("403 de entidad: elegir otra entidad, sin volver al login ni mencionar la API Key", () => {
    const descripcion = describirErrorNotificar(http(403, { codigo: "ENTIDAD_NO_AUTORIZADA", mensaje: "x" }), "consulta");
    assert.equal(descripcion?.titulo, "Entidad no autorizada");
    assert.equal(descripcion?.volverAlLogin, false);
    assert.doesNotMatch(descripcion?.mensaje ?? "", /API Key/);
  });

  test("cuenta o rol inactivos: acceso no disponible", () => {
    assert.equal(describirErrorNotificar(http(403, { codigo: "USUARIO_INACTIVO" }), "envio")?.titulo, "Acceso no disponible");
  });

  test("422 señala los datos a corregir", () => {
    const data = { codigo: "ENTRADA_INVALIDA", detalles: [{ campo: "body.parentId", mensaje: "x" }, { campo: "body.credits.0.fecha_aprobado", mensaje: "y" }] };
    assert.deepEqual(camposPorCorregir(data), ["línea de destino", "fecha de aprobación"]);
    assert.match(describirErrorNotificar(http(422, data), "envio")?.mensaje ?? "", /línea de destino, fecha de aprobación/);
  });

  test("un envío sin respuesta clara pide revisar antes de repetir", () => {
    const red = describirErrorNotificar(new TypeError("Failed to fetch"), "envio");
    assert.equal(red?.titulo, "Envío sin confirmar");
    assert.match(red?.mensaje ?? "", /duplicar/);
    assert.match(describirErrorNotificar(http(502), "envio")?.mensaje ?? "", /selección se conserva/);
  });

  test("una cancelación no se avisa", () => {
    assert.equal(describirErrorNotificar(new DOMException("x", "AbortError"), "consulta"), null);
  });

  test("errores de contexto usan su propio mensaje", () => {
    const descripcion = describirErrorNotificar(new ErrorContextoConsulta("SIN_ENTIDAD", "Elige una entidad."), "consulta");
    assert.equal(descripcion?.mensaje, "Elige una entidad.");
  });

  test("ningún mensaje expone identificadores de seguimiento", () => {
    const data = { codigo: "ERROR_INTERNO", mensaje: "Falló", id_seguimiento: "643b76af-7b50-477f-bd68-06d73bf7d71e" };
    for (const operacion of ["consulta", "lineas", "envio"] as const) {
      const texto = JSON.stringify(describirErrorNotificar(http(500, data), operacion));
      assert.ok(!texto.includes("643b76af"), operacion);
    }
  });
});
