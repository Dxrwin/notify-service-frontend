// Créditos de Notificar universidades: tipos, filtros y construcción de los
// cuerpos que se envían al backend. Los nombres de campos y la forma de los
// cuerpos son el contrato vigente con /v1/notify/*: no se cambian.
import { parseDate, type CalendarDate } from "@internationalized/date";

export type NotificationStatus = "Pendiente" | "Enviado";
export type CreditStatus = "DESEMBOLSANDO" | "DESEMBOLSADO" | "REFINANCIADO";

export const CREDIT_STATUS_CODES: Record<CreditStatus, string> = {
  DESEMBOLSANDO: "6",
  DESEMBOLSADO: "7",
  REFINANCIADO: "19",
};

export const CREDIT_STATUS_ORDER: CreditStatus[] = [
  "REFINANCIADO",
  "DESEMBOLSANDO",
  "DESEMBOLSADO",
];

export function getStatusQueryValue(selectedStatuses: CreditStatus[]) {
  const uniqueSelected = [...new Set(selectedStatuses)];
  return CREDIT_STATUS_ORDER.filter((status) => uniqueSelected.includes(status))
    .map((status) => CREDIT_STATUS_CODES[status])
    .join(",");
}

export type CreditRow = {
  id_credito: string;
  valor_desembolso: string;
  referencia: string;
  linea_credito: string;
  total_financiado: string;
  cuota_inicial: string;
  numero_cuotas: number;
  plazo_dias: number;
  cedula_titular: string;
  titular: string;
  estudiante: string;
  nombre_estudiante: string;
  acierta: string;
  fecha_aprobado: string;
  parentId: string;
  estado_credito: string;
  estado_notificacion: string;
};

export type CreditLine = {
  id: number;
  parentId: string;
  nombre: string;
  descripcion: string;
};

export const itemsPage = [
  { key: "5", label: "5" },
  { key: "10", label: "10" },
  { key: "20", label: "20" },
  { key: "50", label: "50" },
  { key: "100", label: "100" },
];

export function formatCOP(value: string | number) {
  const newValue = Number(value);
  try {
    return new Intl.NumberFormat("es-CO", {
      style: "currency",
      currency: "COP",
      maximumFractionDigits: 0,
    }).format(newValue);
  } catch {
    return `$${newValue.toLocaleString("es-CO")}`;
  }
}

export function calendarDateToISO(d: CalendarDate) {
  const mm = String(d.month).padStart(2, "0");
  const dd = String(d.day).padStart(2, "0");
  return `${d.year}-${mm}-${dd}`;
}

export function getDateValue(value?: string): CalendarDate | undefined {
  if (!value || value.trim() === "") return undefined;

  try {
    return parseDate(value);
  } catch {
    return undefined;
  }
}

export function normalizeCreditStatus(raw: string): CreditStatus | null {
  const v = (raw || "").trim().toUpperCase();

  if (v === "6") return "DESEMBOLSANDO";
  if (v === "7") return "DESEMBOLSADO";
  if (v === "19") return "REFINANCIADO";
  if (v === "DESEMBOLSANDO" || v === "DESEMBOLSADO" || v === "REFINANCIADO") {
    return v as CreditStatus;
  }

  return null;
}

export function normalizeNotifStatus(raw: string): NotificationStatus {
  const v = (raw || "").trim().toLowerCase();
  if (v === "enviado") return "Enviado";
  return "Pendiente";
}

export function buildPayload(
  parentIdDestino: string,
  creditsSelected: CreditRow[],
  approvedDateByRef: Record<string, CalendarDate>,
  aciertaByRef: Record<string, string>,
  totalFinancedByRef: Record<string, string>,
  idStudentByRef: Record<string, string>
) {
  return {
    // parentId: "1111-1111-1111-1111",
    parentId: parentIdDestino,
    credits: creditsSelected.map((c) => {
      const overrideDate = approvedDateByRef[c.referencia];
      const overrideAcierta = aciertaByRef[c.referencia];
      const overrideTotalFinanced = totalFinancedByRef[c.referencia];
      const overrideidStudentByRef = idStudentByRef[c.referencia];
      const fecha_aprobado = overrideDate ? calendarDateToISO(overrideDate) : c.fecha_aprobado;
      const total_financiado = overrideTotalFinanced || c.total_financiado; // Si se ha modificado el total financiado.
      const idStudent = overrideidStudentByRef || c.estudiante;
      const acierta = overrideAcierta || c.acierta;
      const estado = normalizeCreditStatus(c.estado_credito) ? CREDIT_STATUS_CODES[normalizeCreditStatus(c.estado_credito) as CreditStatus] : "";

      return {
        id_credito: c.id_credito,
        valor_desembolso: c.valor_desembolso,
        referencia: c.referencia,
        linea_credito: c.linea_credito,
        total_financiado: total_financiado,
        cuota_inicial: c.cuota_inicial,
        numero_cuotas: String(c.numero_cuotas),
        plazo_dias: String(c.plazo_dias),
        cedula_titular: c.cedula_titular,
        titular: c.titular,
        estudiante: idStudent,
        nombre_estudiante: c.nombre_estudiante,
        acierta: acierta,
        estado,
        fecha_aprobado: fecha_aprobado,
      }
    }),
  };
}


/**
 * Cuerpo de POST /v1/notify/individual-batch: un elemento por crédito, con los
 * mismos campos y ajustes manuales que el consolidado más su `parentId`.
 */
export function buildIndividualPayloads(
  destinationParentId: string,
  selectedCredits: CreditRow[],
  approvedDateByRef: Record<string, CalendarDate>,
  aciertaByRef: Record<string, string>,
  totalFinancedByRef: Record<string, string>,
  idStudentByRef: Record<string, string>
) {
  return selectedCredits.map((c) => {
    const overrideDate = approvedDateByRef[c.referencia];
    const overrideAcierta = aciertaByRef[c.referencia];
    const overrideTotalFinanced = totalFinancedByRef[c.referencia];
    const total_financiado = overrideTotalFinanced || c.total_financiado;
    const overrideidStudentByRef = idStudentByRef[c.referencia];
    const idStudent = overrideidStudentByRef || c.estudiante;
    const fecha_aprobado = overrideDate ? calendarDateToISO(overrideDate) : c.fecha_aprobado;
    const acierta = overrideAcierta || c.acierta;
    const estado = normalizeCreditStatus(c.estado_credito)
      ? CREDIT_STATUS_CODES[normalizeCreditStatus(c.estado_credito) as CreditStatus]
      : "";

    return {
      id_credito: c.id_credito,
      valor_desembolso: c.valor_desembolso,
      referencia: c.referencia,
      linea_credito: c.linea_credito,
      total_financiado: total_financiado,
      cuota_inicial: c.cuota_inicial,
      numero_cuotas: String(c.numero_cuotas),
      plazo_dias: String(c.plazo_dias),
      cedula_titular: c.cedula_titular,
      titular: c.titular,
      estudiante: idStudent,
      nombre_estudiante: c.nombre_estudiante,
      acierta: acierta,
      estado,
      parentId: destinationParentId,
      fecha_aprobado: fecha_aprobado,
    };
  });
}
