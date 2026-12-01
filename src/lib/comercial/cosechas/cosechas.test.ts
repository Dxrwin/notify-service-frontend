// Cosechas, metas y cumplimiento: reglas, errores y lo que sale hacia el backend.
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, test } from "node:test";
import { BASE_PRUEBA, simularFetch, usarBaseDePrueba } from "../../../../pruebas/apoyo";
import { ErrorAcceso, esErrorAcceso, normalizarErrorContrato } from "../../api/normalizar-error";
import {
  consultarCumplimiento,
  consultarMeta,
  crearCosecha,
  editarCosecha,
  guardarMeta,
  listarCosechas,
  type DependenciasComercial,
} from "../api/api-comercial";
import { decidirErrorComercial, decidirErrorCosecha } from "../api/errores-comercial";
import { aQuery, consultaInicial, filtrosDeConsulta, validarConsulta } from "../api/consulta";
import { errorDePreparacion } from "../api/preparacion";
import { CAPACIDAD, tieneCapacidad, type EstadoCapacidades } from "../../autenticacion/capacidades/capacidades";
import type { Cosecha } from "../../../types/comercial";
import {
  AVISO_EDITAR_COSECHA,
  claveAvance,
  cosechaInicial,
  estadoCosecha,
  filtrosCumplimiento,
  instanteUtc,
  leerMontoMeta,
  presentarAvance,
  presentarMeta,
  validarCosecha,
} from "./cosechas";

const C_2026_2: Cosecha = { id: 1, codigo: "2026-2", fecha_desde: "2026-04-01", fecha_hasta: "2026-09-30", fecha_actualizacion: "2026-03-01T10:00:00" };
const C_2027_1: Cosecha = { id: 2, codigo: "2027-1", fecha_desde: "2026-10-01", fecha_hasta: "2027-03-31", fecha_actualizacion: "2026-09-01T10:00:00Z" };
const C_2027_2: Cosecha = { id: 3, codigo: "2027-2", fecha_desde: "2027-04-01", fecha_hasta: "2027-09-30", fecha_actualizacion: "2026-09-01T10:00:00Z" };
const CATALOGO = [C_2027_2, C_2027_1, C_2026_2]; // como lo ordena el backend: más reciente primero
const DICIEMBRE = "2026-12-01";

describe("cosechas: estado y selección inicial", () => {
  test("pasada, en curso y futura según hoy en Bogotá", () => {
    assert.equal(estadoCosecha(C_2026_2, DICIEMBRE), "cerrada");
    assert.equal(estadoCosecha(C_2027_1, DICIEMBRE), "en_curso");
    assert.equal(estadoCosecha(C_2027_2, DICIEMBRE), "futura");
    // Los extremos son inclusivos.
    assert.equal(estadoCosecha(C_2027_1, "2026-10-01"), "en_curso");
    assert.equal(estadoCosecha(C_2026_2, "2026-09-30"), "en_curso");
  });

  test("se abre en la cosecha en curso; si no hay, la última que empezó; si todas son futuras, la primera", () => {
    assert.equal(cosechaInicial(CATALOGO, DICIEMBRE)?.codigo, "2027-1");
    assert.equal(cosechaInicial([C_2027_2, C_2026_2], DICIEMBRE)?.codigo, "2026-2");
    assert.equal(cosechaInicial([C_2027_2], DICIEMBRE)?.codigo, "2027-2");
    assert.equal(cosechaInicial([], DICIEMBRE), null);
  });

  test("el avance mide toda la entidad: fechas de la cosecha, desembolso, mes, sin estados ni opciones", () => {
    assert.deepEqual(filtrosCumplimiento(C_2027_1), {
      fecha_desde: "2026-10-01",
      fecha_hasta: "2027-03-31",
      agrupacion: "mes",
      criterio_fecha: "desembolso",
    });
  });

  test("un instante sin zona se lee como UTC; con zona se respeta", () => {
    assert.equal(instanteUtc("2026-03-01T10:00:00"), "2026-03-01T10:00:00Z");
    assert.equal(instanteUtc("2026-03-01T10:00:00Z"), "2026-03-01T10:00:00Z");
    assert.equal(instanteUtc("2026-03-01T10:00:00-05:00"), "2026-03-01T10:00:00-05:00");
    assert.equal(instanteUtc(null), null);
  });

  test("la clave del avance cambia con usuario, entidad, cosecha, fechas y día", () => {
    const base = claveAvance("u1", "horizonte", C_2027_1, DICIEMBRE);
    assert.notEqual(base, claveAvance("u1", "one2credit", C_2027_1, DICIEMBRE));
    assert.notEqual(base, claveAvance("u2", "horizonte", C_2027_1, DICIEMBRE));
    assert.notEqual(base, claveAvance("u1", "horizonte", { ...C_2027_1, fecha_hasta: "2027-04-30" }, DICIEMBRE));
    assert.notEqual(base, claveAvance("u1", "horizonte", C_2027_1, "2026-12-02"));
  });
});

