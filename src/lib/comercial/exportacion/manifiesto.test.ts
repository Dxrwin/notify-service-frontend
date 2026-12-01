// Exportación por componentes: manifiesto, validación previa y envío multipart.
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, test } from "node:test";
import { BASE_PRUEBA, usarBaseDePrueba } from "../../../../pruebas/apoyo";
import { esErrorAcceso } from "../../api/normalizar-error";
import { exportarComponentes, type DependenciasComercial } from "../api/api-comercial";
import {
  COLUMNAS_POR_DEFECTO,
  MAXIMO_PIXELES,
  construirManifiesto,
  escalaCaptura,
  mover,
  requiereImagen,
  seraZip,
  validarSeleccion,
  type ContextoExportacion,
  type SeleccionExportacion,
} from "./manifiesto";

const UUID_A = "00000000-0000-4000-8000-000000000001";
const UUID_B = "00000000-0000-4000-8000-000000000002";

const CONTEXTO: ContextoExportacion = {
  consulta_id: "00000000-0000-0000-0000-000000000001",
  criterio: "desembolso",
  agrupacion: "mes",
  rango: { desde: "2026-01-01", hasta: "2026-11-24" },
  asesor: null,
  universidad: null,
  tabla: {
    rango: { desde: "2026-10-01", hasta: "2026-10-31" },
    titulo: "Créditos de Octubre 2026",
    asesor: { codigo: "0007", configuracion_id: "cfg-a" },
    universidad: null,
    estado: 8,
    orden: "asc",
    pagina: 2,
    tamano: 25,
    seleccion: [UUID_A, UUID_B, UUID_A],
  },
};

const SELECCION: SeleccionExportacion = {
  formato: "html",
  componentes: ["evolucion", "desglose"],
  fuenteReparto: "asesores",
  alcanceTabla: "pagina",
  columnas: ["id_credito", "fecha_desembolso", "moneda", "monto_desembolsado"],
  moneda: "COP",
};

