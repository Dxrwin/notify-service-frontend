"use client";

// Pestaña «Roles y permisos».
//
// Los roles se consultan. Lo único que se puede guardar son los permisos del
// rol Personal, y sólo los dos que el backend aplica. No hay creación de
// roles, ni edición de admin/superAdmin, ni permisos por usuario: no se
// simulan botones para operaciones que no existen.
import React from "react";
import { Alert, Button, Card, CardBody, CardHeader, Checkbox, CheckboxGroup, Chip, Skeleton } from "@heroui/react";
import { motion } from "framer-motion";
import { RefreshCw, Shield, ShieldCheck, UserRound } from "lucide-react";
import type { PermisoPersonal, RolConfiguracion } from "@/src/types/configuracion";
import { actualizarPermisosPersonal } from "@/src/lib/configuracion/api-configuracion";
import {
  PERMISOS_PERSONAL,
  mismosPermisosEfectivos,
  permisosAEnviar,
  separarPermisosPersonal,
} from "@/src/lib/configuracion/permisos";
import { notificaciones } from "@/src/lib/notificaciones/servicio-notificaciones";
import { NotaInformativa } from "./etiquetas-usuario";
import { AvisoDecision, ModalFormulario, useEnvio } from "./piezas-modal";
import { SUPERFICIE } from "./pestana-usuarios";
import type { Recurso } from "./use-datos-configuracion";
import type { ManejarError } from "./use-manejo-errores";

interface Props {
  roles: Recurso<RolConfiguracion[]>;
  recargarRoles: () => void;
  reemplazarRol: (rol: RolConfiguracion) => void;
  manejar: ManejarError;
}

const ICONO_ROL: Record<string, React.ReactNode> = {
  superAdmin: <ShieldCheck className="h-5 w-5" aria-hidden />,
  admin: <Shield className="h-5 w-5" aria-hidden />,
  personal: <UserRound className="h-5 w-5" aria-hidden />,
};

const DESCRIPCION_EFECTIVA: Record<string, string> = {
  superAdmin:
    "Administración global y operación empresarial en todas las entidades. No depende de asignaciones.",
  admin:
    "Acceso empresarial por rol: opera dentro de sus entidades asignadas. No administra usuarios ni roles.",
  personal:
    "Sólo consulta, y únicamente con los permisos marcados abajo. Sin operaciones de escritura.",
};

function PermisosAlmacenados({ permisos, nota }: { permisos: readonly string[]; nota: string }) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-xs font-medium uppercase tracking-wide text-default-500">{nota}</p>
      {permisos.length === 0 ? (
        <span className="text-xs text-default-400">Sin permisos almacenados</span>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {permisos.map((permiso) => (
            <Chip key={permiso} size="sm" variant="flat" className="font-mono text-[11px]">
              {permiso}
            </Chip>
          ))}
        </div>
      )}
    </div>
  );
}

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

