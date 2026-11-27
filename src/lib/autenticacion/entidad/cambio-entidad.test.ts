// Cambiar de entidad es local: el backend toma la entidad de `X-Entidad` en
// cada petición y la autoriza contra las asignaciones vigentes. Se comprueba
// que conserva los tokens, cancela lo pendiente, limpia resultados y que una
// entidad no asignada no toca nada.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { crearAlmacenes, ID_SEGUIMIENTO, respuestaToken } from "../../../../pruebas/apoyo";
import { ErrorAcceso, esErrorAcceso } from "../../api/normalizar-error";
import type { CodigoEntidad, SeleccionEntidad } from "../../../types/autenticacion";
import { CLAVE_API_KEY, CLAVES_SESION, guardarApiKey, guardarSesion } from "../sesion/almacenamiento-sesion";
import { CODIGO_CAMBIO_NO_DISPONIBLE, cambiarEntidadDeSesion } from "./cambio-entidad";
import { decidirErrorCambioEntidad } from "../acceso/decisiones-error";
import {
  CLAVES_CACHE_CONSULTAS,
  entidadParaPeticion,
  leerEntidadOperacion,
  obtenerGeneracion,
  registrarPeticionEmpresarial,
} from "./entidad-activa";

const AHORA = 1_800_000_000_000;

function conSesion(entidadActiva: SeleccionEntidad, disponibles: CodigoEntidad[]) {
  const almacenes = crearAlmacenes();
  const token = respuestaToken();
  guardarSesion(
    { ...token, usuario: { ...token.usuario, entidad_activa: entidadActiva, entidades_disponibles: disponibles } },
    { ahora: AHORA, almacenes },
  );
  for (const clave of CLAVES_CACHE_CONSULTAS) {
    almacenes.sesion.setItem(clave, '["dato de la entidad anterior"]');
  }
  return almacenes;
}

describe("cambio de entidad", () => {
  test("conserva los tokens, cambia X-Entidad, limpia la caché y avanza la generación", async () => {
    const almacenes = conSesion("one2credit", ["one2credit", "horizonte"]);
    const acceso = almacenes.sesion.datos.get(CLAVES_SESION.tokenAcceso);
    const renovacion = almacenes.local.datos.get(CLAVES_SESION.tokenRenovacion);
    const generacionPrevia = obtenerGeneracion();

    assert.equal(await cambiarEntidadDeSesion("horizonte", { almacenes }), "horizonte");

    assert.equal(almacenes.sesion.datos.get(CLAVES_SESION.tokenAcceso), acceso);
    assert.equal(almacenes.local.datos.get(CLAVES_SESION.tokenRenovacion), renovacion);
    assert.equal(leerEntidadOperacion(almacenes), "horizonte");
    assert.equal(entidadParaPeticion(almacenes), "horizonte");
    for (const clave of CLAVES_CACHE_CONSULTAS) {
      assert.equal(almacenes.sesion.datos.has(clave), false, clave);
    }
    assert.equal(obtenerGeneracion(), generacionPrevia + 1);
  });

  test("cancela las consultas de la entidad anterior que seguían en vuelo", async () => {
    const almacenes = conSesion("one2credit", ["one2credit", "horizonte"]);
    const enVuelo = new AbortController();
    registrarPeticionEmpresarial(enVuelo);
    await cambiarEntidadDeSesion("horizonte", { almacenes });
    assert.equal(enVuelo.signal.aborted, true);
  });

  test("elegir la entidad en uso no limpia nada ni publica cambio", async () => {
    const almacenes = conSesion("horizonte", ["one2credit", "horizonte"]);
    const generacionPrevia = obtenerGeneracion();
    assert.equal(await cambiarEntidadDeSesion("horizonte", { almacenes }), "horizonte");
    assert.equal(obtenerGeneracion(), generacionPrevia);
    assert.equal(almacenes.sesion.datos.has(CLAVES_CACHE_CONSULTAS[0]), true);
  });

  test("una entidad no asignada se rechaza sin tocar nada", async () => {
    const almacenes = conSesion("one2credit", ["one2credit"]);
    await assert.rejects(
      cambiarEntidadDeSesion("coopreser", { almacenes }),
      (error) => esErrorAcceso(error) && error.codigo === "ENTIDAD_NO_AUTORIZADA",
    );
    assert.equal(leerEntidadOperacion(almacenes), "one2credit");
    assert.equal(almacenes.sesion.datos.has(CLAVES_CACHE_CONSULTAS[0]), true);
  });

  test("el acceso heredado por API Key no puede cambiar de entidad", async () => {
    const almacenes = crearAlmacenes();
    guardarApiKey("clave", almacenes);
    assert.ok(almacenes.local.datos.has(CLAVE_API_KEY));
    await assert.rejects(
      cambiarEntidadDeSesion("horizonte", { almacenes }),
      (error) => esErrorAcceso(error) && error.codigo === CODIGO_CAMBIO_NO_DISPONIBLE,
    );
  });

  test("con «todas» en el login se opera sobre la entidad elegida, nunca sobre «todas»", async () => {
    const almacenes = conSesion("todas", ["one2credit", "horizonte"]);
    assert.equal(entidadParaPeticion(almacenes), "one2credit");
    await cambiarEntidadDeSesion("horizonte", { almacenes });
    assert.equal(entidadParaPeticion(almacenes), "horizonte");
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
