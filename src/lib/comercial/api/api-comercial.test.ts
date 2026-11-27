// Lo que sale hacia /v1/comercial y cómo se leen archivos y errores.
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, test } from "node:test";
import { BASE_PRUEBA, simularFetch } from "../../../../pruebas/apoyo";
import { esErrorAcceso } from "../../api/normalizar-error";
import {
  consultarAsesores,
  consultarDetalle,
  consultarEvolucion,
  consultarProgreso,
  prepararConsulta,
  exportarSolicitudes,
  nombreDeDisposicion,
  type DependenciasComercial,
} from "./api-comercial";

const JWT = { entidad: "horizonte" as const, apiKey: null };
const deps = (cambios: Partial<DependenciasComercial> = {}): DependenciasComercial => ({
  obtenerToken: async () => "jwt-1",
  renovar: async () => "jwt-2",
  sesionSigueGuardada: () => true,
  ...cambios,
});

const EVOLUCION = {
  status: "success",
  entidad: "horizonte",
  cantidad_creditos_desembolsados: 0,
  total_solicitudes: 0,
  desembolsos: [],
  estadisticas_cantidades: { dias: 1, sumatoria: 0, promedio: 0, mediana: 0, modas: [] },
  filtros: { fecha_desde: "2026-01-01", fecha_hasta: "2026-11-24", estados: [], agrupacion: "mes" },
  serie: [],
};

let basePrevia: string | undefined;
let restaurar: (() => void) | null = null;

beforeEach(() => {
  basePrevia = process.env.NEXT_PUBLIC_API_BASE_URL_DEMO;
  process.env.NEXT_PUBLIC_API_BASE_URL_DEMO = BASE_PRUEBA;
});
afterEach(() => {
  process.env.NEXT_PUBLIC_API_BASE_URL_DEMO = basePrevia;
  restaurar?.();
  restaurar = null;
});

function simular(respuestas: Parameters<typeof simularFetch>[0]) {
  const s = simularFetch(respuestas);
  restaurar = s.restaurar;
  return s.llamadas;
}

describe("cabeceras", () => {
  test("JWT: Bearer y X-Entidad concreta, sin X-Request-ID", async () => {
    const llamadas = simular([{ estado: 200, cuerpo: EVOLUCION }]);
    await consultarEvolucion("periodo=anio&agrupacion=mes", JWT, undefined, deps());

    assert.equal(llamadas[0].url, `${BASE_PRUEBA}/v1/comercial/solicitudes/evolucion?periodo=anio&agrupacion=mes`);
    assert.equal(llamadas[0].metodo, "GET");
    assert.equal(llamadas[0].cabeceras.Authorization, "Bearer jwt-1");
    assert.equal(llamadas[0].cabeceras["X-Entidad"], "horizonte");
    assert.equal(llamadas[0].cabeceras["X-Request-ID"], undefined);
  });

  test("API Key heredada: la clave y SIN X-Entidad; no pide token", async () => {
    const llamadas = simular([{ estado: 200, cuerpo: { asesores: [] } }]);
    let pedido = false;
    await consultarAsesores({ entidad: null, apiKey: "clave" }, undefined, deps({ obtenerToken: async () => { pedido = true; return null; } }));

    assert.equal(llamadas[0].cabeceras.Authorization, "Bearer clave");
    assert.equal(llamadas[0].cabeceras["X-Entidad"], undefined);
    assert.equal(pedido, false);
  });

  test("sin entidad con JWT no sale ninguna petición", async () => {
    const llamadas = simular([{ estado: 200, cuerpo: EVOLUCION }]);
    await assert.rejects(
      consultarEvolucion("", { entidad: null, apiKey: null }, undefined, deps()),
      (e: unknown) => esErrorAcceso(e) && e.codigo === "ENCABEZADO_ENTIDAD_INVALIDO",
    );
    assert.equal(llamadas.length, 0);
  });
});

