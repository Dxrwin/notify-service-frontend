// Reglas del módulo Comercial que no necesitan red ni navegador.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { ErrorAcceso } from "../api/normalizar-error";
import type { FiltrosAplicados, IntervaloSolicitudes, TotalesSolicitudes } from "../../types/comercial";
import {
  agrupacionesPermitidas,
  contarIntervalos,
  esIntervaloParcial,
  etiquetaIntervalo,
  finPeriodo,
  formatearRango,
  hoyBogota,
  inicioPeriodo,
  lunesDeSemanaIso,
  rangoDePeriodo,
  semanaIsoDe,
  semanasEnAnio,
} from "./calculos/calendario";
import {
  aQuery,
  claveCache,
  consultaInicial,
  filtrosDeConsulta,
  filtrosEncadenados,
  filtrosInforme,
  validarConsulta,
} from "./api/consulta";
import {
  SONDEO_INICIAL_MS,
  SONDEO_LENTO_MS,
  errorDePreparacion,
  esperarCondiciones,
  etiquetaDatos,
  intervaloSondeo,
  msHastaVencimiento,
  textoProgreso,
  type EntornoSondeo,
} from "./api/preparacion";
import { decidirErrorComercial } from "./api/errores-comercial";
import { SIN_IMPORTE, formatearMonto } from "./presentacion/formato";
import { filasEvolucion, monedasDe, ranquear } from "./calculos/metricas";
import { mesesDeMuestra, muestraDelMes } from "./presentacion/muestra";
import { coloresGrafica } from "./presentacion/colores";

const HOY = "2026-11-24";

const VACIOS: TotalesSolicitudes = {
  ritmo_diario_promedio: 0,
  colocacion_promedio_cantidad: 0,
  periodos_considerados: 1,
  cantidad_creditos_desembolsados: 0,
  total_solicitudes: 0,
  total_solicitudes_aprobados: 0,
  total_solicitudes_desembolsando: 0,
  total_solicitudes_desembolsados: 0,
  totales_por_estado: [],
  estadisticas_cantidades: { dias: 0, sumatoria: 0, promedio: 0, mediana: 0, modas: [] },
  desembolsos: [],
};

function desembolso(moneda: string, sumatoria: string | null, conMonto = 1) {
  return {
    moneda,
    cantidad_con_monto: conMonto,
    cantidad_sin_datos_suficientes: 0,
    sumatoria,
    promedio: sumatoria,
    mediana: sumatoria,
    modas: [],
    colocacion_promedio: sumatoria,
    ticket_promedio: sumatoria,
    ticket_mediana: sumatoria,
    ticket_modas: [],
  };
}

describe("calendario", () => {
  test("hoy en Bogotá no se adelanta a medianoche UTC", () => {
    // 2026-11-25T03:00Z son las 22:00 del 24 en Bogotá.
    assert.equal(hoyBogota(new Date("2026-11-25T03:00:00Z")), "2026-11-24");
  });

  test("tabla del requerimiento: periodos con fecha de consulta 24/11/2026", () => {
    assert.deepEqual(rangoDePeriodo(HOY, "anio", HOY), { desde: "2026-01-01", hasta: "2026-11-24" });
    assert.equal(contarIntervalos("2026-01-01", "2026-11-24", "mes"), 11);
    assert.deepEqual(rangoDePeriodo("2026-10-15", "mes", HOY), { desde: "2026-10-01", hasta: "2026-10-31" });
    assert.deepEqual(rangoDePeriodo(HOY, "semana", HOY), { desde: "2026-11-23", hasta: "2026-11-24" });
    assert.equal(contarIntervalos("2026-08-15", "2026-10-10", "mes"), 3);
  });

  test("semanas ISO de lunes a domingo, incluida la 53", () => {
    assert.deepEqual(semanaIsoDe(HOY), { anio: 2026, semana: 48 });
    assert.equal(lunesDeSemanaIso(2026, 48), "2026-11-23");
    assert.equal(semanasEnAnio(2026), 53);
    assert.deepEqual(semanaIsoDe("2027-01-01"), { anio: 2026, semana: 53 });
  });

  test("trimestres y semestres empiezan donde dice el contrato", () => {
    assert.equal(inicioPeriodo("2026-11-24", "trimestre"), "2026-10-01");
    assert.equal(finPeriodo("2026-02-10", "trimestre"), "2026-03-31");
    assert.equal(inicioPeriodo("2026-06-30", "semestre"), "2026-01-01");
    assert.equal(inicioPeriodo("2026-07-01", "semestre"), "2026-07-01");
  });

  test("etiquetas del eje: «Octubre 2026» y «Semana 48 de 2026»", () => {
    assert.equal(etiquetaIntervalo({ inicio: "2026-10-01", fin: "2026-10-31" }, "mes"), "Octubre 2026");
    assert.equal(
      etiquetaIntervalo({ inicio: "2026-11-23", fin: "2026-11-24", semana_iso: "2026-W48" }, "semana"),
      "Semana 48 de 2026",
    );
    assert.equal(etiquetaIntervalo({ inicio: "2026-10-01", fin: "2026-10-31" }, "mes", { corta: true }), "oct 2026");
    assert.equal(etiquetaIntervalo({ inicio: "2026-10-01", fin: "2026-12-31" }, "trimestre"), "Cuarto trimestre de 2026");
  });

  test("el último intervalo abierto se marca como parcial", () => {
    assert.equal(esIntervaloParcial({ inicio: "2026-11-01", fin: "2026-11-24" }, "mes"), true);
    assert.equal(esIntervaloParcial({ inicio: "2026-10-01", fin: "2026-10-31" }, "mes"), false);
  });

  test("rango legible sin repetir el año", () => {
    assert.equal(formatearRango("2026-01-01", "2026-11-24"), "1 ene – 24 nov 2026");
    assert.equal(formatearRango("2025-12-01", "2026-01-31"), "1 dic 2025 – 31 ene 2026");
    assert.equal(formatearRango("2026-10-01", "2026-10-31"), "1 – 31 oct 2026");
  });

  test("la agrupación no supera al periodo", () => {
    assert.deepEqual(agrupacionesPermitidas("mes"), ["dia", "semana", "mes"]);
  });
});

