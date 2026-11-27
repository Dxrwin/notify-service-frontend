"use client";

// Preferencias visuales del usuario en sesión: video de fondo, fondo neutro y
// estilo visual. Cada cambio se aplica y se guarda al momento.
//
// Reglas (ver src/lib/tema/preferencias/preferencias.ts):
//  - Con video no se eligen fondo ni estilo.
//  - Sin video y sin estilo: fondo neutro; los colores siguen a la entidad.
//  - Con estilo: colores por entidad, fondo y video quedan bloqueados. Para
//    cambiarlos hay que elegir «Sin estilo».
import React from "react";
import { Button, Card, CardBody, Chip, Switch } from "@heroui/react";
import { Check, Info, Lock, Palette, RotateCcw, Video } from "lucide-react";
import {
  ESTILOS,
  FAMILIAS_FONDO,
  PREFERENCIAS_POR_DEFECTO,
  TONOS_POR_FAMILIA,
  cambiarVideo,
  contraste,
  elegirEstilo,
  elegirFondo,
  estiloPorId,
  permisosPreferencias,
  tonosDe,
  type EstiloVisual,
} from "@/src/lib/tema/preferencias/preferencias";
import { usePreferenciasVisuales } from "@/src/lib/tema/preferencias/usar-preferencias";
import { SUPERFICIE } from "../usuarios/pestana-usuarios";

function Seccion({
  icono,
  titulo,
  descripcion,
  children,
}: {
  icono: React.ReactNode;
  titulo: string;
  descripcion: string;
  children: React.ReactNode;
}) {
  return (
    <Card className={SUPERFICIE} shadow="none">
      <CardBody className="flex flex-col gap-5 p-5 sm:p-6">
        <header className="flex items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">{icono}</span>
          <div className="flex flex-col gap-0.5">
            <h2 className="text-base font-semibold">{titulo}</h2>
            <p className="text-sm text-default-500">{descripcion}</p>
          </div>
        </header>
        {children}
      </CardBody>
    </Card>
  );
}

function Bloqueo({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex items-start gap-2 rounded-xl bg-default-100 px-3 py-2 text-xs text-default-600 dark:bg-default-100/50">
      <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
      <span>{children}</span>
    </p>
  );
}

/** Miniatura del estilo: barra lateral, cabecera, dos indicadores y una gráfica. */
function Miniatura({ estilo }: { estilo: EstiloVisual }) {
  const { claro } = estilo;
  const linea = (ancho: string, color: string) => (
    <span className="block h-1.5 rounded-full" style={{ width: ancho, backgroundColor: color }} />
  );
  const barras: [number, string][] = [
    [45, estilo.primario],
    [70, estilo.primario],
    [35, estilo.exito],
    [85, estilo.primario],
    [50, estilo.peligro],
    [25, "#adb5bd"],
  ];
  const lineaBarra = estilo.barraOscura ? "rgb(255 255 255 / 0.35)" : "#d1d5db";
  return (
    <span className="flex h-36 overflow-hidden rounded-t-[inherit] border-b" style={{ borderColor: claro.borde }} aria-hidden>
      <span
        className="flex w-[34%] flex-col gap-2 p-3"
        style={{ backgroundColor: claro.barraLateral, borderRight: estilo.barraOscura ? undefined : `1px solid ${claro.borde}` }}
      >
        <span className="mb-1 flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-sm" style={{ backgroundColor: estilo.primario }} />
          {linea("55%", lineaBarra)}
        </span>
        <span className="block h-3 rounded-md" style={{ backgroundColor: estilo.barraOscura ? "rgb(255 255 255 / 0.12)" : "#e9ecef" }} />
        {linea("70%", lineaBarra)}
        {linea("80%", lineaBarra)}
        {linea("60%", lineaBarra)}
      </span>
      <span className="flex flex-1 flex-col gap-2 p-2.5" style={{ backgroundColor: claro.pagina }}>
        <span className="flex items-center justify-between">
          {linea("35%", "#ced4da")}
          <span className="h-3 w-7 rounded-md" style={{ backgroundColor: estilo.primario }} />
        </span>
        <span className="grid grid-cols-2 gap-2">
          {[estilo.primario, estilo.exito].map((color, i) => (
            <span key={i} className="flex flex-col gap-1.5 rounded-md p-2" style={{ backgroundColor: claro.superficie, border: `1px solid ${claro.borde}` }}>
              {linea("70%", "#ced4da")}
              <span className="block h-2 w-3/4 rounded-full" style={{ backgroundColor: color }} />
            </span>
          ))}
        </span>
        <span className="flex flex-1 items-end gap-1.5 rounded-md p-2" style={{ backgroundColor: claro.superficie, border: `1px solid ${claro.borde}` }}>
          {barras.map(([alto, color], i) => (
            <span key={i} className="block w-2.5 rounded-sm" style={{ height: `${alto}%`, backgroundColor: color }} />
          ))}
        </span>
      </span>
    </span>
  );
}

