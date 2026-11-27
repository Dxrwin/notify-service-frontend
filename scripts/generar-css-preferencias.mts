// Genera src/app/preferencias.css desde src/lib/tema/preferencias/preferencias.ts.
// Uso: npm run css:preferencias
//
// Un estilo redefine:
//  - las variables de HeroUI (primario, éxito, aviso, peligro con sus escalas,
//    fondo, texto, superficies, foco), que usan botones, pestañas, chips,
//    selectores, tarjetas, modales y popovers;
//  - las variables de color de Tailwind que usan las superficies escritas a
//    mano (bg-white, border-neutral-200, text-neutral-900 y sus pares oscuros);
//  - el fondo de la página y la barra lateral.
// Un fondo neutro sólo redefine el fondo de la página (y el gris del texto
// secundario cuando el de siempre no llega a 4,5:1 sobre ese tono).
import { writeFileSync } from "node:fs";
import { ESTILOS, TODOS_LOS_TONOS, aHslHeroui, contraste, mezclar } from "../src/lib/tema/preferencias/preferencias";

const DESTINO = new URL("../src/app/preferencias.css", import.meta.url);

/** Escala 50–900 de HeroUI a partir del color base (claro: 50 es el más claro). */
function escala(hex: string, oscuro: boolean): Record<string, string> {
  const pasos: [string, string][] = [
    ["50", mezclar(hex, "#ffffff", 0.9)],
    ["100", mezclar(hex, "#ffffff", 0.8)],
    ["200", mezclar(hex, "#ffffff", 0.6)],
    ["300", mezclar(hex, "#ffffff", 0.4)],
    ["400", mezclar(hex, "#ffffff", 0.2)],
    ["500", hex],
    ["600", mezclar(hex, "#000000", 0.15)],
    ["700", mezclar(hex, "#000000", 0.3)],
    ["800", mezclar(hex, "#000000", 0.45)],
    ["900", mezclar(hex, "#000000", 0.6)],
  ];
  const valores = pasos.map(([, h]) => h);
  if (oscuro) valores.reverse(); // HeroUI invierte la escala en oscuro.
  return Object.fromEntries(pasos.map(([paso], i) => [paso, aHslHeroui(valores[i])]));
}

function textoSobre(hex: string, preferido = "#ffffff"): string {
  return contraste(preferido, hex) >= 4.5 ? preferido : "#111111";
}

function bloqueSemantico(nombre: string, hex: string, texto: string, oscuro: boolean): string[] {
  const lineas = Object.entries(escala(hex, oscuro)).map(([paso, valor]) => `  --heroui-${nombre}-${paso}: ${valor};`);
  lineas.push(`  --heroui-${nombre}: ${aHslHeroui(hex)};`);
  lineas.push(`  --heroui-${nombre}-foreground: ${aHslHeroui(texto)};`);
  return lineas;
}

const salida: string[] = [
  "/* Generado por scripts/generar-css-preferencias.mts desde src/lib/tema/preferencias/preferencias.ts.",
  "   No editar a mano: npm run css:preferencias. */",
  "",
  "/* Fondo de la página: video (sin variable), tono neutro o el de un estilo. */",
  "html[data-fondo], html[data-estilo] { background-color: var(--fondo-pagina); }",
  "html[data-fondo] body, html[data-estilo] body { background-color: var(--fondo-pagina); }",
  "",
];

for (const tono of TODOS_LOS_TONOS) {
  salida.push(`html[data-fondo="${tono.id}"] { --fondo-pagina: ${tono.claro};${
    tono.textoSecundario ? ` --heroui-default-500: ${aHslHeroui(tono.textoSecundario)};` : ""
  } }`);
  salida.push(`html.dark[data-fondo="${tono.id}"] { --fondo-pagina: ${tono.oscuro}; --heroui-default-500: 240 3.83% 46.08%; }`);
}
salida.push("");

