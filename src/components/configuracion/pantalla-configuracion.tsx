"use client";

// Pantalla de Configuración.
//  - Preferencias visuales: toda sesión por cuenta (son de cada usuario).
//  - Usuarios, entidades asignadas, roles y permisos: sólo superAdmin; el
//    backend lo vuelve a exigir.
import React from "react";
import Link from "next/link";
import { Button, Card, CardBody, Skeleton, Tab, Tabs } from "@heroui/react";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import { Globe2, ShieldAlert } from "lucide-react";
import { leerSesion } from "@/src/lib/autenticacion/sesion/almacenamiento-sesion";
import { PestanaPreferencias } from "./preferencias/pestana-preferencias";
import { PestanaRoles } from "./roles/pestana-roles";
import { PestanaUsuarios, SUPERFICIE } from "./usuarios/pestana-usuarios";
import { useAccesoConfiguracion, useAccesoPreferencias } from "./hooks/use-acceso-configuracion";
import {
  useEntidades,
  useListadoUsuarios,
  useRoles,
} from "./hooks/use-datos-configuracion";
import { useManejoErrores } from "./hooks/use-manejo-errores";

type Pestana = "usuarios" | "roles" | "preferencias";

const CONTENEDOR = "mx-auto w-full max-w-[1800px] px-4 pb-10 pt-6 md:px-6 md:pl-[calc(var(--ancho-barra)+24px)] md:transition-[padding] md:duration-200 motion-reduce:transition-none";

function Encabezado({ administra = true }: { administra?: boolean }) {
  return (
    <header className="mb-4 flex flex-col gap-1">
      <h1 className="text-2xl font-semibold">Configuración</h1>
      <p className="text-sm text-default-500">
        {administra
          ? "Administra usuarios, entidades asignadas, roles y permisos, y tus preferencias visuales"
          : "Tus preferencias visuales"}
      </p>
    </header>
  );
}

function AccesoRestringido() {
  return (
    <main className={CONTENEDOR}>
      <Encabezado />
      <Card className={SUPERFICIE} shadow="none">
        <CardBody className="flex flex-col items-center gap-3 px-6 py-14 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-warning-100 text-warning-600 dark:bg-warning-500/15 dark:text-warning-500">
            <ShieldAlert className="h-6 w-6" aria-hidden />
          </div>
          <h2 className="text-lg font-semibold">Configuración no disponible</h2>
          <p className="max-w-md text-sm text-default-500">
            Las preferencias se guardan por usuario: inicia sesión con tu cuenta para verlas. Usuarios, roles y permisos
            sólo los administra un superadministrador.
          </p>
          <Button as={Link} href="/main-menu/dashboard" variant="flat" className="mt-2">
            Volver al dashboard
          </Button>
        </CardBody>
      </Card>
    </main>
  );
}

function EsqueletoPantalla() {
  return (
    <main className={CONTENEDOR} aria-busy="true">
      <Skeleton className="mb-2 h-7 w-48 rounded-lg" />
      <Skeleton className="mb-6 h-4 w-80 max-w-full rounded-lg" />
      <Skeleton className="mb-4 h-10 w-full rounded-xl" />
      <Skeleton className="h-64 w-full rounded-2xl" />
    </main>
  );
}

function Contenido({ alBloquear }: { alBloquear: () => void }) {
  const [pestana, setPestana] = React.useState<Pestana>("usuarios");
  const manejar = useManejoErrores(alBloquear);

  // Los tres se piden a la vez; cada bloque muestra lo suyo aunque otro falle.
  const listado = useListadoUsuarios(manejar);
  const { roles, recargarRoles } = useRoles(manejar);
  const { entidades, recargarEntidades } = useEntidades(manejar);

  const idOperador = React.useMemo(() => leerSesion().usuario?.id ?? null, []);

  return (
    <main className={CONTENEDOR}>
      <Encabezado />

      {pestana !== "preferencias" && (
        <p className="mb-4 flex items-center gap-2 text-sm text-default-600">
          <Globe2 className="h-4 w-4 shrink-0 text-default-400" aria-hidden />
          Esta configuración administra usuarios de todas las entidades.
        </p>
      )}

      <Tabs
        aria-label="Secciones de configuración"
        fullWidth
        variant="solid"
        color="primary"
        radius="lg"
        selectedKey={pestana}
        onSelectionChange={(clave) => setPestana(clave as Pestana)}
        className="mb-4"
      >
        <Tab key="usuarios" title="Usuarios" />
        <Tab key="roles" title="Roles y permisos" />
        <Tab key="preferencias" title="Preferencias" />
      </Tabs>

      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={pestana}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.18, ease: "easeOut" }}
        >
          {pestana === "usuarios" ? (
            <PestanaUsuarios
              listado={listado}
              roles={roles}
              entidades={entidades}
              recargarEntidades={() => void recargarEntidades()}
              manejar={manejar}
              idOperador={idOperador}
            />
          ) : pestana === "preferencias" ? (
            <PestanaPreferencias />
          ) : (
            <PestanaRoles
              roles={roles}
              recargarRoles={() => void recargarRoles()}
            />
          )}
        </motion.div>
      </AnimatePresence>
    </main>
  );
}

/** Quien no es superAdmin (o perdió ese acceso) ve sólo sus preferencias. */
function SoloPreferencias({ sinAdministracion }: { sinAdministracion: boolean }) {
  return (
    <main className={CONTENEDOR}>
      <Encabezado administra={false} />
      {sinAdministracion && (
        <p className="mb-4 flex items-center gap-2 text-sm text-default-600">
          <ShieldAlert className="h-4 w-4 shrink-0 text-warning" aria-hidden />
          Tu rol ya no permite administrar usuarios y roles. Tus preferencias siguen disponibles.
        </p>
      )}
      <Tabs aria-label="Secciones de configuración" fullWidth variant="solid" color="primary" radius="lg" selectedKey="preferencias" className="mb-4">
        <Tab key="preferencias" title="Preferencias" />
      </Tabs>
      <PestanaPreferencias />
    </main>
  );
}

export function PantallaConfiguracion() {
  const acceso = useAccesoConfiguracion();
  const accesoPreferencias = useAccesoPreferencias();
  const [bloqueado, setBloqueado] = React.useState(false);
  const bloquear = React.useCallback(() => setBloqueado(true), []);

  return (
    // Respeta «reducir movimiento» del sistema en todas las transiciones.
    <MotionConfig reducedMotion="user">
      {acceso === "verificando" || accesoPreferencias === "verificando" ? (
        <EsqueletoPantalla />
      ) : accesoPreferencias === "denegado" ? (
        <AccesoRestringido />
      ) : acceso === "permitido" && !bloqueado ? (
        <Contenido alBloquear={bloquear} />
      ) : (
        <SoloPreferencias sinAdministracion={bloqueado} />
      )}
    </MotionConfig>
  );
}
