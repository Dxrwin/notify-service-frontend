"use client";

import React from "react";
import { ThemeSwitcher } from "../../components/layout/ThemeSwitcher";
import { Header } from "../../components/header/header";
import { Sidenav } from "../../components/sidenav/sidenav";
import { TemaEntidad } from "../../components/tema/tema-entidad";
import { SupervisorSesion } from "../../components/sesion/supervisor-sesion";
import { FondoAplicacion } from "../../components/tema/fondo-aplicacion";
import { useMontadoEnCliente } from "@/src/lib/react/usar-montado-en-cliente";

// Las páginas del menú se montan sólo en el cliente (ver useMontadoEnCliente):
// todas dependen de la sesión guardada en el navegador, así que el HTML del
// servidor no aportaba datos.
export default function MainMenuLayout({ children }: { children: React.ReactNode }) {
    const montado = useMontadoEnCliente();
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

                <main>
                    {montado ? children : null}
                </main>
            </div>
        </div>
    );
}
