"use client";
import { Button, Tooltip } from "@heroui/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Settings, TrendingUp } from "lucide-react";

import { ThemeSwitcher } from "../../components/layout/ThemeSwitcher";
import { useAccesoPreferencias } from "../configuracion/use-acceso-configuracion";

function Icon({ name, className }: { name: string; className?: string }) {
    return (
        <span
            className={`material-symbols-rounded select-none leading-none ${className ?? ""}`}
            aria-hidden
        >
            {name}
        </span>
    );
}

const RUTA_CONFIGURACION = "/main-menu/configuracion";

/**
 * Acceso a Configuración: toda sesión por cuenta (sus preferencias visuales);
 * usuarios y roles siguen siendo sólo de superAdmin dentro de la pantalla.
 * No aparece hasta conocer la sesión, para que no parpadee.
 */
function BotonConfiguracion() {
    const acceso = useAccesoPreferencias();
    const ruta = usePathname();
    if (acceso !== "permitido") return null;
    const activo = ruta?.startsWith(RUTA_CONFIGURACION) ?? false;
    return (
        <Tooltip content="Configuración" placement="right">
            <Button
                as={Link}
                href={RUTA_CONFIGURACION}
                isIconOnly
                radius="lg"
                variant="solid"
                color={activo ? "primary" : "default"}
                aria-label="Configuración"
                aria-current={activo ? "page" : undefined}
                // Objetivo táctil de 44 px.
                className="h-11 w-11 min-w-11 transition-colors"
            >
                <Settings className="h-5 w-5" aria-hidden />
            </Button>
        </Tooltip>
    );
}

export function Sidenav() {
    return (
        <aside className="barra-lateral fixed left-0 top-0 z-50 hidden h-full w-[72px] flex-col items-center gap-4 bg-white/70 py-4 backdrop-blur-xl transition-colors duration-300 dark:bg-neutral-950/60 md:flex">
            <div className="logo-barra mt-2 flex h-10 w-10 items-center justify-center rounded-2xl bg-white shadow-sm dark:bg-neutral-900">
                <span className="text-lg font-semibold text-[#6D28D9]">O2</span>
            </div>

            <div className="mt-8 flex flex-col gap-3">

                <Tooltip content="Dashboard" placement="right">
                    <Button as={Link} href="/main-menu/dashboard" isIconOnly radius="lg" variant="solid" className="">
                        <Icon name="dashboard" className="text-2xl" />
                    </Button>
                </Tooltip>
                <Tooltip content="Comercial" placement="right">
                    <Button
                        as={Link}
                        href="/main-menu/comercial"
                        isIconOnly
                        radius="lg"
                        variant="solid"
                        aria-label="Comercial"
                    >
                        <TrendingUp className="h-5 w-5" aria-hidden />
                    </Button>
                </Tooltip>
                <Tooltip content="Notificar Universidades" placement="right">
                    <Button as={Link} href="/main-menu/notificar" isIconOnly radius="lg" variant="solid" className="">
                        <Icon name="attach_email" className="text-2xl" />
                    </Button>
                </Tooltip>
                {/* <Tooltip content="Historial de envios" placement="right">
                    <Button isIconOnly radius="lg" variant="flat">
                        <Icon name="history" className="text-2xl" />
                    </Button>
                </Tooltip>
                <Tooltip content="Parametrización" placement="right">
                    <Button isIconOnly radius="lg" variant="flat">
                        <Icon name="tune" className="text-2xl" />
                    </Button>
                </Tooltip> */}
            </div>

            {/* Pie: Configuración encima del control de tema, en flujo vertical. */}
            <div className="mt-auto mb-4 flex flex-col items-center gap-3">
                <BotonConfiguracion />
                <ThemeSwitcher enLinea />
            </div>
        </aside>
    );
}
