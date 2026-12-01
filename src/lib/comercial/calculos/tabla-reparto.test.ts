// Tabla y reparto: nombres según su resolución, grupos filtrables y esperas de
// los reintentos.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { CreditoComercial, Distribucion, TotalesSolicitudes } from "../../../types/comercial";
import { avisoReferencia, nombreReferencia, presentarUniversidad } from "./metricas";
import { esperaReintento, MAXIMO_REINTENTOS_COMPONENTE } from "../api/preparacion";
import { asesorFiltrable, gruposReparto, mismoAsesor } from "./reparto";

function credito(cambios: Partial<CreditoComercial>): CreditoComercial {
  return {
    id_credito: "c1",
    referencia: "U_H7PORDG",
    consecutivo: null,
    linea: { id: null, parent_id: null, nombre: null, moneda: "COP" },
    fecha_creacion: "2026-11-24T17:00:00Z",
    fecha_desembolso: "2026-11-24T17:44:00Z",
    estado: { codigo: 7, nombre: "DESEMBOLSADO" },
    titular: { nombre: "Titular", documento: null, telefono: null, correo: null },
    universidad: { codigo: "17", nombre: null },
    monto_solicitado: null,
    monto_desembolso_previsto: null,
    monto_desembolsado: "2144136.22",
    asesor: { codigo: "2888", nombre: null, configuracion_id: "cfg-a", resolucion: "no_encontrado" },
    ...cambios,
  };
}

describe("nombres según la resolución (contrato del 25/11)", () => {
  test("resuelto muestra el nombre; sin asignar dice «Sin asesor»", () => {
    const resuelto = { codigo: "2888", nombre: "YEFERSON CORREDOR", configuracion_id: "cfg-a", resolucion: "resuelto" } as const;
    assert.equal(nombreReferencia(resuelto, "Asesor"), "YEFERSON CORREDOR");
    assert.equal(avisoReferencia(resuelto), null);
    const libre = { codigo: null, nombre: null, configuracion_id: null, resolucion: "sin_asignar" } as const;
    assert.equal(nombreReferencia(libre, "Asesor"), "Sin asesor");
    assert.equal(avisoReferencia(libre), null);
  });

  test("no encontrado, ambiguo y catálogo no disponible conservan el código y llevan aviso", () => {
    const casos = [
      ["no_encontrado", "Sin nombre disponible"],
      ["ambiguo", "Opción ambigua"],
      ["catalogo_no_disponible", "Nombre temporalmente no disponible"],
    ] as const;
    for (const [resolucion, aviso] of casos) {
      const ref = { codigo: "0007", nombre: null, configuracion_id: "cfg-a", resolucion };
      assert.equal(nombreReferencia(ref, "Asesor"), "Asesor 0007", resolucion);
      assert.equal(avisoReferencia(ref), aviso);
    }
  });

  test("la fila no se completa con el catálogo: lo que diga el servidor es lo que se muestra", () => {
    const fila = credito({});
    assert.equal(nombreReferencia(fila.asesor, "Asesor"), "Asesor 2888");
    assert.equal(avisoReferencia(fila.asesor), "Sin nombre disponible");
  });

  test("universidad null es ausencia de datos; con resolución se presenta igual que el asesor", () => {
    assert.deepEqual(presentarUniversidad(null), { nombre: "Sin datos de universidad", aviso: null });
    assert.deepEqual(presentarUniversidad({ codigo: "17", nombre: "UNIVERSIDAD EAN", configuracion_id: "cfg-u", resolucion: "resuelto" }), {
      nombre: "UNIVERSIDAD EAN",
      aviso: null,
    });
    assert.deepEqual(presentarUniversidad({ codigo: "9", nombre: null, configuracion_id: null, resolucion: "ambiguo" }), {
      nombre: "Universidad 9",
      aviso: "Opción ambigua",
    });
    // Contrato anterior, sin resolución: con nombre se toma como resuelta.
    assert.equal(presentarUniversidad({ codigo: "2", nombre: "UNIVERSIDAD SAN BUENAVENTURA" }).nombre, "UNIVERSIDAD SAN BUENAVENTURA");
  });
});

const T = (n: number): TotalesSolicitudes => ({
  ritmo_diario_promedio: 0,
  colocacion_promedio_cantidad: 0,
  periodos_considerados: 1,
  cantidad_creditos_desembolsados: n,
  total_solicitudes: n,
  total_solicitudes_aprobados: 0,
  total_solicitudes_desembolsando: 0,
  total_solicitudes_desembolsados: 0,
  totales_por_estado: [],
  estadisticas_cantidades: { dias: 1, sumatoria: n, promedio: n, mediana: 0, modas: [] },
  desembolsos: [],
});