describe("consultas", () => {
  test("al abrir: trimestre en curso por meses, desembolso, sin estados ni opciones", () => {
    assert.equal(
      aQuery(filtrosDeConsulta(consultaInicial(HOY))),
      "periodo=trimestre&fecha_referencia=2026-11-24&agrupacion=mes&criterio_fecha=desembolso",
    );
    // El 24 de noviembre el trimestre va de octubre al día 24.
    assert.deepEqual(rangoDePeriodo(HOY, "trimestre", HOY), { desde: "2026-10-01", hasta: "2026-11-24" });
  });

  test("un año se pide por su 1 de enero, también el actual", () => {
    const anterior = filtrosDeConsulta({ ...consultaInicial(HOY), periodo: "anio", referencia: "2025-07-19" });
    assert.equal(anterior.periodo, "anio");
    assert.equal(anterior.fecha_referencia, "2025-01-01");
    assert.equal(anterior.agrupacion, "mes");
    assert.equal(filtrosDeConsulta({ ...consultaInicial(HOY), periodo: "anio" }).fecha_referencia, "2026-01-01");
  });

  test("informe sobre una versión preparada: ID, agrupación y opciones; hereda fechas, estados y criterio", () => {
    const consulta = {
      ...consultaInicial(HOY),
      estados: [7],
      criterio: "creacion" as const,
      asesor: { codigo: "0000", nombre: "A", configuracion_id: "cfg-a", campo_id: "c" },
    };
    const query = aQuery(filtrosInforme("c-1", consulta));
    assert.equal(query, "consulta_id=c-1&agrupacion=mes&asesor_codigo=0000&asesor_configuracion_id=cfg-a");
    assert.doesNotMatch(query, /estados|criterio_fecha|periodo|fecha_/);
  });

  test("un intervalo es un subrango de la misma versión; la tabla llega sin enriquecer", () => {
    const query = aQuery(filtrosInforme("c-1", consultaInicial(HOY), { desde: "2026-10-01", hasta: "2026-10-31" }), {
      pagina: 1,
      tamano_pagina: 25,
      enriquecer: false,
    });
    assert.equal(
      query,
      "consulta_id=c-1&fecha_desde=2026-10-01&fecha_hasta=2026-10-31&agrupacion=mes&pagina=1&tamano_pagina=25&enriquecer=false",
    );
  });

  test("rango exacto: sólo fechas y agrupación, nunca periodo", () => {
    const query = aQuery(
      filtrosDeConsulta({ ...consultaInicial(HOY), modo: "rango", fechaDesde: "2026-08-15", fechaHasta: "2026-10-10" }),
    );
    assert.equal(query, "fecha_desde=2026-08-15&fecha_hasta=2026-10-10&agrupacion=mes&criterio_fecha=desembolso");
  });

  test("las opciones viajan en pareja y el código conserva sus ceros", () => {
    const filtros = filtrosDeConsulta({
      ...consultaInicial(HOY),
      estados: [8, 2],
      asesor: { codigo: "0000", nombre: "A", configuracion_id: "cfg-a", campo_id: "c" },
    });
    assert.equal(filtros.asesor_codigo, "0000");
    assert.equal(filtros.asesor_configuracion_id, "cfg-a");
    assert.equal(filtros.estados, "2,8");
    assert.equal(filtros.universidad_codigo, undefined);
  });

  test("encadenar un punto usa las fechas efectivas como rango manual", () => {
    const aplicados: FiltrosAplicados = {
      fecha_desde: "2026-01-01",
      fecha_hasta: "2026-11-24",
      criterio_fecha: "desembolso",
      periodo: "anio",
      fecha_referencia: "2026-11-24",
      asesor_codigo: "3878",
      asesor_configuracion_id: "cfg",
      universidad_codigo: null,
      universidad_configuracion_id: null,
      estados: [8],
      agrupacion: "mes",
      zona_horaria: "America/Bogota",
    };
    const query = aQuery(filtrosEncadenados(aplicados, { desde: "2026-10-01", hasta: "2026-10-31" }), {
      pagina: 1,
      tamano_pagina: 25,
    });
    assert.equal(
      query,
      "fecha_desde=2026-10-01&fecha_hasta=2026-10-31&agrupacion=mes&criterio_fecha=desembolso&estados=8&asesor_codigo=3878&asesor_configuracion_id=cfg&pagina=1&tamano_pagina=25",
    );
    assert.doesNotMatch(query, /periodo|fecha_referencia/);
  });

  test("la clave de caché distingue sesión, entidad y recurso", () => {
    const a = claveCache("u1", "horizonte", "evolucion", "x=1");
    assert.notEqual(a, claveCache("u1", "one2credit", "evolucion", "x=1"));
    assert.notEqual(a, claveCache("u2", "horizonte", "evolucion", "x=1"));
    assert.notEqual(a, claveCache("u1", "horizonte", "distribucion", "x=1"));
  });

  test("lo que el backend rechazaría con 422 no sale", () => {
    const base = { ...consultaInicial(HOY), modo: "rango" as const };
    assert.ok(validarConsulta({ ...base, fechaDesde: "2026-10-10", fechaHasta: "2026-10-01" }, HOY).fechaHasta);
    assert.ok(validarConsulta({ ...base, fechaDesde: "2026-12-01", fechaHasta: "" }, HOY).fechaDesde);
    assert.ok(validarConsulta({ ...base, fechaDesde: "2020-01-01", fechaHasta: HOY, agrupacion: "dia" }, HOY).agrupacion);
    assert.ok(validarConsulta({ ...base, fechaDesde: "", fechaHasta: "" }, HOY).fechaDesde);
    assert.deepEqual(validarConsulta(consultaInicial(HOY), HOY), {});
    assert.ok(validarConsulta({ ...consultaInicial(HOY), periodo: "mes", agrupacion: "anio" }, HOY).agrupacion);
  });
});

