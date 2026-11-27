"use client";

import React, { useMemo, useEffect, useState } from "react";
import { Tabs, Tab, Card, CardBody, CardHeader, Chip, Divider } from "@heroui/react";

import { FilterSection } from "../../../components/dashboard/filtros/FilterSection";
import { CreditBarChart } from "../../../components/dashboard/graficas/CreditBarChart";
import { CreditPieChart } from "../../../components/dashboard/graficas/CreditPieChart";
import { DemographicBarChart } from "../../../components/dashboard/graficas/DemographicBarChart";
import { PortfolioTable } from "../../../components/dashboard/tabla/PortfolioTable";
import { PortfolioStateChart } from "../../../components/dashboard/graficas/PortfolioStateChart";
import { ArrearRangeChart } from "../../../components/dashboard/graficas/ArrearRangeChart";
import { httpRequest } from "@/src/services/http.client";
import { AlertService } from "@/src/services/alert.service";
import {
  esErrorContextoConsulta,
  exigirContextoConsulta,
} from "@/src/lib/autenticacion/entidad/contexto-consulta";
import {
  entidadDeInstantanea,
  instantaneaDelServidor,
  obtenerGeneracion,
  obtenerInstantanea,
  suscribir,
} from "@/src/lib/autenticacion/entidad/entidad-activa";
import type { CodigoEntidad } from "@/src/types/autenticacion";
import { tituloDashboard } from "@/src/lib/tema/entidad/tema-entidad";
import { leerApiKey } from "@/src/lib/autenticacion/sesion/almacenamiento-sesion";
import { describirErrorNotificar } from "@/src/lib/notificar/errores-notificar";
import { useRouter } from "next/navigation";

import { getLocalTimeZone, today } from "@internationalized/date";

import {
  CREDIT_STATES,
  ORIGINACION_STATES,
  CARTERA_STATES,
} from "@/src/lib/constants/credit-states";

// Tipo de crédito.
// Los campos que el backend puede entregar vacíos se declaran `string | null`:
// el titular y su nombre siempre vienen, el resto no.
interface Credit {
  id: number;
  idHolder: string;
  holderName: string;
  idStudent: string | null;
  student: string | null;
  state: string;
  line: string;
  amount: number;
  date: Date;
  age: number;
  stratum: number;
  gender: string;
  installmentsPaid: number;
  totalInstallments: number;
  installmentAmount: number;
  capitalBalance: number;
  capitalArrears: number;
  daysInArrears: number;
  studentPhone: string | null;
  additionalPhone: string | null;
  accountNumber: string | null;
  bank: string | null;
  city: string | null;
  email: string | null;
}

interface BodyCredits {
  data: {
    credits: Credit[],
  }
  total: number,
  firstDate: string,
  lastDate: string,
  status: string
}

/** Fila del gráfico de barras: `name` es el estado; el resto, un conteo por línea. */
type FilaBarras = { name: string } & Record<string, string | number>;

/** Resumen por línea de crédito para el gráfico de torta. */
interface ResumenLinea {
  name: string;
  count: number;
  amount: number;
}

interface BodyProductLines {
  data: {
    productLines: string[],
  }
  status: string
}

// Las dos consultas del dashboard no usan el camino genérico de AppService:
// reciben la entidad ya resuelta y validada por `exigirContextoConsulta` y la
// declaran de forma explícita, para que no dependa de lo que haya quedado en el
// almacenamiento. El cliente HTTP la manda en `X-Entidad` junto al JWT de la
// sesión en `Authorization`, que es lo que usa el backend para elegir las
// credenciales de Kuenta de esa entidad.
async function getCredits(
  entidad: CodigoEntidad | null,
  valueSearch: string,
  limit: number,
  status: string,
  order: string,
  totalItems: number,
): Promise<BodyCredits> {
  return httpRequest<BodyCredits>({
    method: "GET",
    path: "/v1/kuenta/receivables",
    query: { q: valueSearch, limit, status, order, totalItems },
    entidad,
  });
}

