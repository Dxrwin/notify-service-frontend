"use client";

// Configuración de usuarios, roles y permisos (sólo superAdmin).
// La protección de acceso directo vive en la propia pantalla: decide tras
// hidratar, con la sesión del navegador, y el backend lo vuelve a exigir.
import { PantallaConfiguracion } from "@/src/components/configuracion/pantalla-configuracion";

export default function ConfiguracionPage() {
  return <PantallaConfiguracion />;
}