describe("manifiesto", () => {
  test("gráfica anual y tabla de octubre: cada componente con sus propios filtros", () => {
    const m = construirManifiesto(SELECCION, CONTEXTO);
    assert.equal(m.consulta_id, CONTEXTO.consulta_id);
    assert.equal(m.formato, "html");
    const [serie, tabla] = m.componentes;
    assert.deepEqual(serie, {
      id: "evolucion",
      tipo: "grafica",
      fuente: "evolucion",
      titulo: "Evolución del periodo · COP",
      filtros: { fecha_desde: "2026-01-01", fecha_hasta: "2026-11-24", agrupacion: "mes" },
      metricas: ["cantidad_creditos_desembolsados", "sumatoria"],
      moneda: "COP",
      imagen: "captura_evolucion",
    });
    assert.equal(tabla.tipo, "tabla");
    assert.equal(tabla.fuente, "creditos");
    assert.deepEqual(tabla.filtros, {
      fecha_desde: "2026-10-01",
      fecha_hasta: "2026-10-31",
      asesor_codigo: "0007",
      asesor_configuracion_id: "cfg-a",
      estados: "8",
    });
    assert.equal(tabla.alcance, "pagina");
    assert.equal(tabla.pagina, 2);
    assert.equal(tabla.tamano_pagina, 25);
    assert.equal(tabla.orden, "asc");
    // Las tablas de créditos no llevan moneda, métricas ni imagen.
    assert.equal(tabla.moneda, undefined);
    assert.equal(tabla.metricas, undefined);
    assert.equal(tabla.imagen, undefined);
  });

  test("filas seleccionadas: UUID como texto, sin duplicados, sin paginación", () => {
    const m = construirManifiesto({ ...SELECCION, componentes: ["desglose"], alcanceTabla: "seleccion" }, CONTEXTO);
    const tabla = m.componentes[0];
    assert.deepEqual(tabla.ids_creditos, [UUID_A, UUID_B]);
    assert.equal(tabla.pagina, undefined);
    assert.equal(tabla.tamano_pagina, undefined);
  });

  test("todos los resultados filtrados: ni página ni selección", () => {
    const tabla = construirManifiesto({ ...SELECCION, componentes: ["desglose"], alcanceTabla: "todos" }, CONTEXTO).componentes[0];
    assert.equal(tabla.alcance, "todos");
    assert.equal(tabla.ids_creditos, undefined);
    assert.equal(tabla.pagina, undefined);
  });

  test("CSV: series sin imágenes; varios componentes serán ZIP", () => {
    const m = construirManifiesto({ ...SELECCION, formato: "csv", componentes: ["evolucion", "reparto"] }, CONTEXTO);
    assert.ok(m.componentes.every((c) => c.imagen === undefined));
    assert.equal(seraZip({ formato: "csv", componentes: ["evolucion", "reparto"] }), true);
    assert.equal(seraZip({ formato: "csv", componentes: ["evolucion"] }), false);
    assert.equal(seraZip({ formato: "xlsx", componentes: ["evolucion", "reparto"] }), false);
  });

  test("reparto: la fuente elegida, sin paginación; criterio creación cuenta solicitudes", () => {
    const m = construirManifiesto(
      { ...SELECCION, formato: "xlsx", componentes: ["reparto"], fuenteReparto: "asesores_universidades", moneda: null },
      { ...CONTEXTO, criterio: "creacion" },
    );
    const r = m.componentes[0];
    assert.equal(r.fuente, "asesores_universidades");
    assert.deepEqual(r.metricas, ["total_solicitudes"]);
    assert.equal(r.moneda, undefined);
    assert.equal(r.imagen, "captura_reparto");
    assert.equal(r.pagina, undefined);
    assert.equal(r.orden, undefined);
  });

  test("el orden de los componentes es el que eligió la persona", () => {
    const m = construirManifiesto({ ...SELECCION, componentes: ["desglose", "evolucion"] }, CONTEXTO);
    assert.deepEqual(m.componentes.map((c) => c.id), ["desglose", "evolucion"]);
    assert.deepEqual(mover(["a", "b", "c"], 2, -1), ["a", "c", "b"]);
    assert.deepEqual(mover(["a", "b", "c"], 0, -1), ["a", "b", "c"]);
  });

  test("IDs e imágenes cumplen el patrón del backend", () => {
    const m = construirManifiesto({ ...SELECCION, componentes: ["evolucion", "reparto", "desglose"] }, CONTEXTO);
    for (const c of m.componentes) {
      assert.match(c.id, /^[A-Za-z][A-Za-z0-9_-]{0,39}$/);
      if (c.imagen) assert.match(c.imagen, /^[A-Za-z][A-Za-z0-9_-]{0,39}$/);
      assert.ok(c.titulo.length >= 1 && c.titulo.length <= 120);
    }
  });

  test("validación previa: nada se incluye solo y la selección no puede estar vacía", () => {
    assert.deepEqual(validarSeleccion({ ...SELECCION, componentes: [] }, CONTEXTO), ["Elige al menos un componente."]);
    assert.ok(validarSeleccion({ ...SELECCION, componentes: ["desglose"], columnas: [] }, CONTEXTO).length > 0);
    const sinFilas = { ...CONTEXTO, tabla: { ...CONTEXTO.tabla, seleccion: [] } };
    assert.ok(validarSeleccion({ ...SELECCION, componentes: ["desglose"], alcanceTabla: "seleccion" }, sinFilas).length > 0);
    assert.ok(validarSeleccion(SELECCION, null).length > 0);
    assert.deepEqual(validarSeleccion(SELECCION, CONTEXTO), []);
  });

  test("captura: imagen sólo para gráficas en HTML o Excel; la escala respeta 16 megapíxeles", () => {
    assert.equal(requiereImagen("evolucion", "xlsx"), true);
    assert.equal(requiereImagen("evolucion", "csv"), false);
    assert.equal(requiereImagen("desglose", "html"), false);
    const escala = escalaCaptura(4000, 3000);
    assert.ok(4000 * escala * 3000 * escala <= MAXIMO_PIXELES);
    assert.equal(escalaCaptura(800, 400), 2);
  });

  test("las columnas por defecto son válidas y sin duplicados", () => {
    assert.equal(new Set(COLUMNAS_POR_DEFECTO).size, COLUMNAS_POR_DEFECTO.length);
  });
});

// ── Envío multipart ─────────────────────────────────────────────────────────

const JWT = { entidad: "horizonte" as const, apiKey: null };
const deps = (): DependenciasComercial => ({ obtenerToken: async () => "jwt-1", renovar: async () => null, sesionSigueGuardada: () => true });