describe("Colocación: «Cosechas» es una opción visual", () => {
  test("viaja como rango manual con las fechas recibidas, sin periodo ni fecha de referencia", () => {
    const consulta = { ...consultaInicial(DICIEMBRE), modo: "cosecha" as const, cosecha: C_2027_1, agrupacion: "mes" as const };
    const filtros = filtrosDeConsulta(consulta);
    assert.equal(filtros.periodo, undefined);
    assert.equal(filtros.fecha_referencia, undefined);
    assert.equal(
      aQuery(filtros),
      "fecha_desde=2026-10-01&fecha_hasta=2027-03-31&agrupacion=mes&criterio_fecha=desembolso",
    );
  });

  test("admite estados, asesor y universidad", () => {
    const asesor = { codigo: "0007", nombre: "Asesor", configuracion_id: "cfg-a", campo_id: "x" };
    const filtros = filtrosDeConsulta({
      ...consultaInicial(DICIEMBRE),
      modo: "cosecha",
      cosecha: C_2026_2,
      estados: [7, 8],
      asesor,
    });
    assert.equal(filtros.estados, "7,8");
    assert.equal(filtros.asesor_codigo, "0007");
    assert.equal(filtros.asesor_configuracion_id, "cfg-a");
  });

  test("sin cosecha o con una futura no se consulta", () => {
    const base = { ...consultaInicial(DICIEMBRE), modo: "cosecha" as const };
    assert.equal(validarConsulta({ ...base, cosecha: null }, DICIEMBRE).cosecha, "Elige una cosecha.");
    assert.equal(validarConsulta({ ...base, cosecha: C_2027_2 }, DICIEMBRE).cosecha, "Esta cosecha aún no inicia.");
    assert.deepEqual(validarConsulta({ ...base, cosecha: C_2027_1 }, DICIEMBRE), {});
  });

  test("al abrir sigue siendo el trimestre por meses", () => {
    const inicial = consultaInicial(DICIEMBRE);
    assert.equal(inicial.modo, "calendario");
    assert.equal(inicial.periodo, "trimestre");
    assert.equal(inicial.cosecha, null);
  });

  test("la tabla pide el orden al servidor", () => {
    assert.equal(aQuery({ consulta_id: "c" }, { pagina: 2, tamano_pagina: 25, enriquecer: false, orden: "asc" }), "consulta_id=c&pagina=2&tamano_pagina=25&orden=asc&enriquecer=false");
  });
});

