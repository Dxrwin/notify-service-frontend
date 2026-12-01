"use client";

// «Restablecer login»: recuperar el acceso por contraseña de una cuenta que
// quedó bloqueada por intentos fallidos.
//
//  - Esta sección no crea, edita ni desactiva cuentas, no cambia contraseñas y
//    no revoca sesiones: sólo reinicia los intentos y cancela el OTP pendiente.
//  - El alcance lo decide el backend. Un `admin` sólo ve al personal de sus
//    entidades activas; un `superAdmin`, las cuentas admin y personal activas.
//  - La acción se deshabilita cuando no hay nada que restablecer (cero intentos
//    y estado disponible): no se promete un cambio que no ocurre.
import React from "react";
import {
  Button,
  Card,
  CardBody,
  Chip,
  Input,
  Pagination,
  Select,
  SelectItem,
  Spinner,
} from "@heroui/react";
import { KeyRound, RefreshCw, Search, SearchX, ShieldAlert, Unlock, Users } from "lucide-react";
import {
  LONGITUD_MAXIMA_BUSQUEDA,
  hayFiltrosAccesoActivos,
  necesitaRestablecimiento,
} from "@/src/lib/configuracion/usuarios/filtros-accesos-login";
import {
  TAMANOS_PAGINA,
  rangoMostrado,
  totalPaginas,
} from "@/src/lib/configuracion/usuarios/filtros-usuarios";
import { nombreRol } from "@/src/lib/configuracion/acceso/permisos";
import { sincronizarCapacidades } from "@/src/lib/autenticacion/capacidades/sincronizar-capacidades";
import type { AccesoLogin, RolConfiguracion } from "@/src/types/configuracion";
import { SUPERFICIE } from "../usuarios/pestana-usuarios";
import type { ManejarError } from "../hooks/use-manejo-errores";
import { ModalRestablecerLogin, type ObjetivoRestablecer } from "./modal-restablecer-login";
import { useAccesosLogin } from "./use-accesos-login";

const ESTADOS: { clave: "todos" | "bloqueados" | "disponibles"; etiqueta: string }[] = [
  { clave: "todos", etiqueta: "Todos" },
  { clave: "bloqueados", etiqueta: "Bloqueados" },
  { clave: "disponibles", etiqueta: "Disponibles" },
];

function EstadoVacio({
  icono,
  titulo,
  mensaje,
  accion,
}: {
  icono: React.ReactNode;
  titulo: string;
  mensaje: string;
  accion?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-2 px-4 py-12 text-center" role="status">
      <div className="mb-1 flex h-12 w-12 items-center justify-center rounded-full bg-default-100 text-default-500">
        {icono}
      </div>
      <p className="font-medium">{titulo}</p>
      <p className="max-w-sm text-sm text-default-500">{mensaje}</p>
      {accion && <div className="mt-2">{accion}</div>}
    </div>
  );
}

function ChipAcceso({ acceso }: { acceso: AccesoLogin }) {
  const bloqueado = acceso.login_contrasena_bloqueado === 1;
  return (
    <Chip size="sm" variant="flat" color={bloqueado ? "warning" : "success"} className="font-medium">
      {bloqueado ? "Bloqueado" : "Disponible"}
    </Chip>
  );
}

