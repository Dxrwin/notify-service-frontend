// Llamadas de Notificar universidades. Pasan por `httpRequest`, que adjunta
// la sesión (JWT o la API Key heredada), `X-Entidad` y renueva una sola vez
// ante un 401. Los cuerpos son los de siempre: cambia cómo se autentica, no
// qué se envía.
import { AppService } from "../../services/app.service";
import type { CreditLine, CreditRow } from "./creditos";

export interface RespuestaCreditos {
  count: number;
  credits: CreditRow[];
  errors: unknown[];
}

export interface RespuestaEnvio {
  ok: boolean;
  total: number;
  universidad: string;
}

/** GET /v1/kuenta/receivables/custom?q=&limit=&status= */
export async function getCredits(valueSearch: string, limit: number, status: string): Promise<RespuestaCreditos> {
  return AppService.get<RespuestaCreditos>("/v1/kuenta/receivables/custom", { q: valueSearch, limit, status });
}

/** GET /v1/linea-credito/ */
export async function getCreditLine(): Promise<CreditLine[]> {
  return AppService.get<CreditLine[]>("/v1/linea-credito/");
}

/** POST /v1/notify/consolidated-excel con `{ parentId, credits }`. */
export async function sendConsolidated(payload: unknown): Promise<RespuestaEnvio> {
  return AppService.post<RespuestaEnvio>("/v1/notify/consolidated-excel", payload);
}

/** POST /v1/notify/individual-batch con la lista de créditos. */
export async function sendIndividual(payload: unknown): Promise<RespuestaEnvio> {
  return AppService.post<RespuestaEnvio>("/v1/notify/individual-batch", payload);
}