describe("meta", () => {
  test("lee pesos como los escribe una persona y envía punto decimal sin miles", () => {
    assert.deepEqual(leerMontoMeta("5.000.000"), { ok: true, monto: "5000000.00" });
    assert.deepEqual(leerMontoMeta("$ 5.000.000,5"), { ok: true, monto: "5000000.50" });
    assert.deepEqual(leerMontoMeta("5000000.25"), { ok: true, monto: "5000000.25" });
    assert.deepEqual(leerMontoMeta("COP 1.250"), { ok: true, monto: "1250.00" });
    assert.deepEqual(leerMontoMeta("0"), { ok: true, monto: "0.00" });
    assert.deepEqual(leerMontoMeta("007"), { ok: true, monto: "7.00" });
  });

  test("rechaza negativos, más de dos decimales, texto y vacío", () => {
    assert.equal(leerMontoMeta("-5").ok, false);
    assert.equal(leerMontoMeta("5000,123").ok, false);
    assert.equal(leerMontoMeta("5000.123").ok, false);
    assert.equal(leerMontoMeta("cinco").ok, false);
    assert.equal(leerMontoMeta("  ").ok, false);
    assert.equal(leerMontoMeta("1".repeat(19)).ok, false);
  });

  test("meta ausente: «Meta sin configurar», nunca $0; meta cero: COP 0", () => {
    assert.deepEqual(presentarMeta(null), { configurada: false, texto: "Meta sin configurar", cero: false });
    const cero = presentarMeta("0.00");
    assert.equal(cero.configurada, true);
    assert.equal(cero.cero, true);
    assert.match(cero.texto, /COP\s0/);
    assert.match(presentarMeta("5000000.00").texto, /COP\s5\.000\.000/);
  });
});

describe("avance", () => {
  test("120 %: el texto conserva el valor real y la barra se detiene en 100", () => {
    const p = presentarAvance({ monto: "5000000.00", monto_desembolsado_cop: "6000000.00", porcentaje_cumplimiento: "120.00" });
    assert.equal(p.porcentaje, "120 %");
    assert.equal(p.barra, 100);
    assert.match(p.desembolsado, /6\.000\.000/);
  });

  test("sin importes utilizables: «Sin importe disponible», no cero, y sin porcentaje", () => {
    const p = presentarAvance({ monto: "5000000.00", monto_desembolsado_cop: null, porcentaje_cumplimiento: null });
    assert.equal(p.desembolsado, "Sin importe disponible");
    assert.equal(p.sinImporte, true);
    assert.equal(p.porcentaje, null);
    assert.equal(p.barra, null);
  });

  test("meta cero: sin porcentaje aunque llegara uno", () => {
    const p = presentarAvance({ monto: "0.00", monto_desembolsado_cop: "100.00", porcentaje_cumplimiento: "50.00" });
    assert.equal(p.porcentaje, null);
  });

  test("el porcentaje no se recalcula: se muestra el del backend", () => {
    const p = presentarAvance({ monto: "3", monto_desembolsado_cop: "1", porcentaje_cumplimiento: "33.33" });
    assert.equal(p.porcentaje, "33,33 %");
    assert.equal(p.barra, 33.33);
  });
});

describe("formulario de cosecha", () => {
  test("código único con letras, números, guion o guion bajo; fechas inclusivas en orden", () => {
    assert.deepEqual(validarCosecha({ codigo: "2027-1", fecha_desde: "2026-10-01", fecha_hasta: "2027-03-31" }), {});
    assert.ok(validarCosecha({ codigo: "", fecha_desde: "2026-10-01", fecha_hasta: "2027-03-31" }).codigo);
    assert.ok(validarCosecha({ codigo: "2027 1", fecha_desde: "2026-10-01", fecha_hasta: "2027-03-31" }).codigo);
    assert.ok(validarCosecha({ codigo: "x".repeat(31), fecha_desde: "2026-10-01", fecha_hasta: "2027-03-31" }).codigo);
    assert.ok(validarCosecha({ codigo: "a", fecha_desde: "2026-10-02", fecha_hasta: "2026-10-01" }).fecha_hasta);
    assert.ok(validarCosecha({ codigo: "a", fecha_desde: "", fecha_hasta: "2026-10-01" }).fecha_desde);
    // Una cosecha futura se puede programar.
    assert.deepEqual(validarCosecha({ codigo: "2030-1", fecha_desde: "2029-10-01", fecha_hasta: "2030-03-31" }), {});
  });

  test("el aviso de edición es el del requerimiento", () => {
    assert.equal(AVISO_EDITAR_COSECHA, "Cambiar estas fechas afectará las próximas consultas de todas las entidades");
  });
});

