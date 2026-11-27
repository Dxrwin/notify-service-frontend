"use client";

// Supervisa la sesión por cuenta mientras se usa la aplicación:
//  - avisa 5 min antes de que venza el acceso y lo renueva a falta de 60 s;
//  - al volver a la pestaña (visibilitychange, pageshow) o recuperar la
//    conexión, recalcula con el tiempo transcurrido; si quedan menos de 60 s
//    renueva una vez, mientras la sesión absoluta siga vigente;
//  - en los últimos 5 min de la sesión absoluta muestra un aviso persistente
//    con la cuenta atrás; renovar el acceso no lo oculta ni lo extiende;
//  - al vencer, o si otra pestaña cierra o la renovación se rechaza: cancela
//    las consultas, limpia la sesión y vuelve al acceso;
//  - si otra pestaña renovó, adopta su token sin renovar.
// Limpia todos sus temporizadores y oyentes al desmontar.
import React from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Clock3 } from "lucide-react";
import {
  CLAVES_SESION,
  adoptarRenovacion,
  leerSesion,
  limpiarSesion,
  marcarSesionVencida,
} from "@/src/lib/autenticacion/sesion/almacenamiento-sesion";
import { canalNavegador } from "@/src/lib/autenticacion/sesion/canal-sesion";
import { cancelarPeticionesEmpresariales } from "@/src/lib/autenticacion/entidad/entidad-activa";
import {
  ESPERAS_REINTENTO_MS,
  formatearCuentaAtras,
  planificarSesion,
} from "@/src/lib/autenticacion/sesion/plan-sesion";
import { renovarAnticipadamente } from "@/src/lib/autenticacion/sesion/renovador-sesion";
import { avisarCambioCapacidades } from "@/src/lib/autenticacion/capacidades/capacidades";
import { notificaciones } from "@/src/lib/notificaciones/servicio-notificaciones";

/** Los temporizadores del navegador no admiten más de ~24,8 días. */
const ESPERA_MAXIMA_MS = 2 ** 31 - 1;

