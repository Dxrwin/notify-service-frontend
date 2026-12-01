// «Restablecer login»: query, validación de respuestas, decisiones de error y
// quién ve la acción. Datos sintéticos; no se toca ningún backend real.
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, test } from "node:test";
import { BASE_PRUEBA, simularFetch, usarBaseDePrueba } from "../../../pruebas/apoyo";
import { esErrorAcceso } from "../api/normalizar-error";
import { CAPACIDAD, CAPACIDADES_BASE, tieneCapacidad } from "../autenticacion/capacidades/capacidades";
import { resumirAcceso } from "./acceso/permisos";
import {
  esAccesoLogin,
  esLoginRestablecido,
  esPaginaAccesos,
  listarAccesosLogin,
  normalizarErrorConfiguracion,
  restablecerLoginUsuario,
  type DependenciasConfiguracion,
} from "./api/api-configuracion";
import { decidirErrorConfiguracion } from "./api/errores-configuracion";
import {
  construirParametrosAccesosLogin,
  filtrosDesdeControlesAcceso,
  hayFiltrosAccesoActivos,
  necesitaRestablecimiento,
} from "./usuarios/filtros-accesos-login";

const ID = "11111111-1111-4111-8111-111111111111";

const ACCESO = {
  id: ID,
  nombre: "Persona de prueba",
  correo: "persona@example.com",
  codigo_rol: "personal",
  intentos_login: 3,
  login_contrasena_bloqueado: 1,
};

const PAGINA = { elementos: [ACCESO], pagina: 1, tamano: 20, total: 1 };

const RESTABLECIDO = {
  mensaje: "El acceso por contraseña fue restablecido.",
  usuario_id: ID,
  intentos_login: 0,
  login_contrasena_bloqueado: 0,
};

describe("filtros del listado", () => {
  test("una búsqueda vacía no se envía", () => {
    assert.equal(construirParametrosAccesosLogin({ pagina: 1, tamano: 20 }), "pagina=1&tamano=20");
    assert.equal(construirParametrosAccesosLogin({ pagina: 1, tamano: 20, buscar: "   " }), "pagina=1&tamano=20");
  });

  test("bloqueado=0 sí se envía: 0 es un valor, no «vacío»", () => {
    assert.match(construirParametrosAccesosLogin({ pagina: 2, tamano: 10, bloqueado: 0 }), /bloqueado=0/);
    assert.match(construirParametrosAccesosLogin({ pagina: 1, tamano: 10, bloqueado: 1 }), /bloqueado=1/);
  });

  test("la búsqueda se recorta a 100 caracteres", () => {
    const consulta = construirParametrosAccesosLogin({ pagina: 1, tamano: 20, buscar: "a".repeat(140) });
    assert.equal(new URLSearchParams(consulta).get("buscar")?.length, 100);
  });

  test("los controles se traducen al parámetro del contrato", () => {
    assert.equal(filtrosDesdeControlesAcceso({ buscar: "", estado: "todos" }, 1, 20).bloqueado, undefined);
    assert.equal(filtrosDesdeControlesAcceso({ buscar: "", estado: "bloqueados" }, 1, 20).bloqueado, 1);
    assert.equal(filtrosDesdeControlesAcceso({ buscar: "", estado: "disponibles" }, 1, 20).bloqueado, 0);
    assert.equal(filtrosDesdeControlesAcceso({ buscar: " ana ", estado: "todos" }, 0, 20).buscar, "ana");
    // Una página inválida nunca sale hacia el backend.
    assert.equal(filtrosDesdeControlesAcceso({ buscar: "", estado: "todos" }, 0, 20).pagina, 1);
  });

  test("hay filtros activos con búsqueda o estado elegido", () => {
    assert.equal(hayFiltrosAccesoActivos({ buscar: "", estado: "todos" }), false);
    assert.equal(hayFiltrosAccesoActivos({ buscar: "ana", estado: "todos" }), true);
    assert.equal(hayFiltrosAccesoActivos({ buscar: "", estado: "bloqueados" }), true);
  });

  test("sin intentos y disponible no hay nada que restablecer", () => {
    assert.equal(necesitaRestablecimiento({ intentos_login: 0, login_contrasena_bloqueado: 0 }), false);
    assert.equal(necesitaRestablecimiento({ intentos_login: 1, login_contrasena_bloqueado: 0 }), true);
    assert.equal(necesitaRestablecimiento({ intentos_login: 0, login_contrasena_bloqueado: 1 }), true);
  });
});

