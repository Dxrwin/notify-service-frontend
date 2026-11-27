// Avisos, renovación anticipada y coordinación entre pestañas, con reloj
// controlado: dos «pestañas» con su sessionStorage y un localStorage común,
// un candado exclusivo real y un canal que entrega los mensajes a la otra.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { crearAlmacen, crearAlmacenes, respuestaToken } from "../../../../pruebas/apoyo";
import { ErrorAcceso } from "../../api/normalizar-error";
import type { RespuestaToken } from "../../../types/autenticacion";
import {
  adoptarRenovacion,
  guardarSesion,
  leerGeneracion,
  leerSesion,
  type Almacenes,
} from "./almacenamiento-sesion";
import type { CanalSesion, Candado, MensajeSesion } from "./canal-sesion";
import { AVISO_ABSOLUTO_MS, formatearCuentaAtras, planificarSesion } from "./plan-sesion";
import { obtenerTokenAccesoVigente, renovarAnticipadamente } from "./renovador-sesion";

const T0 = 1_800_000_000_000;
const MIN = 60_000;

function plazos(acceso: number | null, absoluto: number | null) {
  return {
    tokenAcceso: acceso === null ? null : "a",
    expiraAccesoEn: acceso,
    tokenRenovacion: absoluto === null ? null : "r",
    expiraRenovacionEn: absoluto,
  };
}

describe("plan de la sesión", () => {
  const sesion = plazos(T0 + 60 * MIN, T0 + 120 * MIN);

  test("recién iniciada: nada que avisar; se vuelve a mirar 5 min antes del acceso", () => {
    const plan = planificarSesion(sesion, T0);
    assert.equal(plan.avisoAcceso, false);
    assert.equal(plan.renovar, false);
    assert.equal(plan.avisoAbsoluto, false);
    assert.equal(plan.proximaRevisionMs, 55 * MIN);
  });

  test("5 min antes del acceso se avisa; a falta de 60 s se renueva", () => {
    assert.equal(planificarSesion(sesion, T0 + 56 * MIN).avisoAcceso, true);
    assert.equal(planificarSesion(sesion, T0 + 56 * MIN).renovar, false);
    const casi = planificarSesion(sesion, T0 + 59.5 * MIN);
    assert.equal(casi.renovar, true);
    assert.equal(casi.avisoAcceso, false);
  });

  test("al volver con el acceso ya vencido y la sesión vigente, se renueva", () => {
    assert.equal(planificarSesion(sesion, T0 + 70 * MIN).renovar, true);
    assert.equal(planificarSesion(sesion, T0 + 70 * MIN).vencida, false);
  });

  test("últimos 5 min de la sesión: aviso persistente que la renovación no oculta", () => {
    const renovada = plazos(T0 + 120 * MIN, T0 + 120 * MIN);
    const plan = planificarSesion(renovada, T0 + 120 * MIN - AVISO_ABSOLUTO_MS + 1000);
    assert.equal(plan.avisoAbsoluto, true);
    // El acceso dura lo mismo que la sesión: renovar no la extiende, no se intenta.
    assert.equal(plan.renovar, false);
  });

  test("vencida la sesión absoluta, se cierra", () => {
    assert.equal(planificarSesion(sesion, T0 + 120 * MIN).vencida, true);
    assert.equal(planificarSesion(sesion, T0 + 120 * MIN).proximaRevisionMs, null);
  });

  test("sin sesión por cuenta (API Key o vacía) no hay nada que supervisar", () => {
    const plan = planificarSesion(plazos(null, null), T0);
    assert.equal(plan.hayCuenta, false);
    assert.equal(plan.vencida, false);
  });

  test("cuenta atrás legible", () => {
    assert.equal(formatearCuentaAtras(245_000), "4:05");
    assert.equal(formatearCuentaAtras(-5), "0:00");
  });
});

// ── Dos pestañas ────────────────────────────────────────────────────────────