function AvisoSesionAbsoluta({ restanteMs }: { restanteMs: number }) {
  const reducir = useReducedMotion();
  const minutos = Math.max(1, Math.ceil(restanteMs / 60_000));
  return (
    <motion.div
      initial={reducir ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={reducir ? undefined : { opacity: 0, y: 12 }}
      transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
      className="fixed inset-x-0 bottom-4 z-[60] flex justify-center px-4"
    >
      <div className="flex max-w-xl items-center gap-3 rounded-full border border-warning-300 bg-warning-50/95 px-4 py-2.5 text-sm text-warning-800 shadow-lg backdrop-blur dark:border-warning-500/40 dark:bg-warning-500/15 dark:text-warning-400">
        <Clock3 className="h-4 w-4 shrink-0" aria-hidden />
        {/* La cuenta atrás visible no se anuncia cada segundo; el lector oye los minutos. */}
        <p aria-hidden>
          Tu sesión terminará en <span className="font-semibold tabular-nums">{formatearCuentaAtras(restanteMs)}</span>;
          guarda tu trabajo.
        </p>
        <p className="sr-only" role="status" aria-live="polite">
          Tu sesión terminará en {minutos} {minutos === 1 ? "minuto" : "minutos"}; guarda tu trabajo.
        </p>
      </div>
    </motion.div>
  );
}

export function SupervisorSesion() {
  const router = useRouter();
  const [restanteAbsoluto, setRestanteAbsoluto] = React.useState<number | null>(null);

  React.useEffect(() => {
    const canal = canalNavegador();
    let temporizador: ReturnType<typeof setTimeout> | null = null;
    let cuentaAtras: ReturnType<typeof setInterval> | null = null;
    let renovando = false;
    let reintentos = 0;
    let terminado = false;
    let avisadoPara: number | null = null;

    const programar = (ms: number | null) => {
      if (temporizador) clearTimeout(temporizador);
      temporizador = ms === null ? null : setTimeout(revisar, Math.min(Math.max(ms, 0), ESPERA_MAXIMA_MS));
    };

    const detenerCuentaAtras = () => {
      if (cuentaAtras) clearInterval(cuentaAtras);
      cuentaAtras = null;
      setRestanteAbsoluto(null);
    };

    const salir = (titulo: string, mensaje: string) => {
      if (terminado) return;
      terminado = true;
      programar(null);
      detenerCuentaAtras();
      cancelarPeticionesEmpresariales();
      limpiarSesion();
      marcarSesionVencida();
      notificaciones.advertencia(titulo, mensaje);
      router.replace("/auth");
    };

    function revisar() {
      if (terminado) return;
      const sesion = leerSesion();
      const plan = planificarSesion(sesion, Date.now());
      if (!plan.hayCuenta) {
        programar(null);
        detenerCuentaAtras();
        return;
      }
      if (plan.vencida) {
        canal.publicar({ tipo: "cerrada" });
        return salir("Tu sesión terminó", "Inicia sesión nuevamente para continuar.");
      }

      if (plan.avisoAbsoluto && plan.absolutoRestanteMs !== null) {
        const fin = Date.now() + plan.absolutoRestanteMs;
        setRestanteAbsoluto(plan.absolutoRestanteMs);
        if (!cuentaAtras) cuentaAtras = setInterval(() => setRestanteAbsoluto(Math.max(0, fin - Date.now())), 1000);
      } else {
        detenerCuentaAtras();
      }

      if (plan.avisoAcceso && avisadoPara !== sesion.expiraAccesoEn) {
        avisadoPara = sesion.expiraAccesoEn;
        notificaciones.informacion("Tu acceso vence en 5 minutos", "Se renovará automáticamente.");
      }

      if (plan.renovar) {
        if (renovando) return;
        renovando = true;
        void renovarAnticipadamente().then((resultado) => {
          renovando = false;
          if (terminado) return;
          if (resultado === "cerrada") {
            // El renovador ya limpió y avisó a las demás pestañas.
            return salir("Tu sesión terminó", "No se pudo renovar el acceso. Inicia sesión nuevamente.");
          }
          if (resultado === "transitorio") {
            // Reintento acotado mientras la sesión siga vigente; después, sólo al volver la conexión.
            const espera = ESPERAS_REINTENTO_MS[reintentos];
            reintentos += 1;
            // Agotados los reintentos, se vuelve a mirar al vencer la sesión.
            return programar(espera ?? plan.absolutoRestanteMs);
          }
          reintentos = 0;
          revisar();
        });
        return;
      }
      programar(plan.proximaRevisionMs);
    }

    const alVolver = () => {
      if (document.visibilityState === "visible") revisar();
    };
    const alRecuperarConexion = () => {
      reintentos = 0;
      revisar();
    };
    const alCambiarAlmacen = (evento: StorageEvent) => {
      // Sin BroadcastChannel: otra pestaña cerró si desaparece el token de renovación.
      if (evento.key === CLAVES_SESION.tokenRenovacion && evento.newValue === null) {
        salir("Sesión cerrada", "Se cerró la sesión en otra pestaña.");
      }
    };
    const soltarCanal = canal.escuchar((mensaje) => {
      if (mensaje.tipo === "cerrada") return salir("Sesión cerrada", "Se cerró la sesión en otra pestaña.");
      // Otra pestaña renovó: la respuesta trae también las capacidades vigentes.
      if (adoptarRenovacion(mensaje)) avisarCambioCapacidades();
      revisar();
    });

    document.addEventListener("visibilitychange", alVolver);
    window.addEventListener("pageshow", revisar);
    window.addEventListener("online", alRecuperarConexion);
    window.addEventListener("storage", alCambiarAlmacen);
    revisar();

    return () => {
      terminado = true;
      if (temporizador) clearTimeout(temporizador);
      if (cuentaAtras) clearInterval(cuentaAtras);
      soltarCanal();
      document.removeEventListener("visibilitychange", alVolver);
      window.removeEventListener("pageshow", revisar);
      window.removeEventListener("online", alRecuperarConexion);
      window.removeEventListener("storage", alCambiarAlmacen);
    };
  }, [router]);

  return (
    <AnimatePresence>
      {restanteAbsoluto !== null && <AvisoSesionAbsoluta key="aviso-sesion" restanteMs={restanteAbsoluto} />}
    </AnimatePresence>
  );
}
