// Datos de ejemplo de «Información general».
//
// Es una serie sintética ESTABLE: el mismo periodo produce siempre la misma
// muestra, en cada visita y en cada navegador, porque el generador
// pseudoaleatorio se siembra con la clave del mes. No sale nada a la red y
// nada de esto representa créditos reales.
import { civil, leerCivil, nombreMes, sumarDias } from "../calculos/calendario";

export interface DiaMuestra {
  fecha: string;
  dia: number;
  creditos: number;
  acumulado: number;
  monto: number;
}

export interface AsesorMuestra {
  nombre: string;
  creditos: number;
  monto: number;
}

export interface MuestraMes {
  clave: string; // YYYY-MM
  etiqueta: string;
  creditos: number;
  monto: number;
  dias: DiaMuestra[];
  asesores: AsesorMuestra[];
}

/** Ejemplo del requerimiento: agosto 8, septiembre 12, octubre 20. */
const CANTIDADES_FIJAS: Record<string, number> = { "08": 8, "09": 12, "10": 20 };

const ASESORES = ["Asesor A", "Asesor B", "Asesor C", "Asesor D", "Asesor E"];
const PESOS_ASESORES = [0.32, 0.26, 0.19, 0.14, 0.09];

/** mulberry32: pequeño, rápido y determinista. */
function generador(semilla: number): () => number {
  let estado = semilla >>> 0;
  return () => {
    estado = (estado + 0x6d2b79f5) >>> 0;
    let t = estado;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function semillaDe(texto: string): number {
  let hash = 2166136261;
  for (let i = 0; i < texto.length; i += 1) {
    hash ^= texto.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function etiquetaMes(clave: string): string {
  const [anio, mes] = clave.split("-").map(Number);
  return `${nombreMes(mes)} ${anio}`;
}

/** Los seis meses hasta el actual, del más antiguo al más reciente. */
export function mesesDeMuestra(hoy: string): { clave: string; etiqueta: string }[] {
  const { anio, mes } = leerCivil(hoy);
  const meses: { clave: string; etiqueta: string }[] = [];
  for (let atras = 5; atras >= 0; atras -= 1) {
    const { anio: a, mes: m } = leerCivil(civil(anio, mes - atras, 1));
    const clave = `${a}-${String(m).padStart(2, "0")}`;
    meses.push({ clave, etiqueta: etiquetaMes(clave) });
  }
  return meses;
}

export function muestraDelMes(clave: string): MuestraMes {
  const azar = generador(semillaDe(`one2notify-comercial-${clave}`));
  const [anio, mes] = clave.split("-").map(Number);
  const creditos = CANTIDADES_FIJAS[clave.slice(5)] ?? 6 + Math.floor(azar() * 19);

  const primerDia = civil(anio, mes, 1);
  const diasDelMes = leerCivil(sumarDias(civil(anio, mes + 1, 1), -1)).dia;
  const porDia = new Array<number>(diasDelMes).fill(0);
  const montoPorDia = new Array<number>(diasDelMes).fill(0);
  const asesores = ASESORES.map((nombre) => ({ nombre, creditos: 0, monto: 0 }));

  for (let i = 0; i < creditos; i += 1) {
    // Días hábiles más probables: se reintenta una vez si cae en fin de semana.
    let dia = Math.floor(azar() * diasDelMes);
    const diaSemana = new Date(Date.UTC(anio, mes - 1, dia + 1)).getUTCDay();
    if (diaSemana === 0 || diaSemana === 6) dia = Math.floor(azar() * diasDelMes);
    // Importes entre 1,5 y 6 millones, en múltiplos de 50.000.
    const monto = (30 + Math.floor(azar() * 91)) * 50_000;
    porDia[dia] += 1;
    montoPorDia[dia] += monto;

    let corte = azar();
    let indice = 0;
    while (indice < PESOS_ASESORES.length - 1 && corte > PESOS_ASESORES[indice]) {
      corte -= PESOS_ASESORES[indice];
      indice += 1;
    }
    asesores[indice].creditos += 1;
    asesores[indice].monto += monto;
  }

  let acumulado = 0;
  const dias = porDia.map((cantidad, indice) => {
    acumulado += cantidad;
    return {
      fecha: sumarDias(primerDia, indice),
      dia: indice + 1,
      creditos: cantidad,
      acumulado,
      monto: montoPorDia[indice],
    };
  });

  return {
    clave,
    etiqueta: etiquetaMes(clave),
    creditos,
    monto: montoPorDia.reduce((suma, valor) => suma + valor, 0),
    dias,
    asesores: asesores.sort((a, b) => b.creditos - a.creditos || a.nombre.localeCompare(b.nombre)),
  };
}
