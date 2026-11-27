// Tabla y reparto: nombres perdidos, orden «más antiguos», grupos filtrables y
// esperas de los reintentos.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { CreditoComercial, Distribucion, OpcionCatalogo, TotalesSolicitudes } from "../../../types/comercial";
import { completarAtribucion, planPaginaAntigua } from "./atribucion";
import { esperaReintento, MAXIMO_REINTENTOS_COMPONENTE } from "../api/preparacion";
import { asesorFiltrable, gruposReparto, mismoAsesor } from "./reparto";

const ASESORES: OpcionCatalogo[] = [
  { codigo: "2888", nombre: "YEFERSON CORREDOR", configuracion_id: "cfg-a", campo_id: "asesora" },
  { codigo: "2444", nombre: "VISLEY SALAS", configuracion_id: "cfg-a", campo_id: "asesora" },
];
const UNIVERSIDADES: OpcionCatalogo[] = [
  { codigo: "17", nombre: "UNIVERSIDAD EAN", configuracion_id: "cfg-u", campo_id: "institucion" },
  { codigo: "2", nombre: "UNIVERSIDAD SAN BUENAVENTURA", configuracion_id: "cfg-u", campo_id: "institucion" },
  { codigo: "9", nombre: "Uno", configuracion_id: "cfg-u", campo_id: "institucion" },
  { codigo: "9", nombre: "Otro", configuracion_id: "cfg-u2", campo_id: "institucion" },
];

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

describe("nombres que el servidor no devolvió", () => {
  test("«Asesor 2888 · No encontrado» con el código en el catálogo: se completa", () => {
    const r = completarAtribucion([credito({})], ASESORES, UNIVERSIDADES);
    assert.equal(r.creditos[0].asesor.nombre, "YEFERSON CORREDOR");
    assert.equal(r.creditos[0].asesor.resolucion, "resuelto");
    assert.equal(r.creditos[0].universidad?.nombre, "UNIVERSIDAD EAN");
    assert.equal(r.completadas, 1);
    assert.equal(r.sinCatalogo, 0);
  });

  test("un código que el catálogo no tiene conserva su etiqueta: nada se inventa", () => {
    const desconocido = credito({ asesor: { codigo: "9999", nombre: null, configuracion_id: "cfg-a", resolucion: "no_encontrado" }, universidad: null });
    const r = completarAtribucion([desconocido], ASESORES, UNIVERSIDADES);
    assert.equal(r.creditos[0].asesor.resolucion, "no_encontrado");
    assert.equal(r.creditos[0].asesor.nombre, null);
    assert.equal(r.completadas, 0);
  });

  test("un código de universidad repetido entre configuraciones es ambiguo: no se usa", () => {
    const r = completarAtribucion([credito({ asesor: { ...credito({}).asesor, resolucion: "resuelto", nombre: "X" }, universidad: { codigo: "9", nombre: null } })], ASESORES, UNIVERSIDADES);
    assert.equal(r.creditos[0].universidad?.nombre, null);
  });

  test("sin catálogos cargados la pérdida se cuenta, para reintentar", () => {
    const r = completarAtribucion([credito({})], null, null);
    assert.equal(r.completadas, 0);
    assert.equal(r.sinCatalogo, 1);
  });

  test("filas resueltas, ambiguas o sin asignar no se tocan", () => {
    const filas = [
      credito({ asesor: { codigo: "2888", nombre: "YEFERSON CORREDOR", configuracion_id: "cfg-a", resolucion: "resuelto" }, universidad: { codigo: "17", nombre: "UNIVERSIDAD EAN" } }),
      credito({ asesor: { codigo: null, nombre: null, configuracion_id: null, resolucion: "sin_asignar" }, universidad: null }),
      credito({ asesor: { codigo: "2888", nombre: null, configuracion_id: "cfg-a", resolucion: "ambiguo" }, universidad: null }),
    ];
    const r = completarAtribucion(filas, ASESORES, UNIVERSIDADES);
    assert.equal(r.completadas, 0);
    assert.deepEqual(r.creditos, filas);
  });
});

describe("orden «más antiguos»", () => {
  test("44 créditos de 25 en 25: la página 1 son los 25 más antiguos (dos páginas del servidor)", () => {
    assert.deepEqual(planPaginaAntigua(1, 25, 44), { paginas: [1, 2], desde: 19, hasta: 44 });
    assert.deepEqual(planPaginaAntigua(2, 25, 44), { paginas: [1], desde: 0, hasta: 19 });
  });

  test("con páginas exactas basta una página del servidor", () => {
    assert.deepEqual(planPaginaAntigua(1, 25, 50), { paginas: [2], desde: 0, hasta: 25 });
    assert.deepEqual(planPaginaAntigua(2, 25, 50), { paginas: [1], desde: 0, hasta: 25 });
  });

  test("recorrer todas las páginas devuelve cada crédito una vez, del más antiguo al más reciente", () => {
    const total = 95;
    const descendente = Array.from({ length: total }, (_, i) => total - i); // 95 (reciente) … 1 (antiguo)
    for (const tamano of [10, 25, 50]) {
      const vistos: number[] = [];
      for (let pagina = 1; pagina <= Math.ceil(total / tamano); pagina += 1) {
        const plan = planPaginaAntigua(pagina, tamano, total);
        const filas = plan.paginas.flatMap((n) => descendente.slice((n - 1) * tamano, n * tamano));
        vistos.push(...filas.slice(plan.desde, plan.hasta).reverse());
      }
      assert.deepEqual(vistos, Array.from({ length: total }, (_, i) => i + 1), `tamaño ${tamano}`);
    }
  });

  test("sin créditos no se pide nada fuera de la primera página", () => {
    assert.deepEqual(planPaginaAntigua(1, 25, 0), { paginas: [1], desde: 0, hasta: 0 });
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
    assert.deepEqual(grupos.map((g) => [g.nombre, g.cantidad]), [["VISLEY SALAS", 14], ["Sin asignar", 5]]);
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