for (const estilo of ESTILOS) {
  for (const oscuro of [false, true]) {
    const modo = oscuro ? estilo.oscuro : estilo.claro;
    const selector = oscuro ? `html.dark[data-estilo="${estilo.id}"]` : `html[data-estilo="${estilo.id}"]`;
    salida.push(`/* ${estilo.nombre} · ${oscuro ? "oscuro" : "claro"} */`);
    salida.push(`${selector} {`);
    salida.push(...bloqueSemantico("primary", estilo.primario, estilo.textoPrimario, oscuro));
    salida.push(`  --heroui-focus: ${aHslHeroui(estilo.primario)};`);
    salida.push(...bloqueSemantico("success", estilo.exito, textoSobre(estilo.exito), oscuro));
    salida.push(...bloqueSemantico("warning", estilo.aviso, textoSobre(estilo.aviso, "#111111"), oscuro));
    salida.push(...bloqueSemantico("danger", estilo.peligro, textoSobre(estilo.peligro), oscuro));
    salida.push(`  --heroui-background: ${aHslHeroui(modo.pagina)};`);
    salida.push(`  --heroui-foreground: ${aHslHeroui(modo.texto)};`);
    salida.push(`  --heroui-content1: ${aHslHeroui(modo.superficie)};`);
    salida.push(`  --heroui-content1-foreground: ${aHslHeroui(modo.texto)};`);
    salida.push(`  --heroui-divider: ${aHslHeroui(modo.borde)};`);
    salida.push(`  --fondo-pagina: ${modo.pagina};`);
    salida.push(`  --estilo-barra: ${modo.barraLateral};`);
    salida.push(`  --estilo-borde: ${modo.borde};`);
    if (oscuro) {
      // Superficies, bordes y texto escritos con dark:bg-neutral-9xx, dark:border-neutral-800, dark:text-neutral-50.
      salida.push(`  --color-neutral-950: ${modo.superficie};`);
      salida.push(`  --color-neutral-900: ${modo.superficie};`);
      salida.push(`  --color-neutral-800: ${modo.borde};`);
      salida.push(`  --color-neutral-50: ${modo.texto};`);
    } else {
      // bg-white, border-neutral-200 y text-neutral-900 en claro.
      salida.push(`  --color-white: ${modo.superficie};`);
      salida.push(`  --color-neutral-200: ${modo.borde};`);
      salida.push(`  --color-neutral-900: ${modo.texto};`);
    }
    salida.push("}");
    if (!oscuro && estilo.textoPrimario !== "#ffffff") {
      // Texto escrito a mano en blanco sobre el primario (text-white en bg-primary).
      salida.push(`html[data-estilo="${estilo.id}"] .bg-primary.text-white { color: ${estilo.textoPrimario}; }`);
    }
  }
  salida.push("");
}

salida.push(
  "/* Barra lateral del estilo: bloque oscuro (AdminLTE, Gentelella, Sufee) o",
  "   blanca con una línea fina (Tabler). */",
  "html[data-estilo] .barra-lateral {",
  "  background-color: var(--estilo-barra);",
  "  border-right: 1px solid var(--estilo-borde);",
  "  backdrop-filter: none;",
  "}",
  'html[data-barra="oscura"] .barra-lateral .logo-barra { background-color: rgb(255 255 255 / 0.08); }',
  'html[data-barra="oscura"] .barra-lateral :is(a, button):not(.bg-primary) {',
  "  background-color: rgb(255 255 255 / 0.06);",
  "  color: #c2c7d0;",
  "}",
  'html[data-barra="oscura"] .barra-lateral :is(a, button):not(.bg-primary):hover {',
  "  background-color: rgb(255 255 255 / 0.14);",
  "  color: #ffffff;",
  "}",
  "",
);

writeFileSync(DESTINO, `${salida.join("\n")}`);
console.log(`Escrito ${DESTINO.pathname}`);
