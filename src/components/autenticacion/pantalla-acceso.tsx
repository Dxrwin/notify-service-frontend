"use client";

import React from "react";
import { Spinner, Tab, Tabs } from "@heroui/react";
import { AnimatePresence, motion } from "framer-motion";
import { CheckCircle2, KeyRound, LockKeyhole, Mail, ShieldCheck } from "lucide-react";
import { ThemeSwitcher } from "@/src/components/layout/ThemeSwitcher";
import { esEtapaOtp, type VistaAcceso } from "@/src/lib/autenticacion/acceso/estado-login";
import estilos from "./acceso.module.css";
import { FondoAcceso } from "./fondo-acceso";
import { FormularioApiKey } from "./formularios/formulario-api-key";
import { FormularioCambioContrasena } from "./formularios/formulario-cambio-contrasena";
import { FormularioCuenta } from "./formularios/formulario-cuenta";
import { FormularioOtp } from "./formularios/formulario-otp";
import { nombreDeEntidad } from "./campos/selector-entidad";
import { useFlujoAcceso, type Pestana } from "./hooks/use-flujo-acceso";
import { useMontadoEnCliente } from "@/src/lib/react/usar-montado-en-cliente";

const ENCABEZADOS: Record<VistaAcceso, { etapa: string; titulo: string; pasoAdicional: boolean }> = {
  credenciales: { etapa: "Acceso seguro · Credenciales", titulo: "One2notify", pasoAdicional: false },
  otp: {
    etapa: "Paso adicional · Verificación OTP",
    titulo: "Código de seguridad OTP",
    pasoAdicional: true,
  },
  cambio_contrasena: {
    etapa: "Paso adicional · Nueva contraseña",
    titulo: "Actualiza tu contraseña",
    pasoAdicional: true,
  },
  autenticado: { etapa: "Acceso verificado", titulo: "One2notify", pasoAdicional: true },
};

const SUBTITULOS: Record<Pestana, string> = {
  cuenta: "Ingresa tus credenciales institucionales para continuar",
  "api-key": "Ingresa tu API Key para continuar",
};

function TituloPestana({
  icono,
  corto,
  largo,
}: {
  icono: React.ReactNode;
  corto: string;
  largo: string;
}) {
  return (
    <span className="flex items-center gap-2">
      <span className="hidden min-[400px]:block">{icono}</span>
      <span className="min-[400px]:hidden">{corto}</span>
      <span className="hidden min-[400px]:inline">{largo}</span>
    </span>
  );
}

const CONSULTA_MOVIMIENTO_REDUCIDO = "(prefers-reduced-motion: reduce)";

function suscribirMovimientoReducido(notificar: () => void) {
  const consulta = window.matchMedia(CONSULTA_MOVIMIENTO_REDUCIDO);
  consulta.addEventListener("change", notificar);
  return () => consulta.removeEventListener("change", notificar);
}

/**
 * Preferencia de movimiento reducido. En el servidor y durante la hidratación
 * vale false (igual que el HTML generado); después refleja la preferencia real.
 */
function useMovimientoReducido(): boolean {
  return React.useSyncExternalStore(
    suscribirMovimientoReducido,
    () => window.matchMedia(CONSULTA_MOVIMIENTO_REDUCIDO).matches,
    () => false,
  );
}