describe("validación de respuestas", () => {
  test("acepta el elemento del contrato", () => {
    assert.equal(esAccesoLogin(ACCESO), true);
    assert.equal(esPaginaAccesos(PAGINA), true);
  });

  test("una página vacía es válida: no es un error", () => {
    assert.equal(esPaginaAccesos({ elementos: [], pagina: 3, tamano: 20, total: 0 }), true);
  });

  test("rechaza lo que no cumple el contrato", () => {
    assert.equal(esAccesoLogin({ ...ACCESO, codigo_rol: "superAdmin" }), false);
    assert.equal(esAccesoLogin({ ...ACCESO, login_contrasena_bloqueado: true }), false);
    assert.equal(esAccesoLogin({ ...ACCESO, intentos_login: -1 }), false);
    assert.equal(esAccesoLogin({ ...ACCESO, correo: undefined }), false);
    assert.equal(esPaginaAccesos({ ...PAGINA, total: "1" }), false);
  });

  test("la confirmación debe traer el estado final en cero", () => {
    assert.equal(esLoginRestablecido(RESTABLECIDO), true);
    assert.equal(esLoginRestablecido({ ...RESTABLECIDO, intentos_login: 2 }), false);
    assert.equal(esLoginRestablecido({ ...RESTABLECIDO, login_contrasena_bloqueado: 1 }), false);
  });
});

describe("peticiones", () => {
  let restaurarBase: (() => void) | null = null;
  let restaurar: (() => void) | null = null;

  beforeEach(() => {
    restaurarBase = usarBaseDePrueba();
  });

  afterEach(() => {
    restaurarBase?.();
    restaurarBase = null;
    restaurar?.();
    restaurar = null;
  });

  const dependencias = (cambios: Partial<DependenciasConfiguracion> = {}): DependenciasConfiguracion => ({
    obtenerToken: async () => "jwt-1",
    renovar: async () => "jwt-2",
    hayApiKey: () => false,
    sesionSigueGuardada: () => true,
    ...cambios,
  });

  function simular(respuestas: Parameters<typeof simularFetch>[0]) {
    const simulador = simularFetch(respuestas);
    restaurar = simulador.restaurar;
    return simulador.llamadas;
  }

  test("el listado va con JWT, sin X-Entidad y con los filtros en la query", async () => {
    const llamadas = simular([{ estado: 200, cuerpo: PAGINA }]);
    const pagina = await listarAccesosLogin(
      { pagina: 2, tamano: 10, buscar: "ana", bloqueado: 1 },
      undefined,
      dependencias(),
    );

    assert.equal(
      llamadas[0].url,
      `${BASE_PRUEBA}/v1/configuracion/usuarios/acceso-login?pagina=2&tamano=10&bloqueado=1&buscar=ana`,
    );
    assert.equal(llamadas[0].metodo, "GET");
    assert.equal(llamadas[0].cabeceras.Authorization, "Bearer jwt-1");
    for (const prohibida of ["X-Entidad", "X-Request-ID", "x-api-key"]) {
      assert.equal(llamadas[0].cabeceras[prohibida], undefined, prohibida);
    }
    assert.equal(pagina.elementos[0].intentos_login, 3);
  });

  test("el restablecimiento es un POST sin cuerpo", async () => {
    const llamadas = simular([{ estado: 200, cuerpo: RESTABLECIDO }]);
    const resultado = await restablecerLoginUsuario(ID, dependencias());

    assert.equal(llamadas[0].metodo, "POST");
    assert.equal(llamadas[0].url, `${BASE_PRUEBA}/v1/configuracion/usuarios/${ID}/restablecer-login`);
    assert.equal(llamadas[0].cuerpoTexto, null);
    assert.equal(llamadas[0].cabeceras["X-Entidad"], undefined);
    assert.equal(resultado.login_contrasena_bloqueado, 0);
  });

  test("con API Key heredada no sale ninguna petición", async () => {
    const llamadas = simular([{ estado: 200, cuerpo: RESTABLECIDO }]);
    await assert.rejects(
      restablecerLoginUsuario(ID, dependencias({ hayApiKey: () => true })),
      (error: unknown) => esErrorAcceso(error) && error.estado === 403,
    );
    assert.equal(llamadas.length, 0);
  });

  test("una respuesta fuera de contrato no se pinta a medias", async () => {
    simular([{ estado: 200, cuerpo: { mensaje: "ok", usuario_id: ID, intentos_login: 2, login_contrasena_bloqueado: 0 } }]);
    await assert.rejects(restablecerLoginUsuario(ID, dependencias()), (error: unknown) => esErrorAcceso(error));
  });
});

