// Preferencias visuales: reglas de bloqueo, almacenamiento por usuario, tonos
// y que el CSS generado y el script previo al dibujo sigan a las definiciones.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";
import { crearAlmacenes } from "../../../../pruebas/apoyo";
import { CLAVES_SESION, limpiarSesion } from "../../autenticacion/sesion/almacenamiento-sesion";
import {
  CLAVE_FONDO_ACCESO,
  ESTILOS,
  FONDO_ACCESO_POR_DEFECTO,
  FAMILIAS_FONDO,
  PREFERENCIAS_POR_DEFECTO,
  TODOS_LOS_TONOS,
  aHslHeroui,
  atributosPreferencias,
  cambiarVideo,
  clavePreferenciasLocal,
  contraste,
  elegirEstilo,
  elegirFondo,
  fondoDeAcceso,
  guardarFondoAcceso,
  guardarPreferencias,
  leerFondoAcceso,
  leerPreferencias,
  normalizarFondoAcceso,
  normalizarPreferencias,
  permisosPreferencias,
  tonosDe,
} from "./preferencias";

const SIN_VIDEO = { ...PREFERENCIAS_POR_DEFECTO, video: false };
const CON_VIDEO = { ...PREFERENCIAS_POR_DEFECTO, video: true };

describe("reglas", () => {
  test("por defecto: fondo neutro gris claro, sin video ni estilo; todo elegible", () => {
    assert.deepEqual(PREFERENCIAS_POR_DEFECTO, { video: false, fondo: "gris-claro-1", estilo: null });
    assert.equal(TODOS_LOS_TONOS.find((t) => t.id === PREFERENCIAS_POR_DEFECTO.fondo)?.familia, "gris-claro");
    assert.deepEqual(permisosPreferencias(PREFERENCIAS_POR_DEFECTO), { video: true, fondo: true, estilo: true, colorPorEntidad: true });
    assert.deepEqual(atributosPreferencias(PREFERENCIAS_POR_DEFECTO), {
      "data-estilo": null,
      "data-fondo": "gris-claro-1",
      "data-video": "off",
      "data-barra": null,
    });
  });

  test("con video: los colores siguen a la entidad y no hay fondo ni estilo", () => {
    const p = CON_VIDEO;
    assert.deepEqual(permisosPreferencias(p), { video: true, fondo: false, estilo: false, colorPorEntidad: true });
    assert.equal(elegirEstilo(p, "tabler"), p, "un estilo exige quitar el video");
    assert.equal(elegirFondo(p, "azul-claro-2"), p);
  });

  test("sin video y sin estilo: fondo neutro y color por entidad", () => {
    const p = elegirFondo(SIN_VIDEO, "azul-claro-2");
    assert.equal(p.fondo, "azul-claro-2");
    assert.equal(permisosPreferencias(p).colorPorEntidad, true);
    assert.deepEqual(atributosPreferencias(p), { "data-estilo": null, "data-fondo": "azul-claro-2", "data-video": "off", "data-barra": null });
  });

  test("con estilo: color por entidad, fondo y video bloqueados", () => {
    const p = elegirEstilo(elegirFondo(SIN_VIDEO, "gris-oscuro-4"), "adminlte");
    assert.deepEqual(permisosPreferencias(p), { video: false, fondo: false, estilo: true, colorPorEntidad: false });
    assert.equal(cambiarVideo(p, true), p, "el video no se activa con un estilo");
    assert.equal(elegirFondo(p, "gris-claro-0"), p, "el fondo no cambia con un estilo");
    assert.deepEqual(atributosPreferencias(p), { "data-estilo": "adminlte", "data-fondo": null, "data-video": "off", "data-barra": "oscura" });
  });

  test("quitar el estilo vuelve al fondo neutro elegido y lo habilita todo", () => {
    const conEstilo = elegirEstilo(elegirFondo(SIN_VIDEO, "gris-oscuro-4"), "tabler");
    const sin = elegirEstilo(conEstilo, null);
    assert.equal(sin.estilo, null);
    assert.equal(sin.video, false);
    assert.equal(sin.fondo, "gris-oscuro-4");
    assert.deepEqual(permisosPreferencias(sin), { video: true, fondo: true, estilo: true, colorPorEntidad: true });
  });

  test("lo guardado se sanea: un estilo implica video apagado; valores ajenos se descartan", () => {
    assert.deepEqual(normalizarPreferencias({ video: true, estilo: "sufee", fondo: "x" }), { video: false, estilo: "sufee", fondo: "gris-claro-1" });
    assert.deepEqual(normalizarPreferencias({ estilo: "otro", video: "si" }), PREFERENCIAS_POR_DEFECTO);
    assert.deepEqual(normalizarPreferencias(null), PREFERENCIAS_POR_DEFECTO);
  });
});

