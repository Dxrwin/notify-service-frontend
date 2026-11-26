// Reglas de la pantalla de Configuración que no necesitan red ni navegador.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { ErrorAcceso } from "../api/normalizar-error";
import type { EstadoEntidad, RolConfiguracion, UsuarioAdministrado } from "../../types/configuracion";
import { decidirErrorConfiguracion } from "./errores-configuracion";
import { formatearFecha, formatearUltimoAcceso } from "./fechas";
import {
  CONTROLES_INICIALES,
  construirParametrosUsuarios,
  filtrosDesdeControles,
  hayFiltrosActivos,
  paginaAjustada,
  rangoMostrado,
} from "./filtros-usuarios";
import {
  calcularCambios,
  cuerpoCreacion,
  hayCambios,
  revocaSesion,
  validarCreacion,
  validarEntidades,
  validarRestablecimiento,
  valoresEdicionDesde,
} from "./formularios-usuario";
import {
  mismosPermisosEfectivos,
  nombreRol,
  permisosAEnviar,
  resumirPermisos,
  rolesAsignables,
} from "./permisos";

const ROLES: RolConfiguracion[] = [
  { codigo: "superAdmin", nombre: "Superadministrador", permisos: ["*"], activo: 1 },
  { codigo: "admin", nombre: "Administrador", permisos: ["kuenta:consultar", "notificaciones:enviar"], activo: 1 },
  { codigo: "personal", nombre: "Personal", permisos: ["kuenta:consultar", "inventado:algo"], activo: 1 },
];

const CATALOGO: EstadoEntidad[] = [
  { codigo: "one2credit", nombre: "One2Credit", activo: 1, integracion_configurada: true, usuarios_asignados: 8 },
  { codigo: "horizonte", nombre: "Horizonte SAS", activo: 1, integracion_configurada: true, usuarios_asignados: 5 },
  { codigo: "coopreser", nombre: "Coopreser", activo: 0, integracion_configurada: false, usuarios_asignados: 0 },
];

const USUARIO: UsuarioAdministrado = {
  id: "00000000-0000-4000-8000-000000000001",
  correo: "persona@ejemplo.com",
  nombre: "Usuario de prueba",
  codigo_rol: "personal",
  entidades: ["horizonte"],
  activo: 1,
  ultimo_acceso: null,
  cambio_contrasena_obligatorio: 1,
  fecha_creacion: "2026-11-19T15:00:00",
  fecha_actualizacion: "2026-11-19T15:00:00",
};

describe("filtros", () => {
  test("«Todos» se omite y activo=0 se conserva", () => {
    const filtros = filtrosDesdeControles({ ...CONTROLES_INICIALES, estado: "inactivos" }, 1, 20);
    assert.equal(construirParametrosUsuarios(filtros), "pagina=1&tamano=20&activo=0");
  });

  test("nunca envía rol=todos, activo= ni entidad=todas", () => {
    const query = construirParametrosUsuarios(filtrosDesdeControles(CONTROLES_INICIALES, 1, 20));
    assert.equal(query, "pagina=1&tamano=20");
  });

  test("la búsqueda se recorta y una de solo espacios no se envía", () => {
    const con = filtrosDesdeControles({ ...CONTROLES_INICIALES, buscar: "  persona " }, 1, 20);
    assert.match(construirParametrosUsuarios(con), /buscar=persona$/);
    const vacia = filtrosDesdeControles({ ...CONTROLES_INICIALES, buscar: "   " }, 1, 20);
    assert.doesNotMatch(construirParametrosUsuarios(vacia), /buscar/);
  });

  test("todos los filtros a la vez", () => {
    const filtros = filtrosDesdeControles(
      { buscar: "persona", estado: "activos", rol: "personal", entidad: "horizonte" },
      2,
      50,
    );
    assert.equal(
      construirParametrosUsuarios(filtros),
      "pagina=2&tamano=50&rol=personal&activo=1&entidad=horizonte&buscar=persona",
    );
  });

  test("detecta si hay filtros para distinguir «sin usuarios» de «sin coincidencias»", () => {
    assert.equal(hayFiltrosActivos(CONTROLES_INICIALES), false);
    assert.equal(hayFiltrosActivos({ ...CONTROLES_INICIALES, rol: "admin" }), true);
  });

  test("una página fuera del total se reajusta a la última con datos", () => {
    assert.equal(paginaAjustada({ elementos: [], pagina: 4, tamano: 20, total: 41 }), 3);
    assert.equal(paginaAjustada({ elementos: [], pagina: 1, tamano: 20, total: 0 }), null);
    assert.equal(paginaAjustada({ elementos: [USUARIO], pagina: 2, tamano: 20, total: 21 }), null);
  });

  test("rango mostrado", () => {
    assert.deepEqual(rangoMostrado({ elementos: [USUARIO, USUARIO], pagina: 2, tamano: 20, total: 22 }), {
      desde: 21,
      hasta: 22,
    });
  });
});

