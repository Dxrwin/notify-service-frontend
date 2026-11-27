// El título y la paleta dependen de la entidad: si esto falla, el usuario ve
// el nombre o los colores de una entidad que no es la suya.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";
import { CLAVES_SESION } from "../../autenticacion/sesion/almacenamiento-sesion";
import { CODIGOS_ENTIDAD } from "../../../types/autenticacion";
import {
  ATRIBUTO_ENTIDAD,
  ENTIDAD_POR_DEFECTO,
  NOMBRES_ENTIDAD,
  aplicarTemaEntidad,
  nombreVisibleEntidad,
  tituloDashboard,
} from "./tema-entidad";

/** Mínimo de HTMLElement que usa `aplicarTemaEntidad`. */
function raizFalsa() {
  const atributos = new Map<string, string>();
  return {
    atributos,
    setAttribute(nombre: string, valor: string) {
      atributos.set(nombre, valor);
    },
  };
}

describe("nombre y título por entidad", () => {
  test("cada código del contrato tiene nombre de marca", () => {
    for (const codigo of CODIGOS_ENTIDAD) {
      assert.equal(typeof NOMBRES_ENTIDAD[codigo], "string");
      assert.ok(NOMBRES_ENTIDAD[codigo].length > 0);
    }
  });

  test("el título lleva el nombre de la entidad en uso", () => {
    assert.equal(tituloDashboard("horizonte"), "Dashboard Horizonte");
    assert.equal(tituloDashboard("coopreser"), "Dashboard Coopreser");
    assert.equal(tituloDashboard("one2credit"), "Dashboard One2Credit");
  });

  test("sin entidad resuelta se muestra la marca por defecto", () => {
    assert.equal(nombreVisibleEntidad(null), NOMBRES_ENTIDAD[ENTIDAD_POR_DEFECTO]);
    assert.equal(tituloDashboard(null), "Dashboard One2Credit");
  });
});

describe("marca del documento", () => {
  test("escribe el código de la entidad en la raíz", () => {
    const raiz = raizFalsa();
    aplicarTemaEntidad("horizonte", raiz as unknown as HTMLElement);

    assert.equal(raiz.atributos.get(ATRIBUTO_ENTIDAD), "horizonte");
  });

  test("sin entidad vuelve a la paleta por defecto, no se queda la anterior", () => {
    const raiz = raizFalsa();
    aplicarTemaEntidad("horizonte", raiz as unknown as HTMLElement);
    aplicarTemaEntidad(null, raiz as unknown as HTMLElement);

    assert.equal(raiz.atributos.get(ATRIBUTO_ENTIDAD), ENTIDAD_POR_DEFECTO);
  });

  test("sin raíz no revienta", () => {
    assert.doesNotThrow(() => aplicarTemaEntidad("horizonte", null));
  });
});

describe("script previo al primer dibujo", () => {
  // `public/tema-entidad.js` corre antes que React y no puede importar nada,
  // así que repite la clave y los códigos. Si aquí se desincroniza, la página
  // arranca con la paleta de otra entidad hasta que hidrata.
  const script = readFileSync(new URL("../../../../public/tema-entidad.js", import.meta.url), "utf8");

  test("usa la misma clave de almacenamiento", () => {
    assert.ok(script.includes(CLAVES_SESION.entidadOperacion));
  });

  test("conoce todos los códigos del contrato", () => {
    for (const codigo of CODIGOS_ENTIDAD) assert.ok(script.includes(`"${codigo}"`), codigo);
  });

  test("escribe el mismo atributo y la misma entidad por defecto", () => {
    assert.ok(script.includes(`"${ATRIBUTO_ENTIDAD}"`));
    assert.ok(script.includes(`"${ENTIDAD_POR_DEFECTO}"`));
  });
});
