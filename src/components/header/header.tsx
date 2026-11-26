"use client";
import { Button } from "@heroui/react";
import { Icon } from "../icon/icon";
import { useRouter } from "next/navigation";
import { SelectorEntidadActiva } from "./selector-entidad-activa";
import { cerrarSesion } from "@/src/lib/api/autenticacion-api";
import { canalNavegador } from "@/src/lib/autenticacion/canal-sesion";
import { cancelarPeticionesEmpresariales } from "@/src/lib/autenticacion/entidad-activa";
import {
  CLAVE_API_KEY,
  leerSesion,
  limpiarSesion,
} from "@/src/lib/autenticacion/almacenamiento-sesion";


export function Header() {
  const router = useRouter();

  const exit = () => {
    // El token se lee antes de limpiar, para poder revocarlo en el servidor.
    const { tokenAcceso } = leerSesion();

    // Borra tokens, usuario, entidad y los datos empresariales consultados.
    // No se espera a /auth: al pulsar Salir no debe quedar nada en el navegador.
    cancelarPeticionesEmpresariales();
    limpiarSesion();
    // Las demás pestañas también cierran (y vacían sus consultas en memoria).
    canalNavegador().publicar({ tipo: "cerrada" });
    try {
      localStorage.removeItem(CLAVE_API_KEY);
    } catch {
      // Sin almacenamiento no queda nada por limpiar.
    }

    // La revocación en servidor es de mejor esfuerzo: el cierre local ya ocurrió.
    if (tokenAcceso) cerrarSesion(tokenAcceso).catch(() => undefined);

    router.push("/auth");
  }

  return (
    <header className="z-40 w-full">
      <div className="mx-auto flex max-w-[1800px] items-center gap-3 px-4 py-4 md:px-4">
        <div className="hidden w-[72px] md:block" />

        <div className="flex flex-1 items-center justify-between gap-3">
          <h1 className="text-xl font-semibold tracking-tight md:text-2xl">
            One2notify
          </h1>
          <div className="flex items-center gap-2">
            {/* Entidad en uso; a la izquierda de Salir. */}
            <SelectorEntidadActiva />

            <Button
              size="sm"
              color="danger"
              radius="full"
              variant="faded"
              onPress={exit}
            >
              Salir
              <Icon name="logout" className="text-xl" />
            </Button>
          </div>
        </div>
      </div>
    </header>
  );
}