describe("permisos", () => {
  test("superAdmin tiene acceso global aunque falle el catálogo", () => {
    assert.deepEqual(resumirPermisos("superAdmin", null), { tipo: "global" });
  });

  test("admin se autoriza por rol: sus permisos son informativos", () => {
    assert.equal(resumirPermisos("admin", ROLES).tipo, "por_rol");
  });

  test("personal: sólo cuentan los dos permisos soportados", () => {
    const resumen = resumirPermisos("personal", ROLES);
    assert.deepEqual(resumen, {
      tipo: "efectivos",
      efectivos: ["kuenta:consultar"],
      sinEfecto: ["inventado:algo"],
    });
  });

  test("sin catálogo de roles no se inventan permisos", () => {
    assert.deepEqual(resumirPermisos("personal", null), { tipo: "desconocido" });
  });

  test("sólo admin y personal activos son asignables", () => {
    const roles = [...ROLES, { codigo: "admin" as const, nombre: "X", permisos: [], activo: 0 as const }];
    assert.deepEqual(
      rolesAsignables(roles).map((rol) => `${rol.codigo}:${rol.activo}`),
      ["admin:1", "personal:1"],
    );
  });

  test("al guardar se conservan los nombres sin efecto que ya estaban", () => {
    assert.deepEqual(permisosAEnviar(["catalogos:consultar"], ["kuenta:consultar", "inventado:algo"]), [
      "catalogos:consultar",
      "inventado:algo",
    ]);
    assert.deepEqual(permisosAEnviar([], []), []);
  });

  test("Guardar se deshabilita si los efectivos no cambian", () => {
    assert.equal(mismosPermisosEfectivos(["kuenta:consultar"], ROLES[2].permisos), true);
    assert.equal(mismosPermisosEfectivos([], ROLES[2].permisos), false);
  });

  test("nombre del rol: el del servidor, o uno legible", () => {
    assert.equal(nombreRol("admin", ROLES), "Administrador");
    assert.equal(nombreRol("personal", null), "Personal");
  });
});

describe("formularios", () => {
  const VALIDO = {
    nombre: "  Usuario de prueba ",
    correo: " Persona@Ejemplo.com ",
    contrasena: "Temporal@1",
    codigoRol: "personal" as const,
    entidades: ["horizonte" as const],
    activo: true,
  };

  test("creación válida: correo normalizado, nombre recortado, contraseña intacta, activo binario", () => {
    assert.deepEqual(validarCreacion(VALIDO, CATALOGO), {});
    assert.deepEqual(cuerpoCreacion(VALIDO), {
      correo: "persona@ejemplo.com",
      nombre: "Usuario de prueba",
      contrasena: "Temporal@1",
      codigo_rol: "personal",
      codigos_entidad: ["horizonte"],
      activo: 1,
    });
  });

  test("política de contraseña del backend", () => {
    const con = (contrasena: string) => validarCreacion({ ...VALIDO, contrasena }, CATALOGO).contrasena;
    assert.match(con("Ab@1") ?? "", /entre 6 y 12/);
    assert.match(con("temporal@1") ?? "", /mayúscula/);
    // Una mayúscula acentuada no cuenta para el backend, que busca [A-Z].
    assert.match(con("Émpresa@1") ?? "", /mayúscula/);
    assert.match(con("Temporal1") ?? "", /símbolo/);
    assert.match(con("Tempo ral@1") ?? "", /espacios/);
    // No se exige dígito.
    assert.equal(con("Temporal@"), undefined);
  });

  test("un nombre de solo espacios no pasa", () => {
    assert.ok(validarCreacion({ ...VALIDO, nombre: "    " }, CATALOGO).nombre);
  });

  test("entidades: al crear hace falta una; al reemplazar se puede vaciar", () => {
    assert.ok(validarCreacion({ ...VALIDO, entidades: [] }, CATALOGO).codigos_entidad);
    assert.equal(validarEntidades([], CATALOGO, 0), null);
  });

  test("no se asigna una entidad inactiva ni se repite una", () => {
    assert.match(validarEntidades(["coopreser"], CATALOGO, 1) ?? "", /no está activa/);
    assert.match(validarEntidades(["horizonte", "horizonte"], CATALOGO, 1) ?? "", /repetir/);
  });

  test("editar sólo el nombre no revoca la sesión", () => {
    const cambios = calcularCambios(USUARIO, { ...valoresEdicionDesde(USUARIO), nombre: "Otro nombre" });
    assert.deepEqual(cambios, { nombre: "Otro nombre" });
    assert.equal(revocaSesion(cambios), false);
  });

  test("sin cambios no hay PATCH: ni campos repetidos ni null", () => {
    const cambios = calcularCambios(USUARIO, {
      ...valoresEdicionDesde(USUARIO),
      correo: " PERSONA@ejemplo.com ",
      nombre: "Usuario de prueba ",
    });
    assert.deepEqual(cambios, {});
    assert.equal(hayCambios(cambios), false);
  });

  test("cambiar rol, correo o estado avisa de la revocación", () => {
    const rol = calcularCambios(USUARIO, { ...valoresEdicionDesde(USUARIO), codigoRol: "admin" });
    assert.deepEqual(rol, { codigo_rol: "admin" });
    assert.equal(revocaSesion(rol), true);
    const estado = calcularCambios(USUARIO, { ...valoresEdicionDesde(USUARIO), activo: false });
    assert.deepEqual(estado, { activo: 0 });
    assert.equal(revocaSesion(estado), true);
  });

  test("restablecer: la confirmación debe coincidir", () => {
    assert.deepEqual(validarRestablecimiento("Temporal@2", "Temporal@2", USUARIO.correo), {});
    assert.ok(validarRestablecimiento("Temporal@2", "Temporal@3", USUARIO.correo).confirmacion);
  });
});