describe("reparto", () => {
  const visley = { codigo: "2444", nombre: "VISLEY SALAS", configuracion_id: "cfg-a", resolucion: "resuelto" as const };
  const sin = { codigo: null, nombre: null, configuracion_id: null, resolucion: "sin_asignar" as const };
  const ean = { codigo: "17", nombre: "UNIVERSIDAD EAN", configuracion_id: "cfg-u", resolucion: "resuelto" as const };
  const datos = {
    filtros: { criterio_fecha: "desembolso" },
    asesores: [
      { ...T(5), referencia: sin },
      { ...T(14), referencia: visley },
    ],
    universidades: [{ ...T(19), referencia: ean }],
    asesores_universidades: [{ ...T(14), asesor: visley, universidad: ean }],
  } as unknown as Distribucion;

  test("ordenados por créditos con su parte del total", () => {
    const grupos = gruposReparto(datos, "asesores", "desembolso");
    assert.deepEqual(grupos.map((g) => [g.nombre, g.cantidad]), [["VISLEY SALAS", 14], ["Sin asesor", 5]]);
    assert.equal(Math.round(grupos[0].parte * 100), 74);
  });

  test("sólo un asesor resuelto se puede usar para filtrar la tabla", () => {
    const [visleyGrupo, sinGrupo] = gruposReparto(datos, "asesores", "desembolso");
    assert.deepEqual(visleyGrupo.asesor, { codigo: "2444", configuracion_id: "cfg-a", nombre: "VISLEY SALAS" });
    assert.equal(sinGrupo.asesor, null);
    assert.equal(asesorFiltrable({ ...visley, resolucion: "no_encontrado" }), null);
  });

  test("en el cruce se filtra sólo por el asesor de la fila; universidades no filtran", () => {
    assert.equal(gruposReparto(datos, "cruce", "desembolso")[0].asesor?.codigo, "2444");
    assert.equal(gruposReparto(datos, "universidades", "desembolso")[0].asesor, null);
    assert.ok(mismoAsesor(gruposReparto(datos, "cruce", "desembolso")[0].asesor, { codigo: "2444", configuracion_id: "cfg-a" }));
  });
});

describe("reintentos de un componente", () => {
  test("como máximo 3, con esperas crecientes o las del servidor", () => {
    assert.equal(MAXIMO_REINTENTOS_COMPONENTE, 3);
    assert.deepEqual([0, 1, 2].map((i) => esperaReintento(i)), [1000, 2000, 4000]);
    assert.equal(esperaReintento(0, 5), 5000);
    assert.equal(esperaReintento(0, 600), 30_000, "nunca más de 30 s");
  });
});

import { MAXIMO_PORCIONES, porcionDe, porcionesCirculares } from "./circular";

describe("gráfica circular", () => {
  const PALETA = ["#1", "#2", "#3", "#4", "#5", "#6"];
  const periodo = (i: number, creditos: number, valor: number | null = creditos * 10) => ({
    clave: `p${i}`,
    etiqueta: `P${i}`,
    creditos,
    valor,
  });

  test("con pocos periodos, una porción por periodo y colores en orden cronológico", () => {
    const porciones = porcionesCirculares([periodo(0, 51), periodo(1, 44)], PALETA, "#gris");
    assert.deepEqual(porciones.map((p) => [p.etiqueta, p.color, p.indice]), [["P0", "#1", 0], ["P1", "#2", 1]]);
  });

  test("más de 6 periodos: los 5 con más créditos y «Otros» en gris, sin perder total", () => {
    const serie = Array.from({ length: 31 }, (_, i) => periodo(i, (i * 7) % 11));
    const porciones = porcionesCirculares(serie, PALETA, "#gris");
    assert.equal(porciones.length, MAXIMO_PORCIONES);
    const otros = porciones.at(-1)!;
    assert.equal(otros.indice, null);
    assert.equal(otros.color, "#gris");
    assert.match(otros.etiqueta, /^Otros \(\d+\)$/);
    const suma = (lista: { creditos: number }[]) => lista.reduce((s, p) => s + p.creditos, 0);
    assert.equal(suma(porciones), suma(serie));
    const mostradas = porciones.slice(0, -1);
    assert.deepEqual(mostradas.map((p) => p.indice), [...mostradas.map((p) => p.indice)].sort((a, b) => (a ?? 0) - (b ?? 0)), "orden cronológico");
    assert.deepEqual(mostradas.map((p) => p.color), PALETA.slice(0, 5), "el color sigue al orden, no al tamaño");
  });

  test("los periodos sin créditos ni valor no ocupan porción; un periodo agrupado se marca en «Otros»", () => {
    const serie = [periodo(0, 0, 0), ...Array.from({ length: 8 }, (_, i) => periodo(i + 1, i + 1))];
    const porciones = porcionesCirculares(serie, PALETA, "#gris");
    assert.ok(!porciones.some((p) => p.indice === 0));
    const otros = porciones.findIndex((p) => p.indice === null);
    assert.equal(porcionDe(porciones, 1), otros, "P1 (pocos créditos) va en «Otros»");
    assert.equal(porcionDe(porciones, 8), porciones.findIndex((p) => p.indice === 8));
    assert.equal(porcionDe(porciones, null), null);
  });
});
