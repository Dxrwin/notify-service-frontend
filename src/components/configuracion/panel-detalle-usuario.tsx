"use client";

// Detalle de un usuario (GET /v1/configuracion/usuarios/{id}).
// Se abre al instante con los datos de la fila y se refresca con los del
// servidor. Sólo muestra lo que el backend entrega: nada de «en línea».
import React from "react";
import {
  Alert,
  Avatar,
  Button,
  Drawer,
  DrawerBody,
  DrawerContent,
  DrawerFooter,
  DrawerHeader,
  Spinner,
} from "@heroui/react";
import type {
  EstadoEntidad,
  RolConfiguracion,
  UsuarioAdministrado,
} from "@/src/types/configuracion";
import { consultarUsuario } from "@/src/lib/configuracion/api-configuracion";
import type { DecisionError } from "@/src/lib/configuracion/errores-configuracion";
import { formatearFecha, formatearUltimoAcceso } from "@/src/lib/configuracion/fechas";
import { ChipEstado, ChipRol, ListaEntidades, ResumenPermisosUsuario } from "./etiquetas-usuario";
import type { ManejarError } from "./use-manejo-errores";

interface Props {
  abierto: boolean;
  usuario: UsuarioAdministrado;
  esOperador: boolean;
  alCerrar: () => void;
  alDesaparecer: () => void;
  manejar: ManejarError;
  roles: readonly RolConfiguracion[] | null;
  catalogo: readonly EstadoEntidad[] | null;
}

function Dato({ etiqueta, children }: { etiqueta: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1 border-b border-default-100 py-3 last:border-b-0">
      <dt className="text-xs font-medium uppercase tracking-wide text-default-500">{etiqueta}</dt>
      <dd className="text-sm text-foreground">{children}</dd>
    </div>
  );
}

export function PanelDetalleUsuario({
  abierto,
  usuario: inicial,
  esOperador,
  alCerrar,
  alDesaparecer,
  manejar,
  roles,
  catalogo,
}: Props) {
  const [usuario, setUsuario] = React.useState(inicial);
  const [cargando, setCargando] = React.useState(true);
  const [decision, setDecision] = React.useState<DecisionError | null>(null);

  React.useEffect(() => {
    const control = new AbortController();
    consultarUsuario(inicial.id, control.signal)
      .then((actual) => {
        if (!control.signal.aborted) setUsuario(actual);
      })
      .catch((error: unknown) => {
        if (control.signal.aborted) return;
        const nueva = manejar(error, "lectura");
        if (!nueva) return;
        setDecision(nueva);
        if (nueva.accion === "refrescar") alDesaparecer();
      })
      .finally(() => {
        if (!control.signal.aborted) setCargando(false);
      });
    // Cerrar o cambiar de usuario descarta la respuesta pendiente.
    return () => control.abort();
  }, [inicial.id, manejar, alDesaparecer]);

  const cambioPendiente = usuario.cambio_contrasena_obligatorio === 1;

  return (
    <Drawer
      isOpen={abierto}
      onOpenChange={(abrir) => !abrir && alCerrar()}
      placement="right"
      size="md"
      backdrop="blur"
      classNames={{ base: "sm:m-2 sm:rounded-large" }}
    >
      <DrawerContent>
        <DrawerHeader className="flex items-center gap-3">
          <Avatar name={usuario.nombre} size="md" showFallback className="shrink-0" />
          <div className="min-w-0">
            <p className="truncate text-base font-semibold">
              {usuario.nombre}
              {esOperador && <span className="ml-2 text-xs font-normal text-default-500">(tú)</span>}
            </p>
            <p className="truncate text-sm font-normal text-default-500">{usuario.correo}</p>
          </div>
          {cargando && <Spinner size="sm" className="ml-auto" aria-label="Actualizando detalle" />}
        </DrawerHeader>
        <DrawerBody>
          {decision && (
            <Alert
              color={decision.tono === "advertencia" ? "warning" : "danger"}
              variant="flat"
              title={decision.titulo}
              description={decision.mensaje}
            />
          )}
          <div className="flex flex-wrap items-center gap-2">
            <ChipRol codigo={usuario.codigo_rol} roles={roles} />
            <ChipEstado activo={usuario.activo} />
          </div>
          <dl>
            <Dato etiqueta="Identificador">
              <span className="break-all font-mono text-xs">{usuario.id}</span>
            </Dato>
            <Dato etiqueta="Entidades">
              <ListaEntidades codigoRol={usuario.codigo_rol} entidades={usuario.entidades} catalogo={catalogo} />
            </Dato>
            <Dato etiqueta="Permisos heredados del rol">
              <ResumenPermisosUsuario codigoRol={usuario.codigo_rol} roles={roles} detallado />
            </Dato>
            <Dato etiqueta="Último acceso">{formatearUltimoAcceso(usuario.ultimo_acceso)}</Dato>
            <Dato etiqueta="Cambio de contraseña">
              {cambioPendiente ? (
                <span className="text-warning-600 dark:text-warning-500">Pendiente en el próximo acceso</span>
              ) : (
                "No requerido"
              )}
            </Dato>
            <Dato etiqueta="Creado">{formatearFecha(usuario.fecha_creacion) ?? "—"}</Dato>
            <Dato etiqueta="Última actualización">{formatearFecha(usuario.fecha_actualizacion) ?? "—"}</Dato>
          </dl>
          {usuario.codigo_rol === "superAdmin" && (
            <p className="text-xs text-default-500">
              Las cuentas de superadministrador no se modifican desde esta pantalla.
            </p>
          )}
        </DrawerBody>
        <DrawerFooter>
          <Button variant="light" onPress={alCerrar}>
            Cerrar
          </Button>
        </DrawerFooter>
      </DrawerContent>
    </Drawer>
  );
}
