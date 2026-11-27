import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { crearAlmacenes, respuestaToken } from "../../../../pruebas/apoyo";
import {
  CLAVES_SESION,
  guardarApiKey,
  guardarSesion,
  limpiarSesion,
} from "../sesion/almacenamiento-sesion";
import {
  cancelarPeticionesEmpresariales,
  entidadParaPeticion,
  leerEntidadActiva,
  leerEntidadesDisponibles,
  leerEntidadOperacion,
  obtenerGeneracion,
  registrarPeticionEmpresarial,
} from "./entidad-activa";

const AHORA = 1_800_000_000_000;

function conSesion(
  entidadActiva: "one2credit" | "horizonte" | "coopreser" | "todas",
  disponibles: Array<"one2credit" | "horizonte" | "coopreser">,
) {
  const almacenes = crearAlmacenes();
  const token = respuestaToken();
  guardarSesion(
    {
      ...token,
      usuario: {
        ...token.usuario,
        entidad_activa: entidadActiva,
        entidades_disponibles: disponibles,
      },
    },
    { ahora: AHORA, almacenes },
  );
  return almacenes;
}

describe("entidad guardada al iniciar sesión", () => {
  test("una entidad concreta queda como activa y como entidad de operación", () => {
    const almacenes = conSesion("horizonte", ["one2credit", "horizonte"]);
    assert.equal(almacenes.sesion.datos.get(CLAVES_SESION.entidadActiva), "horizonte");
    assert.equal(almacenes.sesion.datos.get(CLAVES_SESION.entidadOperacion), "horizonte");
    assert.equal(leerEntidadActiva(almacenes), "horizonte");
    // El selector se construye con esto, no con el JWT.
    assert.deepEqual(leerEntidadesDisponibles(almacenes), ["one2credit", "horizonte"]);
  });

  test('"todas" guarda la selección y toma la primera entidad disponible', () => {
    const almacenes = conSesion("todas", ["one2credit", "horizonte"]);
    assert.equal(almacenes.sesion.datos.get(CLAVES_SESION.entidadActiva), "todas");
    assert.equal(leerEntidadOperacion(almacenes), "one2credit");
  });

  test('una renovación de "todas" no deshace la entidad en uso', () => {
    const almacenes = conSesion("todas", ["one2credit", "horizonte"]);
    almacenes.sesion.setItem(CLAVES_SESION.entidadOperacion, "horizonte");

    const token = respuestaToken();
    guardarSesion(
      {
        ...token,
        token_acceso: "acceso-2",
        usuario: {
          ...token.usuario,
          entidad_activa: "todas",
          entidades_disponibles: ["one2credit", "horizonte"],
        },
      },
      { ahora: AHORA + 60_000, almacenes },
    );
    assert.equal(leerEntidadOperacion(almacenes), "horizonte");
  });

  test("si la entidad en uso deja de estar autorizada se vuelve a la primera", () => {
    const almacenes = conSesion("todas", ["one2credit", "horizonte"]);
    almacenes.sesion.setItem(CLAVES_SESION.entidadOperacion, "horizonte");

    const token = respuestaToken();
    guardarSesion(
      {
        ...token,
        usuario: {
          ...token.usuario,
          entidad_activa: "todas",
          entidades_disponibles: ["coopreser"],
        },
      },
      { ahora: AHORA, almacenes },
    );
    assert.equal(leerEntidadOperacion(almacenes), "coopreser");
  });

  test("un cambio de entidad confirmado reemplaza activa y operación", () => {
    const almacenes = conSesion("one2credit", ["one2credit", "horizonte"]);
    const token = respuestaToken();

    // Lo que devuelve POST /v1/autenticacion/cambiar-entidad.
    guardarSesion(
      {
        ...token,
        token_acceso: "acceso-rotado",
        token_renovacion: "renovacion-rotada",
        usuario: {
          ...token.usuario,
          entidad_activa: "horizonte",
          entidades_disponibles: ["one2credit", "horizonte"],
        },
      },
      { ahora: AHORA + 1_000, almacenes },
    );

    assert.equal(leerEntidadActiva(almacenes), "horizonte");
    assert.equal(leerEntidadOperacion(almacenes), "horizonte");
    assert.equal(entidadParaPeticion(almacenes), "horizonte");
  });

  test("cerrar la sesión borra las dos claves de entidad", () => {
    const almacenes = conSesion("horizonte", ["horizonte"]);
    limpiarSesion(almacenes);
    assert.equal(almacenes.sesion.datos.has(CLAVES_SESION.entidadActiva), false);
    assert.equal(almacenes.sesion.datos.has(CLAVES_SESION.entidadOperacion), false);
    assert.equal(entidadParaPeticion(almacenes), null);
  });
});

describe("cabecera X-Entidad que corresponde a cada petición", () => {
  test("sin sesión no se envía nada", () => {
    assert.equal(entidadParaPeticion(crearAlmacenes()), null);
  });

  test("sesión con entidad concreta: se envía esa entidad", () => {
    assert.equal(entidadParaPeticion(conSesion("coopreser", ["coopreser"])), "coopreser");
  });

  test('sesión "todas" con entidad en uso: se envía esa, nunca "todas"', () => {
    const almacenes = conSesion("todas", ["one2credit", "horizonte"]);
    almacenes.sesion.setItem(CLAVES_SESION.entidadOperacion, "horizonte");
    const enviada = entidadParaPeticion(almacenes);
    assert.equal(enviada, "horizonte");
    assert.notEqual(enviada, "todas");
  });

  test('sesión "todas" sin entidad en uso: se omite y el backend agrega', () => {
    const almacenes = crearAlmacenes();
    almacenes.sesion.setItem(CLAVES_SESION.entidadActiva, "todas");
    assert.equal(entidadParaPeticion(almacenes), null);
  });

  test("con API Key heredada no se envía, porque el backend fuerza One2Credit", () => {
    const almacenes = conSesion("horizonte", ["horizonte"]);
    guardarApiKey("clave-heredada", almacenes);
    assert.equal(entidadParaPeticion(almacenes), null);
  });
});

describe("peticiones en vuelo", () => {
  test("cancelar aborta las registradas y vacía el registro", () => {
    const primera = new AbortController();
    const segunda = new AbortController();
    registrarPeticionEmpresarial(primera);
    registrarPeticionEmpresarial(segunda);

    cancelarPeticionesEmpresariales();
    assert.equal(primera.signal.aborted, true);
    assert.equal(segunda.signal.aborted, true);

    // Ya no quedan registradas: una segunda cancelación no toca nada nuevo.
    const tercera = new AbortController();
    cancelarPeticionesEmpresariales();
    assert.equal(tercera.signal.aborted, false);
  });

  test("soltar una petición terminada la saca del registro", () => {
    const controlador = new AbortController();
    const soltar = registrarPeticionEmpresarial(controlador);
    soltar();

    cancelarPeticionesEmpresariales();
    assert.equal(controlador.signal.aborted, false);
  });

  test("la generación no cambia sola", () => {
    assert.equal(obtenerGeneracion(), obtenerGeneracion());
  });
});