describe("errores", () => {
  const error = (estado: number, codigo: string, mensaje = "m", detalles: { campo: string; mensaje: string; tipo: string }[] = []) =>
    new ErrorAcceso({ estado, codigo, mensaje, detalles });

  test("401 vuelve al login", () => {
    assert.equal(decidirErrorConfiguracion(error(401, "ACCESO_NO_AUTORIZADO"), "lectura").accion, "cerrar_sesion");
  });

  test("403 por rol bloquea el módulo; por inactividad cierra la sesión", () => {
    assert.equal(decidirErrorConfiguracion(error(403, "PERMISO_DENEGADO"), "lectura").accion, "bloquear_modulo");
    assert.equal(decidirErrorConfiguracion(error(403, "USUARIO_INACTIVO"), "editar").accion, "cerrar_sesion");
  });

  test("409 al crear señala el correo; al reemplazar entidades refresca", () => {
    const correo = decidirErrorConfiguracion(error(409, "CONFLICTO_DATOS", "Ya existe un usuario con ese correo."), "crear");
    assert.equal(correo.campos.correo, "Ya existe un usuario con ese correo.");
    assert.equal(correo.accion, "ninguna");
    assert.equal(decidirErrorConfiguracion(error(409, "CONFLICTO_DATOS"), "entidades").accion, "refrescar");
  });

  test("422 se asocia a campos y se traduce por tipo, no por texto", () => {
    const decision = decidirErrorConfiguracion(
      error(422, "ENTRADA_INVALIDA", "x", [
        { campo: "codigo_rol", mensaje: "Input should be 'admin' or 'personal'", tipo: "literal_error" },
      ]),
      "crear",
    );
    assert.equal(decision.campos.codigo_rol, "Selecciona una opción válida.");
    assert.doesNotMatch(JSON.stringify(decision), /Input should/);
  });

  test("una escritura sin respuesta clara pide verificar antes de reintentar", () => {
    for (const fallo of [error(0, "ERROR_RED"), error(500, "ERROR_PERSISTENCIA"), error(502, "RESPUESTA_INESPERADA")]) {
      const decision = decidirErrorConfiguracion(fallo, "editar");
      assert.equal(decision.verificarAntesDeReintentar, true);
      assert.equal(decision.accion, "refrescar");
    }
  });

  test("una lectura fallida no pide verificar nada", () => {
    assert.equal(decidirErrorConfiguracion(error(500, "ERROR_INTERNO"), "lectura").verificarAntesDeReintentar, false);
  });

  test("ningún mensaje lleva identificadores de seguimiento", () => {
    const id = "643b76af-7b50-477f-bd68-06d73bf7d71e";
    for (const [estado, codigo] of [[400, "VALIDACION_NEGOCIO"], [404, "RECURSO_NO_ENCONTRADO"], [500, "ERROR_INTERNO"]] as const) {
      const fallo = new ErrorAcceso({ estado, codigo, mensaje: "Mensaje", idSeguimiento: id });
      assert.doesNotMatch(JSON.stringify(decidirErrorConfiguracion(fallo, "editar")), new RegExp(id));
    }
  });
});

describe("fechas", () => {
  test("ISO sin zona se muestra tal cual, sin desplazar la hora", () => {
    assert.equal(formatearFecha("2026-11-19T15:00:00"), "19 nov 2026, 15:00");
  });

  test("valores no válidos no rompen la pantalla", () => {
    assert.equal(formatearFecha("ayer"), null);
    assert.equal(formatearFecha(null), null);
  });

  test("último acceso nulo es «Sin accesos»", () => {
    assert.equal(formatearUltimoAcceso(null), "Sin accesos");
  });
});