describe("permisos", () => {
  const conocidas = (rol: "superAdmin" | "admin" | "personal", capacidades: string[]): EstadoCapacidades => ({ tipo: "conocidas", rol, capacidades });
  const ambas = ["comercial:cosechas:gestionar", "comercial:metas:gestionar"];

  test("admin y superAdmin con la capacidad configuran; personal sólo consulta", () => {
    for (const rol of ["admin", "superAdmin"] as const) {
      assert.equal(tieneCapacidad(conocidas(rol, ambas), CAPACIDAD.gestionarCosechas), true, rol);
      assert.equal(tieneCapacidad(conocidas(rol, ambas), CAPACIDAD.gestionarMetas), true, rol);
    }
    assert.equal(tieneCapacidad(conocidas("personal", ambas), CAPACIDAD.gestionarCosechas), false);
    assert.equal(tieneCapacidad(conocidas("personal", ambas), CAPACIDAD.gestionarMetas), false);
  });

  test("sin la capacidad en permisos_efectivos no se muestra, aunque el rol sea admin", () => {
    assert.equal(tieneCapacidad(conocidas("admin", ["kuenta:consultar"]), CAPACIDAD.gestionarMetas), false);
  });

  test("la API Key lee One2Credit pero nunca configura", () => {
    const heredado: EstadoCapacidades = { tipo: "heredado", capacidades: [CAPACIDAD.consultarKuenta] };
    assert.equal(tieneCapacidad(heredado, CAPACIDAD.gestionarCosechas), false);
    assert.equal(tieneCapacidad(heredado, CAPACIDAD.gestionarMetas), false);
  });
});

describe("errores de cosechas", () => {
  const error = (estado: number, codigo: string, detalles: unknown = null) =>
    normalizarErrorContrato(estado, { codigo, mensaje: "x", detalles, reintentable: false }, null);

  test("401 sesión; 403 actualizar accesos; 404 recargar catálogo; 410 preparar", () => {
    assert.equal(decidirErrorCosecha(error(401, "ACCESO_NO_AUTORIZADO"), "meta").accion, "sesion");
    assert.equal(decidirErrorCosecha(error(403, "PERMISO_DENEGADO"), "guardar_meta").accion, "accesos");
    assert.equal(decidirErrorCosecha(error(403, "ENTIDAD_NO_AUTORIZADA"), "guardar_meta").titulo, "Sin acceso a esta entidad");
    assert.equal(decidirErrorCosecha(error(404, "COSECHA_NO_EXISTE"), "meta").accion, "recargar_catalogo");
    assert.equal(decidirErrorCosecha(error(410, "CONSULTA_EXPIRADA"), "cumplimiento").accion, "preparar");
  });

  test("409: preparación sigue el mismo ID; configuración informa el conflicto en el código", () => {
    assert.equal(decidirErrorCosecha(error(409, "CONSULTA_EN_PREPARACION"), "cumplimiento").accion, "esperar");
    const conflicto = decidirErrorCosecha(error(409, "CONFIGURACION_EN_CONFLICTO"), "guardar_cosecha");
    assert.equal(conflicto.accion, "informar");
    assert.ok(conflicto.campos.codigo);
  });

  test("422: cosecha futura o campos a corregir, sin repetir el texto de Pydantic", () => {
    assert.equal(decidirErrorCosecha(error(422, "COSECHA_FUTURA"), "cumplimiento").futura, true);
    const campos = decidirErrorCosecha(
      error(422, "ENTRADA_INVALIDA", [{ campo: "body.monto", mensaje: "Input should be greater than or equal to 0", tipo: "x" }]),
      "guardar_meta",
    );
    assert.equal(campos.accion, "corregir");
    assert.ok(campos.campos.monto);
    assert.doesNotMatch(campos.campos.monto, /Input should/);
  });

  test("500/502/503: reintento manual sólo en lecturas; una escritura nunca se repite", () => {
    assert.equal(decidirErrorCosecha(error(502, "ERROR_API_EXTERNA"), "meta").reintentable, true);
    assert.equal(decidirErrorCosecha(error(500, "ERROR_PERSISTENCIA"), "guardar_cosecha").reintentable, false);
    assert.equal(decidirErrorCosecha(new ErrorAcceso({ estado: 0, codigo: "ERROR_RED", mensaje: "x" }), "guardar_meta").reintentable, false);
  });

  test("los mensajes no llevan IDs ni códigos internos", () => {
    for (const e of [error(500, "ERROR_INTERNO"), error(403, "PERMISO_DENEGADO"), error(409, "CONFIGURACION_EN_CONFLICTO")]) {
      const d = decidirErrorCosecha(e, "guardar_cosecha");
      assert.doesNotMatch(`${d.titulo} ${d.mensaje}`, /[A-Z]{4,}_[A-Z]/);
    }
  });
});

