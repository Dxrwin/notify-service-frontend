// Resolución de módulos para `npm test` (node --test con TypeScript nativo).
// Node exige extensiones explícitas y no conoce el alias "@/"; el código de la
// aplicación usa las convenciones de Next. Este hook cubre esa diferencia sin
// añadir dependencias ni tocar tsconfig.
import { existsSync, statSync } from "node:fs";
import { registerHooks } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const RAIZ = path.resolve(import.meta.dirname, "..");
const SUFIJOS = ["", ".ts", ".tsx", "/index.ts", "/index.tsx"];

function esArchivo(ruta) {
  return existsSync(ruta) && statSync(ruta).isFile();
}

registerHooks({
  resolve(especificador, contexto, siguiente) {
    let base = null;
    if (especificador.startsWith("@/")) {
      base = path.join(RAIZ, especificador.slice(2));
    } else if (/^\.{1,2}\//.test(especificador) && contexto.parentURL?.startsWith("file:")) {
      base = path.resolve(path.dirname(fileURLToPath(contexto.parentURL)), especificador);
    }
    if (base) {
      for (const sufijo of SUFIJOS) {
        if (esArchivo(base + sufijo)) {
          return siguiente(pathToFileURL(base + sufijo).href, contexto);
        }
      }
    }
    return siguiente(especificador, contexto);
  },
});