/** Candado exclusivo real: las tareas se ejecutan de una en una. */
function crearCandado(): Candado & { tomas: number } {
  let cola: Promise<unknown> = Promise.resolve();
  const candado = (<T,>(tarea: () => Promise<T>) => {
    candado.tomas += 1;
    const turno = cola.then(tarea, tarea);
    cola = turno.catch(() => undefined);
    return turno;
  }) as Candado & { tomas: number };
  candado.tomas = 0;
  return candado;
}

/** Canal entre pestañas: lo que una publica lo reciben las demás. */
function crearBus() {
  const oyentes = new Map<string, (mensaje: MensajeSesion) => void>();
  const publicados: MensajeSesion[] = [];
  const canal = (pestana: string, entregar = true): CanalSesion => ({
    publicar(mensaje) {
      publicados.push(mensaje);
      if (!entregar) return;
      for (const [otra, oyente] of oyentes) if (otra !== pestana) oyente(mensaje);
    },
    escuchar(oyente) {
      oyentes.set(pestana, oyente);
      return () => oyentes.delete(pestana);
    },
  });
  return { canal, publicados };
}

function dosPestanas() {
  const local = crearAlmacen();
  const a: Almacenes = { sesion: crearAlmacen(), local };
  const b: Almacenes = { sesion: crearAlmacen(), local };
  guardarSesion(respuestaToken(), { ahora: T0, almacenes: a });
  guardarSesion(respuestaToken(), { ahora: T0, almacenes: b });
  return { a, b, local };
}

const renovada = (n: number): RespuestaToken =>
  respuestaToken({
    token_acceso: `acceso-${n}`,
    token_renovacion: `renovacion-${n}`,
    token_acceso_expira_en: 3600,
    token_renovacion_expira_en: 3540,
  });