describe("errores", () => {
  /** El mismo error que produce el cliente ante una respuesta del backend. */
  const errorAcceso = (estado: number, codigo = "PERMISO_DENEGADO") =>
    normalizarErrorConfiguracion(estado, {
      codigo,
      mensaje: "No tiene permisos para esta operación.",
      detalles: null,
    });

  test("401 vuelve al login en las dos operaciones", () => {
    for (const operacion of ["accesos_login", "restablecer_login"] as const) {
      assert.equal(decidirErrorConfiguracion(errorAcceso(401, "ACCESO_NO_AUTORIZADO"), operacion).accion, "cerrar_sesion");
    }
  });

  test("403 retira la acción y refresca, sin cerrar Configuración", () => {
    for (const operacion of ["accesos_login", "restablecer_login"] as const) {
      const decision = decidirErrorConfiguracion(errorAcceso(403), operacion);
      assert.equal(decision.accion, "refrescar");
      assert.equal(decision.retirarAccion, true);
      assert.notEqual(decision.accion, "bloquear_modulo");
      assert.doesNotMatch(decision.mensaje, /superadministrador/i);
    }
  });

  test("404 informa que la cuenta no está disponible y refresca", () => {
    const decision = decidirErrorConfiguracion(errorAcceso(404, "RECURSO_NO_ENCONTRADO"), "restablecer_login");
    assert.equal(decision.accion, "refrescar");
    assert.match(decision.titulo, /no está disponible/i);
  });

  test("422 no reenvía la selección: vuelve a leer la lista", () => {
    const decision = decidirErrorConfiguracion(errorAcceso(422, "ENTRADA_INVALIDA"), "restablecer_login");
    assert.equal(decision.accion, "refrescar");
    assert.match(decision.mensaje, /no es válida/i);
  });

  test("un 500 en el restablecimiento pide verificar antes de repetir", () => {
    const decision = decidirErrorConfiguracion(errorAcceso(500, "ERROR_PERSISTENCIA"), "restablecer_login");
    assert.equal(decision.verificarAntesDeReintentar, true);
    assert.equal(decision.accion, "refrescar");
  });

  test("ningún mensaje expone identificadores ni credenciales", () => {
    for (const estado of [401, 403, 404, 422, 500]) {
      for (const operacion of ["accesos_login", "restablecer_login"] as const) {
        const texto = JSON.stringify(decidirErrorConfiguracion(errorAcceso(estado), operacion));
        assert.ok(!texto.includes(ID), `${estado} ${operacion}`);
        assert.doesNotMatch(texto, /token|jwt|contraseñ[ao]s? nueva|api key/i);
      }
    }
  });
});

describe("quién ve la acción", () => {
  const base = [...CAPACIDADES_BASE, CAPACIDAD.restablecerLogin];

  test("admin y superAdmin con la capacidad: sí", () => {
    for (const rol of ["admin", "superAdmin"] as const) {
      assert.equal(
        tieneCapacidad({ tipo: "conocidas", rol, capacidades: base }, CAPACIDAD.restablecerLogin),
        true,
        rol,
      );
    }
  });

  test("personal no la ve ni aunque apareciera en sus permisos", () => {
    assert.equal(
      tieneCapacidad({ tipo: "conocidas", rol: "personal", capacidades: base }, CAPACIDAD.restablecerLogin),
      false,
    );
  });

  test("sin la capacidad en los permisos efectivos: no", () => {
    assert.equal(
      tieneCapacidad({ tipo: "conocidas", rol: "admin", capacidades: [...CAPACIDADES_BASE] }, CAPACIDAD.restablecerLogin),
      false,
    );
  });

  test("API Key heredada, sesión sin permisos y sin sesión: no", () => {
    assert.equal(tieneCapacidad({ tipo: "heredado", capacidades: CAPACIDADES_BASE }, CAPACIDAD.restablecerLogin), false);
    assert.equal(tieneCapacidad({ tipo: "desconocidas", rol: "admin" }, CAPACIDAD.restablecerLogin), false);
    assert.equal(tieneCapacidad({ tipo: "sin_sesion" }, CAPACIDAD.restablecerLogin), false);
  });

  test("un comodín no concede la acción", () => {
    assert.equal(
      tieneCapacidad({ tipo: "conocidas", rol: "admin", capacidades: ["*"] }, CAPACIDAD.restablecerLogin),
      false,
    );
  });

  test("el resumen del rol la muestra en admin y superAdmin, no en personal", () => {
    const capacidades = (rol: string) => {
      const resumen = resumirAcceso(rol);
      return resumen.tipo === "desconocido" ? [] : resumen.capacidades;
    };
    assert.ok(capacidades("admin").includes(CAPACIDAD.restablecerLogin));
    assert.ok(capacidades("superAdmin").includes(CAPACIDAD.restablecerLogin));
    assert.ok(!capacidades("personal").includes(CAPACIDAD.restablecerLogin));
  });
});