/** Pantalla de acceso de One2notify: cuenta + entidad, OTP y API Key heredada. */
export function PantallaAcceso() {
  const flujo = useFlujoAcceso();
  const movimientoReducido = useMovimientoReducido();
  const montado = useMontadoEnCliente();
  // Identificador fijo en lugar de React.useId(): la pantalla de acceso es única
  // en la página, así que el atributo no depende de la posición del componente en
  // el árbol y el HTML del servidor coincide siempre con el del cliente.
  const idTitulo = "acceso-titulo";
  const { vista, estado, pestana } = flujo;
  const encabezado = ENCABEZADOS[vista];

  const transicion = movimientoReducido
    ? { initial: false as const, animate: { opacity: 1 }, exit: { opacity: 1 }, transition: { duration: 0 } }
    : {
        initial: { opacity: 0, y: 10 },
        animate: { opacity: 1, y: 0 },
        exit: { opacity: 0, y: -8 },
        transition: { duration: 0.18, ease: "easeOut" as const },
      };

  const subtitulo = vista === "credenciales" ? SUBTITULOS[pestana] : null;

  return (
    <div
      className={`${estilos.raiz} relative isolate grid min-h-svh w-full grid-cols-1 grid-rows-[1fr_auto] overflow-x-clip`}
    >
      <FondoAcceso className={estilos.fondo} />

      <main className="relative z-10 flex w-full items-center justify-center px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
        {/* La tarjeta (pestañas y campos con IDs de react-aria) se monta en el
            cliente; el fondo y el pie sí vienen del servidor. */}
        {montado && (
        <section
          aria-labelledby={idTitulo}
          className={`${estilos.tarjeta} w-full min-w-0 max-w-[32rem] overflow-hidden rounded-3xl sm:rounded-[2rem]`}
        >
          {/* Indicador de etapa */}
          <div className="flex items-center justify-between gap-3 bg-[var(--login-primary-soft)] px-6 py-2.5 sm:px-8 md:px-10">
            <p className="flex min-w-0 items-center gap-2 text-xs font-semibold uppercase tracking-[0.06em] text-[var(--login-primary-text)]">
              <span
                aria-hidden="true"
                className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--login-primary)]"
              />
              <span className="leading-4">{encabezado.etapa}</span>
            </p>
            <span aria-hidden="true" className="flex shrink-0 items-center gap-1">
              <span className="h-1 w-6 rounded-full bg-[var(--login-primary)]" />
              <span
                className={`h-1 w-6 rounded-full ${
                  encabezado.pasoAdicional
                    ? "bg-[var(--login-primary)]"
                    : "bg-[var(--login-border)]"
                }`}
              />
            </span>
          </div>

          <div className="flex flex-col gap-6 p-6 sm:p-8 md:p-10">
            {/* Marca, título y descripción */}
            <header className="flex flex-col items-center gap-3 text-center">
              <span
                aria-hidden="true"
                className={`${estilos.marca} flex h-14 w-14 items-center justify-center rounded-2xl text-white`}
              >
                {vista === "cambio_contrasena" ? (
                  <LockKeyhole className="h-7 w-7" />
                ) : (
                  <ShieldCheck className="h-7 w-7" />
                )}
              </span>
              <div className="flex flex-col items-center gap-1">
                <h1
                  id={idTitulo}
                  className="text-[28px] font-bold leading-9 tracking-[-0.02em] text-[var(--login-text)] sm:text-[30px]"
                >
                  {encabezado.titulo}
                </h1>
                {subtitulo ? (
                  <p className="max-w-[20rem] text-sm leading-6 text-[var(--login-muted)] sm:text-[15px]">
                    {subtitulo}
                  </p>
                ) : null}
              </div>
            </header>

            <AnimatePresence mode="wait" initial={false}>
              <motion.div key={vista} {...transicion}>
                {vista === "credenciales" ? (
                  <Tabs
                    aria-label="Método de acceso"
                    selectedKey={pestana}
                    onSelectionChange={(clave) => flujo.cambiarPestana(String(clave) as Pestana)}
                    fullWidth
                    radius="full"
                    isDisabled={flujo.ocupado}
                    disableAnimation={movimientoReducido}
                    classNames={{
                      base: "w-full",
                      tabList: "w-full gap-1 rounded-full bg-[var(--login-field)] p-1",
                      tab: "h-10 px-2 data-[disabled=true]:opacity-60",
                      cursor:
                        "rounded-full bg-[var(--login-surface)] shadow-sm dark:bg-[var(--login-surface)]",
                      tabContent:
                        "text-[13px] font-semibold text-[var(--login-muted)] group-data-[selected=true]:text-[var(--login-primary-text)]",
                      panel: "px-0 pb-0 pt-6",
                    }}
                  >
                    <Tab
                      key="cuenta"
                      title={
                        <TituloPestana
                          icono={<Mail aria-hidden="true" className="h-4 w-4" />}
                          corto="Cuenta"
                          largo="Cuenta de usuario"
                        />
                      }
                    >
                      <motion.div {...transicion} exit={undefined}>
                        <FormularioCuenta
                          entidades={flujo.catalogo.entidades}
                          noDisponibles={flujo.catalogo.noDisponibles}
                          catalogo={flujo.catalogo.estado}
                          mensajeCatalogo={flujo.catalogo.mensaje}
                          onReintentarCatalogo={flujo.catalogo.reintentar}
                          correo={flujo.cuenta.correo}
                          onCorreoChange={flujo.cuenta.cambiarCorreo}
                          contrasena={flujo.cuenta.contrasena}
                          onContrasenaChange={flujo.cuenta.cambiarContrasena}
                          entidad={flujo.cuenta.entidad}
                          onEntidadChange={flujo.cuenta.cambiarEntidad}
                          errores={flujo.cuenta.errores}
                          alerta={flujo.cuenta.alerta}
                          enviando={flujo.cuenta.enviando}
                          bloqueado={flujo.cuenta.bloqueado}
                          foco={flujo.foco}
                          onFocoAtendido={flujo.focoAtendido}
                          onEnviar={flujo.cuenta.enviar}
                        />
                      </motion.div>
                    </Tab>
                    <Tab
                      key="api-key"
                      title={
                        <TituloPestana
                          icono={<KeyRound aria-hidden="true" className="h-4 w-4" />}
                          corto="API Key"
                          largo="API Key"
                        />
                      }
                    >
                      <motion.div {...transicion} exit={undefined}>
                        <FormularioApiKey
                          apiKey={flujo.apiKey.valor}
                          onApiKeyChange={flujo.apiKey.cambiar}
                          error={flujo.apiKey.error}
                          alerta={flujo.apiKey.alerta}
                          enviando={flujo.apiKey.enviando}
                          foco={flujo.foco}
                          onFocoAtendido={flujo.focoAtendido}
                          onEnviar={flujo.apiKey.enviar}
                        />
                      </motion.div>
                    </Tab>
                  </Tabs>
                ) : null}

                {vista === "otp" && esEtapaOtp(estado) ? (
                  <FormularioOtp
                    correo={estado.correo}
                    nombreEntidad={nombreDeEntidad(flujo.catalogo.entidades, estado.entidad)}
                    codigo={flujo.otp.codigo}
                    onCodigoChange={flujo.otp.cambiarCodigo}
                    errorCodigo={flujo.otp.error}
                    alerta={flujo.otp.alerta}
                    verificando={flujo.otp.verificando}
                    reenviando={flujo.otp.reenviando}
                    expirado={flujo.otp.expirado}
                    segundosReenvio={flujo.otp.segundosReenvio}
                    notaReenvio={flujo.otp.notaReenvio}
                    mensajeVivo={flujo.otp.mensajeVivo}
                    foco={flujo.foco}
                    onFocoAtendido={flujo.focoAtendido}
                    onVerificar={flujo.otp.verificar}
                    onReenviar={flujo.otp.reenviar}
                    onVolver={flujo.otp.volver}
                  />
                ) : null}

                {vista === "cambio_contrasena" ? (
                  <FormularioCambioContrasena
                    errores={flujo.cambioContrasena.errores}
                    alerta={flujo.cambioContrasena.alerta}
                    enviando={flujo.cambioContrasena.enviando}
                    foco={flujo.foco}
                    onFocoAtendido={flujo.focoAtendido}
                    onEnviar={flujo.cambioContrasena.enviar}
                    onCancelar={flujo.cambioContrasena.cancelar}
                  />
                ) : null}

                {vista === "autenticado" ? (
                  <div
                    role="status"
                    className="flex flex-col items-center gap-3 py-6 text-center text-sm text-[var(--login-muted)]"
                  >
                    <CheckCircle2
                      aria-hidden="true"
                      className="h-10 w-10 text-[var(--login-success)]"
                    />
                    <p className="text-base font-semibold text-[var(--login-text)]">
                      Acceso verificado
                    </p>
                    <div className="flex items-center gap-2">
                      <Spinner size="sm" color="primary" aria-hidden="true" />
                      <span>Abriendo el panel…</span>
                    </div>
                  </div>
                ) : null}
              </motion.div>
            </AnimatePresence>
          </div>
        </section>
        )}
      </main>

      {/* pr-20 reserva el espacio del conmutador de tema (fijo, abajo a la derecha). */}
      <footer className="relative z-10 flex w-full flex-wrap items-center justify-between gap-x-6 gap-y-2 pb-6 pl-4 pr-20 text-[13px] leading-5 text-[var(--login-muted)] sm:pl-6 lg:pl-8">
        <p className={`${estilos.pie} flex items-center gap-2`}>
          <ShieldCheck
            aria-hidden="true"
            className="h-4 w-4 shrink-0 text-[var(--login-primary-text)]"
          />
          <span>© {new Date().getFullYear()} One2notify</span>
        </p>
      </footer>

      <ThemeSwitcher />
    </div>
  );
}