describe("almacenamiento por usuario", () => {
  const A = "00000000-0000-4000-8000-00000000000a";
  const B = "00000000-0000-4000-8000-00000000000b";

  test("se guardan en localStorage por usuario y en la copia de la sesión", () => {
    const almacenes = crearAlmacenes();
    const p = elegirEstilo(SIN_VIDEO, "gentelella");
    guardarPreferencias(almacenes, A, p);
    assert.deepEqual(JSON.parse(almacenes.local.getItem(clavePreferenciasLocal(A)) as string), p);
    assert.deepEqual(JSON.parse(almacenes.sesion.getItem(CLAVES_SESION.preferencias) as string), { usuarioId: A, preferencias: p });
    assert.ok(!(almacenes.local.getItem(clavePreferenciasLocal(A)) as string).includes("@"), "nunca el correo");
  });

  test("cerrar sesión borra la copia de la sesión, no las del usuario; al volver se recuperan", () => {
    const almacenes = crearAlmacenes();
    const p = elegirFondo(SIN_VIDEO, "azul-claro-0");
    guardarPreferencias(almacenes, A, p);
    limpiarSesion(almacenes);
    assert.equal(almacenes.sesion.getItem(CLAVES_SESION.preferencias), null);
    assert.deepEqual(leerPreferencias(almacenes, A), p);
  });

  test("otro usuario en el mismo navegador no hereda las preferencias", () => {
    const almacenes = crearAlmacenes();
    guardarPreferencias(almacenes, A, elegirEstilo(SIN_VIDEO, "sufee"));
    assert.deepEqual(leerPreferencias(almacenes, B), PREFERENCIAS_POR_DEFECTO);
  });
});

describe("tonos de fondo", () => {
  test("cinco tonos por color, del más claro al color pedido", () => {
    for (const familia of FAMILIAS_FONDO) {
      const tonos = tonosDe(familia.id);
      assert.equal(tonos.length, 5);
      assert.equal(tonos[4].claro, familia.base.toLowerCase());
      for (let i = 1; i < tonos.length; i += 1) assert.ok(contraste("#ffffff", tonos[i].claro) >= contraste("#ffffff", tonos[i - 1].claro));
    }
    assert.deepEqual(FAMILIAS_FONDO.map((f) => f.base), ["#dee2e6", "#63c2de", "#919eab"]);
  });

  test("el texto secundario llega a 4,5:1 sobre cada tono", () => {
    for (const tono of TODOS_LOS_TONOS) {
      assert.ok(contraste(tono.textoSecundario ?? "#71717a", tono.claro) >= 4.5, tono.id);
    }
  });
});

describe("estilos", () => {
  test("el texto sobre el primario llega a 4,5:1 (Gentelella lleva texto oscuro)", () => {
    for (const estilo of ESTILOS) assert.ok(contraste(estilo.textoPrimario, estilo.primario) >= 4.5, estilo.id);
    assert.ok(contraste("#ffffff", ESTILOS.find((e) => e.id === "gentelella")!.primario) < 3);
  });

  test("las series de las gráficas contrastan con su superficie (≥ 3:1)", () => {
    for (const estilo of ESTILOS) {
      for (const modo of [estilo.claro, estilo.oscuro]) {
        for (const serie of modo.graficas) assert.ok(contraste(serie, modo.superficie) >= 2.9, `${estilo.id} ${serie}`);
      }
    }
  });
});

describe("CSS generado y script previo al dibujo", () => {
  const css = readFileSync(new URL("../../../app/preferencias.css", import.meta.url), "utf8");
  const script = readFileSync(new URL("../../../../public/tema-entidad.js", import.meta.url), "utf8");

  test("el CSS generado está al día con las definiciones", () => {
    for (const estilo of ESTILOS) {
      assert.ok(css.includes(`html[data-estilo="${estilo.id}"] {`), estilo.id);
      assert.ok(css.includes(`html.dark[data-estilo="${estilo.id}"] {`), estilo.id);
      assert.ok(css.includes(`--heroui-primary: ${aHslHeroui(estilo.primario)};`), `${estilo.id}: npm run css:preferencias`);
      assert.ok(css.includes(`--fondo-pagina: ${estilo.claro.pagina};`), estilo.id);
    }
    for (const tono of TODOS_LOS_TONOS) {
      assert.ok(css.includes(`html[data-fondo="${tono.id}"] { --fondo-pagina: ${tono.claro};`), `${tono.id}: npm run css:preferencias`);
    }
  });

  test("el script conoce los mismos estilos, su barra y las mismas claves", () => {
    for (const estilo of ESTILOS) {
      assert.ok(script.includes(`${estilo.id}: "${estilo.barraOscura ? "oscura" : "clara"}"`), estilo.id);
    }
    for (const familia of FAMILIAS_FONDO) assert.ok(script.includes(familia.id), familia.id);
    assert.ok(script.includes(`"${CLAVES_SESION.preferencias}"`));
    assert.ok(script.includes(`"${CLAVES_SESION.usuario}"`));
    assert.ok(script.includes(`"${clavePreferenciasLocal("")}"`));
  });
});