describe("reintentos que autoriza el servidor (contrato del 25/11)", () => {
  test("sólo `reintentable: true` se repite solo; validaciones, estructura e internos no", () => {
    const con = (estado: number, codigo: string, reintentable: boolean) =>
      decidirErrorComercial(normalizarErrorContrato(estado, { codigo, mensaje: "x", detalles: null, reintentable }, null));
    assert.equal(con(503, "CONSULTAS_SIN_CAPACIDAD", true).automatico, true);
    assert.equal(con(409, "CONSULTA_EN_PREPARACION", true).automatico, true);
    assert.equal(con(502, "ERROR_API_EXTERNA", false).automatico, false);
    assert.equal(con(500, "ERROR_INTERNO", false).automatico, false);
    assert.equal(con(422, "ENTRADA_INVALIDA", false).automatico, false);
    // Sin cuerpo (red): se ofrece reintento manual, pero no se repite solo.
    const red = decidirErrorComercial(new ErrorAcceso({ estado: 0, codigo: "ERROR_RED", mensaje: "x" }));
    assert.equal(red.reintentable, true);
    assert.equal(red.automatico, false);
  });

  test("el error de un sondeo trae `reintentable` y `reintentar_en_segundos`", () => {
    const e = errorDePreparacion({ codigo: "ERROR_API_EXTERNA", mensaje: "x", reintentable: true, reintentar_en_segundos: 7 });
    assert.equal(e.reintentable, true);
    assert.equal(e.reintentarEnSegundos, 7);
    assert.equal(errorDePreparacion({ codigo: "ERROR_INTERNO", mensaje: "x" }).reintentable, null);
  });
});

// ── Contrato HTTP ───────────────────────────────────────────────────────────

const JWT = { entidad: "horizonte" as const, apiKey: null };
const deps = (): DependenciasComercial => ({
  obtenerToken: async () => "jwt-1",
  renovar: async () => null,
  sesionSigueGuardada: () => true,
});
const META = { cosecha: C_2027_1, entidad: "horizonte", moneda: "COP", monto: null, fecha_actualizacion: null };
const EVOL = {
  status: "success",
  entidad: "horizonte",
  cantidad_creditos_desembolsados: 3,
  total_solicitudes: 3,
  desembolsos: [],
  estadisticas_cantidades: { dias: 1, sumatoria: 3, promedio: 3, mediana: 3, modas: [] },
  filtros: { fecha_desde: "2026-10-01", fecha_hasta: "2026-12-01", estados: [], agrupacion: "mes" },
  serie: [],
};

let restaurarBase: (() => void) | null = null;
let restaurar: (() => void) | null = null;
beforeEach(() => {
  restaurarBase = usarBaseDePrueba();
});
afterEach(() => {
  restaurarBase?.();
  restaurar?.();
  restaurarBase = null;
  restaurar = null;
});
function simular(respuestas: Parameters<typeof simularFetch>[0]) {
  const s = simularFetch(respuestas);
  restaurar = s.restaurar;
  return s.llamadas;
}

