"use client";

// Pantalla de Configuración.
//  - Preferencias visuales: toda sesión por cuenta (son de cada usuario).
//  - Usuarios, entidades asignadas, roles y permisos: sólo superAdmin; el
//    backend lo vuelve a exigir.
//  - Opciones avanzadas → Restablecer login: con `usuarios:restablecer-login`
//    (admin y superAdmin). Un admin entra aquí sin que se le habilite nada de
//    la administración general: ni crear, ni editar, ni roles, ni entidades, ni
//    contraseñas, ni revocar sesiones.
import React from "react";
import Link from "next/link";
import { Button, Card, CardBody, Skeleton, Tab, Tabs } from "@heroui/react";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import { Globe2, ShieldAlert } from "lucide-react";
import { leerSesion } from "@/src/lib/autenticacion/sesion/almacenamiento-sesion";
import { PestanaPreferencias } from "./preferencias/pestana-preferencias";
import { PestanaRoles } from "./roles/pestana-roles";
import { PestanaUsuarios, SUPERFICIE } from "./usuarios/pestana-usuarios";
import { SeccionRestablecerLogin } from "./acceso-login/seccion-restablecer-login";
import {
  useAccesoConfiguracion,
  useAccesoPreferencias,
  useAccesoRestablecerLogin,
} from "./hooks/use-acceso-configuracion";
import {
  useEntidades,
  useListadoUsuarios,
  useRoles,
} from "./hooks/use-datos-configuracion";
import { useManejoErrores } from "./hooks/use-manejo-errores";

type Pestana = "usuarios" | "roles" | "avanzadas" | "preferencias";

const TITULO_AVANZADAS = "Opciones avanzadas";

const CONTENEDOR = "mx-auto w-full max-w-[1800px] px-4 pb-10 pt-6 md:px-6 md:pl-[calc(var(--ancho-barra)+24px)] md:transition-[padding] md:duration-200 motion-reduce:transition-none";

function Encabezado({ alcance = "administracion" }: { alcance?: "administracion" | "avanzadas" | "preferencias" }) {
  const subtitulos: Record<string, string> = {
    administracion: "Administra usuarios, entidades asignadas, roles y permisos, y tus preferencias visuales",
    avanzadas: "Recupera el acceso de las cuentas a tu cargo y ajusta tus preferencias visuales",
    preferencias: "Tus preferencias visuales",
  };
  return (
    <header className="mb-4 flex flex-col gap-1">
      <h1 className="text-2xl font-semibold">Configuración</h1>
      <p className="text-sm text-default-500">{subtitulos[alcance]}</p>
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
  const puedeRestablecer = useAccesoRestablecerLogin() === "permitido";

  // Los tres se piden a la vez; cada bloque muestra lo suyo aunque otro falle.
  const listado = useListadoUsuarios(manejar);
  const { roles, recargarRoles } = useRoles(manejar);
  const { entidades, recargarEntidades } = useEntidades(manejar);

  const idOperador = React.useMemo(() => leerSesion().usuario?.id ?? null, []);

  return (
    <main className={CONTENEDOR}>
      <Encabezado />

      {pestana !== "preferencias" && pestana !== "avanzadas" && (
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
        {[
          <Tab key="usuarios" title="Usuarios" />,
          <Tab key="roles" title="Roles y permisos" />,
          ...(puedeRestablecer ? [<Tab key="avanzadas" title={TITULO_AVANZADAS} />] : []),
          <Tab key="preferencias" title="Preferencias" />,
        ]}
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
          ) : pestana === "avanzadas" ? (
            <SeccionRestablecerLogin manejar={manejar} roles={roles.estado === "listo" ? roles.datos : null} />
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

/**
 * Vista del administrador: recuperación de accesos y preferencias. Nada de la
 * administración general, y tampoco se piden sus datos: un admin no puede leer
 * el listado de usuarios, los roles ni las entidades.
 */
function AvanzadasYPreferencias({ alBloquear }: { alBloquear: () => void }) {
  const [pestana, setPestana] = React.useState<"avanzadas" | "preferencias">("avanzadas");
  const manejar = useManejoErrores(alBloquear);

  return (
    <main className={CONTENEDOR}>
      <Encabezado alcance="avanzadas" />
      <Tabs
        aria-label="Secciones de configuración"
        fullWidth
        variant="solid"
        color="primary"
        radius="lg"
        selectedKey={pestana}
        onSelectionChange={(clave) => setPestana(clave as "avanzadas" | "preferencias")}
        className="mb-4"
      >
        <Tab key="avanzadas" title={TITULO_AVANZADAS} />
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
          {pestana === "avanzadas" ? (
            // Sin catálogo de roles: se usan los nombres por defecto.
            <SeccionRestablecerLogin manejar={manejar} roles={null} />
          ) : (
            <PestanaPreferencias />
          )}
        </motion.div>
      </AnimatePresence>
    </main>
  );
}

/** Quien no administra ni recupera accesos ve sólo sus preferencias. */
function SoloPreferencias({ sinAdministracion }: { sinAdministracion: boolean }) {
  return (
    <main className={CONTENEDOR}>
      <Encabezado alcance="preferencias" />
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
  const accesoRestablecer = useAccesoRestablecerLogin();
  const [bloqueado, setBloqueado] = React.useState(false);
  const bloquear = React.useCallback(() => setBloqueado(true), []);

  const verificando =
    acceso === "verificando" || accesoPreferencias === "verificando" || accesoRestablecer === "verificando";

  return (
    // Respeta «reducir movimiento» del sistema en todas las transiciones.
    <MotionConfig reducedMotion="user">
      {verificando ? (
        <EsqueletoPantalla />
      ) : accesoPreferencias === "denegado" ? (
        <AccesoRestringido />
      ) : acceso === "permitido" && !bloqueado ? (
        <Contenido alBloquear={bloquear} />
      ) : accesoRestablecer === "permitido" && !bloqueado ? (
        <AvanzadasYPreferencias alBloquear={bloquear} />
      ) : (
        <SoloPreferencias sinAdministracion={bloqueado} />
      )}
    </MotionConfig>
  );
}
