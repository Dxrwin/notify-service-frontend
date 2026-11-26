"use client";

// Acciones sobre un usuario existente. Cada una es una operación separada del
// backend; no se combinan en un guardado «atómico» que no existe.
import React from "react";
import { Alert, Checkbox, Input, Radio, RadioGroup, Switch } from "@heroui/react";
import type { CodigoEntidad } from "@/src/types/autenticacion";
import type {
  EstadoEntidad,
  RolAdministrable,
  RolConfiguracion,
  UsuarioAdministrado,
} from "@/src/types/configuracion";
import {
  actualizarUsuario,
  reemplazarEntidadesUsuario,
  restablecerContrasenaUsuario,
  revocarSesionUsuario,
} from "@/src/lib/configuracion/api-configuracion";
import {
  calcularCambios,
  hayCambios,
  mismasEntidades,
  revocaSesion,
  validarEdicion,
  validarEntidades,
  validarRestablecimiento,
  valoresEdicionDesde,
  type CampoRestablecimiento,
  type CampoUsuario,
  type ValoresEdicion,
} from "@/src/lib/configuracion/formularios-usuario";
import { rolesAsignables } from "@/src/lib/configuracion/permisos";
import type { ErroresCampo } from "@/src/lib/autenticacion/validaciones";
import { notificaciones } from "@/src/lib/notificaciones/servicio-notificaciones";
import { CampoContrasena, ReglasContrasena, SelectorEntidades } from "./campos-formulario";
import { DESCRIPCION_ROL } from "./modal-crear-usuario";
import { AvisoDecision, ModalFormulario, useEnvio } from "./piezas-modal";
import type { ManejarError } from "./use-manejo-errores";

interface PropsComunes {
  abierto: boolean;
  usuario: UsuarioAdministrado;
  alCerrar: () => void;
  /** Tras un éxito: el usuario devuelto por el backend, si lo hay. */
  alGuardar: (usuario?: UsuarioAdministrado) => void;
  alRefrescar: () => void;
  manejar: ManejarError;
}

/** Nombre y correo del objetivo, para que nunca haya duda de a quién se toca. */
function Objetivo({ usuario }: { usuario: UsuarioAdministrado }) {
  return (
    <span>
      <span className="font-medium text-foreground">{usuario.nombre}</span>
      <span className="text-default-500"> · {usuario.correo}</span>
    </span>
  );
}

// ── Editar usuario ──────────────────────────────────────────────────────────

const MOTIVOS_REVOCACION: Record<string, string> = {
  correo: "el correo",
  codigo_rol: "el rol",
  activo: "el estado",
};