describe("contrato de /cosechas", () => {
  test("catálogo: GET con JWT y X-Entidad", async () => {
    const llamadas = simular([{ estado: 200, cuerpo: CATALOGO }]);
    const cosechas = await listarCosechas(JWT, undefined, deps());
    assert.equal(cosechas.length, 3);
    assert.equal(llamadas[0].url, `${BASE_PRUEBA}/v1/comercial/cosechas`);
    assert.equal(llamadas[0].cabeceras.Authorization, "Bearer jwt-1");
    assert.equal(llamadas[0].cabeceras["X-Entidad"], "horizonte");
  });

  test("crear: POST con el cuerpo exacto y 201; editar: PUT con el cuerpo completo y 200", async () => {
    const datos = { codigo: "2027-1", fecha_desde: "2026-10-01", fecha_hasta: "2027-03-31" };
    let llamadas = simular([{ estado: 201, cuerpo: C_2027_1 }]);
    await crearCosecha(datos, JWT, undefined, deps());
    assert.equal(llamadas[0].metodo, "POST");
    assert.deepEqual(llamadas[0].cuerpo, datos);
    assert.equal(llamadas[0].cabeceras["Content-Type"], "application/json");
    restaurar?.();

    llamadas = simular([{ estado: 200, cuerpo: C_2027_1 }]);
    await editarCosecha(2, datos, JWT, undefined, deps());
    assert.equal(llamadas[0].metodo, "PUT");
    assert.equal(llamadas[0].url, `${BASE_PRUEBA}/v1/comercial/cosechas/2`);
    assert.deepEqual(llamadas[0].cuerpo, datos);
  });

  test("crear no acepta 200 como éxito: sólo 201", async () => {
    simular([{ estado: 200, cuerpo: C_2027_1 }]);
    await assert.rejects(crearCosecha({ codigo: "a", fecha_desde: "2026-01-01", fecha_hasta: "2026-01-02" }, JWT, undefined, deps()));
  });

  test("meta: GET y PUT con `{monto}` como cadena; la entidad va en X-Entidad", async () => {
    let llamadas = simular([{ estado: 200, cuerpo: META }]);
    const meta = await consultarMeta(2, JWT, undefined, deps());
    assert.equal(meta.monto, null);
    assert.equal(llamadas[0].url, `${BASE_PRUEBA}/v1/comercial/cosechas/2/meta`);
    restaurar?.();

    llamadas = simular([{ estado: 200, cuerpo: { ...META, monto: "5000000.00", fecha_actualizacion: "2026-12-01T15:00:00" } }]);
    await guardarMeta(2, "5000000.00", JWT, undefined, deps());
    assert.equal(llamadas[0].metodo, "PUT");
    assert.deepEqual(llamadas[0].cuerpo, { monto: "5000000.00" });
    assert.equal(llamadas[0].cabeceras["X-Entidad"], "horizonte");
  });

  test("cumplimiento: GET con consulta_id; la forma se valida", async () => {
    const cuerpo = {
      ...META,
      monto: "5000000.00",
      monto_desembolsado_cop: "6000000.00",
      porcentaje_cumplimiento: "120.00",
      cantidad_creditos_cop: 3,
      cantidad_sin_importe_cop: 1,
      cantidad_otras_monedas: 0,
      evolucion: EVOL,
    };
    const llamadas = simular([{ estado: 200, cuerpo }]);
    const c = await consultarCumplimiento(2, "c-9", JWT, undefined, deps());
    assert.equal(c.porcentaje_cumplimiento, "120.00");
    assert.equal(llamadas[0].url, `${BASE_PRUEBA}/v1/comercial/cosechas/2/cumplimiento?consulta_id=c-9`);

    restaurar?.();
    simular([{ estado: 200, cuerpo: { ...cuerpo, evolucion: null } }]);
    await assert.rejects(consultarCumplimiento(2, "c-9", JWT, undefined, deps()));
  });

  test("un error conserva `reintentable` del cuerpo", async () => {
    simular([{ estado: 503, cuerpo: { codigo: "CONSULTAS_SIN_CAPACIDAD", mensaje: "x", detalles: null, reintentable: true } }]);
    await assert.rejects(listarCosechas(JWT, undefined, deps()), (e: unknown) => esErrorAcceso(e) && e.reintentable === true);
  });
});
