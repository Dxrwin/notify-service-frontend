"use client";

// Alta de usuarios admin o personal (POST /v1/configuracion/usuarios).
import React from "react";
import { Input, Radio, RadioGroup, Switch } from "@heroui/react";
import type { CodigoEntidad } from "@/src/types/autenticacion";
import type {
  EstadoEntidad,
  RolAdministrable,
  RolConfiguracion,
  UsuarioAdministrado,
} from "@/src/types/configuracion";
import { crearUsuario } from "@/src/lib/configuracion/api/api-configuracion";
import {
  cuerpoCreacion,
  validarCreacion,
  type CampoUsuario,
  type ValoresCreacion,
} from "@/src/lib/configuracion/usuarios/formularios-usuario";
import { rolesAsignables } from "@/src/lib/configuracion/acceso/permisos";
import type { ErroresCampo } from "@/src/lib/autenticacion/acceso/validaciones";
import { CampoContrasena, ReglasContrasena, SelectorEntidades } from "./campos-formulario";
import { NotaInformativa } from "./etiquetas-usuario";
import { AvisoDecision, ModalFormulario, useEnvio } from "../compartidos/piezas-modal";
import type { ManejarError } from "../hooks/use-manejo-errores";

export const DESCRIPCION_ROL: Record<RolAdministrable, string> = {
  admin: "Opera en sus entidades: consulta, notifica y actualiza. No administra usuarios.",
  personal: "Sólo consulta, según los permisos del rol Personal.",
};

const VALORES_INICIALES: ValoresCreacion = {
  nombre: "",
  correo: "",
  contrasena: "",
  codigoRol: "",
  entidades: [],
  activo: true,
};

interface Props {
  abierto: boolean;
  alCerrar: () => void;
  alCrear: (usuario: UsuarioAdministrado) => void;
  alRefrescar: () => void;
  manejar: ManejarError;
  roles: readonly RolConfiguracion[] | null;
  catalogo: readonly EstadoEntidad[] | null;
}

export function ModalCrearUsuario({
  abierto,
  alCerrar,
  alCrear,
  alRefrescar,
  manejar,
  roles,
  catalogo,
}: Props) {
  const [valores, setValores] = React.useState<ValoresCreacion>(VALORES_INICIALES);
  const [errores, setErrores] = React.useState<ErroresCampo<CampoUsuario>>({});
  const { enviando, decision, enviar } = useEnvio(manejar, "crear", alRefrescar);

  const asignables = roles ? rolesAsignables(roles) : null;
  const erroresVisibles: Record<string, string | undefined> = errores;

  const cambiar = <K extends keyof ValoresCreacion>(campo: K, valor: ValoresCreacion[K]) => {
    setValores((previos) => ({ ...previos, [campo]: valor }));
    const clave = (campo === "codigoRol" ? "codigo_rol" : campo === "entidades" ? "codigos_entidad" : campo) as CampoUsuario;
    setErrores((previos) => ({ ...previos, [clave]: undefined }));
  };

  const cerrar = () => {
    // La contraseña no se queda en memoria al cerrar.
    setValores((previos) => ({ ...previos, contrasena: "" }));
    alCerrar();
  };

  const confirmar = async () => {
    const encontrados = validarCreacion(valores, catalogo ?? []);
    setErrores(encontrados);
    if (Object.values(encontrados).some(Boolean)) return;
    // Errores del servidor por campo: se borran al corregir ese campo.
    const resultado = await enviar(
      () => crearUsuario(cuerpoCreacion(valores)),
      (campos) => setErrores((previos) => ({ ...previos, ...campos })),
    );
    if (resultado.ok) {
      setValores(VALORES_INICIALES);
      alCrear(resultado.valor);
    }
  };

  const bloqueado = !asignables || !catalogo;

  return (
    <ModalFormulario
      abierto={abierto}
      alCerrar={cerrar}
      titulo="Agregar usuario"
      subtitulo="Crea una cuenta de administrador o de personal."
      enviando={enviando}
      textoConfirmar="Crear usuario"
      confirmarDeshabilitado={bloqueado}
      alConfirmar={() => void confirmar()}
    >
      <AvisoDecision decision={decision} />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Input
          name="nombre"
          label="Nombre"
          labelPlacement="outside"
          placeholder="Nombre y apellido"
          variant="bordered"
          autoFocus
          maxLength={255}
          value={valores.nombre}
          onValueChange={(valor) => cambiar("nombre", valor)}
          isInvalid={Boolean(erroresVisibles.nombre)}
          errorMessage={erroresVisibles.nombre}
        />
        <Input
          name="correo"
          type="email"
          label="Correo"
          labelPlacement="outside"
          placeholder="persona@entidad.com"
          variant="bordered"
          autoComplete="off"
          value={valores.correo}
          onValueChange={(valor) => cambiar("correo", valor)}
          isInvalid={Boolean(erroresVisibles.correo)}
          errorMessage={erroresVisibles.correo}
        />
      </div>

      <div className="flex flex-col gap-2">
        <CampoContrasena
          name="contrasena"
          etiqueta="Contraseña inicial"
          valor={valores.contrasena}
          alCambiar={(valor) => cambiar("contrasena", valor)}
          error={erroresVisibles.contrasena}
        />
        <ReglasContrasena contrasena={valores.contrasena} correo={valores.correo} />
      </div>

      {asignables ? (
        <RadioGroup
          label="Rol"
          orientation="horizontal"
          value={valores.codigoRol}
          onValueChange={(valor) => cambiar("codigoRol", valor as RolAdministrable)}
          isInvalid={Boolean(erroresVisibles.codigo_rol)}
          errorMessage={erroresVisibles.codigo_rol}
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
          No fue posible cargar los roles. Recárgalos desde la pestaña «Roles y permisos» para poder crear usuarios.
        </p>
      )}

      <SelectorEntidades
        catalogo={catalogo}
        seleccion={valores.entidades}
        alCambiar={(seleccion: CodigoEntidad[]) => cambiar("entidades", seleccion)}
        error={erroresVisibles.codigos_entidad}
      />

      <Switch
        isSelected={valores.activo}
        onValueChange={(valor) => cambiar("activo", valor)}
        size="sm"
      >
        <span className="text-sm">Cuenta activa</span>
      </Switch>

      <NotaInformativa titulo="Antes de crear">
        El usuario deberá cambiar la contraseña en su primer acceso. No se envía ningún correo:
        comparte la contraseña inicial por un canal seguro.
      </NotaInformativa>
    </ModalFormulario>
  );
}
