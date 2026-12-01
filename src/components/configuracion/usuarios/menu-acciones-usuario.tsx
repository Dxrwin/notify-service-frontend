"use client";

// Menú de acciones de una fila. Para un superAdmin sólo se ofrece el detalle:
// el backend no permite modificarlo desde aquí y no se simula lo contrario.
import { Button, Dropdown, DropdownItem, DropdownMenu, DropdownSection, DropdownTrigger } from "@heroui/react";
import {
  Building2,
  Eye,
  KeyRound,
  LogOut,
  MoreVertical,
  Pencil,
  Power,
  ShieldCheck,
  Unlock,
} from "lucide-react";
import type { UsuarioAdministrado } from "@/src/types/configuracion";

export type AccionUsuario =
  | "detalle"
  | "editar"
  | "entidades"
  | "activar"
  | "desactivar"
  | "contrasena"
  | "revocar"
  /** Reinicia los intentos de acceso; no cambia la contraseña. */
  | "restablecer-login";

const ICONO = "h-4 w-4 shrink-0";

export function MenuAccionesUsuario({
  usuario,
  alElegir,
  puedeRestablecerLogin = false,
}: {
  usuario: UsuarioAdministrado;
  alElegir: (accion: AccionUsuario) => void;
  /** Sólo con la capacidad `usuarios:restablecer-login` en la sesión. */
  puedeRestablecerLogin?: boolean;
}) {
  const protegido = usuario.codigo_rol === "superAdmin";
  const activo = usuario.activo === 1;

  const disparador = (
    <DropdownTrigger>
      <Button
        isIconOnly
        size="sm"
        variant="light"
        radius="full"
        aria-label={`Acciones para ${usuario.nombre}`}
        className="text-default-500"
      >
        <MoreVertical className="h-4 w-4" aria-hidden />
      </Button>
    </DropdownTrigger>
  );

  if (protegido) {
    return (
      <Dropdown placement="bottom-end">
        {disparador}
        <DropdownMenu aria-label={`Acciones para ${usuario.nombre}`} onAction={(clave) => alElegir(clave as AccionUsuario)}>
          <DropdownItem key="detalle" startContent={<Eye className={ICONO} aria-hidden />}>
            Ver detalle
          </DropdownItem>
          <DropdownItem
            key="protegida"
            isReadOnly
            startContent={<ShieldCheck className={ICONO} aria-hidden />}
            description="Se gestiona desde su propia cuenta"
            className="cursor-default opacity-70"
          >
            Cuenta protegida
          </DropdownItem>
        </DropdownMenu>
      </Dropdown>
    );
  }

  return (
    <Dropdown placement="bottom-end">
      {disparador}
      <DropdownMenu aria-label={`Acciones para ${usuario.nombre}`} onAction={(clave) => alElegir(clave as AccionUsuario)}>
        <DropdownSection showDivider>
          {[
            <DropdownItem key="detalle" startContent={<Eye className={ICONO} aria-hidden />}>
              Ver detalle
            </DropdownItem>,
            <DropdownItem key="editar" startContent={<Pencil className={ICONO} aria-hidden />}>
              Editar usuario
            </DropdownItem>,
            <DropdownItem key="entidades" startContent={<Building2 className={ICONO} aria-hidden />}>
              Modificar entidades
            </DropdownItem>,
            <DropdownItem key="contrasena" startContent={<KeyRound className={ICONO} aria-hidden />}>
              Restablecer contraseña
            </DropdownItem>,
            ...(puedeRestablecerLogin
              ? [
                  <DropdownItem
                    key="restablecer-login"
                    startContent={<Unlock className={ICONO} aria-hidden />}
                    description="Reinicia los intentos; conserva la contraseña"
                  >
                    Restablecer login
                  </DropdownItem>,
                ]
              : []),
          ]}
        </DropdownSection>
        <DropdownSection>
          <DropdownItem
            key="revocar"
            startContent={<LogOut className={ICONO} aria-hidden />}
            className="text-warning-600"
          >
            Revocar sesión
          </DropdownItem>
          <DropdownItem
            key={activo ? "desactivar" : "activar"}
            startContent={<Power className={ICONO} aria-hidden />}
            color={activo ? "danger" : "success"}
            className={activo ? "text-danger" : "text-success-600"}
          >
            {activo ? "Desactivar" : "Activar"}
          </DropdownItem>
        </DropdownSection>
      </DropdownMenu>
    </Dropdown>
  );
}
