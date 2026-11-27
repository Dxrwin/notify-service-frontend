"use client";

// Navegación principal.
//  - Escritorio: barra fija a la izquierda que se abre (iconos y nombres) y se
//    cierra (sólo iconos). Se recuerda por navegador (ver estado-barra.ts).
//  - Móvil: un botón de menú en la cabecera abre la misma lista en un cajón.
// Los módulos que aparecen dependen del rol y de la entidad en uso
// (lib/configuracion/acceso/modulos.ts); el backend sigue autorizando cada ruta.
import React from "react";
import { Button, Drawer, DrawerBody, DrawerContent, DrawerHeader, Tooltip } from "@heroui/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, PanelLeftClose, PanelLeftOpen, Settings, TrendingUp } from "lucide-react";

import { ThemeSwitcher } from "../../components/layout/ThemeSwitcher";
import { useAccesoPreferencias } from "../configuracion/hooks/use-acceso-configuracion";
import { useModulosVisibles } from "../layout/use-modulos-visibles";
import { MODULOS, type CodigoModulo } from "@/src/lib/configuracion/acceso/modulos";
import {
    aplicarBarraLateral,
    establecerBarraAbierta,
    quitarBarraLateral,
    useBarraAbierta,
} from "./estado-barra";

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

const ICONOS: Record<CodigoModulo, React.ReactNode> = {
    dashboard: <Icon name="dashboard" className="text-2xl" />,
    comercial: <TrendingUp className="h-5 w-5" aria-hidden />,
    notificar: <Icon name="attach_email" className="text-2xl" />,
};

const RUTA_CONFIGURACION = "/main-menu/configuracion";

interface Destino {
    clave: string;
    etiqueta: string;
    ruta: string;
    icono: React.ReactNode;
}

function esActiva(ruta: string | null, destino: string): boolean {
    return ruta === destino || (ruta?.startsWith(`${destino}/`) ?? false);
}

/**
 * Un acceso del menú. Cerrada la barra es un botón de icono con su nombre en
 * un tooltip; abierta muestra el nombre al lado.
 */
function Enlace({
    destino,
    abierta,
    ruta,
    alNavegar,
}: {
    destino: Destino;
    abierta: boolean;
    ruta: string | null;
    alNavegar?: () => void;
}) {
    const activo = esActiva(ruta, destino.ruta);
    const comunes = {
        as: Link,
        href: destino.ruta,
        radius: "lg" as const,
        variant: "solid" as const,
        color: activo ? ("primary" as const) : ("default" as const),
        "aria-current": activo ? ("page" as const) : undefined,
        onPress: alNavegar,
    };
    if (abierta) {
        return (
            <Button
                {...comunes}
                // Objetivo táctil de 44 px; el nombre se recorta si no cabe.
                className="h-11 min-h-11 w-full justify-start gap-3 px-3 transition-colors"
                startContent={<span className="flex w-6 shrink-0 justify-center">{destino.icono}</span>}
            >
                <span className="truncate text-sm font-medium">{destino.etiqueta}</span>
            </Button>
        );
    }
    return (
        <Tooltip content={destino.etiqueta} placement="right">
            <Button {...comunes} isIconOnly aria-label={destino.etiqueta} className="h-11 w-11 min-w-11 transition-colors">
                {destino.icono}
            </Button>
        </Tooltip>
    );
}

/** Módulos visibles para la sesión, en el orden del menú. Vacío mientras hidrata. */
function useDestinos(): Destino[] {
    const visibles = useModulosVisibles();
    return React.useMemo(
        () =>
            MODULOS.filter((modulo) => visibles?.includes(modulo.codigo)).map((modulo) => ({
                clave: modulo.codigo,
                etiqueta: modulo.etiqueta,
                ruta: modulo.ruta,
                icono: ICONOS[modulo.codigo],
            })),
        [visibles],
    );
}

/**
 * Configuración: toda sesión por cuenta (al menos sus preferencias). Qué
 * secciones ve dentro depende del rol. No aparece hasta conocer la sesión.
 */
function useDestinoConfiguracion(): Destino | null {
    const acceso = useAccesoPreferencias();
    if (acceso !== "permitido") return null;
    return {
        clave: "configuracion",
        etiqueta: "Configuración",
        ruta: RUTA_CONFIGURACION,
        icono: <Settings className="h-5 w-5" aria-hidden />,
    };
}