async function getProductLines(entidad: CodigoEntidad | null): Promise<BodyProductLines> {
  return httpRequest<BodyProductLines>({
    method: "GET",
    path: "/v1/product-lines",
    entidad,
  });
}

function formatCOP(value: number) {
  try {
    return new Intl.NumberFormat("es-CO", {
      style: "currency",
      currency: "COP",
      maximumFractionDigits: 0,
    }).format(value);
  } catch {
    return `$${value.toLocaleString("es-CO")}`;
  }
}

function DashboardPageContent() {
  const router = useRouter();
  const [queriedCredits, setQueriedCredits] = useState<Credit[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  const [selectedStates, setSelectedStates] = useState<string[]>([]);
  const [selectedLines, setSelectedLines] = useState<string[]>([]);
  const [creditLimit, setCreditLimit] = useState(100);

  const [minDate, setMinDate] = useState(String(today(getLocalTimeZone()).subtract({ days: 1 })));
  const [maxDate, setMaxDate] = useState(String(today(getLocalTimeZone()).subtract({ days: 0 })));
  const [dateFrom, setDateFrom] = useState(String(today(getLocalTimeZone()).subtract({ days: 1 })));
  const [dateTo, setDateTo] = useState(String(today(getLocalTimeZone()).subtract({ days: 0 })));
  const [ageRange, setAgeRange] = useState("todos");
  const [stratum, setStratum] = useState("todos");
  const [gender, setGender] = useState("todos");

  const [activeTab, setActiveTab] = useState<"originacion" | "cartera">("originacion");


  const [productLines, setProductLines] = useState<string[]>([]);

  // DESACTIVADO: restauración automática desde sessionStorage.
  //
  // Esto llenaba el dashboard sin preguntarle nada al backend, con datos que
  // podían ser de otro usuario, de otro rol o de otra entidad, porque la caché
  // sobrevivía al cierre de sesión. Ahora los datos sólo llegan por las APIs,
  // al pulsar Consultar. Se conserva comentado por si se quiere recuperar con
  // una caché marcada por usuario y entidad.
  //
  // useEffect(() => {
  //   const storedCredits = sessionStorage.getItem("one2credit_data");
  //   const productLines = sessionStorage.getItem("lineas_productos");
  //   if (storedCredits && productLines) {
  //     const parsedCredits = JSON.parse(storedCredits);
  //     const parsedLines = JSON.parse(productLines);
  //     const credits = parsedCredits.map((c: any) => ({ ...c, date: new Date(c.date) }));
  //     setQueriedCredits(credits);
  //     setProductLines(parsedLines);
  //   }
  // }, []);

  // Los créditos consultados pertenecen a una sola entidad: si se cambia desde
  // la cabecera hay que descartarlos y volver a consultar.
  const instantaneaEntidad = React.useSyncExternalStore(
    suscribir,
    obtenerInstantanea,
    instantaneaDelServidor,
  );
  // Entidad sobre la que se opera: da nombre al dashboard. Se deriva de la
  // instantánea de arriba para no abrir una segunda suscripción.
  const entidadEnUso = entidadDeInstantanea(instantaneaEntidad);
  const entidadPrevia = React.useRef<string | null>(null);

  useEffect(() => {
    // Durante la hidratación useSyncExternalStore todavía entrega el valor del
    // servidor, así que la referencia se toma leyendo el navegador directamente.
    const actual = obtenerInstantanea();
    if (entidadPrevia.current === null) {
      entidadPrevia.current = actual;
      return;
    }
    if (entidadPrevia.current === actual) return;
    entidadPrevia.current = actual;
    setQueriedCredits([]);
    setProductLines([]);
    setSelectedLines([]);
    AlertService.default(
      "Entidad cambiada",
      "Vuelve a consultar para ver la información de la entidad seleccionada.",
    );
  }, [instantaneaEntidad]);

  const changeTab = () => {
    setActiveTab(activeTab === "originacion" ? "cartera" : "originacion");

    setSelectedStates([]);

    setQueriedCredits([]);
    // setProductLines([]);

    setMinDate(String(today(getLocalTimeZone()).subtract({ days: 1 })));
    setMaxDate(String(today(getLocalTimeZone()).subtract({ days: 1 })));
    setDateFrom(String(today(getLocalTimeZone()).subtract({ days: 1 })));
    setDateTo(String(today(getLocalTimeZone()).subtract({ days: 1 })));

    AlertService.default("Cambio de reporte", "Recuerda que cada vez que cambies el tipo de reporte debes consultar otra vez la información.");
  }

  // Consultar la base de datos (mock)
  const handleQueryDatabase = async () => {
    if (selectedStates.length > 0) {
      // Contexto con el que sale la consulta. Si el usuario cambia de entidad
      // mientras tanto, la respuesta es de la entidad anterior y se descarta.
      const generacion = obtenerGeneracion();
      setIsLoading(true);
      try {
        // Rol, entidad y token se validan antes de salir a la red: si algo no
        // cuadra no se le pregunta nada al backend.
        const { entidad } = await exigirContextoConsulta();

        const data = await getCredits(
          entidad,
          "",
          100,
          CREDIT_STATES.filter(s => selectedStates.includes(s.name)).map(s => s.code).join(","),
          "created_at:desc",
          creditLimit
        );
        const productLines = await getProductLines(entidad);
        if (generacion !== obtenerGeneracion()) return;

        setQueriedCredits(data.data.credits);
        setProductLines(productLines.data.productLines);

        setMinDate(data.lastDate);
        setMaxDate(data.firstDate);

        setDateFrom(data.lastDate);
        setDateTo(data.firstDate);

        // DESACTIVADO: volcado de la respuesta a sessionStorage.
        //
        // Guardaba créditos con datos personales (nombres, cédulas, correos,
        // teléfonos) sin dueño ni entidad asociada, y nadie los borraba al
        // salir. Los datos viven ahora sólo en memoria mientras dura la vista.
        //
        // sessionStorage.setItem("one2credit_data", JSON.stringify(data.data.credits));
        // sessionStorage.setItem("lineas_productos", JSON.stringify(productLines.data.productLines));

        AlertService.success("Exitoso", "Datos consultados exitosamente.");
      } catch (error) {
        // Un cambio de entidad cancela la consulta a propósito: no es un fallo.
        if (generacion !== obtenerGeneracion()) return;
        // La sesión o la entidad no permiten consultar: el mensaje ya está
        // redactado para el usuario y no hubo petición que reportar.
        if (esErrorContextoConsulta(error)) {
          AlertService.warning("No se puede consultar", error.message);
          return;
        }
        // Mismas reglas que Notificar: 401 tras la única renovación → login;
        // 403 de entidad → elegir otra; sin identificadores de seguimiento.
        const descripcion = describirErrorNotificar(error, "consulta", Boolean(leerApiKey()));
        if (!descripcion) return;
        if (descripcion.volverAlLogin) {
          AlertService.warning(descripcion.titulo, descripcion.mensaje);
          router.replace("/auth");
          return;
        }
        AlertService.error(descripcion.titulo, descripcion.mensaje);
      } finally {
        setIsLoading(false)
      }
    } else {
      AlertService.warning("Faltan filtros", "Debes seleccionar los estados de los créditos a consultar.");
    }
  };

  const availableStates = activeTab === "originacion" ? ORIGINACION_STATES : CARTERA_STATES;

  // Filtrar créditos
  const filteredCredits = useMemo(() => {
    return queriedCredits.filter((credit) => {
      if (selectedStates.length > 0 && !selectedStates.includes(credit.state)) return false;
      if (selectedLines.length > 0 && !selectedLines.includes(credit.line)) return false;

      const creditDate = new Date(credit.date);
      const from = new Date(dateFrom);
      const to = new Date(dateTo);

      if (creditDate < from || creditDate > to) return false;

      if (ageRange !== "todos") {
        if (ageRange === "60+") {
          if (credit.age < 60) return false;
        } else {
          const [minStr, maxStr] = ageRange.split("-");
          const min = parseInt(minStr);
          const max = parseInt(maxStr);
          if (credit.age < min || credit.age > max) return false;
        }
      }

      if (stratum !== "todos" && credit.stratum !== parseInt(stratum)) return false;
      if (gender !== "todos" && credit.gender !== gender) return false;

      return true;
    });
  }, [queriedCredits, selectedStates, selectedLines, dateFrom, dateTo, ageRange, stratum, gender]);

  // Datos para gráfica de barras
  const barChartData = useMemo(() => {
    // const states = activeTab === "originacion" ? ORIGINACION_STATES : CARTERA_STATES;
    const states = selectedStates
    const lines: string[] = productLines;

    return states.map((state) => {
      // Una fila por estado: el nombre más una columna por línea de crédito.
      const stateData: FilaBarras = { name: state };
      lines.forEach((line) => {
        stateData[line] = filteredCredits.filter((c) => c.state === state && c.line === line).length;
      });
      return stateData;
    });
  }, [filteredCredits]);

  // Datos para pie chart
  const pieChartData = useMemo(() => {
    const stateGroups: Record<string, { count: number; amount: number }> = {};
    filteredCredits.forEach((credit) => {
      if (!stateGroups[credit.state]) stateGroups[credit.state] = { count: 0, amount: 0 };
      stateGroups[credit.state].count += 1;
      stateGroups[credit.state].amount += credit.amount;
    });

    return Object.entries(stateGroups).map(([name, data]) => ({
      name,
      value: data.count,
      amount: data.amount,
    }));
  }, [filteredCredits]);

  const pieChartDataLine = useMemo(() => {
    const lineGroups: ResumenLinea[] = [];
    filteredCredits.forEach((credit) => {
      const filterNameLine = filteredCredits.filter(c => c.line === credit.line)

      if (lineGroups.find((l) => l.name === credit.line)) return;
      else {
        lineGroups.push(
          {
            name: credit.line,
            count: filterNameLine.length,
            amount: filterNameLine.reduce((sum, c) => sum + c.amount, 0)
          }
        )
      }
    });

    return lineGroups;
  }, [filteredCredits]);

  // Datos demográficos
  const demographicData = useMemo(() => {
    const genderGroups: Record<string, number> = {};
    filteredCredits.forEach((credit) => {
      genderGroups[credit.gender] = (genderGroups[credit.gender] || 0) + 1;
    });
    const genderData = Object.entries(genderGroups).map(([name, value]) => ({
      name: name.charAt(0).toUpperCase() + name.slice(1),
      value,
    }));

    const ageRanges = ["18-25", "26-35", "36-45", "46-60", "60+"];
    const ageGroups: Record<string, number> = {};
    filteredCredits.forEach((credit) => {
      let range = "60+";
      if (credit.age >= 18 && credit.age <= 25) range = "18-25";
      else if (credit.age >= 26 && credit.age <= 35) range = "26-35";
      else if (credit.age >= 36 && credit.age <= 45) range = "36-45";
      else if (credit.age >= 46 && credit.age <= 60) range = "46-60";
      ageGroups[range] = (ageGroups[range] || 0) + 1;
    });
    const ageData = ageRanges.map((range) => ({ name: range, value: ageGroups[range] || 0 }));

    const stratumGroups: Record<number, number> = {};
    filteredCredits.forEach((credit) => {
      stratumGroups[credit.stratum] = (stratumGroups[credit.stratum] || 0) + 1;
    });
    const stratumData = [1, 2, 3, 4, 5, 6].map((num) => ({
      name: `Estrato ${num}`,
      value: stratumGroups[num] || 0,
    }));

    return { gender: genderData, age: ageData, stratum: stratumData };
  }, [filteredCredits]);

  // KPIs
  const totalCredits = filteredCredits.length;
  const totalAmount = filteredCredits.reduce((sum, c) => sum + c.amount, 0);
  const averageAmount = totalCredits > 0 ? Math.round(totalAmount / totalCredits) : 0;

  const totalInstallmentsPaid = filteredCredits.reduce(
    (sum, c) => sum + c.installmentAmount * c.installmentsPaid,
    0
  );
  const averageInstallmentPaid = totalCredits > 0 ? Math.round(totalInstallmentsPaid / totalCredits) : 0;

  return (
    <main className="mx-auto max-w-[1800px] px-4 pb-10 pt-6 md:px-6 md:pl-[calc(var(--ancho-barra)+24px)] md:transition-[padding] md:duration-200 motion-reduce:transition-none">
      {/* Header */}
      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold">{tituloDashboard(entidadEnUso)}</h1>
          <p className="text-sm text-default-500">Análisis y seguimiento de flujo de créditos</p>
        </div>
      </div>

      {/* Tabs HEROUI */}
      <Tabs
        fullWidth
        selectedKey={activeTab}
        onSelectionChange={() => changeTab()}
        variant="solid"
        color="primary"
        radius="lg"
        className="my-4"
      >
        <Tab key="originacion" title="Originación" />
        <Tab key="cartera" title="Cartera" />
      </Tabs>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:gap-6">
        {/* Filtros: tu componente intacto */}
        <section className="lg:col-span-12">
          <FilterSection
            credits={filteredCredits}
            selectedStates={selectedStates}
            setSelectedStates={setSelectedStates}
            selectedLines={selectedLines}
            setSelectedLines={setSelectedLines}
            productLines={productLines}
            creditLimit={creditLimit}
            setCreditLimit={setCreditLimit}
            minDate={minDate}
            maxDate={maxDate}
            dateFrom={dateFrom}
            setDateFrom={setDateFrom}
            dateTo={dateTo}
            setDateTo={setDateTo}
            ageRange={ageRange}
            setAgeRange={setAgeRange}
            stratum={stratum}
            setStratum={setStratum}
            gender={gender}
            setGender={setGender}
            onQueryDatabase={handleQueryDatabase}
            isLoading={isLoading}
            availableStates={availableStates}
          />
        </section>

        {/* KPI Panel: HeroUI style */}
        <aside className="lg:col-span-12">
          <Card className="overflow-hidden rounded-2xl border-0 bg-gradient-to-br from-[#10b981ff] to-[#6366f1ff] text-white shadow-lg">
            <CardBody className="p-5">
              <div className="flex items-center justify-between">
                <div className="text-left">
                  <p className="text-sm/5 font-semibold">KPIs</p>
                  <p className="mt-1 text-xs/5 text-white/80">
                    {activeTab === "originacion" ? "Originación filtrada" : "Cartera filtrada"}
                  </p>
                </div>

                <Chip className="bg-white/15 text-white" variant="flat">
                  {totalCredits}
                </Chip>
              </div>

              <Divider className="my-5 bg-white/20" />

              <div className="flex w-full flex-wrap justify-center gap-4">
                <div className="min-w-[180px] flex-1 rounded-2xl border border-white/15 bg-white/10 p-5 text-left shadow-md backdrop-blur-sm">
                  <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-white/75">
                    Monto total
                  </p>
                  <p className="mt-2 text-2xl font-bold leading-none md:text-3xl">
                    {formatCOP(totalAmount)}
                  </p>
                </div>

                <div className="min-w-[180px] flex-1 rounded-2xl border border-white/15 bg-white/10 p-5 text-left shadow-md backdrop-blur-sm">
                  <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-white/75">
                    Promedio crédito
                  </p>
                  <p className="mt-2 text-2xl font-bold leading-none md:text-3xl">
                    {formatCOP(averageAmount)}
                  </p>
                </div>

                <div className="min-w-[180px] flex-1 rounded-2xl border border-white/15 bg-white/10 p-5 text-left shadow-md backdrop-blur-sm">
                  <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-white/75">
                    Prom. pagado
                  </p>
                  <p className="mt-2 text-2xl font-bold leading-none md:text-3xl">
                    {formatCOP(averageInstallmentPaid)}
                  </p>
                </div>

                <div className="min-w-[180px] flex-1 rounded-2xl border border-white/15 bg-white/10 p-5 text-left shadow-md backdrop-blur-sm">
                  <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-white/75">
                    Registros
                  </p>
                  <p className="mt-2 text-2xl font-bold leading-none md:text-3xl">
                    {totalCredits}
                  </p>
                </div>
              </div>
            </CardBody>
          </Card>
        </aside>

        {/* Charts: HeroUI cards “glass” */}
        <section className="lg:col-span-12 space-y-6">
          <Card className="rounded-2xl border border-neutral-200/70 bg-white/80 shadow-sm backdrop-blur-xl dark:border-neutral-800/70 dark:bg-neutral-950/60">
            <CardHeader className="px-4 pt-4 pb-2">
              <p className="text-xs font-semibold tracking-wide text-default-500">ESTADOS POR LÍNEA</p>
            </CardHeader>
            <CardBody className="px-4 pb-4 pt-2">
              <CreditBarChart data={barChartData} selectedLines={selectedLines} />
            </CardBody>
          </Card>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card className="rounded-2xl border border-neutral-200/70 bg-white/80 shadow-sm backdrop-blur-xl dark:border-neutral-800/70 dark:bg-neutral-950/60">
              <CardHeader className="px-4 pt-4 pb-2">
                <p className="text-xs font-semibold tracking-wide text-default-500">DISTRIBUCIÓN POR ESTADO</p>
              </CardHeader>
              <CardBody className="px-4 pb-4 pt-2">
                <CreditPieChart data={pieChartData} lineValue={pieChartDataLine} />
              </CardBody>
            </Card>

            <Card className="rounded-2xl border border-neutral-200/70 bg-white/80 shadow-sm backdrop-blur-xl dark:border-neutral-800/70 dark:bg-neutral-950/60">
              <CardHeader className="px-4 pt-4 pb-2">
                <p className="text-xs font-semibold tracking-wide text-default-500">DEMOGRAFÍA</p>
              </CardHeader>
              <CardBody className="px-4 pb-4 pt-2">
                <DemographicBarChart data={demographicData} />
              </CardBody>
            </Card>
          </div>

          {/* Solo en cartera */}
          {activeTab === "cartera" && (
            <>
              {/* <Card className="rounded-2xl border border-neutral-200/70 bg-white/80 shadow-sm backdrop-blur-xl dark:border-neutral-800/70 dark:bg-neutral-950/60">
                <CardHeader className="px-4 pt-4 pb-2">
                  <p className="text-xs font-semibold tracking-wide text-default-500">ESTADOS CARTERA</p>
                </CardHeader>
                <CardBody className="px-4 pb-4 pt-2">
                  <PortfolioStateChart credits={filteredCredits} selectedLines={selectedLines} />
                </CardBody>
              </Card> */}

              <Card className="rounded-2xl border border-neutral-200/70 bg-white/80 shadow-sm backdrop-blur-xl dark:border-neutral-800/70 dark:bg-neutral-950/60">
                <CardHeader className="px-4 pt-4 pb-2">
                  <p className="text-xs font-semibold tracking-wide text-default-500">RANGO DE MORA</p>
                </CardHeader>
                <CardBody className="px-4 pb-4 pt-2">
                  <ArrearRangeChart credits={filteredCredits} selectedLines={selectedLines} />
                </CardBody>
              </Card>

              <Card className="rounded-2xl border border-neutral-200/70 bg-white/80 shadow-sm backdrop-blur-xl dark:border-neutral-800/70 dark:bg-neutral-950/60">
                <CardHeader className="px-4 pt-4 pb-2">
                  <p className="text-xs font-semibold tracking-wide text-default-500">TABLA CARTERA</p>
                </CardHeader>
                <CardBody className="px-4 pb-4 pt-2">
                  <PortfolioTable credits={filteredCredits} selectedLines={selectedLines} />
                </CardBody>
              </Card>
            </>
          )}
        </section>
      </div>
    </main>
  );
}

export default function DashboardPage() {
  return <DashboardPageContent />;
}