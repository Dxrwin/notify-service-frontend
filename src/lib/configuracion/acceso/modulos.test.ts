// Módulos y acciones visibles según las capacidades efectivas
// (lib/autenticacion/capacidades/capacidades.ts y lib/configuracion/acceso/modulos.ts).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";
import { crearAlmacenes, respuestaToken } from "../../../../pruebas/apoyo";
import { esRespuestaToken } from "../../api/autenticacion-api";
import { guardarApiKey, guardarSesion } from "../../autenticacion/sesion/almacenamiento-sesion";
import {
  CAPACIDAD,
  capacidadesDeUsuario,
  leerCapacidades,
  tieneCapacidad,
  type EstadoCapacidades,
} from "../../autenticacion/capacidades/capacidades";
import { moduloDeRuta, modulosVisibles, rutaInicial } from "./modulos";

const BASE = [
  "kuenta:consultar",
  "catalogos:consultar",
  "notificaciones:enviar",
  "configuracion_operativa:gestionar",
  "cuenta:gestionar",
];
const ADMINISTRACION = ["usuarios:gestionar", "roles:gestionar", "entidades:gestionar"];

const conocidas = (rol: "personal" | "admin" | "superAdmin", capacidades: string[]): EstadoCapacidades => ({
  tipo: "conocidas",
  rol,
  capacidades,
});

describe("módulos según permisos efectivos", () => {
  test("personal con permisos_rol vacío ve Dashboard, Comercial y Notificar en cualquier entidad", () => {
    const estado = capacidadesDeUsuario({ rol: "personal", permisos_efectivos: BASE });
    assert.deepEqual(modulosVisibles(estado), ["dashboard", "comercial", "notificar"]);
    assert.equal(tieneCapacidad(estado, CAPACIDAD.enviarNotificaciones), true);
  });

  test("las preferencias antiguas modulo:… no ocultan capacidades base", () => {
    const estado = capacidadesDeUsuario({ rol: "personal", permisos_efectivos: BASE });
    // permisos_rol no interviene: sólo cuentan los efectivos.
    assert.deepEqual(modulosVisibles(estado), ["dashboard", "comercial", "notificar"]);
  });

  test("sólo con envío se ve Notificar; sin consulta no se ven Dashboard ni Comercial", () => {
    assert.deepEqual(modulosVisibles(conocidas("personal", ["notificaciones:enviar"])), ["notificar"]);
    assert.deepEqual(modulosVisibles(conocidas("personal", [])), []);
  });

  test("una respuesta antigua sin permisos_efectivos no inventa nada", () => {
    const estado = capacidadesDeUsuario({ rol: "superAdmin" });
    assert.equal(estado.tipo, "desconocidas");
    assert.deepEqual(modulosVisibles(estado), []);
    assert.equal(tieneCapacidad(estado, CAPACIDAD.gestionarUsuarios), false);
  });

  test("la API Key heredada conserva sus acciones empresariales, nunca la administración ni la cuenta", () => {
    const almacenes = crearAlmacenes();
    guardarApiKey("clave", almacenes);
    const estado = leerCapacidades(almacenes);
    assert.equal(estado.tipo, "heredado");
    assert.deepEqual(modulosVisibles(estado), ["dashboard", "comercial", "notificar"]);
    assert.equal(tieneCapacidad(estado, CAPACIDAD.enviarNotificaciones), true);
    assert.equal(tieneCapacidad(estado, CAPACIDAD.gestionarUsuarios), false);
    assert.equal(tieneCapacidad(estado, CAPACIDAD.gestionarCuenta), false);
  });
});

describe("administración", () => {
  test("sólo superAdmin con usuarios:gestionar en los efectivos", () => {
    assert.equal(tieneCapacidad(conocidas("superAdmin", [...BASE, ...ADMINISTRACION]), CAPACIDAD.gestionarUsuarios), true);
    assert.equal(tieneCapacidad(conocidas("superAdmin", BASE), CAPACIDAD.gestionarUsuarios), false);
  });

  test("ni admin ni personal la obtienen aunque el backend la enviara", () => {
    assert.equal(tieneCapacidad(conocidas("admin", [...BASE, ...ADMINISTRACION]), CAPACIDAD.gestionarUsuarios), false);
    assert.equal(tieneCapacidad(conocidas("personal", [...BASE, ...ADMINISTRACION]), CAPACIDAD.gestionarRoles), false);
  });

  test("un comodín no habilita nada", () => {
    const estado = conocidas("superAdmin", ["*"]);
    assert.equal(tieneCapacidad(estado, CAPACIDAD.gestionarUsuarios), false);
    assert.equal(tieneCapacidad(estado, CAPACIDAD.consultarKuenta), false);
  });
});

describe("sesión guardada", () => {
  test("login y renovación sustituyen las capacidades", () => {
    const almacenes = crearAlmacenes();
    const token = respuestaToken();
    guardarSesion({ ...token, usuario: { ...token.usuario, permisos_efectivos: ["kuenta:consultar"] } }, { almacenes });
    assert.deepEqual(modulosVisibles(leerCapacidades(almacenes)), ["dashboard", "comercial", "notificar"]);
    guardarSesion({ ...token, usuario: { ...token.usuario, permisos_efectivos: BASE } }, { almacenes });
    assert.equal(tieneCapacidad(leerCapacidades(almacenes), CAPACIDAD.enviarNotificaciones), true);
  });

  test("el contrato del login se acepta con y sin capacidades", () => {
    const base = respuestaToken();
    assert.ok(esRespuestaToken(base));
    assert.ok(esRespuestaToken({ ...base, usuario: { ...base.usuario, permisos_efectivos: BASE, permisos_rol: [] } }));
  });
});

describe("rutas", () => {
  test("cada ruta pertenece a su módulo", () => {
    assert.equal(moduloDeRuta("/main-menu/dashboard"), "dashboard");
    assert.equal(moduloDeRuta("/main-menu/comercial"), "comercial");
    assert.equal(moduloDeRuta("/main-menu/notificar"), "notificar");
    assert.equal(moduloDeRuta("/main-menu/configuracion"), null);
    assert.equal(moduloDeRuta("/main-menu"), null);
    assert.equal(moduloDeRuta("/main-menu/dashboardx"), null);
  });

  test("tras el acceso se entra al primer módulo visible", () => {
    assert.equal(rutaInicial(["dashboard", "comercial"]), "/main-menu/dashboard");
    assert.equal(rutaInicial(["notificar"]), "/main-menu/notificar");
    assert.equal(rutaInicial([]), "/main-menu");
  });

  test("el acceso no se desvía al cambio de contraseña", () => {
    const fuente = readFileSync(new URL("../../../components/autenticacion/hooks/use-flujo-acceso.ts", import.meta.url), "utf8");
    assert.ok(!fuente.includes('despachar({ tipo: "cambio_contrasena_requerido"'));
  });
});

describe("barra lateral antes del primer dibujo", () => {
  test("el script previo usa la misma clave que el estado de la barra", () => {
    const script = readFileSync(new URL("../../../../public/tema-entidad.js", import.meta.url), "utf8");
    const estado = readFileSync(new URL("../../../components/sidenav/estado-barra.ts", import.meta.url), "utf8");
    const clave = /CLAVE_BARRA_LATERAL = "([^"]+)"/.exec(estado)?.[1];
    assert.ok(clave);
    assert.ok(script.includes(`"${clave}"`));
    assert.ok(script.includes('"data-barra-lateral"'));
  });
});