describe("401", () => {
  test("una renovación y un reintento con el token nuevo", async () => {
    const llamadas = simular([
      { estado: 401, cuerpo: { codigo: "ACCESO_NO_AUTORIZADO", mensaje: "x", detalles: null } },
      { estado: 200, cuerpo: EVOLUCION },
    ]);
    await consultarEvolucion("", JWT, undefined, deps());
    assert.equal(llamadas.length, 2);
    assert.equal(llamadas[1].cabeceras.Authorization, "Bearer jwt-2");
  });

  test("nunca en bucle", async () => {
    const llamadas = simular([{ estado: 401, cuerpo: { codigo: "ACCESO_NO_AUTORIZADO", mensaje: "x", detalles: null } }]);
    await assert.rejects(consultarEvolucion("", JWT, undefined, deps()), (e: unknown) => esErrorAcceso(e) && e.estado === 401);
    assert.equal(llamadas.length, 2);
  });

  test("con API Key no se intenta renovar", async () => {
    const llamadas = simular([{ estado: 401, cuerpo: { codigo: "ACCESO_NO_AUTORIZADO", mensaje: "x", detalles: null } }]);
    let renovaciones = 0;
    await assert.rejects(
      consultarAsesores({ entidad: null, apiKey: "k" }, undefined, deps({ renovar: async () => { renovaciones += 1; return "x"; } })),
    );
    assert.equal(renovaciones, 0);
    assert.equal(llamadas.length, 1);
  });
});

describe("errores y respuestas", () => {
  test("error del contrato sin identificador de seguimiento", async () => {
    simular([
      {
        estado: 503,
        cuerpo: { codigo: "INTEGRACION_ENTIDAD_NO_CONFIGURADA", mensaje: "m", id_seguimiento: "643b76af", detalles: { entidad: "horizonte" } },
      },
    ]);
    await assert.rejects(consultarEvolucion("", JWT, undefined, deps()), (e: unknown) => {
      return esErrorAcceso(e) && e.codigo === "INTEGRACION_ENTIDAD_NO_CONFIGURADA" && e.idSeguimiento === null;
    });
  });

  test("una respuesta fuera de contrato no se pinta a medias", async () => {
    simular([{ estado: 200, cuerpo: { data: [] } }]);
    await assert.rejects(consultarEvolucion("", JWT, undefined, deps()), (e: unknown) => esErrorAcceso(e) && e.codigo === "RESPUESTA_INESPERADA");
  });
});

describe("exportación", () => {
  test("200: archivo con el nombre de Content-Disposition y los filtros efectivos", async () => {
    simular([
      {
        estado: 200,
        cuerpo: "id;estado",
        cabeceras: {
          "content-type": "text/csv",
          "Content-Disposition": 'attachment; filename="colocacion_horizonte_2026-10-01_2026-10-31.csv"',
          "X-Filtros-Comercial": JSON.stringify(EVOLUCION.filtros),
        },
      },
    ]);
    const archivo = await exportarSolicitudes("fecha_desde=2026-10-01&formato=csv", JWT, undefined, deps());
    assert.equal(archivo.nombre, "colocacion_horizonte_2026-10-01_2026-10-31.csv");
    assert.equal(archivo.filtros?.fecha_desde, "2026-01-01");
    assert.ok(archivo.blob.size > 0);
  });

  test("413 llega como error, nunca como archivo", async () => {
    simular([{ estado: 413, cuerpo: { codigo: "EXPORTACION_DEMASIADO_GRANDE", mensaje: "m", detalles: null } }]);
    await assert.rejects(exportarSolicitudes("formato=xlsx", JWT, undefined, deps()), (e: unknown) => esErrorAcceso(e) && e.estado === 413);
  });

  test("nombre de archivo: filename*, comillas y rutas maliciosas", () => {
    assert.equal(nombreDeDisposicion("attachment; filename*=UTF-8''informe%20octubre.html", "x"), "informe octubre.html");
    assert.equal(nombreDeDisposicion('attachment; filename="../../etc/pass.csv"', "x"), "....etcpass.csv");
    assert.equal(nombreDeDisposicion(null, "colocacion.xlsx"), "colocacion.xlsx");
  });
});

