"use client";

// Campos compartidos por los formularios de Configuración.
import React from "react";
import { Checkbox, CheckboxGroup, Input } from "@heroui/react";
import { Check, Circle, Eye, EyeOff } from "lucide-react";
import type { CodigoEntidad } from "@/src/types/autenticacion";
import type { EstadoEntidad } from "@/src/types/configuracion";
import { SIMBOLOS_PERMITIDOS } from "@/src/lib/autenticacion/acceso/validaciones";

interface CampoContrasenaProps {
  etiqueta: string;
  valor: string;
  alCambiar: (valor: string) => void;
  error?: string;
  autoFocus?: boolean;
  name: string;
  descripcion?: React.ReactNode;
}

/** Contraseña con botón para mostrarla. No se recorta ni transforma. */
export function CampoContrasena({
  etiqueta,
  valor,
  alCambiar,
  error,
  autoFocus,
  name,
  descripcion,
}: CampoContrasenaProps) {
  const [visible, setVisible] = React.useState(false);
  return (
    <Input
      name={name}
      label={etiqueta}
      labelPlacement="outside"
      placeholder=" "
      variant="bordered"
      type={visible ? "text" : "password"}
      autoComplete="new-password"
      value={valor}
      onValueChange={alCambiar}
      isInvalid={Boolean(error)}
      errorMessage={error}
      description={descripcion}
      autoFocus={autoFocus}
      maxLength={12}
      endContent={
        <button
          type="button"
          className="rounded-md p-1 text-default-400 outline-none transition-colors hover:text-default-600 focus-visible:ring-2 focus-visible:ring-focus"
          onClick={() => setVisible((actual) => !actual)}
          aria-label={visible ? "Ocultar contraseña" : "Mostrar contraseña"}
          aria-pressed={visible}
        >
          {visible ? <EyeOff className="h-4 w-4" aria-hidden /> : <Eye className="h-4 w-4" aria-hidden />}
        </button>
      }
    />
  );
}

/** Política visible, marcada en vivo. Es la misma que valida el backend. */
export function ReglasContrasena({ contrasena, correo }: { contrasena: string; correo: string }) {
  const reglas = [
    { texto: "Entre 6 y 12 caracteres", cumple: contrasena.length >= 6 && contrasena.length <= 12 },
    { texto: "Una mayúscula (A–Z)", cumple: /[A-Z]/.test(contrasena) },
    {
      texto: `Un símbolo: ${SIMBOLOS_PERMITIDOS}`,
      cumple: [...contrasena].some((caracter) => SIMBOLOS_PERMITIDOS.includes(caracter)),
    },
    { texto: "Sin espacios", cumple: contrasena.length > 0 && !/\s/.test(contrasena) },
    {
      texto: "Distinta del correo",
      cumple: contrasena.length > 0 && contrasena.toLowerCase() !== correo.trim().toLowerCase(),
    },
  ];
  return (
    <ul className="grid grid-cols-1 gap-1 text-xs sm:grid-cols-2" aria-label="Requisitos de la contraseña">
      {reglas.map((regla) => (
        <li
          key={regla.texto}
          className={`flex items-center gap-1.5 transition-colors duration-200 ${
            regla.cumple ? "text-success-600 dark:text-success-500" : "text-default-500"
          }`}
        >
          {regla.cumple ? (
            <Check className="h-3.5 w-3.5 shrink-0" aria-hidden />
          ) : (
            <Circle className="h-3 w-3 shrink-0" aria-hidden />
          )}
          <span>{regla.texto}</span>
          <span className="sr-only">{regla.cumple ? "(cumple)" : "(pendiente)"}</span>
        </li>
      ))}
    </ul>
  );
}

interface SelectorEntidadesProps {
  catalogo: readonly EstadoEntidad[] | null;
  seleccion: CodigoEntidad[];
  alCambiar: (seleccion: CodigoEntidad[]) => void;
  error?: string;
  /** Mensaje si el catálogo no cargó: la selección queda bloqueada. */
  sinCatalogo?: string;
  etiqueta?: string;
}

/**
 * Entidades a asignar, del catálogo administrativo (no del selector global).
 * Las inactivas no se pueden elegir; las activas sin integración sí, pero con
 * aviso, y una asignación existente nunca se quita por ese motivo.
 */
export function SelectorEntidades({
  catalogo,
  seleccion,
  alCambiar,
  error,
  sinCatalogo,
  etiqueta = "Entidades asignadas",
}: SelectorEntidadesProps) {
  if (!catalogo) {
    return (
      <div className="flex flex-col gap-1">
        <span className="text-small text-foreground">{etiqueta}</span>
        <p className="rounded-medium border border-dashed border-default-300 p-3 text-xs text-default-500">
          {sinCatalogo ?? "No fue posible cargar las entidades. Recarga la página para asignarlas."}
        </p>
      </div>
    );
  }
  return (
    <CheckboxGroup
      label={etiqueta}
      value={seleccion}
      onValueChange={(valores) => alCambiar(valores as CodigoEntidad[])}
      isInvalid={Boolean(error)}
      errorMessage={error}
      classNames={{ label: "text-small text-foreground", wrapper: "gap-2" }}
    >
      {catalogo.map((entidad) => {
        const asignada = seleccion.includes(entidad.codigo);
        const inactiva = entidad.activo !== 1;
        return (
          <Checkbox
            key={entidad.codigo}
            value={entidad.codigo}
            // Una inactiva no se puede asignar de nuevo, pero si ya estaba
            // marcada debe poder desmarcarse.
            isDisabled={inactiva && !asignada}
            classNames={{
              base: "m-0 w-full max-w-full rounded-medium border border-default-200 p-2.5 transition-colors hover:bg-default-100 data-[selected=true]:border-primary",
              label: "w-full",
            }}
          >
            <span className="flex flex-col">
              <span className="text-sm">{entidad.nombre}</span>
              {inactiva ? (
                <span className="text-xs text-default-400">Entidad inactiva: no admite asignaciones nuevas</span>
              ) : !entidad.integracion_configurada ? (
                <span className="text-xs text-warning-600 dark:text-warning-500">
                  Integración pendiente; todavía no podrá operar
                </span>
              ) : null}
            </span>
          </Checkbox>
        );
      })}
    </CheckboxGroup>
  );
}