export function ModalEditarUsuario({
  abierto,
  usuario,
  alCerrar,
  alGuardar,
  alRefrescar,
  manejar,
  roles,
}: PropsComunes & { roles: readonly RolConfiguracion[] | null }) {
  const [valores, setValores] = React.useState<ValoresEdicion>(() => valoresEdicionDesde(usuario));
  const [errores, setErrores] = React.useState<ErroresCampo<CampoUsuario>>({});
  const { enviando, decision, enviar } = useEnvio(manejar, "editar", alRefrescar);

  const cambios = calcularCambios(usuario, valores);
  const revoca = revocaSesion(cambios);
  const asignables = roles ? rolesAsignables(roles) : null;
  const motivos = Object.keys(cambios)
    .filter((campo) => campo in MOTIVOS_REVOCACION)
    .map((campo) => MOTIVOS_REVOCACION[campo]);

  const cambiar = <K extends keyof ValoresEdicion>(campo: K, valor: ValoresEdicion[K]) => {
    setValores((previos) => ({ ...previos, [campo]: valor }));
    const clave = campo === "codigoRol" ? "codigo_rol" : campo;
    setErrores((previos) => ({ ...previos, [clave]: undefined }));
  };

  const confirmar = async () => {
    const encontrados = validarEdicion(valores);
    setErrores(encontrados);
    if (Object.values(encontrados).some(Boolean) || !hayCambios(cambios)) return;
    const resultado = await enviar(
      () => actualizarUsuario(usuario.id, cambios),
      (campos) => setErrores((previos) => ({ ...previos, ...campos })),
    );
    if (resultado.ok) {
      notificaciones.exito(
        "Usuario actualizado",
        revoca ? "Se cerró su sesión activa: deberá iniciar sesión de nuevo." : undefined,
      );
      alGuardar(resultado.valor);
    }
  };

  return (
    <ModalFormulario
      abierto={abierto}
      alCerrar={alCerrar}
      titulo="Editar usuario"
      subtitulo={<Objetivo usuario={usuario} />}
      enviando={enviando}
      textoConfirmar="Guardar cambios"
      confirmarDeshabilitado={!hayCambios(cambios)}
      alConfirmar={() => void confirmar()}
    >
      <AvisoDecision decision={decision} />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Input
          name="nombre"
          label="Nombre"
          labelPlacement="outside"
          placeholder=" "
          variant="bordered"
          autoFocus
          maxLength={255}
          value={valores.nombre}
          onValueChange={(valor) => cambiar("nombre", valor)}
          isInvalid={Boolean(errores.nombre)}
          errorMessage={errores.nombre}
        />
        <Input
          name="correo"
          type="email"
          label="Correo"
          labelPlacement="outside"
          placeholder=" "
          variant="bordered"
          autoComplete="off"
          value={valores.correo}
          onValueChange={(valor) => cambiar("correo", valor)}
          isInvalid={Boolean(errores.correo)}
          errorMessage={errores.correo}
        />
      </div>

      {asignables ? (
        <RadioGroup
          label="Rol"
          value={valores.codigoRol}
          onValueChange={(valor) => cambiar("codigoRol", valor as RolAdministrable)}
          isInvalid={Boolean(errores.codigo_rol)}
          errorMessage={errores.codigo_rol}
          classNames={{ label: "text-small text-foreground", wrapper: "grid grid-cols-1 gap-2 sm:grid-cols-2" }}
        >
          {asignables.map((rol) => (
            <Radio
              key={rol.codigo}
              value={rol.codigo}
              description={DESCRIPCION_ROL[rol.codigo as RolAdministrable]}
              classNames={{
                base: "m-0 max-w-full items-start rounded-medium border border-default-200 p-3 transition-colors hover:bg-default-100 data-[selected=true]:border-primary",
                labelWrapper: "ml-1",
              }}
            >
              {rol.nombre}
            </Radio>
          ))}
        </RadioGroup>
      ) : (
        <p className="rounded-medium border border-dashed border-default-300 p-3 text-xs text-default-500">
          No fue posible cargar los roles: el rol no se puede cambiar hasta recargarlos.
        </p>
      )}

      <Switch isSelected={valores.activo} onValueChange={(valor) => cambiar("activo", valor)} size="sm">
        <span className="text-sm">Cuenta activa</span>
      </Switch>

      {revoca && (
        <Alert
          color="warning"
          variant="flat"
          title="Se cerrará su sesión"
          description={`Al cambiar ${motivos.join(", ")} se cierra la sesión activa de este usuario.`}
        />
      )}
      <p className="text-xs text-default-500">
        Las entidades y la contraseña se cambian por separado, desde el menú de acciones.
      </p>
    </ModalFormulario>
  );
}

// ── Modificar entidades ─────────────────────────────────────────────────────

