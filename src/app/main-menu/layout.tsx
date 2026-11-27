"use client";

import React from "react";
import { ThemeSwitcher } from "../../components/layout/ThemeSwitcher";
import { Header } from "../../components/header/header";
import { Sidenav } from "../../components/sidenav/sidenav";
import { TemaEntidad } from "../../components/tema/tema-entidad";
import { SupervisorSesion } from "../../components/sesion/supervisor-sesion";
import { FondoAplicacion } from "../../components/tema/fondo-aplicacion";
import { useMontadoEnCliente } from "@/src/lib/react/usar-montado-en-cliente";
import { usePathname } from "next/navigation";
import { moduloDeRuta } from "@/src/lib/configuracion/acceso/modulos";
import { useModulosVisibles } from "../../components/layout/use-modulos-visibles";
import { ModuloNoDisponible } from "../../components/layout/modulo-no-disponible";
import { useSincronizarCapacidades } from "../../components/sesion/use-capacidades";
import { AvisoActualizarSesion } from "../../components/sesion/aviso-actualizar-sesion";

// Las páginas del menú se montan sólo en el cliente (ver useMontadoEnCliente):
// todas dependen de la sesión guardada en el navegador, así que el HTML del
// servidor no aportaba datos.
export default function MainMenuLayout({ children }: { children: React.ReactNode }) {
    const montado = useMontadoEnCliente();
    const ruta = usePathname();
    const visibles = useModulosVisibles();
    // Capacidades vigentes desde GET /v1/cuenta/mi-cuenta (al entrar y al volver).
    useSincronizarCapacidades();
    // Un módulo para el que la sesión no tiene capacidad no se monta.
    const modulo = moduloDeRuta(ruta);
    const oculto = modulo !== null && visibles !== null && !visibles.includes(modulo);
    return (
        <div className="relative min-h-screen w-full text-neutral-900 dark:text-neutral-50">
            {/* Pinta la aplicación con los colores de la entidad en uso. */}
            <TemaEntidad />
            {/* Avisos y renovación de la sesión, coordinados entre pestañas. */}
            <SupervisorSesion />

            {/* Fondo: video, tono neutro o el del estilo, según las preferencias. */}
            <FondoAplicacion />

            {/* Contenido que sí hace scroll */}
            <div className="relative z-10">
                <Header />
                <Sidenav />

                <div className="md:hidden">
                    <ThemeSwitcher />
                </div>

                {montado && <AvisoActualizarSesion />}

                <main>
                    {!montado ? null : oculto && modulo ? (
                        <ModuloNoDisponible modulo={modulo} visibles={visibles ?? []} />
                    ) : (
                        children
                    )}
                </main>
            </div>
        </div>
    );
}
