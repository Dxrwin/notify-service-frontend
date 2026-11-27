"use client";

// Pestaña «Colocación»: filtros arriba (afectan a todo lo de debajo), el
// estado de la consulta preparada, indicadores, evolución y reparto lado a
// lado, y el desglose. Reparto y desglose se piden al entrar en pantalla.
import React from "react";
import { Button } from "@heroui/react";
import { ShieldAlert } from "lucide-react";
import type { DecisionComercial } from "@/src/lib/comercial/api/errores-comercial";
import { NOMBRES_ENTIDAD } from "@/src/lib/tema/entidad/tema-entidad";
import { DesgloseColocacion } from "./secciones/desglose-colocacion";
import { DistribucionColocacion } from "./secciones/distribucion-colocacion";
import { EstadoConsulta } from "./estado/estado-consulta";
import { EvolucionColocacion } from "./secciones/evolucion-colocacion";
import { FiltrosColocacion } from "./filtros/filtros-colocacion";
import { IndicadoresColocacion } from "./secciones/indicadores-colocacion";
import { SUPERFICIE_TARJETA } from "../compartidos/piezas";
import { LimiteRender } from "./estado/limite-render";
import { ResumenFallos } from "./estado/resumen-fallos";
import {
  TITULOS_COMPONENTE,
  useColocacion,
  type ComponenteColocacion,
  type EstadoColocacion,
  type PanelDiferido,
} from "../hooks/use-colocacion";
import { useEnPantalla } from "../hooks/use-en-pantalla";

/**
 * Cada componente con su límite de errores: si falla al pintarse, sólo él se
 * marca y se reintenta. La clave cambia con «Recargar», que lo vuelve a montar.
 */
function Limite({
  id,
  estado,
  className,
  children,
}: {
  id: ComponenteColocacion;
  estado: EstadoColocacion;
  className?: string;
  children: React.ReactNode;
}) {
  const { recargar, reportarFalloRender } = estado;
  const alReintentar = React.useCallback(() => recargar(id, { remontar: false }), [id, recargar]);
  return (
    <LimiteRender
      key={estado.vistas[id]}
      id={id}
      titulo={TITULOS_COMPONENTE[id]}
      alFallar={reportarFalloRender}
      alReintentar={alReintentar}
      className={className}
    >
      {children}
    </LimiteRender>
  );
}

/** Avisa al estado cuando el panel entra o sale de pantalla. */
function Diferido({
  panel,
  estado,
  className = "",
  children,
}: {
  panel: PanelDiferido;
  estado: EstadoColocacion;
  className?: string;
  children: React.ReactNode;
}) {
  const { marcarVisible } = estado;
  const ref = useEnPantalla<HTMLDivElement>((visible) => marcarVisible(panel, visible));
  return (
    <div ref={ref} className={`flex min-w-0 flex-col ${className}`}>
      {children}
    </div>
  );
}

function Bloqueo({ decision, alReintentar }: { decision: DecisionComercial; alReintentar: () => void }) {
  return (
    <div className={`${SUPERFICIE_TARJETA} flex flex-col items-center gap-3 px-6 py-12 text-center`} role="alert">
      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-warning-100 text-warning-600 dark:bg-warning-500/15 dark:text-warning-500">
        <ShieldAlert className="h-6 w-6" aria-hidden />
      </span>
      <h3 className="text-lg font-semibold">{decision.titulo}</h3>
      <p className="max-w-md text-sm text-default-500">{decision.mensaje}</p>
      <Button radius="full" variant="flat" onPress={alReintentar}>
        Volver a intentar
      </Button>
    </div>
  );
}

export function Colocacion({ activa }: { activa: boolean }) {
  const estado = useColocacion(activa);
  const nombreEntidad = estado.entidad ? NOMBRES_ENTIDAD[estado.entidad] : "One2Credit";

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-col gap-1">
        <h2 className="text-xl font-semibold tracking-tight">Colocación</h2>
        <p className="text-sm text-default-500">
          {nombreEntidad} · fechas en hora de Bogotá · los datos se consultan al backend con la entidad seleccionada
        </p>
      </header>

      {estado.bloqueo ? (
        <Bloqueo decision={estado.bloqueo} alReintentar={() => estado.consultar()} />
      ) : (
        <>
          <FiltrosColocacion estado={estado} />
          <EstadoConsulta estado={estado} />
          <ResumenFallos estado={estado} />
          <Limite id="indicadores" estado={estado}>
            <IndicadoresColocacion estado={estado} />
          </Limite>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="flex min-w-0 flex-col lg:col-span-8">
              <Limite id="evolucion" estado={estado} className="flex-1">
                <EvolucionColocacion estado={estado} className="flex-1" />
              </Limite>
            </div>
            <Diferido panel="distribucion" estado={estado} className="lg:col-span-4">
              <Limite id="distribucion" estado={estado} className="flex-1">
                <DistribucionColocacion estado={estado} className="flex-1" />
              </Limite>
            </Diferido>
          </div>
          <Diferido panel="desglose" estado={estado}>
            <Limite id="desglose" estado={estado}>
              <DesgloseColocacion estado={estado} />
            </Limite>
          </Diferido>
        </>
      )}
    </div>
  );
}