describe("renovación coordinada entre pestañas", () => {
  test("una pestaña renueva; la otra adopta su token y no renueva", async () => {
    const { a, b } = dosPestanas();
    const candado = crearCandado();
    const bus = crearBus();
    bus.canal("b").escuchar((mensaje) => {
      if (mensaje.tipo === "renovada") adoptarRenovacion(mensaje, b);
    });
    const usados: string[] = [];
    const renovar = async (token: string) => {
      usados.push(token);
      return renovada(2);
    };
    const ahora = () => T0 + 59.5 * MIN;
    const registros: unknown[] = [];

    const tokenA = await obtenerTokenAccesoVigente({
      almacenes: a,
      ahora,
      renovar,
      candado,
      canal: bus.canal("a"),
      registrar: (datos) => registros.push(datos),
    });
    const resultadoB = await renovarAnticipadamente({ almacenes: b, ahora, renovar, candado, canal: bus.canal("b") });

    assert.equal(tokenA, "acceso-2");
    assert.equal(resultadoB, "vigente", "la segunda pestaña encontró el acceso ya renovado");
    assert.deepEqual(usados, ["renovacion-1"], "una sola renovación entre las dos");
    assert.equal(leerSesion(b).tokenAcceso, "acceso-2");
    assert.equal(candado.tomas, 2, "ambas pasaron por el candado");
    assert.equal(leerGeneracion(a), 1);
    assert.equal(registros.length, 1);
  });

  test("si el mensaje no llegó, la otra renueva con el token rotado, nunca con el usado", async () => {
    const { a, b } = dosPestanas();
    const candado = crearCandado();
    const bus = crearBus();
    const usados: string[] = [];
    let n = 1;
    const renovar = async (token: string) => {
      usados.push(token);
      n += 1;
      return renovada(n);
    };
    const ahora = () => T0 + 59.5 * MIN;
    await obtenerTokenAccesoVigente({ almacenes: a, ahora, renovar, candado, canal: bus.canal("a", false) });
    await renovarAnticipadamente({ almacenes: b, ahora, renovar, candado, canal: bus.canal("b", false) });
    assert.deepEqual(usados, ["renovacion-1", "renovacion-2"]);
  });

  test("los plazos se cuentan desde que salió la petición", async () => {
    const almacenes = crearAlmacenes();
    guardarSesion(respuestaToken(), { ahora: T0, almacenes });
    let reloj = T0 + 59.5 * MIN;
    const salida = reloj;
    await renovarAnticipadamente({
      almacenes,
      ahora: () => reloj,
      renovar: async () => {
        reloj += 5000; // la respuesta tarda 5 s
        return renovada(2);
      },
      candado: crearCandado(),
      canal: crearBus().canal("a"),
      registrar: () => undefined,
    });
    assert.equal(leerSesion(almacenes).expiraAccesoEn, salida + 3600 * 1000);
  });

  test("la consola sólo recibe la hora y los dos vencimientos, sin tokens", async () => {
    const almacenes = crearAlmacenes();
    guardarSesion(respuestaToken(), { ahora: T0, almacenes });
    const original = console.info;
    const escritos: unknown[][] = [];
    console.info = (...argumentos: unknown[]) => {
      escritos.push(argumentos);
    };
    try {
      await renovarAnticipadamente({
        almacenes,
        ahora: () => T0 + 59.5 * MIN,
        renovar: async () => renovada(2),
        candado: crearCandado(),
        canal: crearBus().canal("a"),
      });
    } finally {
      console.info = original;
    }
    assert.equal(escritos.length, 1);
    assert.equal(escritos[0][0], "[sesion] Renovación correcta");
    assert.deepEqual(Object.keys(escritos[0][1] as object).sort(), ["accesoExpiraEn", "hora", "sesionExpiraEn"]);
    const texto = JSON.stringify(escritos);
    for (const secreto of ["acceso-", "renovacion-", "usuario@", "Bearer"]) assert.ok(!texto.includes(secreto), secreto);
  });

  test("un rechazo de la renovación limpia la sesión y avisa a las demás pestañas", async () => {
    const { a } = dosPestanas();
    const bus = crearBus();
    const resultado = await renovarAnticipadamente({
      almacenes: a,
      ahora: () => T0 + 59.5 * MIN,
      renovar: async () => {
        throw new ErrorAcceso({ estado: 401, codigo: "ACCESO_NO_AUTORIZADO", mensaje: "m" });
      },
      candado: crearCandado(),
      canal: bus.canal("a"),
    });
    assert.equal(resultado, "cerrada");
    assert.equal(leerSesion(a).tokenRenovacion, null);
    assert.deepEqual(bus.publicados, [{ tipo: "cerrada" }]);
  });

  test("un fallo de red conserva la sesión para reintentar", async () => {
    const { a } = dosPestanas();
    const resultado = await renovarAnticipadamente({
      almacenes: a,
      ahora: () => T0 + 59.5 * MIN,
      renovar: async () => {
        throw new ErrorAcceso({ estado: 0, codigo: "ERROR_RED", mensaje: "m" });
      },
      candado: crearCandado(),
      canal: crearBus().canal("a"),
    });
    assert.equal(resultado, "transitorio");
    assert.equal(leerSesion(a).tokenRenovacion, "renovacion-1");
  });

  test("sólo se adopta la renovación del mismo usuario y nunca un token más viejo", () => {
    const { b } = dosPestanas();
    const base = { tokenAcceso: "acceso-9", expiraAccesoEn: T0 + 90 * MIN };
    const otro = { ...respuestaToken().usuario, id: "11111111-1111-4111-8111-111111111111" };
    assert.equal(adoptarRenovacion({ ...base, usuario: otro }, b), false);
    assert.equal(adoptarRenovacion({ ...base, expiraAccesoEn: T0 + 10 * MIN, usuario: respuestaToken().usuario }, b), false);
    assert.equal(adoptarRenovacion({ ...base, usuario: respuestaToken().usuario }, b), true);
    assert.equal(leerSesion(b).tokenAcceso, "acceso-9");
  });
});