export function SeccionRestablecerLogin({
  manejar,
  roles,
}: {
  manejar: ManejarError;
  roles: readonly RolConfiguracion[] | null;
}) {
  const listado = useAccesosLogin(manejar);
  const { controles, cambiarControles, limpiarFiltros, pagina, setPagina, tamano, cambiarTamano, recargar } = listado;

  const datos = listado.recurso.datos;
  const cargando = listado.recurso.estado === "cargando";
  const primeraCarga = cargando && !datos;
  const error = listado.recurso.estado === "error" ? listado.recurso.decision : null;

  const [objetivo, setObjetivo] = React.useState<{ datos: ObjetivoRestablecer; clave: number } | null>(null);
  const [abierto, setAbierto] = React.useState(false);
  const [retirada, setRetirada] = React.useState(false);
  // Para devolver el foco al botón que abrió el diálogo.
  const botones = React.useRef(new Map<string, HTMLButtonElement | null>());
  const ultimoObjetivo = React.useRef<string | null>(null);

  // Cambiar de entidad (o de usuario) limpia la selección y el diálogo.
  React.useEffect(() => {
    setAbierto(false);
    setObjetivo(null);
  }, [listado.generacion]);

  // Un 403 retira la acción: puede que el rol o las entidades cambiaran.
  React.useEffect(() => {
    if (!error?.retirarAccion) return;
    setAbierto(false);
    setRetirada(true);
    // Se piden las capacidades vigentes: la interfaz no decide por su cuenta
    // qué permisos quedaron.
    void sincronizarCapacidades();
  }, [error]);

  const refrescar = React.useCallback(() => {
    void recargar();
  }, [recargar]);

  const abrir = React.useCallback((acceso: AccesoLogin) => {
    ultimoObjetivo.current = acceso.id;
    setObjetivo({
      datos: { id: acceso.id, nombre: acceso.nombre, correo: acceso.correo },
      clave: Date.now(),
    });
    setAbierto(true);
  }, []);

  const devolverFoco = React.useCallback(() => {
    const id = ultimoObjetivo.current;
    if (id) requestAnimationFrame(() => botones.current.get(id)?.focus());
  }, []);

  const cerrar = React.useCallback(() => {
    setAbierto(false);
    devolverFoco();
  }, [devolverFoco]);

  const trasRestablecer = React.useCallback(() => {
    setAbierto(false);
    devolverFoco();
    // Se vuelve a leer la página actual: los contadores los confirma el
    // backend, no se calculan aquí. Con el filtro «Bloqueados», la fila puede
    // desaparecer, y si la página queda fuera del total el hook la ajusta.
    void recargar();
  }, [devolverFoco, recargar]);

  if (retirada) {
    return (
      <section className="flex flex-col gap-4" aria-label="Restablecer login">
        <Card className={SUPERFICIE} shadow="none">
          <CardBody>
            <EstadoVacio
              icono={<ShieldAlert className="h-5 w-5" aria-hidden />}
              titulo="Ya no puedes restablecer accesos"
              mensaje="Tus permisos o las entidades asignadas cambiaron. Si necesitas esta acción, pídele a un administrador que la revise."
            />
          </CardBody>
        </Card>
      </section>
    );
  }

  const accesos = datos?.elementos ?? [];
  const paginas = datos ? totalPaginas(datos.total, datos.tamano) : 1;
  const rango = datos ? rangoMostrado(datos) : { desde: 0, hasta: 0 };
  const filtrando = hayFiltrosAccesoActivos(controles);

  const contenidoVacio = error && !datos ? (
    <EstadoVacio
      icono={<RefreshCw className="h-5 w-5" aria-hidden />}
      titulo="No fue posible cargar las cuentas"
      mensaje={error.mensaje}
      accion={
        <Button size="sm" variant="flat" onPress={refrescar} startContent={<RefreshCw className="h-4 w-4" aria-hidden />}>
          Reintentar
        </Button>
      }
    />
  ) : filtrando ? (
    <EstadoVacio
      icono={<SearchX className="h-5 w-5" aria-hidden />}
      titulo="Sin coincidencias"
      mensaje={
        controles.estado === "bloqueados"
          ? "Ninguna cuenta está bloqueada con esa búsqueda."
          : "Ninguna cuenta coincide con los filtros aplicados."
      }
      accion={
        <Button size="sm" variant="flat" onPress={limpiarFiltros}>
          Limpiar filtros
        </Button>
      }
    />
  ) : (
    <EstadoVacio
      icono={<Users className="h-5 w-5" aria-hidden />}
      titulo="No hay cuentas que puedas recuperar"
      mensaje="Aquí aparecen las cuentas cuyo acceso por contraseña puedes restablecer."
    />
  );

  return (
    <section className="flex flex-col gap-4" aria-label="Restablecer login">
      <Card className={SUPERFICIE} shadow="none">
        <CardBody className="flex flex-col gap-3 p-4 md:p-5">
          <div className="flex items-start gap-2">
            <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-default-400" aria-hidden />
            <p className="text-sm text-default-600">
              Reinicia los intentos de acceso de una cuenta bloqueada y cancela su código pendiente. La contraseña y las
              sesiones abiertas no se tocan.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(220px,1fr)_minmax(150px,200px)] sm:items-end">
            <Input
              aria-label="Buscar cuentas por nombre o correo"
              label="Buscar"
              labelPlacement="outside"
              placeholder="Nombre o correo"
              value={controles.buscar}
              onValueChange={(valor) => cambiarControles({ buscar: valor })}
              maxLength={LONGITUD_MAXIMA_BUSQUEDA}
              variant="bordered"
              isClearable
              onClear={() => cambiarControles({ buscar: "" })}
              startContent={<Search className="h-4 w-4 text-default-400" aria-hidden />}
            />
            <Select
              aria-label="Filtrar por estado del acceso"
              label="Estado"
              labelPlacement="outside"
              variant="bordered"
              disallowEmptySelection
              selectedKeys={[controles.estado]}
              onSelectionChange={(claves) => {
                const clave = Array.from(claves)[0] as typeof controles.estado | undefined;
                if (clave) cambiarControles({ estado: clave });
              }}
            >
              {ESTADOS.map((opcion) => (
                <SelectItem key={opcion.clave}>{opcion.etiqueta}</SelectItem>
              ))}
            </Select>
          </div>
        </CardBody>
      </Card>

      <Card className={SUPERFICIE} shadow="none">
        <CardBody className="p-0" aria-busy={cargando || undefined}>
          <div className="flex items-center justify-between gap-2 border-b border-default-100 px-4 py-3 md:px-5">
            <p className="text-sm text-default-500" role="status">
              {datos
                ? datos.total > 0
                  ? `Mostrando ${rango.desde}–${rango.hasta} de ${datos.total} cuentas`
                  : "Sin cuentas para mostrar"
                : "Cargando cuentas…"}
            </p>
            <div className="flex items-center gap-2">
              {cargando && !primeraCarga && <Spinner size="sm" aria-label="Actualizando" />}
              <Button
                isIconOnly
                size="sm"
                variant="light"
                aria-label="Volver a consultar"
                onPress={refrescar}
                isDisabled={cargando}
              >
                <RefreshCw className="h-4 w-4" aria-hidden />
              </Button>
            </div>
          </div>

          {primeraCarga ? (
            <div className="flex items-center justify-center px-4 py-14" role="status">
              <Spinner label="Cargando cuentas" />
            </div>
          ) : (
            // Tabla nativa a propósito: con la tabla de HeroUI el botón de la
            // celda no se alcanza con el tabulador (la rejilla deja el foco en
            // la fila), y esta acción tiene que poder usarse con el teclado.
            <div className="overflow-x-auto">
              <table className="w-full min-w-[36rem] text-left text-sm">
                <caption className="sr-only">Cuentas cuyo acceso por contraseña puedes restablecer</caption>
                <thead className="text-xs uppercase tracking-wide text-default-500">
                  <tr className="border-b border-default-100">
                    <th scope="col" className="px-4 py-3 font-medium md:px-5">Cuenta</th>
                    <th scope="col" className="px-4 py-3 font-medium">Rol</th>
                    <th scope="col" className="px-4 py-3 font-medium">Intentos</th>
                    <th scope="col" className="px-4 py-3 font-medium">Estado</th>
                    <th scope="col" className="px-4 py-3 text-right font-medium md:px-5">Acción</th>
                  </tr>
                </thead>
                <tbody>
                  {accesos.length === 0 ? (
                    <tr>
                      <td colSpan={5}>{contenidoVacio}</td>
                    </tr>
                  ) : (
                    accesos.map((acceso) => {
                      const puede = necesitaRestablecimiento(acceso);
                      return (
                        <tr key={acceso.id} className="border-b border-default-100 last:border-b-0">
                          <td className="max-w-[18rem] px-4 py-3 md:px-5">
                            <div className="flex flex-col">
                              <span className="truncate font-medium">{acceso.nombre}</span>
                              <span className="truncate text-xs text-default-500">{acceso.correo}</span>
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <Chip size="sm" variant="flat" className="font-medium">
                              {nombreRol(acceso.codigo_rol, roles)}
                            </Chip>
                          </td>
                          <td className="px-4 py-3">
                            <span className="tabular-nums">{acceso.intentos_login}</span>
                          </td>
                          <td className="px-4 py-3">
                            <ChipAcceso acceso={acceso} />
                          </td>
                          <td className="px-4 py-3 md:px-5">
                            <div className="flex flex-col items-end gap-1">
                              <Button
                                ref={(elemento) => {
                                  botones.current.set(acceso.id, elemento);
                                }}
                                size="sm"
                                variant="flat"
                                color="primary"
                                startContent={<Unlock className="h-4 w-4" aria-hidden />}
                                isDisabled={!puede}
                                onPress={() => abrir(acceso)}
                              >
                                Restablecer login
                              </Button>
                              {/* Un botón deshabilitado no recibe foco: el motivo se escribe al lado. */}
                              {!puede && (
                                <span className="text-xs text-default-400">No necesita restablecimiento</span>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          )}

          {datos && datos.total > 0 && (
            <div className="flex flex-col items-center justify-between gap-3 border-t border-default-100 px-4 py-3 sm:flex-row md:px-5">
              <Select
                aria-label="Cuentas por página"
                size="sm"
                variant="bordered"
                className="w-full sm:w-40"
                disallowEmptySelection
                selectedKeys={[String(tamano)]}
                onSelectionChange={(claves) => {
                  const valor = Number(Array.from(claves)[0]);
                  if (valor) cambiarTamano(valor);
                }}
                startContent={<span className="whitespace-nowrap text-xs text-default-500">Por página</span>}
              >
                {TAMANOS_PAGINA.map((opcion) => (
                  <SelectItem key={String(opcion)}>{String(opcion)}</SelectItem>
                ))}
              </Select>
              {paginas > 1 && (
                <Pagination
                  aria-label="Páginas de cuentas"
                  total={paginas}
                  page={Math.min(pagina, paginas)}
                  onChange={setPagina}
                  showControls
                  size="sm"
                  color="primary"
                  isDisabled={cargando}
                />
              )}
            </div>
          )}
        </CardBody>
      </Card>

      {objetivo && (
        <ModalRestablecerLogin
          key={objetivo.clave}
          abierto={abierto}
          objetivo={objetivo.datos}
          alCerrar={cerrar}
          alRestablecer={trasRestablecer}
          alRefrescar={refrescar}
          manejar={manejar}
        />
      )}
    </section>
  );
}
