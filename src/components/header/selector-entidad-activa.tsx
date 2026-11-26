"use client";

// Entidad sobre la que opera la sesión, junto al botón Salir.
// Solo para superAdmin y admin: el rol `personal` siempre tiene una entidad
// concreta y la API Key heredada queda fijada a One2Credit por el backend.
//
// El menú se construye con `usuario.entidades_disponibles`, que es lo que el
// backend autorizó para esta sesión; el catálogo público sólo aporta nombres y
// qué integraciones están configuradas.
//
// Cambiar de entidad NO es una operación local: llama a
// POST /v1/autenticacion/cambiar-entidad, que rota ambos tokens. Mientras dura
// la llamada el control queda bloqueado, y si falla no se toca nada.
//
// No se ofrece «Todas»: el dashboard no sabe leer la respuesta agregada
// (`{modo:"todas", resultados:[…]}`), así que siempre se opera sobre una
// entidad concreta.
import React from "react";
import { Button, Dropdown, DropdownItem, DropdownMenu, DropdownTrigger } from "@heroui/react";
import { useRouter } from "next/navigation";
import { Icon } from "../icon/icon";
import { listarEntidades } from "@/src/lib/api/autenticacion-api";
import { esErrorAcceso } from "@/src/lib/api/normalizar-error";
import { leerApiKey, leerSesion } from "@/src/lib/autenticacion/almacenamiento-sesion";
import { cambiarEntidadDeSesion } from "@/src/lib/autenticacion/cambio-entidad";
import { decidirErrorCambioEntidad } from "@/src/lib/autenticacion/decisiones-error";
import {
  instantaneaDelServidor,
  leerEntidadActiva,
  leerEntidadesDisponibles,
  leerEntidadOperacion,
  obtenerInstantanea,
  suscribir,
} from "@/src/lib/autenticacion/entidad-activa";
import { nombreDeEntidad } from "@/src/components/autenticacion/selector-entidad";
import { AlertService } from "@/src/services/alert.service";
import type { CodigoEntidad, EntidadPublica } from "@/src/types/autenticacion";

const ROLES_CON_SELECTOR = new Set(["superAdmin", "admin"]);

interface OpcionEntidad {
  codigo: CodigoEntidad;
  nombre: string;
  /** El backend tiene configurada la integración de Kuenta para esa entidad. */
  integrada: boolean;
}

function construirOpciones(
  catalogo: readonly EntidadPublica[],
  disponibles: readonly CodigoEntidad[],
  sinIntegracion: ReadonlySet<string>,
): OpcionEntidad[] {
  return disponibles.map((codigo) => ({
    codigo,
    nombre: nombreDeEntidad(catalogo, codigo),
    integrada:
      !sinIntegracion.has(codigo) &&
      catalogo.find((entidad) => entidad.codigo === codigo)?.disponible !== false,
  }));
}

export function SelectorEntidadActiva() {
  const router = useRouter();
  const [montado, setMontado] = React.useState(false);
  const [catalogo, setCatalogo] = React.useState<EntidadPublica[]>([]);
  const [cambiando, setCambiando] = React.useState(false);
  // Entidades que el backend rechazó con 503 durante esta sesión.
  const [sinIntegracion, setSinIntegracion] = React.useState<ReadonlySet<string>>(new Set());

  // El valor vive en sessionStorage: no se puede leer durante el render del
  // servidor, así que el control aparece una vez montado.
  React.useEffect(() => setMontado(true), []);

  React.useEffect(() => {
    const control = new AbortController();
    listarEntidades(control.signal)
      .then(setCatalogo)
      .catch(() => {
        // Sin catálogo se muestra el código de la entidad, que ya es útil.
      });
    return () => control.abort();
  }, []);

  // Se vuelve a leer cuando alguien cambia la entidad desde cualquier página.
  React.useSyncExternalStore(suscribir, obtenerInstantanea, instantaneaDelServidor);

  const elegir = React.useCallback(
    async (codigo: CodigoEntidad) => {
      if (cambiando) return;
      setCambiando(true);
      try {
        await cambiarEntidadDeSesion(codigo);
      } catch (error) {
        if (!esErrorAcceso(error)) {
          AlertService.error(
            "No fue posible cambiar de entidad",
            "Inténtalo de nuevo en unos momentos.",
          );
          return;
        }
        const decision = decidirErrorCambioEntidad(error);
        if (decision.tono === "advertencia") {
          AlertService.warning(decision.titulo, decision.descripcion);
        } else {
          AlertService.error(decision.titulo, decision.descripcion);
        }
        if (decision.deshabilitarEntidad) {
          setSinIntegracion((actuales) => new Set(actuales).add(codigo));
        }
        if (decision.cerrarSesion) router.replace("/auth");
      } finally {
        setCambiando(false);
      }
    },
    [cambiando, router],
  );

  if (!montado) return null;

  const usuario = leerSesion().usuario;
  // Acceso heredado o sesión ausente: no hay entidad que elegir.
  if (!usuario || leerApiKey()) return null;
  if (!ROLES_CON_SELECTOR.has(usuario.rol)) return null;
  if (!leerEntidadActiva()) return null;

  const enOperacion = leerEntidadOperacion();
  const opciones = construirOpciones(catalogo, leerEntidadesDisponibles(), sinIntegracion);
  const etiqueta = enOperacion ? nombreDeEntidad(catalogo, enOperacion) : "Sin entidad";

  return (
    <Dropdown placement="bottom-end">
      <DropdownTrigger>
        <Button
          size="sm"
          radius="full"
          variant="faded"
          isLoading={cambiando}
          isDisabled={cambiando}
          aria-label={`Entidad en uso: ${etiqueta}. Cambiar de entidad`}
          startContent={cambiando ? undefined : <Icon name="apartment" className="text-lg" />}
          endContent={cambiando ? undefined : <Icon name="expand_more" className="text-lg" />}
        >
          <span className="max-w-[9rem] truncate">{etiqueta}</span>
        </Button>
      </DropdownTrigger>

      <DropdownMenu
        aria-label="Entidad sobre la que operar"
        selectionMode="single"
        selectedKeys={enOperacion ? new Set([enOperacion]) : new Set()}
        disabledKeys={opciones.filter((o) => !o.integrada).map((o) => o.codigo)}
        onAction={(clave) => {
          void elegir(String(clave) as CodigoEntidad);
        }}
        items={opciones}
      >
        {(opcion) => (
          <DropdownItem
            key={opcion.codigo}
            description={opcion.integrada ? undefined : "Integración no disponible"}
          >
            {opcion.nombre}
          </DropdownItem>
        )}
      </DropdownMenu>
    </Dropdown>
  );
}
