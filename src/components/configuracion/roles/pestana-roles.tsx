"use client";

// Pestaña «Roles y permisos».
//
// Los roles se consultan. Personal, Administrador y Superadministrador
// comparten el «Acceso base» (consultas, catálogos, envío de notificaciones,
// catálogos operativos y cuenta propia); Superadministrador suma la
// administración. Ese acceso no se revoca desde aquí, así que no se ofrece
// ningún interruptor que aparente hacerlo. Lo guardado en cada rol (incluidas
// preferencias antiguas de módulos) se muestra sólo como información.
import React from "react";
import { Alert, Button, Card, CardBody, CardHeader, Chip, Skeleton } from "@heroui/react";
import { motion } from "framer-motion";
import { Lock, RefreshCw, Shield, ShieldCheck, UserRound } from "lucide-react";
import type { RolConfiguracion } from "@/src/types/configuracion";
import { ETIQUETAS_CAPACIDAD } from "@/src/lib/autenticacion/capacidades/capacidades";
import { permisosGuardadosInformativos, resumirAcceso } from "@/src/lib/configuracion/acceso/permisos";
import { NotaInformativa } from "../usuarios/etiquetas-usuario";
import { SUPERFICIE } from "../usuarios/pestana-usuarios";
import type { Recurso } from "../hooks/use-datos-configuracion";

interface Props {
  roles: Recurso<RolConfiguracion[]>;
  recargarRoles: () => void;
}

const ICONO_ROL: Record<string, React.ReactNode> = {
  superAdmin: <ShieldCheck className="h-5 w-5" aria-hidden />,
  admin: <Shield className="h-5 w-5" aria-hidden />,
  personal: <UserRound className="h-5 w-5" aria-hidden />,
};

const DESCRIPCION: Record<string, string> = {
  superAdmin: "Acceso base en sus entidades y administración de usuarios, roles y entidades.",
  admin: "Acceso base en sus entidades asignadas. No administra usuarios ni roles.",
  personal: "Acceso base en sus entidades asignadas. No administra usuarios ni roles.",
};

function CabeceraRol({ rol }: { rol: RolConfiguracion }) {
  return (
    <CardHeader className="flex items-start gap-3 px-5 pb-0 pt-5">
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary">
        {ICONO_ROL[rol.codigo] ?? <Shield className="h-5 w-5" aria-hidden />}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <h3 className="text-base font-semibold">{rol.nombre}</h3>
        <div className="flex flex-wrap items-center gap-1.5">
          <Chip size="sm" variant="flat" className="font-mono text-[11px]">
            {rol.codigo}
          </Chip>
          <Chip size="sm" variant="dot" color={rol.activo === 1 ? "success" : "danger"} className="border-none">
            {rol.activo === 1 ? "Activo" : "Inactivo"}
          </Chip>
        </div>
      </div>
    </CardHeader>
  );
}

/** Capacidades del rol, en lectura: no hay nada que activar ni desactivar. */
function AccesoDelRol({ rol }: { rol: RolConfiguracion }) {
  const resumen = resumirAcceso(rol.codigo);
  const informativos = permisosGuardadosInformativos(rol.permisos);

  if (resumen.tipo === "desconocido") {
    return <p className="text-sm text-default-500">Rol sin comportamiento documentado en esta versión.</p>;
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2">
        <p className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-default-500">
          <Lock className="h-3.5 w-3.5" aria-hidden />
          {resumen.tipo === "global" ? "Acceso base y administración" : "Acceso base"}
        </p>
        <ul className="flex flex-col gap-1.5">
          {resumen.capacidades.map((capacidad) => (
            <li
              key={capacidad}
              className="flex flex-col rounded-medium border border-default-200 px-3 py-2 dark:border-default-100"
            >
              <span className="text-sm">{ETIQUETAS_CAPACIDAD[capacidad].etiqueta}</span>
              <span className="text-xs text-default-500">{ETIQUETAS_CAPACIDAD[capacidad].descripcion}</span>
            </li>
          ))}
        </ul>
      </div>

      {informativos.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <p className="text-xs text-default-500">Configuración guardada en el rol (informativa, no limita el acceso):</p>
          <div className="flex flex-wrap gap-1.5">
            {informativos.map((permiso) => (
              <Chip key={permiso} size="sm" variant="flat" className="font-mono text-[11px] opacity-70">
                {permiso}
              </Chip>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function PestanaRoles({ roles, recargarRoles }: Props) {
  const lista = roles.datos;

  return (
    <section className="flex flex-col gap-4" aria-label="Roles y permisos">
      <NotaInformativa titulo="Los roles los define el sistema" className={`${SUPERFICIE} p-4`}>
        Todos los roles tienen el acceso base en sus entidades asignadas: consultar créditos y catálogos,
        enviar notificaciones, gestionar catálogos operativos y su propia cuenta. La administración de
        usuarios, roles y entidades es exclusiva del Superadministrador. No hay excepciones por usuario.
      </NotaInformativa>

      {roles.estado === "error" && (
        <Alert
          color="danger"
          variant="flat"
          title="No fue posible cargar los roles"
          description={roles.decision.mensaje}
          endContent={
            <Button size="sm" variant="flat" color="danger" onPress={recargarRoles} startContent={<RefreshCw className="h-4 w-4" aria-hidden />}>
              Reintentar
            </Button>
          }
        />
      )}

      {!lista && roles.estado === "cargando" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3" role="status" aria-label="Cargando roles">
          {[0, 1, 2].map((indice) => (
            <Card key={indice} className={SUPERFICIE} shadow="none">
              <CardBody className="flex flex-col gap-3 p-5">
                <Skeleton className="h-10 w-10 rounded-xl" />
                <Skeleton className="h-4 w-1/2 rounded-md" />
                <Skeleton className="h-3 w-full rounded-md" />
                <Skeleton className="h-3 w-4/5 rounded-md" />
              </CardBody>
            </Card>
          ))}
        </div>
      )}

      {lista && lista.length === 0 && (
        <Card className={SUPERFICIE} shadow="none">
          <CardBody className="items-center gap-2 py-12 text-center">
            <p className="font-medium">No hay roles configurados</p>
            <p className="max-w-sm text-sm text-default-500">
              El backend no devolvió ningún rol. Sin roles no es posible crear usuarios.
            </p>
          </CardBody>
        </Card>
      )}

      {lista && lista.length > 0 && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {lista.map((rol, indice) => (
            <motion.div
              key={rol.codigo}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.22, delay: indice * 0.05 }}
            >
              <Card className={`${SUPERFICIE} h-full`} shadow="none">
                <CabeceraRol rol={rol} />
                <CardBody className="flex flex-col gap-4 p-5">
                  <p className="text-sm text-default-600">
                    {DESCRIPCION[rol.codigo] ?? "Rol sin comportamiento documentado en esta versión."}
                  </p>
                  <AccesoDelRol rol={rol} />
                </CardBody>
              </Card>
            </motion.div>
          ))}
        </div>
      )}
    </section>
  );
}
