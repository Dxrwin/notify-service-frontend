import { PantallaAcceso } from "@/src/components/autenticacion/pantalla-acceso";

// Página de acceso. La tarjeta interactiva es un componente cliente:
// el almacenamiento del navegador nunca se lee durante el render del servidor.
export default function LoginPage() {
  return <PantallaAcceso />;
}
