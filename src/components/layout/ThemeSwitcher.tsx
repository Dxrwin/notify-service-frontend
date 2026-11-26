"use client";

import { Button } from "@heroui/react";
import { useTheme } from "next-themes";
import React from "react";

/**
 * `enLinea`: se coloca en el flujo de su contenedor (la barra lateral), en
 * lugar de flotar fijo en la esquina como en móvil.
 */
export function ThemeSwitcher({ enLinea = false }: { enLinea?: boolean }) {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = React.useState(false);

  React.useEffect(() => setMounted(true), []);
  if (!mounted) return null; // Evita mismatch entre SSR y CSR

  const oscuro = resolvedTheme === "dark";
  const boton = (
    <Button
      isIconOnly
      color="default"
      radius="full"
      variant="flat"
      aria-label={oscuro ? "Cambiar a tema claro" : "Cambiar a tema oscuro"}
      onPress={() => setTheme(oscuro ? "light" : "dark")}
    >
      <span className="material-symbols-rounded" aria-hidden>
        {oscuro ? "light_mode" : "dark_mode"}
      </span>
    </Button>
  );

  if (enLinea) return boton;
  return <div className="fixed bottom-5 right-5 z-50">{boton}</div>;
}