describe("métricas", () => {
  const serie: IntervaloSolicitudes[] = [
    { ...VACIOS, inicio: "2026-09-01", fin: "2026-09-30", semana_iso: null, cantidad: 0 },
    {
      ...VACIOS,
      cantidad_creditos_desembolsados: 20,
      total_solicitudes: 20,
      desembolsos: [desembolso("COP", "5000000.00", 18), desembolso("USD", null, 0)],
      inicio: "2026-10-01",
      fin: "2026-10-31",
      semana_iso: null,
      cantidad: 20,
    },
  ];

  test("un intervalo vacío vale 0; un importe ausente es null, no 0", () => {
    const cop = filasEvolucion(serie, "mes", "desembolso", "COP");
    assert.equal(cop[0].valor, 0);
    assert.equal(cop[1].valor, 5_000_000);
    assert.equal(cop[1].conMonto, 18);
    assert.equal(filasEvolucion(serie, "mes", "desembolso", "USD")[1].valor, null);
  });

  test("un monto null se muestra «Sin importe disponible»", () => {
    assert.equal(formatearMonto(null, "COP"), SIN_IMPORTE);
    assert.match(formatearMonto("5000000.00", "COP"), /COP\s5\.000\.000/);
    assert.match(formatearMonto("12.50", "DESCONOCIDA"), /12,5/);
  });

  test("monedas: COP primero, la desconocida al final", () => {
    assert.deepEqual(
      monedasDe({ ...VACIOS, desembolsos: [desembolso("DESCONOCIDA", "1"), desembolso("USD", "1"), desembolso("COP", "1")] }),
      ["COP", "USD", "DESCONOCIDA"],
    );
  });

  test("el ranking pliega la cola en «Otros»", () => {
    const grupos = [5, 3, 1, 1].map((n, i) => ({ ...VACIOS, cantidad_creditos_desembolsados: n, id: i }));
    const filas = ranquear(grupos, "desembolso", (g) => ({ clave: String(g.id), nombre: `G${g.id}`, pendiente: false, resolucion: "resuelto" }), 2);
    assert.deepEqual(filas.map((f) => [f.nombre, f.cantidad]), [["G0", 5], ["G1", 3], ["Otros (2)", 2]]);
    assert.equal(filas[0].parte, 0.5);
  });
});