function Muestra({ etiqueta, hex, borde }: { etiqueta: string; hex: string; borde?: boolean }) {
  return (
    <span className="flex min-w-0 flex-col gap-1">
      <span className={`block h-9 rounded-lg ${borde ? "border border-default-200" : ""}`} style={{ backgroundColor: hex }} />
      <span className="text-[10px] uppercase tracking-wide text-default-500">{etiqueta}</span>
      <span className="font-mono text-[11px]">{hex}</span>
    </span>
  );
}

function TarjetaEstilo({
  estilo,
  elegido,
  deshabilitado,
  alElegir,
}: {
  estilo: EstiloVisual;
  elegido: boolean;
  deshabilitado: boolean;
  alElegir: () => void;
}) {
  const relacion = contraste(estilo.textoPrimario, estilo.primario);
  const textoBlanco = estilo.textoPrimario.toLowerCase() === "#ffffff";
  const relacionBlanco = contraste("#ffffff", estilo.primario);
  const formato = (n: number) => n.toLocaleString("es-CO", { maximumFractionDigits: 1, minimumFractionDigits: 1 });
  return (
    <button
      type="button"
      role="radio"
      aria-checked={elegido}
      aria-disabled={deshabilitado || undefined}
      disabled={deshabilitado}
      onClick={alElegir}
      className={`group flex flex-col overflow-hidden rounded-2xl border bg-white text-left outline-none transition-all duration-200 focus-visible:ring-2 focus-visible:ring-focus dark:bg-neutral-900/60 ${
        elegido ? "border-primary ring-2 ring-primary" : "border-default-200 hover:-translate-y-0.5 hover:shadow-md"
      } ${deshabilitado ? "cursor-not-allowed opacity-55 hover:translate-y-0 hover:shadow-none" : ""}`}
    >
      <Miniatura estilo={estilo} />
      <span className="flex flex-1 flex-col gap-3 p-4">
        <span className="flex items-start justify-between gap-2">
          <span className="flex flex-col">
            <span className="text-lg font-semibold" style={{ color: estilo.claro.graficas[0] }}>
              {estilo.nombre}
            </span>
            <span className="text-[11px] uppercase tracking-wide text-default-500">{estilo.origen}</span>
          </span>
          {elegido && (
            <Chip size="sm" color="primary" variant="solid" startContent={<Check className="ml-1 h-3 w-3" aria-hidden />}>
              Aplicado
            </Chip>
          )}
        </span>
        <span className="text-sm text-default-600">{estilo.descripcion}</span>
        <span className="grid grid-cols-4 gap-2">
          <Muestra etiqueta="Barra" hex={estilo.claro.barraLateral} borde />
          <Muestra etiqueta="Página" hex={estilo.claro.pagina} borde />
          <Muestra etiqueta="Borde" hex={estilo.claro.borde} borde />
          <Muestra etiqueta="Texto" hex={estilo.claro.texto} />
          <Muestra etiqueta="Primario" hex={estilo.primario} />
          <Muestra etiqueta="Éxito" hex={estilo.exito} />
          <Muestra etiqueta="Aviso" hex={estilo.aviso} />
          <Muestra etiqueta="Peligro" hex={estilo.peligro} />
        </span>
        <span
          className={`self-start rounded-full px-2.5 py-1 text-xs ${
            textoBlanco ? "bg-success-50 text-success-700 dark:bg-success-500/15 dark:text-success-400" : "bg-warning-50 text-warning-700 dark:bg-warning-500/15 dark:text-warning-400"
          }`}
        >
          {textoBlanco
            ? `Texto blanco sobre el primario ${formato(relacion)}:1 — AA`
            : `El blanco sobre el primario da ${formato(relacionBlanco)}:1: lleva texto oscuro (${formato(relacion)}:1 — AA)`}
        </span>
        <span className="text-xs text-default-500">{estilo.notaOscuro}</span>
      </span>
    </button>
  );
}