export function ModalEntidadesUsuario({
  abierto,
  usuario,
  alCerrar,
  alGuardar,
  alRefrescar,
  manejar,
  catalogo,
}: PropsComunes & { catalogo: readonly EstadoEntidad[] | null }) {
  const [seleccion, setSeleccion] = React.useState<CodigoEntidad[]>(() => [...usuario.entidades]);
  const [entiendeVaciar, setEntiendeVaciar] = React.useState(false);
  const [error, setError] = React.useState<string | undefined>();
  const { enviando, decision, enviar } = useEnvio(manejar, "entidades", alRefrescar);

  const sinCambios = mismasEntidades(usuario.entidades, seleccion);
  const vacia = seleccion.length === 0;

  const confirmar = async () => {
    const encontrado = validarEntidades(seleccion, catalogo ?? [], 0);
    setError(encontrado ?? undefined);
    if (encontrado || sinCambios || (vacia && !entiendeVaciar)) return;
    const resultado = await enviar(
      () => reemplazarEntidadesUsuario(usuario.id, seleccion),
      (campos) => {
        if (campos.codigos_entidad) setError(campos.codigos_entidad);
      },
    );
    if (resultado.ok) {
      notificaciones.exito(
        "Entidades actualizadas",
        "Se cerró su sesión activa: verá los cambios al volver a entrar.",
      );
      alGuardar(resultado.valor);
    }
  };

  return (
    <ModalFormulario
      abierto={abierto}
      alCerrar={alCerrar}
      titulo="Modificar entidades"
      subtitulo={<Objetivo usuario={usuario} />}
      enviando={enviando}
      textoConfirmar={vacia ? "Retirar todas" : "Guardar entidades"}
      colorConfirmar={vacia ? "danger" : "primary"}
      confirmarDeshabilitado={!catalogo || sinCambios || (vacia && !entiendeVaciar)}
      alConfirmar={() => void confirmar()}
    >
      <AvisoDecision decision={decision} />
      <SelectorEntidades
        catalogo={catalogo}
        seleccion={seleccion}
        alCambiar={(nueva) => {
          setSeleccion(nueva);
          setError(undefined);
          setEntiendeVaciar(false);
        }}
        error={error}
      />
      <Alert
        color="warning"
        variant="flat"
        title="Reemplaza todas las asignaciones"
        description="La lista elegida sustituye a la actual y se cierra la sesión activa del usuario."
      />
      {vacia && !sinCambios && (
        <div className="flex flex-col gap-2 rounded-medium border border-danger-200 bg-danger-50 p-3 dark:border-danger-500/30 dark:bg-danger-500/10">
          <p className="text-sm text-danger-700 dark:text-danger-400">
            {usuario.nombre} quedará sin acceso a ninguna entidad y no podrá consultar ni operar.
          </p>
          <Checkbox size="sm" color="danger" isSelected={entiendeVaciar} onValueChange={setEntiendeVaciar}>
            <span className="text-sm">Entiendo que quedará sin entidades</span>
          </Checkbox>
        </div>
      )}
    </ModalFormulario>
  );
}

// ── Restablecer contraseña ──────────────────────────────────────────────────

export function ModalContrasenaUsuario({
  abierto,
  usuario,
  alCerrar,
  alGuardar,
  alRefrescar,
  manejar,
}: PropsComunes) {
  const [nueva, setNueva] = React.useState("");
  const [confirmacion, setConfirmacion] = React.useState("");
  const [obligatorio, setObligatorio] = React.useState(true);
  const [errores, setErrores] = React.useState<ErroresCampo<CampoRestablecimiento>>({});
  const { enviando, decision, enviar } = useEnvio(manejar, "contrasena", alRefrescar);

  const limpiar = () => {
    setNueva("");
    setConfirmacion("");
  };

  const cerrar = () => {
    limpiar();
    alCerrar();
  };

  const confirmar = async () => {
    const encontrados = validarRestablecimiento(nueva, confirmacion, usuario.correo);
    setErrores(encontrados);
    if (Object.values(encontrados).some(Boolean)) return;
    // La confirmación es local: sólo viajan la contraseña y la bandera.
    const resultado = await enviar(
      () =>
        restablecerContrasenaUsuario(usuario.id, {
          nueva_contrasena: nueva,
          cambio_contrasena_obligatorio: obligatorio ? 1 : 0,
        }),
      (campos) => {
        if (campos.nueva_contrasena) {
          setErrores((previos) => ({ ...previos, nueva_contrasena: campos.nueva_contrasena }));
        }
      },
    );
    if (resultado.ok) {
      limpiar();
      notificaciones.exito("Contraseña restablecida", resultado.valor);
      alGuardar();
    }
  };

  return (
    <ModalFormulario
      abierto={abierto}
      alCerrar={cerrar}
      titulo="Restablecer contraseña"
      subtitulo={<Objetivo usuario={usuario} />}
      enviando={enviando}
      textoConfirmar="Restablecer"
      colorConfirmar="warning"
      tamano="md"
      alConfirmar={() => void confirmar()}
    >
      <AvisoDecision decision={decision} />
      <CampoContrasena
        name="nueva_contrasena"
        etiqueta="Nueva contraseña"
        valor={nueva}
        alCambiar={(valor) => {
          setNueva(valor);
          setErrores((previos) => ({ ...previos, nueva_contrasena: undefined }));
        }}
        error={errores.nueva_contrasena}
        autoFocus
      />
      <ReglasContrasena contrasena={nueva} correo={usuario.correo} />
      <CampoContrasena
        name="confirmacion"
        etiqueta="Confirmar contraseña"
        valor={confirmacion}
        alCambiar={(valor) => {
          setConfirmacion(valor);
          setErrores((previos) => ({ ...previos, confirmacion: undefined }));
        }}
        error={errores.confirmacion}
      />
      <Switch isSelected={obligatorio} onValueChange={setObligatorio} size="sm">
        <span className="text-sm">Pedir cambio de contraseña en el próximo acceso</span>
      </Switch>
      <Alert
        color="warning"
        variant="flat"
        title="Se cerrará su sesión"
        description="No se envía ningún correo: comparte la contraseña por un canal seguro. Si la cuenta estaba bloqueada por intentos fallidos, este cambio no la desbloquea."
      />
    </ModalFormulario>
  );
}