function Logo({ abierta }: { abierta: boolean }) {
    return (
        <div className="flex min-w-0 items-center gap-3">
            <div className="logo-barra flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-white shadow-sm dark:bg-neutral-900">
                <span className="text-lg font-semibold text-[#6D28D9]">O2</span>
            </div>
            {abierta && <span className="truncate text-base font-semibold">One2notify</span>}
        </div>
    );
}

export function Sidenav() {
    const abierta = useBarraAbierta();
    const ruta = usePathname();
    const destinos = useDestinos();
    const configuracion = useDestinoConfiguracion();

    // El ancho lo fija <html> (ver globals.css). Se aplica también al llegar
    // desde el acceso sin recargar, y se quita al salir del menú.
    React.useEffect(() => {
        aplicarBarraLateral(abierta);
    }, [abierta]);
    React.useEffect(() => quitarBarraLateral, []);

    const textoAlternar = abierta ? "Cerrar menú lateral" : "Abrir menú lateral";

    return (
        <aside
            aria-label="Navegación principal"
            className={`barra-lateral fixed left-0 top-0 z-50 hidden h-full w-[var(--ancho-barra)] flex-col gap-4 overflow-hidden bg-white/70 py-4 backdrop-blur-xl transition-[width,background-color] duration-200 ease-out motion-reduce:transition-none dark:bg-neutral-950/60 md:flex ${
                abierta ? "items-stretch px-3" : "items-center"
            }`}
        >
            <div className={`mt-2 flex gap-2 ${abierta ? "items-center justify-between" : "flex-col items-center"}`}>
                <Logo abierta={abierta} />
                <Tooltip content={textoAlternar} placement="right">
                    <Button
                        isIconOnly
                        radius="lg"
                        variant="light"
                        aria-label={textoAlternar}
                        aria-expanded={abierta}
                        onPress={() => establecerBarraAbierta(!abierta)}
                        className="h-9 w-9 min-w-9"
                    >
                        {abierta ? (
                            <PanelLeftClose className="h-5 w-5" aria-hidden />
                        ) : (
                            <PanelLeftOpen className="h-5 w-5" aria-hidden />
                        )}
                    </Button>
                </Tooltip>
            </div>

            <nav className={`mt-6 flex flex-col gap-3 ${abierta ? "" : "items-center"}`} aria-label="Módulos">
                {destinos.map((destino) => (
                    <Enlace key={destino.clave} destino={destino} abierta={abierta} ruta={ruta} />
                ))}
            </nav>

            {/* Pie: Configuración encima del control de tema. */}
            <div className={`mt-auto mb-4 flex flex-col gap-3 ${abierta ? "" : "items-center"}`}>
                {configuracion && <Enlace destino={configuracion} abierta={abierta} ruta={ruta} />}
                <div className={abierta ? "px-1" : ""}>
                    <ThemeSwitcher enLinea />
                </div>
            </div>
        </aside>
    );
}

/** Botón de menú para pantallas angostas, donde la barra lateral no se muestra. */
export function MenuMovil() {
    const [abierto, setAbierto] = React.useState(false);
    const ruta = usePathname();
    const destinos = useDestinos();
    const configuracion = useDestinoConfiguracion();
    const cerrar = () => setAbierto(false);

    return (
        <>
            <Button
                isIconOnly
                radius="full"
                variant="flat"
                aria-label="Abrir menú"
                aria-expanded={abierto}
                onPress={() => setAbierto(true)}
                className="md:hidden"
            >
                <Menu className="h-5 w-5" aria-hidden />
            </Button>
            <Drawer isOpen={abierto} onOpenChange={setAbierto} placement="left" size="xs" backdrop="blur">
                <DrawerContent className="barra-lateral">
                    <DrawerHeader>
                        <Logo abierta />
                    </DrawerHeader>
                    <DrawerBody className="pb-6">
                        <nav className="flex flex-col gap-3" aria-label="Módulos">
                            {destinos.map((destino) => (
                                <Enlace key={destino.clave} destino={destino} abierta ruta={ruta} alNavegar={cerrar} />
                            ))}
                        </nav>
                        {configuracion && (
                            <div className="mt-auto pt-4">
                                <Enlace destino={configuracion} abierta ruta={ruta} alNavegar={cerrar} />
                            </div>
                        )}
                    </DrawerBody>
                </DrawerContent>
            </Drawer>
        </>
    );
}
