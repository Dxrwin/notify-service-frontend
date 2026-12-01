"use client";

// Módulo Comercial: «Información general» (cumplimiento real por cosecha y
// gráficas de ejemplo aparte) y «Colocación» (datos reales del backend). Pestañas con el patrón de WAI-ARIA en modo de
// activación manual: las flechas mueven el foco y Enter o Espacio activan.
// Los dos paneles se conservan montados, así cada uno guarda su estado al
// cambiar de pestaña; Colocación no consulta nada hasta que se abre.
import React from "react";
import { Tab, Tabs } from "@heroui/react";
import { MotionConfig } from "framer-motion";
import { Colocacion } from "./colocacion/colocacion";
import { InformacionGeneral } from "./informacion-general";
import { vaciarCosechas } from "./hooks/use-cosechas";
import { vaciarAvances } from "./hooks/use-cumplimiento";

type Pestana = "general" | "colocacion";

export function PantallaComercial() {
  const [pestana, setPestana] = React.useState<Pestana>("general");
  const [colocacionAbierta, setColocacionAbierta] = React.useState(false);

  // Al salir de Comercial (o cerrar sesión) se vacían catálogo y avances en memoria.
  React.useEffect(
    () => () => {
      vaciarCosechas();
      vaciarAvances();
    },
    [],
  );

  return (
    <MotionConfig reducedMotion="user">
      <main className="mx-auto w-full max-w-[1800px] px-4 pb-10 pt-6 md:px-6 md:pl-[calc(var(--ancho-barra)+24px)] md:transition-[padding] md:duration-200 motion-reduce:transition-none">
        <header className="mb-4 flex flex-col gap-1">
          <h1 className="text-2xl font-semibold">Comercial</h1>
          <p className="text-sm text-default-500">Seguimiento de la colocación de créditos</p>
        </header>

        <Tabs
          aria-label="Secciones de Comercial"
          fullWidth
          variant="solid"
          color="primary"
          radius="lg"
          keyboardActivation="manual"
          destroyInactiveTabPanel={false}
          selectedKey={pestana}
          onSelectionChange={(clave) => {
            const nueva = clave as Pestana;
            setPestana(nueva);
            if (nueva === "colocacion") setColocacionAbierta(true);
          }}
          classNames={{ base: "mb-2", panel: "px-0 pt-4" }}
        >
          <Tab key="general" title="Información general">
            <InformacionGeneral />
          </Tab>
          <Tab key="colocacion" title="Colocación">
            <Colocacion activa={colocacionAbierta} />
          </Tab>
        </Tabs>
      </main>
    </MotionConfig>
  );
}