// ── Activar, desactivar, revocar ────────────────────────────────────────────

export type AccionConfirmable = "desactivar" | "activar" | "revocar";

const TEXTOS_CONFIRMACION: Record<
  AccionConfirmable,
  { titulo: string; boton: string; color: "danger" | "primary" | "warning"; efecto: string; exito: string }
> = {
  desactivar: {
    titulo: "Desactivar usuario",
    boton: "Desactivar",
    color: "danger",
    efecto: "No podrá iniciar sesión y se cerrará su sesión activa. Podrás activarlo de nuevo cuando quieras; la cuenta no se elimina.",
    exito: "Usuario desactivado",
  },
  activar: {
    titulo: "Activar usuario",
    boton: "Activar",
    color: "primary",
    efecto: "Podrá volver a iniciar sesión. Si tenía una sesión abierta, se cerrará.",
    exito: "Usuario activado",
  },
  revocar: {
    titulo: "Revocar sesión",
    boton: "Revocar sesión",
    color: "warning",
    efecto: "Se invalidan sus credenciales de acceso actuales. La cuenta sigue activa y podrá volver a iniciar sesión.",
    exito: "Sesión revocada",
  },
};

export function ModalConfirmarAccion({
  abierto,
  usuario,
  accion,
  alCerrar,
  alGuardar,
  alRefrescar,
  manejar,
}: PropsComunes & { accion: AccionConfirmable }) {
  const textos = TEXTOS_CONFIRMACION[accion];
  const { enviando, decision, enviar } = useEnvio(
    manejar,
    accion === "revocar" ? "revocar" : "editar",
    alRefrescar,
  );

  const confirmar = async () => {
    if (accion === "revocar") {
      const resultado = await enviar(() => revocarSesionUsuario(usuario.id));
      if (resultado.ok) {
        notificaciones.exito(textos.exito, resultado.valor);
        alGuardar();
      }
      return;
    }
    const resultado = await enviar(() =>
      actualizarUsuario(usuario.id, { activo: accion === "activar" ? 1 : 0 }),
    );
    if (resultado.ok) {
      notificaciones.exito(textos.exito, `${usuario.nombre} · ${usuario.correo}`);
      alGuardar(resultado.valor);
    }
  };

  return (
    <ModalFormulario
      abierto={abierto}
      alCerrar={alCerrar}
      titulo={textos.titulo}
      subtitulo={<Objetivo usuario={usuario} />}
      enviando={enviando}
      textoConfirmar={textos.boton}
      colorConfirmar={textos.color}
      tamano="md"
      alConfirmar={() => void confirmar()}
    >
      <AvisoDecision decision={decision} />
      <p className="text-sm text-default-600">{textos.efecto}</p>
    </ModalFormulario>
  );
}