describe("muestra de ejemplo", () => {
  test("agosto 8, septiembre 12 y octubre 20 créditos", () => {
    assert.equal(muestraDelMes("2026-08").creditos, 8);
    assert.equal(muestraDelMes("2026-09").creditos, 12);
    assert.equal(muestraDelMes("2026-10").creditos, 20);
  });

  test("el mismo periodo recupera la misma muestra", () => {
    assert.deepEqual(muestraDelMes("2026-07"), muestraDelMes("2026-07"));
    assert.notDeepEqual(muestraDelMes("2026-07").dias, muestraDelMes("2026-06").dias);
  });

  test("las partes cuadran con el total", () => {
    const octubre = muestraDelMes("2026-10");
    assert.equal(octubre.dias.at(-1)?.acumulado, 20);
    assert.equal(octubre.asesores.reduce((s, a) => s + a.creditos, 0), 20);
    assert.equal(octubre.asesores.reduce((s, a) => s + a.monto, 0), octubre.monto);
  });

  test("seis meses hasta el actual", () => {
    assert.deepEqual(mesesDeMuestra(HOY).map((m) => m.clave), ["2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"]);
  });
});

describe("errores", () => {
  const error = (estado: number, codigo: string, detalles: { campo: string; mensaje: string; tipo: string }[] = []) =>
    new ErrorAcceso({ estado, codigo, mensaje: "m", detalles });

  test("cada código del contrato tiene su respuesta", () => {
    assert.equal(decidirErrorComercial(error(401, "ACCESO_NO_AUTORIZADO")).alcance, "sesion");
    assert.equal(decidirErrorComercial(error(403, "PERMISO_DENEGADO")).alcance, "modulo");
    assert.equal(decidirErrorComercial(error(403, "ENTIDAD_NO_AUTORIZADA")).descartarDatos, true);
    assert.match(decidirErrorComercial(error(413, "EXPORTACION_DEMASIADO_GRANDE")).mensaje, /CSV/);
    assert.match(decidirErrorComercial(error(503, "INTEGRACION_ENTIDAD_NO_CONFIGURADA")).mensaje, /no está disponible para esta entidad/);
    assert.equal(decidirErrorComercial(error(502, "ERROR_API_EXTERNA")).reintentable, true);
    assert.match(decidirErrorComercial(error(502, "RESPUESTA_KUENTA_INVALIDA")).mensaje, /incompletos/);
  });

  test("preparación: 404 detalle, 409 esperar, 410 preparar de nuevo, 503 con Retry-After", () => {
    assert.match(decidirErrorComercial(error(404, "CREDITO_NO_ENCONTRADO")).titulo, /Detalle no disponible/);
    assert.equal(decidirErrorComercial(error(409, "CONSULTA_EN_PREPARACION")).alcance, "panel");
    assert.equal(decidirErrorComercial(error(410, "CONSULTA_EXPIRADA")).reintentable, true);
    const ocupado = decidirErrorComercial(
      new ErrorAcceso({ estado: 503, codigo: "CONSULTAS_SIN_CAPACIDAD", mensaje: "m", reintentarEnSegundos: 5 }),
    );
    assert.equal(ocupado.esperaSegundos, 5);
    assert.equal(ocupado.alcance, "panel", "no bloquea el módulo como una entidad sin configurar");
    assert.match(ocupado.mensaje, /5 s/);
    // Un ID de otra entidad: acceso denegado, sin reintento ni bloqueo del módulo.
    const ajena = decidirErrorComercial(error(403, "CONSULTA_NO_AUTORIZADA"));
    assert.equal(ajena.alcance, "panel");
    assert.equal(ajena.reintentable, false);
  });

  test("422 señala el filtro sin repetir el texto de Pydantic", () => {
    const d = decidirErrorComercial(
      error(422, "ENTRADA_INVALIDA", [{ campo: "tamano_pagina", mensaje: "Input should be less than or equal to 100", tipo: "less_than_equal" }]),
    );
    assert.deepEqual(d.campos, ["tamano_pagina"]);
    assert.doesNotMatch(d.mensaje, /Input should/);
  });
});

