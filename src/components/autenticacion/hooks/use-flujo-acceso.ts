"use client";

// Orquesta el flujo de acceso: catálogo de entidades, credenciales, OTP,
// cambio obligatorio de contraseña, API Key heredada, persistencia y navegación.
// Los formularios son presentacionales; aquí viven las peticiones y decisiones.
import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  cambiarContrasena,
  cerrarSesion,
  esSolicitudAbortada,
  iniciarSesion,
  listarEntidades,
  reenviarOtp,
  verificarApiKey,
  verificarOtp,
} from "@/src/lib/api/autenticacion-api";
import { ErrorAcceso, esErrorAcceso } from "@/src/lib/api/normalizar-error";
import {
  consumirSesionVencida,
  guardarApiKey,
  guardarSesion,
  haySesionGuardada,
  leerSesion,
  limpiarSesion,
} from "@/src/lib/autenticacion/sesion/almacenamiento-sesion";
import {
  ESPERA_REENVIO_SEGUNDOS,
  decidirErrorApiKey,
  decidirErrorCambioContrasena,
  decidirErrorCredenciales,
  decidirErrorReenvioOtp,
  decidirErrorVerificacionOtp,
  type AlertaAcceso,
  type DecisionCredenciales,
  type DecisionOtp,
  type NotificacionError,
} from "@/src/lib/autenticacion/acceso/decisiones-error";
import {
  ESTADO_INICIAL,
  esEtapaOtp,
  estaOcupado,
  reducirEstadoLogin,
  vistaDeEstado,
} from "@/src/lib/autenticacion/acceso/estado-login";
import {
  esCodigoOtpValido,
  normalizarCorreo,
  primerCampoConError,
  validarCambioContrasena,
  validarCredenciales,
  type CampoCambioContrasena,
  type CampoCuenta,
  type ErroresCampo,
} from "@/src/lib/autenticacion/acceso/validaciones";
import { notificaciones } from "@/src/lib/notificaciones/servicio-notificaciones";
import { rutaInicial } from "@/src/lib/configuracion/acceso/modulos";
import { modulosDeLaSesion } from "@/src/components/layout/use-modulos-visibles";
import type {
  EntidadPublica,
  RespuestaToken,
  SeleccionEntidad,
} from "@/src/types/autenticacion";
import type { EstadoCatalogo } from "../campos/selector-entidad";

export type Pestana = "cuenta" | "api-key";
export type CampoFoco = CampoCuenta | CampoCambioContrasena | "codigo_otp" | "api_key";

/** Petición de foco para un control. `marca` distingue peticiones repetidas. */
export interface SolicitudFoco {
  campo: CampoFoco;
  marca: number;
}

/**
 * Tras el acceso se entra directo al primer módulo visible para la sesión
 * (el dashboard, salvo que el rol no lo vea en esa entidad).
 */
function rutaPosteriorAlAcceso(): string {
  return rutaInicial(modulosDeLaSesion());
}

const ORDEN_CAMPOS_CUENTA: readonly CampoCuenta[] = ["correo", "contrasena", "codigo_entidad"];
const ORDEN_CAMPOS_CAMBIO: readonly CampoCambioContrasena[] = [
  "contrasena_actual",
  "nueva_contrasena",
  "confirmacion",
];

function comoErrorAcceso(error: unknown): ErrorAcceso {
  if (esErrorAcceso(error)) return error;
  return new ErrorAcceso({
    estado: 0,
    codigo: "ERROR_INESPERADO",
    mensaje: "Ocurrió un error inesperado. Inténtalo de nuevo.",
  });
}

function notificarError(notificacion: NotificacionError | null): void {
  if (!notificacion) return;
  notificaciones.error(notificacion.titulo, notificacion.descripcion);
}

function textoSegundos(segundos: number): string {
  return `${segundos} ${segundos === 1 ? "segundo" : "segundos"}`;
}