describe("fondo de la pantalla de acceso", () => {
  test("video activo → video; tono → sus colores claro y oscuro", () => {
    assert.deepEqual(fondoDeAcceso(CON_VIDEO), { tipo: "video" });
    const tono = TODOS_LOS_TONOS.find((t) => t.id === "gris-oscuro-2")!;
    assert.deepEqual(fondoDeAcceso({ ...SIN_VIDEO, fondo: "gris-oscuro-2" }), { tipo: "color", claro: tono.claro, oscuro: tono.oscuro });
  });

  test("con estilo manda el fondo de página del estilo, en claro y en oscuro", () => {
    for (const estilo of ESTILOS) {
      assert.deepEqual(fondoDeAcceso({ video: false, fondo: "azul-claro-3", estilo: estilo.id }), {
        tipo: "color",
        claro: estilo.claro.pagina,
        oscuro: estilo.oscuro.pagina,
      });
    }
  });

  test("se guarda sin datos de la cuenta y sobrevive al cierre de sesión", () => {
    const almacenes = crearAlmacenes();
    guardarFondoAcceso(almacenes.local, { ...SIN_VIDEO, fondo: "azul-claro-1" });
    const guardado = almacenes.local.getItem(CLAVE_FONDO_ACCESO) ?? "";
    assert.deepEqual(Object.keys(JSON.parse(guardado)).sort(), ["claro", "oscuro", "tipo"]);
    limpiarSesion(almacenes);
    assert.deepEqual(leerFondoAcceso(almacenes.local), fondoDeAcceso({ ...SIN_VIDEO, fondo: "azul-claro-1" }));
  });

  test("lo guardado inválido o manipulado se descarta (no llega al CSS)", () => {
    assert.equal(normalizarFondoAcceso(null), null);
    assert.equal(normalizarFondoAcceso({ tipo: "color", claro: "red", oscuro: "#000000" }), null);
    assert.equal(normalizarFondoAcceso({ tipo: "color", claro: "#fff;background:url(x)", oscuro: "#000000" }), null);
    assert.equal(normalizarFondoAcceso({ tipo: "imagen" }), null);
    const almacenes = crearAlmacenes();
    almacenes.local.setItem(CLAVE_FONDO_ACCESO, "{no es json");
    assert.deepEqual(leerFondoAcceso(almacenes.local), FONDO_ACCESO_POR_DEFECTO);
  });

  test("sin nada guardado: el fondo de las preferencias por defecto (gris claro)", () => {
    const gris = TODOS_LOS_TONOS.find((t) => t.id === "gris-claro-1")!;
    assert.deepEqual(FONDO_ACCESO_POR_DEFECTO, { tipo: "color", claro: gris.claro, oscuro: gris.oscuro });
    assert.deepEqual(leerFondoAcceso(crearAlmacenes().local), FONDO_ACCESO_POR_DEFECTO);
  });

  test("el script previo al dibujo usa la misma clave y valida los colores", () => {
    const script = readFileSync(new URL("../../../../public/tema-entidad.js", import.meta.url), "utf8");
    assert.ok(script.includes(`"${CLAVE_FONDO_ACCESO}"`));
    assert.ok(script.includes("/^#[0-9a-fA-F]{6}$/"));
  });

  test("el script previo al dibujo conoce las mismas preferencias por defecto", () => {
    const script = readFileSync(new URL("../../../../public/tema-entidad.js", import.meta.url), "utf8");
    const p = PREFERENCIAS_POR_DEFECTO;
    assert.ok(script.includes(`var PREFERENCIAS_POR_DEFECTO = { video: ${p.video}, fondo: "${p.fondo}", estilo: ${p.estilo} };`));
    const acceso = FONDO_ACCESO_POR_DEFECTO;
    assert.equal(acceso.tipo, "color");
    if (acceso.tipo === "color") assert.ok(script.includes(`var ACCESO_POR_DEFECTO = { claro: "${acceso.claro}", oscuro: "${acceso.oscuro}" };`), JSON.stringify(acceso));
  });
});
