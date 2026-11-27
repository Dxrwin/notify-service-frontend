"use client";

// Pinta la aplicación con los colores de la entidad en uso.
//
// No renderiza nada: sólo mantiene `data-entidad` en <html>, del que cuelgan
// las variables de HeroUI redefinidas en `globals.css`. Se monta una vez, en
// el layout del menú principal, para que valga en todas sus páginas.
//
// Con un estilo visual aplicado (preferencias) el color por entidad queda
// bloqueado: se fija la paleta por defecto y manda el estilo. El título
// («Dashboard Horizonte») sigue cambiando: eso no es color.
import { useEffect } from "react";
import { aplicarTemaEntidad } from "@/src/lib/tema/entidad/tema-entidad";
import { useEntidadEnUso } from "@/src/lib/tema/entidad/usar-entidad-en-uso";
import { permisosPreferencias } from "@/src/lib/tema/preferencias/preferencias";
import { usePreferenciasVisuales } from "@/src/lib/tema/preferencias/usar-preferencias";

export function TemaEntidad() {
  const entidad = useEntidadEnUso();
  const { preferencias } = usePreferenciasVisuales();
  const colorPorEntidad = preferencias === null || permisosPreferencias(preferencias).colorPorEntidad;

  useEffect(() => {
    aplicarTemaEntidad(colorPorEntidad ? entidad : null);
  }, [colorPorEntidad, entidad]);

  // Al salir del menú principal (cierre de sesión) vuelve la marca por
  // defecto, para que el login no herede los colores de la entidad anterior.
  useEffect(() => () => aplicarTemaEntidad(null), []);

  return null;
}