describe("preparación", () => {
  test("se sondea cada 2 s y, pasados 30 s, cada 5 s", () => {
    assert.equal(intervaloSondeo(0), SONDEO_INICIAL_MS);
    assert.equal(intervaloSondeo(29_999), SONDEO_INICIAL_MS);
    assert.equal(intervaloSondeo(30_000), SONDEO_LENTO_MS);
  });

  test("el progreso describe trabajo, sin porcentaje", () => {
    assert.equal(
      textoProgreso({ paginas_leidas: 8, registros_examinados: 800, segundos_transcurridos: 16.4 }),
      "8 páginas · 800 registros examinados · 16 s",
    );
    assert.equal(
      textoProgreso({ paginas_leidas: 1, registros_examinados: 1, segundos_transcurridos: 0.4 }),
      "1 página · 1 registro examinado · 0 s",
    );
    assert.doesNotMatch(textoProgreso({ paginas_leidas: 3, registros_examinados: 2500, segundos_transcurridos: 9 }), /%/);
  });

  test("datos reutilizados: «guardados temporalmente», fecha y vencimiento", () => {
    const meta = { desde_cache: true, consultado_en: "2026-11-24T17:00:00Z", expira_en: "2026-11-24T17:15:00Z" };
    const { titulo, vence } = etiquetaDatos(meta);
    assert.match(titulo, /^Datos guardados temporalmente · actualizados el 24 nov 2026, 12:00$/);
    assert.match(vence ?? "", /12:15/);
    assert.match(etiquetaDatos({ ...meta, desde_cache: false }).titulo, /^Datos consultados/);
  });

  test("expira_en es un instante ISO, no segundos restantes", () => {
    const ahora = Date.parse("2026-11-24T17:00:00Z");
    assert.equal(msHastaVencimiento("2026-11-24T17:15:00Z", ahora), 15 * 60_000);
    assert.equal(msHastaVencimiento(null, ahora), null);
  });

  test("sin conexión u oculta se pausa y se reanuda al volver", async () => {
    let visible = false;
    let enLinea = false;
    let avisar: () => void = () => undefined;
    const entorno: EntornoSondeo = {
      visible: () => visible,
      enLinea: () => enLinea,
      alCambiar(oyente) {
        avisar = oyente;
        return () => {
          avisar = () => undefined;
        };
      },
    };
    const motivos: string[] = [];
    let resuelta = false;
    const espera = esperarCondiciones(new AbortController().signal, entorno, (m) => motivos.push(m)).then(() => {
      resuelta = true;
    });
    enLinea = true;
    avisar();
    await Promise.resolve();
    assert.equal(resuelta, false, "sigue oculta");
    visible = true;
    avisar();
    await espera;
    assert.deepEqual(motivos, ["sin_conexion", "oculta"]);
  });

  test("cancelar mientras espera rechaza con AbortError", async () => {
    const entorno: EntornoSondeo = { visible: () => false, enLinea: () => true, alCambiar: () => () => undefined };
    const controlador = new AbortController();
    const espera = esperarCondiciones(controlador.signal, entorno);
    controlador.abort();
    await assert.rejects(espera, (error: Error) => error.name === "AbortError");
  });

  test("un sondeo con estado error es un fallo decidido por su código", () => {
    const error = errorDePreparacion({ codigo: "RESPUESTA_KUENTA_INVALIDA", mensaje: "x" });
    assert.equal(error.estado, 502);
    assert.match(decidirErrorComercial(error).mensaje, /incompletos/);
    assert.equal(errorDePreparacion(null).estado, 500);
  });
});

describe("colores", () => {
  test("Horizonte usa el paso legible de su amarillo; One2Credit su azul", () => {
    assert.equal(coloresGrafica("horizonte", false).primaria, "#B88E00");
    assert.equal(coloresGrafica("one2credit", false).primaria, "#006FEE");
    assert.equal(coloresGrafica("coopreser", true).primaria, "#338EF7");
  });
});