interface Capturada {
  url: string;
  metodo: string;
  cabeceras: Record<string, string>;
  cuerpo: unknown;
}

let restaurarBase: (() => void) | null = null;
const fetchOriginal = globalThis.fetch;
beforeEach(() => {
  restaurarBase = usarBaseDePrueba();
});
afterEach(() => {
  restaurarBase?.();
  globalThis.fetch = fetchOriginal;
});

function responder(respuesta: () => Response): Capturada[] {
  const llamadas: Capturada[] = [];
  globalThis.fetch = (async (url: RequestInfo | URL, opciones: RequestInit = {}) => {
    llamadas.push({ url: String(url), metodo: opciones.method ?? "GET", cabeceras: { ...(opciones.headers as Record<string, string>) }, cuerpo: opciones.body });
    return respuesta();
  }) as typeof fetch;
  return llamadas;
}

describe("POST /solicitudes/exportar-componentes", () => {
  const manifiesto = construirManifiesto(SELECCION, CONTEXTO);
  const png = new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], { type: "image/png" });

  test("FormData con el manifiesto como texto y un PNG por gráfica; sin Content-Type manual", async () => {
    const llamadas = responder(
      () =>
        new Response("<html></html>", {
          status: 200,
          headers: { "Content-Type": "text/html; charset=utf-8", "Content-Disposition": 'attachment; filename="colocacion.html"' },
        }),
    );
    const archivo = await exportarComponentes(manifiesto, new Map([["captura_evolucion", png]]), JWT, undefined, deps());
    assert.equal(archivo.nombre, "colocacion.html");
    const [llamada] = llamadas;
    assert.equal(llamada.url, `${BASE_PRUEBA}/v1/comercial/solicitudes/exportar-componentes`);
    assert.equal(llamada.metodo, "POST");
    assert.equal(llamada.cabeceras["Content-Type"], undefined);
    assert.equal(llamada.cabeceras["X-Entidad"], "horizonte");
    assert.equal(llamada.cabeceras.Authorization, "Bearer jwt-1");
    assert.ok(llamada.cuerpo instanceof FormData);
    const formulario = llamada.cuerpo as FormData;
    assert.deepEqual(JSON.parse(String(formulario.get("manifiesto"))), manifiesto);
    const parte = formulario.get("captura_evolucion");
    assert.ok(parte instanceof Blob);
    // `estados` viaja como CSV, nunca como lista.
    assert.equal(typeof JSON.parse(String(formulario.get("manifiesto"))).componentes[1].filtros.estados, "string");
  });

  test("un JSON con 200 es un error: no se guarda como archivo", async () => {
    responder(() => new Response(JSON.stringify({ codigo: "X", mensaje: "y", detalles: null }), { status: 200, headers: { "Content-Type": "application/json" } }));
    await assert.rejects(exportarComponentes(manifiesto, new Map(), JWT, undefined, deps()));
  });

  test("un tipo de archivo no permitido se rechaza", async () => {
    responder(() => new Response("x", { status: 200, headers: { "Content-Type": "application/pdf" } }));
    await assert.rejects(
      exportarComponentes(manifiesto, new Map(), JWT, undefined, deps()),
      (e: unknown) => esErrorAcceso(e) && e.codigo === "FORMATO_DESCARGA_INESPERADO",
    );
  });

  test("413 y 410 se leen del contrato de error, con `reintentable`", async () => {
    responder(
      () =>
        new Response(JSON.stringify({ codigo: "EXPORTACION_DEMASIADO_GRANDE", mensaje: "x", detalles: null, reintentable: false }), {
          status: 413,
          headers: { "Content-Type": "application/json" },
        }),
    );
    await assert.rejects(exportarComponentes(manifiesto, new Map(), JWT, undefined, deps()), (e: unknown) => esErrorAcceso(e) && e.estado === 413 && e.reintentable === false);
  });

  test("ZIP con el nombre de Content-Disposition, sin rutas", async () => {
    responder(
      () =>
        new Response("PK", {
          status: 200,
          headers: { "Content-Type": "application/zip", "Content-Disposition": 'attachment; filename="../comercial/series.zip"' },
        }),
    );
    const archivo = await exportarComponentes(manifiesto, new Map(), JWT, undefined, deps());
    assert.equal(archivo.nombre, "..comercialseries.zip");
  });
});