/** Editor de los dos permisos efectivos del rol Personal. */
function EditorPersonal({
  rol,
  reemplazarRol,
  recargarRoles,
  manejar,
}: {
  rol: RolConfiguracion;
  reemplazarRol: (rol: RolConfiguracion) => void;
  recargarRoles: () => void;
  manejar: ManejarError;
}) {
  const separados = separarPermisosPersonal(rol.permisos);
  // La edición vale sólo para la versión del rol sobre la que se hizo: si el
  // servidor cambia los permisos (al guardar o recargar), se parte de nuevo.
  const firma = rol.permisos.join("|");
  const [edicion, setEdicion] = React.useState<{ firma: string; marcados: PermisoPersonal[] } | null>(null);
  const marcados = edicion?.firma === firma ? edicion.marcados : separados.efectivos;
  const setMarcados = (nuevos: PermisoPersonal[]) => setEdicion({ firma, marcados: nuevos });
  const [confirmando, setConfirmando] = React.useState(false);
  const { enviando, decision, enviar, reiniciar } = useEnvio(manejar, "permisos", recargarRoles);

  const sinCambios = mismosPermisosEfectivos(marcados, rol.permisos);

  const guardar = async () => {
    const resultado = await enviar(() => actualizarPermisosPersonal(permisosAEnviar(marcados, rol.permisos)));
    if (resultado.ok) {
      reemplazarRol(resultado.valor);
      setConfirmando(false);
      notificaciones.exito(
        "Permisos de Personal actualizados",
        "Se aplican a todos los usuarios del rol desde su siguiente consulta.",
      );
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <CheckboxGroup
        label="Permisos efectivos"
        value={marcados}
        onValueChange={(valores) => setMarcados(valores as PermisoPersonal[])}
        classNames={{ label: "text-xs font-medium uppercase tracking-wide text-default-500", wrapper: "gap-2" }}
      >
        {PERMISOS_PERSONAL.map((permiso) => (
          <Checkbox
            key={permiso.codigo}
            value={permiso.codigo}
            classNames={{
              base: "m-0 w-full max-w-full rounded-medium border border-default-200 p-2.5 transition-colors hover:bg-default-100 data-[selected=true]:border-primary",
              label: "w-full",
            }}
          >
            <span className="flex flex-col">
              <span className="text-sm">{permiso.etiqueta}</span>
              <span className="text-xs text-default-500">{permiso.descripcion}</span>
            </span>
          </Checkbox>
        ))}
      </CheckboxGroup>

      {separados.sinEfecto.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <p className="text-xs text-default-500">
            También tiene guardados estos nombres, que no tienen efecto soportado. Se conservan al guardar.
          </p>
          <div className="flex flex-wrap gap-1.5">
            {separados.sinEfecto.map((permiso) => (
              <Chip key={permiso} size="sm" variant="flat" className="font-mono text-[11px] opacity-70">
                {permiso}
              </Chip>
            ))}
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs text-default-500">Afecta a todos los usuarios del rol Personal.</span>
        <Button
          color="primary"
          size="sm"
          isDisabled={sinCambios}
          onPress={() => {
            reiniciar();
            setConfirmando(true);
          }}
        >
          Guardar permisos
        </Button>
      </div>

      <ModalFormulario
        abierto={confirmando}
        alCerrar={() => setConfirmando(false)}
        titulo="Cambiar permisos de Personal"
        enviando={enviando}
        textoConfirmar="Guardar"
        tamano="md"
        alConfirmar={() => void guardar()}
      >
        <AvisoDecision decision={decision} />
        <p className="text-sm text-default-600">
          El cambio se aplica a <strong>todos los usuarios del rol Personal</strong>, en todas sus entidades.
          No cierra sesiones ni desactiva cuentas: rige desde su siguiente consulta.
        </p>
        <div className="flex flex-col gap-1 text-sm">
          {PERMISOS_PERSONAL.map((permiso) => (
            <span key={permiso.codigo} className="flex items-center justify-between gap-2">
              <span>{permiso.etiqueta}</span>
              <Chip size="sm" variant="flat" color={marcados.includes(permiso.codigo) ? "success" : "default"}>
                {marcados.includes(permiso.codigo) ? "Permitido" : "Retirado"}
              </Chip>
            </span>
          ))}
        </div>
        {marcados.length === 0 && (
          <Alert
            color="warning"
            variant="flat"
            title="Sin permisos de consulta"
            description="Los usuarios Personal no podrán consultar nada hasta que se les devuelva algún permiso."
          />
        )}
      </ModalFormulario>
    </div>
  );
}

export function PestanaRoles({ roles, recargarRoles, reemplazarRol, manejar }: Props) {
  const lista = roles.datos;

  return (
    <section className="flex flex-col gap-4" aria-label="Roles y permisos">
      <NotaInformativa titulo="Los roles los define el sistema" className={`${SUPERFICIE} p-4`}>
        Aquí se consultan. Sólo los permisos del rol Personal se pueden modificar; no es posible crear
        roles, renombrarlos, cambiar su activación ni editar los permisos de Administrador o
        Superadministrador. Los permisos se heredan del rol: no hay excepciones por usuario.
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
              El backend no devolvió ningún rol. Sin roles no es posible asignar permisos ni crear usuarios.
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
                    {DESCRIPCION_EFECTIVA[rol.codigo] ?? "Rol sin comportamiento documentado en esta versión."}
                  </p>
                  {rol.codigo === "personal" ? (
                    <EditorPersonal
                      rol={rol}
                      reemplazarRol={reemplazarRol}
                      recargarRoles={recargarRoles}
                      manejar={manejar}
                    />
                  ) : (
                    <PermisosAlmacenados
                      permisos={rol.permisos}
                      nota={rol.codigo === "admin" ? "Permisos almacenados (informativos)" : "Permisos almacenados"}
                    />
                  )}
                </CardBody>
              </Card>
            </motion.div>
          ))}
        </div>
      )}
    </section>
  );
}
