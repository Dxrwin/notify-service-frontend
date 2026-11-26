"use client";

import React from "react";
import { Button, Select, SelectItem } from "@heroui/react";
import { Building2, CircleAlert, RefreshCw } from "lucide-react";
import { ENTIDAD_TODAS, type EntidadPublica, type SeleccionEntidad } from "@/src/types/autenticacion";
import { CLASES_ICONO_CAMPO, EtiquetaCampo, MensajeError } from "./elementos-campo";

export type EstadoCatalogo = "cargando" | "listo" | "error";

interface OpcionEntidad {
  codigo: SeleccionEntidad;
  nombre: string;
  descripcion: string | null;
  /** Texto que se muestra en el control una vez seleccionada. */
  textoSeleccion: string;
  disponible: boolean;
}

const ETIQUETA_TODAS = "Todas las entidades";

/** Nombre visible de una selección, tomado del catálogo del backend. */
export function nombreDeEntidad(
  entidades: readonly EntidadPublica[],
  codigo: SeleccionEntidad,
): string {
  if (codigo === ENTIDAD_TODAS) return ETIQUETA_TODAS;
  return entidades.find((entidad) => entidad.codigo === codigo)?.nombre ?? codigo;
}

function construirOpciones(
  entidades: readonly EntidadPublica[],
  noDisponibles: ReadonlySet<string>,
): OpcionEntidad[] {
  const opciones: OpcionEntidad[] = entidades.map((entidad) => {
    const disponible = entidad.disponible && !noDisponibles.has(entidad.codigo);
    return {
      codigo: entidad.codigo,
      nombre: entidad.nombre,
      descripcion: disponible ? null : "Integración no disponible",
      textoSeleccion: entidad.nombre,
      disponible,
    };
  });
  // Opción local: el backend decide si el rol puede usarla (403 si no).
  opciones.push({
    codigo: ENTIDAD_TODAS,
    nombre: ETIQUETA_TODAS,
    descripcion: "Solo administradores",
    textoSeleccion: `${ETIQUETA_TODAS} — Solo administradores`,
    disponible: true,
  });
  return opciones;
}

interface PropsSelectorEntidad {
  id: string;
  entidades: readonly EntidadPublica[];
  noDisponibles: ReadonlySet<string>;
  catalogo: EstadoCatalogo;
  mensajeCatalogo: string | null;
  valor: SeleccionEntidad | "";
  onValorChange: (valor: SeleccionEntidad | "") => void;
  error?: string;
  deshabilitado: boolean;
  onReintentar: () => void;
}

/**
 * Selector de entidad alimentado por GET /v1/autenticacion/entidades.
 * Las entidades sin integración se muestran deshabilitadas; no se infieren
 * asignaciones del usuario a partir del catálogo.
 */
export function SelectorEntidad({
  id,
  entidades,
  noDisponibles,
  catalogo,
  mensajeCatalogo,
  valor,
  onValorChange,
  error,
  deshabilitado,
  onReintentar,
}: PropsSelectorEntidad) {
  const idEtiqueta = `${id}-etiqueta`;
  const idErrorCatalogo = `${id}-error-catalogo`;
  const opciones = React.useMemo(
    () => (catalogo === "listo" ? construirOpciones(entidades, noDisponibles) : []),
    [catalogo, entidades, noDisponibles],
  );
  const clavesDeshabilitadas = opciones
    .filter((opcion) => !opcion.disponible)
    .map((opcion) => opcion.codigo);

  const marcador =
    catalogo === "cargando"
      ? "Cargando entidades…"
      : catalogo === "error"
        ? "Entidades no disponibles"
        : "Selecciona una entidad";

  return (
    <div data-campo="codigo_entidad">
      <EtiquetaCampo id={idEtiqueta} requerido>
        Entidad organizacional
      </EtiquetaCampo>
      <Select
        id={id}
        name="codigo_entidad"
        aria-labelledby={idEtiqueta}
        aria-describedby={catalogo === "error" ? idErrorCatalogo : undefined}
        placeholder={marcador}
        items={opciones}
        selectedKeys={valor ? [valor] : []}
        disabledKeys={clavesDeshabilitadas}
        onSelectionChange={(claves) => {
          const [primera] = claves === "all" ? [] : Array.from(claves);
          onValorChange(primera === undefined ? "" : (String(primera) as SeleccionEntidad));
        }}
        disallowEmptySelection
        isRequired
        isDisabled={deshabilitado || catalogo !== "listo"}
        isLoading={catalogo === "cargando"}
        validationBehavior="aria"
        isInvalid={Boolean(error)}
        errorMessage={error ? <MensajeError>{error}</MensajeError> : undefined}
        variant="flat"
        startContent={<Building2 aria-hidden="true" className={CLASES_ICONO_CAMPO} />}
        classNames={{
          base: "w-full",
          trigger: [
            "h-12 min-h-12 rounded-full border border-transparent px-4 shadow-none",
            "transition-colors motion-reduce:transition-none",
            "data-[open=true]:border-[color:var(--login-focus)]",
            "data-[focus=true]:border-[color:var(--login-focus)]",
            "group-data-[invalid=true]:border-[color:var(--login-danger)]",
          ].join(" "),
          value:
            "text-[15px] text-[var(--login-muted)] group-data-[has-value=true]:text-[var(--login-text)]",
          selectorIcon: "text-[var(--login-muted)]",
          helperWrapper: "px-1 pb-0 pt-1.5",
          errorMessage: "text-xs leading-4",
        }}
        listboxProps={{
          itemClasses: { title: "text-sm font-medium", description: "text-xs" },
        }}
      >
        {(opcion) => (
          <SelectItem key={opcion.codigo} textValue={opcion.textoSeleccion} description={opcion.descripcion}>
            {opcion.nombre}
          </SelectItem>
        )}
      </Select>

      {catalogo === "error" ? (
        <div
          id={idErrorCatalogo}
          role="alert"
          className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-2xl border border-[color:var(--login-warning-border)] bg-[var(--login-warning-soft)] px-4 py-2.5 text-[13px] leading-5 text-[var(--login-warning)]"
        >
          <span className="flex min-w-0 flex-1 items-start gap-2">
            <CircleAlert aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{mensajeCatalogo ?? "No fue posible cargar las entidades."}</span>
          </span>
          <Button
            type="button"
            size="sm"
            radius="full"
            variant="flat"
            className="h-9 bg-[var(--login-surface)] px-3 text-[13px] font-semibold text-[var(--login-text)]"
            startContent={<RefreshCw aria-hidden="true" className="h-3.5 w-3.5" />}
            onPress={onReintentar}
          >
            Reintentar
          </Button>
        </div>
      ) : null}
    </div>
  );
}