export function PestanaPreferencias() {
  const { preferencias, actualizar } = usePreferenciasVisuales();
  const [guardado, setGuardado] = React.useState(false);

  React.useEffect(() => {
    if (!guardado) return;
    const temporizador = setTimeout(() => setGuardado(false), 2500);
    return () => clearTimeout(temporizador);
  }, [guardado]);

  if (!preferencias) return null;
  const permisos = permisosPreferencias(preferencias);
  const estiloActivo = estiloPorId(preferencias.estilo);

  const cambiar = (cambio: Parameters<typeof actualizar>[0]) => {
    actualizar(cambio);
    setGuardado(true);
  };

  return (
    <div className="flex flex-col gap-4">
      <div
        className={`flex items-start gap-2 rounded-2xl px-4 py-3 text-sm ${
          estiloActivo ? "bg-warning-50 dark:bg-warning-500/10" : "bg-primary/10"
        }`}
        role="status"
        aria-live="polite"
      >
        <Info className={`mt-0.5 h-4 w-4 shrink-0 ${estiloActivo ? "text-warning" : "text-primary"}`} aria-hidden />
        <span className="flex-1">
          {estiloActivo ? (
            <>
              <span className="font-medium">Estilo {estiloActivo.nombre} aplicado.</span> El color por entidad, el fondo y el
              video quedan bloqueados. Para cambiarlos, elige «Sin estilo».
            </>
          ) : preferencias.video ? (
            <>
              <span className="font-medium">Video de fondo activo.</span> Los colores siguen a la entidad seleccionada.
              Desactiva el video para elegir un fondo neutro o un estilo.
            </>
          ) : (
            <>
              <span className="font-medium">Fondo neutro.</span> Los colores de pestañas y botones siguen a la entidad
              seleccionada. También puedes aplicar un estilo.
            </>
          )}
        </span>
        <span className={`shrink-0 text-xs text-success-600 transition-opacity dark:text-success-400 ${guardado ? "opacity-100" : "opacity-0"}`}>
          Guardado
        </span>
      </div>

      <Seccion
        icono={<Video className="h-5 w-5" aria-hidden />}
        titulo="Fondo"
        descripcion="Se guarda para tu usuario en este navegador y se mantiene al volver a iniciar sesión."
      >
        <Switch
          isSelected={preferencias.video}
          isDisabled={!permisos.video}
          onValueChange={(activo) => cambiar((p) => cambiarVideo(p, activo))}
          classNames={{ base: "max-w-none" }}
        >
          <span className="flex flex-col">
            <span className="text-sm font-medium">Video de fondo</span>
            <span className="text-xs text-default-500">
              Desactivado, la página no vuelve a descargar el video: ahorra datos y batería.
            </span>
          </span>
        </Switch>
        {!permisos.video && <Bloqueo>Con un estilo aplicado el video no se puede activar. Elige «Sin estilo» primero.</Bloqueo>}

        <div className="flex flex-col gap-4" role="radiogroup" aria-label="Fondo neutro" aria-disabled={!permisos.fondo || undefined}>
          <span className="text-sm font-medium">Fondo neutro</span>
          {FAMILIAS_FONDO.map((familia) => (
            <div key={familia.id} className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
              <span className="w-28 shrink-0 text-sm text-default-600">{familia.nombre}</span>
              <div className="flex flex-wrap gap-2">
                {tonosDe(familia.id).map((tono) => {
                  const elegido = preferencias.fondo === tono.id && !preferencias.video && !estiloActivo;
                  return (
                    <button
                      key={tono.id}
                      type="button"
                      role="radio"
                      aria-checked={elegido}
                      disabled={!permisos.fondo}
                      aria-label={`${familia.nombre}, tono ${tono.indice + 1} de ${TONOS_POR_FAMILIA} (${tono.claro})`}
                      title={tono.claro}
                      onClick={() => cambiar((p) => elegirFondo(p, tono.id))}
                      className={`relative flex h-10 w-10 items-center justify-center rounded-xl border border-default-200 outline-none transition-transform duration-150 focus-visible:ring-2 focus-visible:ring-focus ${
                        elegido ? "ring-2 ring-primary ring-offset-2 ring-offset-background" : "hover:scale-105"
                      } ${!permisos.fondo ? "cursor-not-allowed opacity-50 hover:scale-100" : ""}`}
                      style={{ backgroundColor: tono.claro }}
                    >
                      {elegido && <Check className="h-4 w-4 text-neutral-900" aria-hidden />}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
          {preferencias.video && !estiloActivo && <Bloqueo>Desactiva el video de fondo para elegir un fondo neutro.</Bloqueo>}
          {estiloActivo && <Bloqueo>El estilo {estiloActivo.nombre} define su propio fondo. Elige «Sin estilo» para volver al fondo neutro.</Bloqueo>}
        </div>
      </Seccion>

      <Seccion
        icono={<Palette className="h-5 w-5" aria-hidden />}
        titulo="Estilo visual"
        descripcion="Cambia colores, barra lateral, superficies y gráficas de toda la aplicación. Con un estilo, cambiar de entidad ya no cambia los colores."
      >
        {!permisos.estilo && <Bloqueo>Desactiva el video de fondo para aplicar un estilo.</Bloqueo>}
        <div className="flex flex-col gap-4" role="radiogroup" aria-label="Estilo visual">
          <button
            type="button"
            role="radio"
            aria-checked={!estiloActivo}
            onClick={() => cambiar((p) => elegirEstilo(p, null))}
            className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-focus ${
              !estiloActivo ? "border-primary ring-2 ring-primary" : "border-default-200 hover:bg-default-100/60"
            }`}
          >
            <span className="flex flex-col">
              <span className="text-sm font-medium">Sin estilo</span>
              <span className="text-xs text-default-500">Colores de la entidad seleccionada y el fondo que elijas.</span>
            </span>
            {!estiloActivo && <Check className="h-4 w-4 shrink-0 text-primary" aria-hidden />}
          </button>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {ESTILOS.map((estilo) => (
              <TarjetaEstilo
                key={estilo.id}
                estilo={estilo}
                elegido={estiloActivo?.id === estilo.id}
                deshabilitado={!permisos.estilo || (estiloActivo !== null && estiloActivo.id !== estilo.id)}
                alElegir={() => cambiar((p) => elegirEstilo(p, estilo.id))}
              />
            ))}
          </div>
          {estiloActivo && <Bloqueo>Para elegir otro estilo, elige primero «Sin estilo».</Bloqueo>}
        </div>
      </Seccion>

      <div className="flex justify-end">
        <Button
          radius="full"
          variant="flat"
          isDisabled={estiloActivo !== null}
          startContent={<RotateCcw className="h-4 w-4" aria-hidden />}
          onPress={() => cambiar(() => ({ ...PREFERENCIAS_POR_DEFECTO }))}
        >
          Restablecer preferencias
        </Button>
      </div>
    </div>
  );
}
