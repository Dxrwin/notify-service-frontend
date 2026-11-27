// Capacidades de la sesión: qué acciones puede ver el usuario.
//
// La fuente es `usuario.permisos_efectivos`, que el backend entrega al iniciar
// sesión, al renovar y en GET /v1/cuenta/mi-cuenta. `permisos_rol` sólo
// describe lo configurado (incluidas preferencias antiguas `modulo:…`) y nunca
// se usa para quitar capacidades.
//
// Es presentación: el backend vuelve a autorizar cada operación.
//
// Reglas:
//  - API Key heredada: conserva su flujo y sus acciones empresariales; nunca
//    habilita administración.
//  - Sesión sin `permisos_efectivos` (respuesta antigua): capacidades
//    desconocidas. No se inventa nada; la interfaz pide actualizar la sesión.
//  - La administración (usuarios, roles, entidades) exige además rol superAdmin:
//    ni un comodín ni una preferencia la habilitan.
import type { RolUsuario, UsuarioSesion } from "../../../types/autenticacion";
import { almacenesNavegador, leerApiKey, leerSesion, type Almacenes } from "../sesion/almacenamiento-sesion";

export const CAPACIDAD = {
  consultarKuenta: "kuenta:consultar",
  consultarCatalogos: "catalogos:consultar",
  enviarNotificaciones: "notificaciones:enviar",
  gestionarConfiguracionOperativa: "configuracion_operativa:gestionar",
  gestionarCuenta: "cuenta:gestionar",
  gestionarUsuarios: "usuarios:gestionar",
  gestionarRoles: "roles:gestionar",
  gestionarEntidades: "entidades:gestionar",
} as const;

export type Capacidad = (typeof CAPACIDAD)[keyof typeof CAPACIDAD];

/** Capacidades empresariales base: las tienen personal, admin y superAdmin. */
export const CAPACIDADES_BASE: readonly Capacidad[] = [
  CAPACIDAD.consultarKuenta,
  CAPACIDAD.consultarCatalogos,
  CAPACIDAD.enviarNotificaciones,
  CAPACIDAD.gestionarConfiguracionOperativa,
  CAPACIDAD.gestionarCuenta,
];

/** Exclusivas de superAdmin. */
export const CAPACIDADES_ADMINISTRACION: readonly Capacidad[] = [
  CAPACIDAD.gestionarUsuarios,
  CAPACIDAD.gestionarRoles,
  CAPACIDAD.gestionarEntidades,
];

/** Lo que conserva el acceso heredado por API Key: lo empresarial, sin cuenta ni administración. */
const CAPACIDADES_API_KEY: readonly Capacidad[] = [
  CAPACIDAD.consultarKuenta,
  CAPACIDAD.consultarCatalogos,
  CAPACIDAD.enviarNotificaciones,
  CAPACIDAD.gestionarConfiguracionOperativa,
];

export const ETIQUETAS_CAPACIDAD: Record<Capacidad, { etiqueta: string; descripcion: string }> = {
  "kuenta:consultar": { etiqueta: "Consultar Kuenta", descripcion: "Créditos, líneas y Comercial." },
  "catalogos:consultar": { etiqueta: "Consultar catálogos", descripcion: "Universidades, líneas y destinatarios." },
  "notificaciones:enviar": { etiqueta: "Enviar notificaciones", descripcion: "Envío individual y consolidado a universidades." },
  "configuracion_operativa:gestionar": { etiqueta: "Catálogos operativos", descripcion: "Crear y editar catálogos operativos." },
  "cuenta:gestionar": { etiqueta: "Cuenta propia", descripcion: "Datos y preferencias de la propia cuenta." },
  "usuarios:gestionar": { etiqueta: "Usuarios", descripcion: "Crear, editar y desactivar cuentas." },
  "roles:gestionar": { etiqueta: "Roles", descripcion: "Consultar y ajustar roles." },
  "entidades:gestionar": { etiqueta: "Entidades", descripcion: "Asignar entidades a las cuentas." },
};

export type EstadoCapacidades =
  | { tipo: "sin_sesion" }
  | { tipo: "heredado"; capacidades: readonly Capacidad[] }
  | { tipo: "conocidas"; rol: RolUsuario; capacidades: readonly string[] }
  /** La sesión no trae `permisos_efectivos`: hay que actualizarla. */
  | { tipo: "desconocidas"; rol: RolUsuario };

export function capacidadesDeUsuario(usuario: Pick<UsuarioSesion, "rol" | "permisos_efectivos">): EstadoCapacidades {
  const efectivos = usuario.permisos_efectivos;
  if (!Array.isArray(efectivos)) return { tipo: "desconocidas", rol: usuario.rol };
  return {
    tipo: "conocidas",
    rol: usuario.rol,
    capacidades: efectivos.filter((permiso): permiso is string => typeof permiso === "string"),
  };
}

export function leerCapacidades(almacenes: Almacenes | null = almacenesNavegador()): EstadoCapacidades {
  if (!almacenes) return { tipo: "sin_sesion" };
  if (leerApiKey(almacenes)) return { tipo: "heredado", capacidades: CAPACIDADES_API_KEY };
  const usuario = leerSesion(almacenes).usuario;
  if (!usuario) return { tipo: "sin_sesion" };
  return capacidadesDeUsuario(usuario);
}

/** ¿El estado concede esa capacidad? Desconocidas o sin sesión: no. */
export function tieneCapacidad(estado: EstadoCapacidades, capacidad: Capacidad): boolean {
  if (estado.tipo === "heredado" || estado.tipo === "conocidas") {
    if ((CAPACIDADES_ADMINISTRACION as readonly string[]).includes(capacidad)) {
      // La administración nunca sale de un comodín ni del acceso heredado.
      return estado.tipo === "conocidas" && estado.rol === "superAdmin" && estado.capacidades.includes(capacidad);
    }
    return estado.capacidades.includes(capacidad);
  }
  return false;
}

/** Clave estable para `useSyncExternalStore`. */
export function huellaCapacidades(estado: EstadoCapacidades): string {
  switch (estado.tipo) {
    case "sin_sesion":
      return "sin_sesion";
    case "desconocidas":
      return `desconocidas|${estado.rol}`;
    case "heredado":
      return `heredado|${estado.capacidades.join(",")}`;
    case "conocidas":
      return `conocidas|${estado.rol}|${[...estado.capacidades].sort().join(",")}`;
  }
}

// ───────────────────────── Avisos de cambio ─────────────────────────
// Las capacidades cambian al renovar, al sincronizar con mi-cuenta o al entrar
// y salir: quien las muestra se suscribe aquí.

const oyentes = new Set<() => void>();

export function suscribirCapacidades(oyente: () => void): () => void {
  oyentes.add(oyente);
  return () => {
    oyentes.delete(oyente);
  };
}

export function avisarCambioCapacidades(): void {
  for (const oyente of oyentes) oyente();
}
