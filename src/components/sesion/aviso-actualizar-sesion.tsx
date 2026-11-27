"use client";

// Una respuesta antigua del backend no trae `permisos_efectivos`: no se
// inventan acciones ni privilegios. Se pide actualizar la sesión (volver a
// entrar), que entrega las capacidades vigentes.
import { Alert, Button } from "@heroui/react";
import { useRouter } from "next/navigation";
import { cerrarSesion } from "@/src/lib/api/autenticacion-api";
import { leerSesion, limpiarSesion } from "@/src/lib/autenticacion/sesion/almacenamiento-sesion";
import { cancelarPeticionesEmpresariales } from "@/src/lib/autenticacion/entidad/entidad-activa";
import { useCapacidades } from "./use-capacidades";

export function AvisoActualizarSesion() {
  const estado = useCapacidades();
  const router = useRouter();
  if (estado?.tipo !== "desconocidas") return null;

  const actualizar = () => {
    const { tokenAcceso } = leerSesion();
    cancelarPeticionesEmpresariales();
    limpiarSesion();
    if (tokenAcceso) cerrarSesion(tokenAcceso).catch(() => undefined);
    router.push("/auth");
  };

  return (
    <div className="mx-auto w-full max-w-[1800px] px-4 pt-2 md:px-6 md:pl-[calc(var(--ancho-barra)+24px)]">
      <Alert
        color="warning"
        variant="flat"
        title="Actualiza tu sesión"
        description="Tu sesión no indica qué acciones tienes disponibles. Vuelve a iniciar sesión para ver tus módulos."
        endContent={
          <Button size="sm" color="warning" variant="flat" onPress={actualizar}>
            Iniciar sesión
          </Button>
        }
      />
    </div>
  );
}