const PREPARADA = {
  consulta_id: "c-1",
  entidad: "horizonte",
  estado: "cargando",
  paginas_leidas: 2,
  registros_examinados: 200,
  segundos_transcurridos: 3.2,
  filtros: { fecha_desde: "2026-10-01", fecha_hasta: "2026-11-24", estados: [], agrupacion: "mes" },
  desde_cache: false,
  cobertura_completa: false,
  consultado_en: null,
  expira_en: null,
  error: null,
};

describe("preparación", () => {
  test("POST /consultas con JSON, sin consulta_id; un 202 es un resultado", async () => {
    const llamadas = simular([{ estado: 202, cuerpo: PREPARADA }]);
    const progreso = await prepararConsulta(
      { consulta_id: "no-va", periodo: "trimestre", agrupacion: "mes" },
      false,
      JWT,
      undefined,
      deps(),
    );
    assert.equal(progreso.estado, "cargando");
    assert.equal(llamadas[0].url, `${BASE_PRUEBA}/v1/comercial/consultas`);
    assert.equal(llamadas[0].metodo, "POST");
    assert.equal(llamadas[0].cabeceras["Content-Type"], "application/json");
    assert.equal(llamadas[0].cabeceras["X-Entidad"], "horizonte");
    assert.deepEqual(llamadas[0].cuerpo, { periodo: "trimestre", agrupacion: "mes" });
  });

  test("«Actualizar datos» envía actualizar=true", async () => {
    const llamadas = simular([{ estado: 200, cuerpo: { ...PREPARADA, estado: "lista" } }]);
    await prepararConsulta({ periodo: "trimestre", agrupacion: "mes" }, true, JWT, undefined, deps());
    assert.equal((llamadas[0].cuerpo as { actualizar?: boolean }).actualizar, true);
  });

  test("503 sin capacidad conserva Retry-After; nunca el identificador de seguimiento", async () => {
    simular([
      {
        estado: 503,
        cuerpo: { codigo: "CONSULTAS_SIN_CAPACIDAD", mensaje: "m", detalles: null, id_seguimiento: "no" },
        cabeceras: { "Retry-After": "5", "X-Request-ID": "no" },
      },
    ]);
    await assert.rejects(
      prepararConsulta({}, false, JWT, undefined, deps()),
      (error: unknown) => esErrorAcceso(error) && error.reintentarEnSegundos === 5 && error.idSeguimiento === null,
    );
  });

  test("sondeo y detalle: rutas con el ID; un 410 llega como error", async () => {
    const llamadas = simular([
      { estado: 200, cuerpo: PREPARADA },
      { estado: 410, cuerpo: { codigo: "CONSULTA_EXPIRADA", mensaje: "m", detalles: null } },
    ]);
    await consultarProgreso("c-1", JWT, undefined, deps());
    assert.equal(llamadas[0].url, `${BASE_PRUEBA}/v1/comercial/consultas/c-1`);
    assert.equal(llamadas[0].metodo, "GET");
    await assert.rejects(
      consultarDetalle("c-1", "00000000-0000-4000-8000-000000000001", JWT, undefined, deps()),
      (error: unknown) => esErrorAcceso(error) && error.estado === 410,
    );
    assert.equal(
      llamadas[1].url,
      `${BASE_PRUEBA}/v1/comercial/consultas/c-1/creditos/00000000-0000-4000-8000-000000000001`,
    );
  });

  test("un progreso fuera de contrato no se acepta", async () => {
    simular([{ estado: 200, cuerpo: { ...PREPARADA, estado: "desconocido" } }]);
    await assert.rejects(consultarProgreso("c-1", JWT, undefined, deps()));
  });
});