const ALERTA_ALMACENAMIENTO: AlertaAcceso = {
  tono: "error",
  titulo: "No fue posible guardar la sesión",
  descripcion:
    "El navegador bloqueó el almacenamiento de la sesión. Revisa la configuración de privacidad e inténtalo de nuevo.",
};

export function useFlujoAcceso() {
  const router = useRouter();
  const [estado, despachar] = useReducer(reducirEstadoLogin, ESTADO_INICIAL);

  // Catálogo
  const [entidades, setEntidades] = useState<EntidadPublica[]>([]);
  const [noDisponibles, setNoDisponibles] = useState<ReadonlySet<string>>(() => new Set());
  const [intentoCatalogo, setIntentoCatalogo] = useState(0);

  // Pestañas y foco
  const [pestana, setPestana] = useState<Pestana>("cuenta");
  const [foco, setFoco] = useState<SolicitudFoco | null>({ campo: "correo", marca: 0 });

  // Cuenta
  const [correo, setCorreo] = useState("");
  const [contrasena, setContrasena] = useState("");
  const [entidad, setEntidad] = useState<SeleccionEntidad | "">("");
  const [erroresCuenta, setErroresCuenta] = useState<ErroresCampo<CampoCuenta>>({});
  const [alertaCuenta, setAlertaCuenta] = useState<AlertaAcceso | null>(null);
  const [correoBloqueado, setCorreoBloqueado] = useState<string | null>(null);

  // OTP
  const [codigo, setCodigo] = useState("");
  const [errorCodigo, setErrorCodigo] = useState<string | null>(null);
  const [alertaOtp, setAlertaOtp] = useState<AlertaAcceso | null>(null);
  const [codigoExpirado, setCodigoExpirado] = useState(false);
  const [reenvioDisponibleEn, setReenvioDisponibleEn] = useState(0);
  const [reloj, setReloj] = useState(0);
  const [mensajeEspera, setMensajeEspera] = useState("");
  const [notaReenvio, setNotaReenvio] = useState<string | null>(null);

  // API Key heredada (subflujo independiente del acceso por cuenta)
  const [apiKey, setApiKey] = useState("");
  const [errorApiKey, setErrorApiKey] = useState<string | null>(null);
  const [alertaApiKey, setAlertaApiKey] = useState<AlertaAcceso | null>(null);
  const [enviandoApiKey, setEnviandoApiKey] = useState(false);

  // Cambio obligatorio de contraseña: el token vive solo en memoria.
  const tokenCambio = useRef<string | null>(null);
  const [erroresCambio, setErroresCambio] = useState<ErroresCampo<CampoCambioContrasena>>({});
  const [alertaCambio, setAlertaCambio] = useState<AlertaAcceso | null>(null);

  /** Evita peticiones duplicadas por doble clic o doble Enter. */
  const enVuelo = useRef(false);
  const [peticiones] = useState(() => new Set<AbortController>());

  const pedirFoco = useCallback((campo: CampoFoco) => {
    setFoco((anterior) => ({ campo, marca: (anterior?.marca ?? 0) + 1 }));
  }, []);
  const focoAtendido = useCallback(() => setFoco(null), []);

  const nuevaSenal = useCallback((): AbortSignal => {
    const controlador = new AbortController();
    peticiones.add(controlador);
    controlador.signal.addEventListener("abort", () => peticiones.delete(controlador));
    return controlador.signal;
  }, [peticiones]);

  // Al desmontar se cancelan las peticiones pendientes: sus respuestas se ignoran.
  useEffect(() => {
    return () => {
      for (const controlador of Array.from(peticiones)) controlador.abort();
    };
  }, [peticiones]);

  // Llegar a la pantalla de acceso equivale a no tener sesión por cuenta:
  // se revoca la que hubiera (p. ej. tras «Salir») y se avisa si había vencido.
  useEffect(() => {
    const previa = leerSesion();
    let vencida = consumirSesionVencida();
    if (haySesionGuardada(previa)) {
      const ahora = Date.now();
      const accesoVigente =
        previa.tokenAcceso !== null && previa.expiraAccesoEn !== null && previa.expiraAccesoEn > ahora;
      const renovacionVigente =
        previa.tokenRenovacion !== null &&
        previa.expiraRenovacionEn !== null &&
        previa.expiraRenovacionEn > ahora;
      limpiarSesion();
      if (accesoVigente && previa.tokenAcceso) {
        // El cierre local ya ocurrió; la revocación en servidor es de mejor esfuerzo.
        cerrarSesion(previa.tokenAcceso).catch(() => undefined);
      } else if (!renovacionVigente) {
        vencida = true;
      }
    }
    if (vencida) {
      notificaciones.advertencia("Tu sesión venció", "Inicia sesión nuevamente para continuar.");
    }
  }, []);

  // Catálogo de entidades
  useEffect(() => {
    const controlador = new AbortController();
    listarEntidades(controlador.signal).then(
      (lista) => {
        if (controlador.signal.aborted) return;
        setEntidades(lista);
        despachar({ tipo: "catalogo_cargado" });
      },
      (error: unknown) => {
        if (controlador.signal.aborted || esSolicitudAbortada(error)) return;
        despachar({
          tipo: "catalogo_fallido",
          mensaje:
            "No fue posible cargar las entidades. Verifica tu conexión y vuelve a intentarlo.",
        });
      },
    );
    return () => controlador.abort();
  }, [intentoCatalogo]);

  const reintentarCatalogo = useCallback(() => {
    despachar({ tipo: "catalogo_solicitado" });
    setIntentoCatalogo((intento) => intento + 1);
  }, []);

  // Cuenta regresiva del reenvío
  const enOtp = esEtapaOtp(estado);
  const segundosReenvio = Math.max(0, Math.ceil((reenvioDisponibleEn - reloj) / 1000));
  const hayEspera = segundosReenvio > 0;

  useEffect(() => {
    if (!enOtp || !hayEspera) return;
    const temporizador = window.setInterval(() => setReloj(Date.now()), 500);
    return () => window.clearInterval(temporizador);
  }, [enOtp, hayEspera]);

  const iniciarEsperaReenvio = useCallback((segundos: number, mensaje: string) => {
    const ahora = Date.now();
    setReloj(ahora);
    setReenvioDisponibleEn(ahora + segundos * 1000);
    setMensajeEspera(mensaje);
  }, []);

  const limpiarEstadoOtp = useCallback(() => {
    setCodigo("");
    setErrorCodigo(null);
    setAlertaOtp(null);
    setCodigoExpirado(false);
    setReenvioDisponibleEn(0);
    setNotaReenvio(null);
    setMensajeEspera("");
  }, []);

  // ───────────── Presentación de errores ─────────────

  const aplicarDecisionCredenciales = (
    decision: DecisionCredenciales,
    contexto: { correo: string; entidad: SeleccionEntidad | "" },
  ) => {
    setAlertaCuenta(decision.alerta);
    setErroresCuenta(decision.errores);
    if (decision.limpiarContrasena) setContrasena("");
    if (decision.bloquearCorreo) setCorreoBloqueado(contexto.correo);
    if (decision.marcarEntidadNoDisponible && contexto.entidad !== "" && contexto.entidad !== "todas") {
      const codigoEntidad = contexto.entidad;
      setNoDisponibles((actuales) => new Set(actuales).add(codigoEntidad));
      setEntidad("");
    }
    notificarError(decision.notificacion);

    const campoConError = primerCampoConError(decision.errores, ORDEN_CAMPOS_CUENTA);
    if (campoConError) pedirFoco(campoConError);
    else if (decision.bloquearCorreo) pedirFoco("correo");
    else if (decision.limpiarContrasena) pedirFoco("contrasena");
  };

  const aplicarDecisionOtp = (
    decision: DecisionOtp,
    operacion: "verificar" | "reenviar",
    contexto: { correo: string; entidad: SeleccionEntidad },
  ) => {
    if (decision.volverConCredenciales) {
      limpiarEstadoOtp();
      setPestana("cuenta");
      despachar({ tipo: "volver_a_credenciales" });
      aplicarDecisionCredenciales(decision.volverConCredenciales, contexto);
      if (Object.keys(decision.volverConCredenciales.errores).length === 0) pedirFoco("contrasena");
      return;
    }

    despachar({ tipo: operacion === "verificar" ? "verificacion_rechazada" : "reenvio_finalizado" });
    setErrorCodigo(decision.errorCodigo);
    setAlertaOtp(decision.alerta);
    if (decision.limpiarCodigo) setCodigo("");
    if (decision.codigoExpirado) {
      setCodigoExpirado(true);
      setReenvioDisponibleEn(0);
      setNotaReenvio(null);
    }
    if (decision.esperaReenvioSegundos !== null) {
      setNotaReenvio("Se alcanzó el límite de envíos. Espera a que termine el contador.");
      iniciarEsperaReenvio(
        decision.esperaReenvioSegundos,
        `Se alcanzó el límite de envíos. Podrás reenviar el código en ${textoSegundos(decision.esperaReenvioSegundos)}.`,
      );
    }
    notificarError(decision.notificacion);
    pedirFoco("codigo_otp");
  };

  // ───────────── Fin del acceso ─────────────

  /**
   * `inicioPeticion`: cuándo salió la petición. Los plazos se cuentan desde ahí
   * (conservador ante la latencia), no desde que llegó la respuesta.
   */
  const completarAcceso = (sesion: RespuestaToken, _correoNormalizado: string, inicioPeticion: number) => {
    // Con las credenciales validadas se entra directo: el acceso no pide
    // cambiar la contraseña aunque la cuenta traiga `cambio_contrasena_obligatorio`
    // (las cuentas creadas por el superadministrador ya llegan con su contraseña).
    try {
      guardarSesion(sesion, { ahora: inicioPeticion });
    } catch {
      limpiarEstadoOtp();
      setContrasena("");
      setErroresCuenta({});
      setAlertaCuenta(ALERTA_ALMACENAMIENTO);
      despachar({ tipo: "volver_a_credenciales" });
      return;
    }

    setContrasena("");
    despachar({ tipo: "sesion_iniciada" });
    notificaciones.exito(
      "Acceso exitoso",
      sesion.usuario.nombre ? `Bienvenido, ${sesion.usuario.nombre}.` : undefined,
    );
    router.push(rutaPosteriorAlAcceso());
  };

  // ───────────── Acciones ─────────────

  const cambiarCorreo = (valor: string) => {
    setCorreo(valor);
    if (erroresCuenta.correo) setErroresCuenta((errores) => ({ ...errores, correo: undefined }));
    if (correoBloqueado !== null && normalizarCorreo(valor) !== correoBloqueado) {
      setAlertaCuenta(null);
      setCorreoBloqueado(null);
    }
  };

  const cambiarContrasenaAcceso = (valor: string) => {
    setContrasena(valor);
    if (erroresCuenta.contrasena) {
      setErroresCuenta((errores) => ({ ...errores, contrasena: undefined }));
    }
  };

  const cambiarEntidad = (valor: SeleccionEntidad | "") => {
    setEntidad(valor);
    if (erroresCuenta.codigo_entidad) {
      setErroresCuenta((errores) => ({ ...errores, codigo_entidad: undefined }));
    }
  };

  const cambiarPestana = (siguiente: Pestana) => {
    if (estaOcupado(estado) || enviandoApiKey) return;
    setPestana(siguiente);
  };

  const enviarCredenciales = async () => {
    if (enVuelo.current || estado.tipo !== "credenciales") return;

    const correoNormalizado = normalizarCorreo(correo);
    if (correoBloqueado !== null && correoNormalizado === correoBloqueado) return;

    const errores = validarCredenciales({ correo: correoNormalizado, contrasena, entidad });
    const campoInvalido = primerCampoConError(errores, ORDEN_CAMPOS_CUENTA);
    if (campoInvalido || entidad === "") {
      setErroresCuenta(errores);
      if (campoInvalido) pedirFoco(campoInvalido);
      return;
    }

    enVuelo.current = true;
    setErroresCuenta({});
    setAlertaCuenta(null);
    despachar({ tipo: "credenciales_enviadas" });
    const senal = nuevaSenal();

    const inicioPeticion = Date.now();
    try {
      const resultado = await iniciarSesion(
        { correo: correoNormalizado, contrasena, codigo_entidad: entidad },
        senal,
      );
      if (senal.aborted) return;

      if (resultado.tipo === "otp") {
        // Solo un HTTP 202 llega aquí. La contraseña se borra de memoria.
        setContrasena("");
        setCorreo(correoNormalizado);
        limpiarEstadoOtp();
        iniciarEsperaReenvio(
          ESPERA_REENVIO_SEGUNDOS,
          `Podrás reenviar el código en ${textoSegundos(ESPERA_REENVIO_SEGUNDOS)}.`,
        );
        despachar({
          tipo: "otp_requerido",
          correo: correoNormalizado,
          idDesafio: resultado.desafio.id_desafio_otp,
          entidad,
        });
        pedirFoco("codigo_otp");
        return;
      }

      setCorreo(correoNormalizado);
      completarAcceso(resultado.sesion, correoNormalizado, inicioPeticion);
    } catch (error) {
      if (senal.aborted || esSolicitudAbortada(error)) return;
      despachar({ tipo: "credenciales_rechazadas" });
      aplicarDecisionCredenciales(decidirErrorCredenciales(comoErrorAcceso(error)), {
        correo: correoNormalizado,
        entidad,
      });
    } finally {
      enVuelo.current = false;
    }
  };

  const cambiarCodigo = (valor: string) => {
    setCodigo(valor);
    if (errorCodigo && !codigoExpirado) setErrorCodigo(null);
  };

  const verificarCodigo = async () => {
    if (enVuelo.current || estado.tipo !== "otp" || codigoExpirado) return;
    if (!esCodigoOtpValido(codigo)) {
      setErrorCodigo("Ingresa los 5 dígitos del código.");
      pedirFoco("codigo_otp");
      return;
    }

    const contexto = { correo: estado.correo, entidad: estado.entidad };
    const idDesafio = estado.idDesafio;
    enVuelo.current = true;
    setErrorCodigo(null);
    setAlertaOtp(null);
    despachar({ tipo: "verificacion_enviada" });
    const senal = nuevaSenal();

    const inicioPeticion = Date.now();
    try {
      const sesion = await verificarOtp(
        { correo: contexto.correo, id_desafio_otp: idDesafio, codigo_otp: codigo },
        senal,
      );
      if (senal.aborted) return;
      completarAcceso(sesion, contexto.correo, inicioPeticion);
    } catch (error) {
      if (senal.aborted || esSolicitudAbortada(error)) return;
      aplicarDecisionOtp(decidirErrorVerificacionOtp(comoErrorAcceso(error)), "verificar", contexto);
    } finally {
      enVuelo.current = false;
    }
  };

  const reenviarCodigo = async () => {
    if (enVuelo.current || estado.tipo !== "otp" || hayEspera) return;

    const contexto = { correo: estado.correo, entidad: estado.entidad };
    const idDesafio = estado.idDesafio;
    enVuelo.current = true;
    setAlertaOtp(null);
    despachar({ tipo: "reenvio_solicitado" });
    const senal = nuevaSenal();

    try {
      await reenviarOtp({ correo: contexto.correo, id_desafio_otp: idDesafio }, senal);
      if (senal.aborted) return;
      despachar({ tipo: "reenvio_finalizado" });
      setCodigo("");
      setErrorCodigo(null);
      setCodigoExpirado(false);
      setNotaReenvio(null);
      iniciarEsperaReenvio(
        ESPERA_REENVIO_SEGUNDOS,
        `Solicitud de reenvío enviada. Podrás pedir otro código en ${textoSegundos(ESPERA_REENVIO_SEGUNDOS)}.`,
      );
      // Respuesta neutral del backend: no confirma que el desafío exista.
      notificaciones.informacion(
        "Código reenviado",
        "Si la verificación sigue vigente, recibirás un nuevo código. El anterior ya no es válido.",
      );
      pedirFoco("codigo_otp");
    } catch (error) {
      if (senal.aborted || esSolicitudAbortada(error)) return;
      aplicarDecisionOtp(decidirErrorReenvioOtp(comoErrorAcceso(error)), "reenviar", contexto);
    } finally {
      enVuelo.current = false;
    }
  };

  const volverACredenciales = () => {
    if (!esEtapaOtp(estado) || estado.tipo !== "otp") return;
    limpiarEstadoOtp();
    setAlertaCuenta(null);
    setErroresCuenta({});
    despachar({ tipo: "volver_a_credenciales" });
    pedirFoco("contrasena");
  };

  const cambiarApiKey = (valor: string) => {
    setApiKey(valor);
    if (errorApiKey) setErrorApiKey(null);
  };

  const enviarApiKey = async () => {
    if (enVuelo.current || estaOcupado(estado)) return;

    const valor = apiKey.trim();
    if (valor === "") {
      setErrorApiKey("Ingresa tu API Key.");
      pedirFoco("api_key");
      return;
    }

    enVuelo.current = true;
    setErrorApiKey(null);
    setAlertaApiKey(null);
    setEnviandoApiKey(true);
    const senal = nuevaSenal();

    try {
      const resultado = await verificarApiKey(valor, senal);
      if (senal.aborted) return;

      if (!resultado.ok) {
        setAlertaApiKey({
          tono: "error",
          titulo: "Acceso denegado",
          descripcion: "La API Key no es válida o no tiene permisos.",
        });
        setEnviandoApiKey(false);
        pedirFoco("api_key");
        return;
      }

      try {
        // Se conserva el almacenamiento heredado y se descarta la sesión por cuenta.
        guardarApiKey(valor);
      } catch {
        setAlertaApiKey(ALERTA_ALMACENAMIENTO);
        setEnviandoApiKey(false);
        return;
      }

      setApiKey("");
      notificaciones.exito("Acceso exitoso", "API Key verificada.");
      router.push(rutaPosteriorAlAcceso());
    } catch (error) {
      if (senal.aborted || esSolicitudAbortada(error)) return;
      const decision = decidirErrorApiKey(comoErrorAcceso(error));
      setAlertaApiKey(decision.alerta);
      setErrorApiKey(decision.errorCampo);
      notificarError(decision.notificacion);
      setEnviandoApiKey(false);
      pedirFoco("api_key");
    } finally {
      enVuelo.current = false;
    }
  };

  const enviarCambioContrasena = async (valores: {
    contrasenaActual: string;
    nuevaContrasena: string;
    confirmacion: string;
  }) => {
    if (enVuelo.current || estado.tipo !== "cambio_contrasena") return;
    const token = tokenCambio.current;
    const correoCuenta = estado.correo;

    const errores = validarCambioContrasena({ correo: correoCuenta, ...valores });
    const campoInvalido = primerCampoConError(errores, ORDEN_CAMPOS_CAMBIO);
    if (campoInvalido || token === null) {
      setErroresCambio(errores);
      if (campoInvalido) pedirFoco(campoInvalido);
      return;
    }

    enVuelo.current = true;
    setErroresCambio({});
    setAlertaCambio(null);
    despachar({ tipo: "contrasena_enviada" });
    const senal = nuevaSenal();

    try {
      await cambiarContrasena(
        token,
        { contrasena_actual: valores.contrasenaActual, nueva_contrasena: valores.nuevaContrasena },
        senal,
      );
      if (senal.aborted) return;
      // El servidor ya revocó la sesión: no queda nada que persistir.
      tokenCambio.current = null;
      setAlertaCuenta(null);
      setErroresCuenta({});
      setPestana("cuenta");
      despachar({ tipo: "volver_a_credenciales" });
      notificaciones.exito("Contraseña actualizada", "Inicia sesión con tu nueva contraseña.");
      pedirFoco("contrasena");
    } catch (error) {
      if (senal.aborted || esSolicitudAbortada(error)) return;
      const decision = decidirErrorCambioContrasena(comoErrorAcceso(error));
      if (decision.volverConCredenciales) {
        tokenCambio.current = null;
        setPestana("cuenta");
        despachar({ tipo: "volver_a_credenciales" });
        aplicarDecisionCredenciales(decision.volverConCredenciales, {
          correo: correoCuenta,
          entidad,
        });
        return;
      }
      despachar({ tipo: "contrasena_rechazada" });
      setErroresCambio(decision.errores);
      setAlertaCambio(decision.alerta);
      notificarError(decision.notificacion);
      const campoConError = primerCampoConError(decision.errores, ORDEN_CAMPOS_CAMBIO);
      if (campoConError) pedirFoco(campoConError);
    } finally {
      enVuelo.current = false;
    }
  };

  const cancelarCambioContrasena = () => {
    if (estado.tipo !== "cambio_contrasena") return;
    const token = tokenCambio.current;
    tokenCambio.current = null;
    // La sesión nunca se guardó en el navegador; se revoca en servidor (mejor esfuerzo).
    if (token) cerrarSesion(token).catch(() => undefined);
    setErroresCambio({});
    setAlertaCambio(null);
    despachar({ tipo: "volver_a_credenciales" });
    pedirFoco("contrasena");
  };

  const catalogo: EstadoCatalogo =
    estado.tipo === "cargando_entidades"
      ? "cargando"
      : estado.tipo === "error_catalogo"
        ? "error"
        : "listo";

  return {
    estado,
    vista: vistaDeEstado(estado),
    ocupado: estaOcupado(estado) || enviandoApiKey,
    foco,
    focoAtendido,

    pestana,
    cambiarPestana,

    catalogo: {
      estado: catalogo,
      mensaje: estado.tipo === "error_catalogo" ? estado.mensaje : null,
      entidades,
      noDisponibles,
      reintentar: reintentarCatalogo,
    },

    cuenta: {
      correo,
      contrasena,
      entidad,
      errores: erroresCuenta,
      alerta: alertaCuenta,
      enviando: estado.tipo === "enviando_credenciales",
      bloqueado: correoBloqueado !== null && normalizarCorreo(correo) === correoBloqueado,
      cambiarCorreo,
      cambiarContrasena: cambiarContrasenaAcceso,
      cambiarEntidad,
      enviar: enviarCredenciales,
    },

    otp: {
      codigo,
      error: errorCodigo,
      alerta: alertaOtp,
      expirado: codigoExpirado,
      verificando: estado.tipo === "verificando_otp",
      reenviando: estado.tipo === "reenviando_otp",
      segundosReenvio,
      notaReenvio,
      mensajeVivo: hayEspera ? mensajeEspera : "Ya puedes reenviar el código.",
      cambiarCodigo,
      verificar: verificarCodigo,
      reenviar: reenviarCodigo,
      volver: volverACredenciales,
    },

    apiKey: {
      valor: apiKey,
      error: errorApiKey,
      alerta: alertaApiKey,
      enviando: enviandoApiKey,
      cambiar: cambiarApiKey,
      enviar: enviarApiKey,
    },

    cambioContrasena: {
      errores: erroresCambio,
      alerta: alertaCambio,
      enviando: estado.tipo === "actualizando_contrasena",
      enviar: enviarCambioContrasena,
      cancelar: cancelarCambioContrasena,
    },
  };
}
