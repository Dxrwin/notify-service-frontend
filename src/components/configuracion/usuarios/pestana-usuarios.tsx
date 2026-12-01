"use client";

// Pestaña «Usuarios»: filtros, listado y acciones sobre cada cuenta.
import React from "react";
import {
  Alert,
  Button,
  Card,
  CardBody,
  Input,
  Pagination,
  Select,
  SelectItem,
  Skeleton,
  Spinner,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableColumn,
  TableHeader,
  TableRow,
  Tabs,
  User,
} from "@heroui/react";
import { AnimatePresence, motion } from "framer-motion";
import { RefreshCw, Search, SearchX, UserPlus, Users } from "lucide-react";
import { CODIGOS_ENTIDAD } from "@/src/types/autenticacion";
import type {
  CodigoRol,
  EstadoEntidad,
  RolConfiguracion,
  UsuarioAdministrado,
} from "@/src/types/configuracion";
import {
  LONGITUD_MAXIMA_BUSQUEDA,
  TAMANOS_PAGINA,
  hayFiltrosActivos,
  rangoMostrado,
  totalPaginas,
  type ControlesFiltro,
} from "@/src/lib/configuracion/usuarios/filtros-usuarios";
import { formatearUltimoAcceso } from "@/src/lib/configuracion/usuarios/fechas";
import { nombreRol } from "@/src/lib/configuracion/acceso/permisos";
import { NOMBRES_ENTIDAD } from "@/src/lib/tema/entidad/tema-entidad";
import { notificaciones } from "@/src/lib/notificaciones/servicio-notificaciones";
import { ChipEstado, ChipRol, ListaEntidades, ResumenPermisosUsuario } from "./etiquetas-usuario";
import { MenuAccionesUsuario, type AccionUsuario } from "./menu-acciones-usuario";
import { ModalCrearUsuario } from "./modal-crear-usuario";
import {
  ModalConfirmarAccion,
  ModalContrasenaUsuario,
  ModalEditarUsuario,
  ModalEntidadesUsuario,
} from "./modales-gestion-usuario";
import { PanelDetalleUsuario } from "./panel-detalle-usuario";
import { ModalRestablecerLogin } from "../acceso-login/modal-restablecer-login";
import { useAccesoRestablecerLogin } from "../hooks/use-acceso-configuracion";
import type { Recurso, useListadoUsuarios } from "../hooks/use-datos-configuracion";
import type { ManejarError } from "../hooks/use-manejo-errores";

export const SUPERFICIE =
  "rounded-2xl border border-neutral-200/70 bg-white/85 shadow-sm backdrop-blur-xl dark:border-neutral-800/70 dark:bg-neutral-950/70";

const ROLES_FILTRO: CodigoRol[] = ["superAdmin", "admin", "personal"];

type Listado = ReturnType<typeof useListadoUsuarios>;

interface Props {
  listado: Listado;
  roles: Recurso<RolConfiguracion[]>;
  entidades: Recurso<EstadoEntidad[]>;
  recargarEntidades: () => void;
  manejar: ManejarError;
  idOperador: string | null;
}

type Apertura =
  | { tipo: "crear"; clave: number }
  | { tipo: AccionUsuario; usuario: UsuarioAdministrado; clave: number };

// ── Barra de filtros ────────────────────────────────────────────────────────

function BarraFiltros({
  controles,
  cambiar,
  roles,
  catalogo,
  alAgregar,
}: {
  controles: ControlesFiltro;
  cambiar: (cambios: Partial<ControlesFiltro>) => void;
  roles: readonly RolConfiguracion[] | null;
  catalogo: readonly EstadoEntidad[] | null;
  alAgregar: () => void;
}) {
  const opcionesEntidad = catalogo
    ? catalogo.map((entidad) => ({ codigo: entidad.codigo, nombre: entidad.nombre }))
    : CODIGOS_ENTIDAD.map((codigo) => ({ codigo, nombre: NOMBRES_ENTIDAD[codigo] }));

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(220px,1.4fr)_auto_minmax(150px,1fr)_minmax(150px,1fr)_auto] lg:items-end">
      <Input
        aria-label="Buscar usuarios"
        label="Buscar"
        labelPlacement="outside"
        placeholder="Nombre, correo o rol"
        variant="bordered"
        className="sm:col-span-2 lg:col-span-1"
        startContent={<Search className="h-4 w-4 text-default-400" aria-hidden />}
        isClearable
        maxLength={LONGITUD_MAXIMA_BUSQUEDA}
        value={controles.buscar}
        onValueChange={(valor) => cambiar({ buscar: valor })}
        onClear={() => cambiar({ buscar: "" })}
      />

      <div className="flex flex-col gap-1.5">
        <span className="text-small text-foreground" id="etiqueta-estado">
          Estado
        </span>
        <Tabs
          aria-labelledby="etiqueta-estado"
          size="md"
          radius="md"
          color="primary"
          selectedKey={controles.estado}
          onSelectionChange={(clave) => cambiar({ estado: clave as ControlesFiltro["estado"] })}
          classNames={{ tabList: "w-full sm:w-auto", tab: "px-3" }}
        >
          <Tab key="todos" title="Todos" />
          <Tab key="activos" title="Activos" />
          <Tab key="inactivos" title="Inactivos" />
        </Tabs>
      </div>

      <Select
        label="Rol"
        labelPlacement="outside"
        variant="bordered"
        disallowEmptySelection
        selectedKeys={[controles.rol]}
        onSelectionChange={(claves) => {
          const valor = Array.from(claves)[0];
          if (valor) cambiar({ rol: valor as ControlesFiltro["rol"] });
        }}
      >
        {[
          <SelectItem key="todos">Todos los roles</SelectItem>,
          ...ROLES_FILTRO.map((codigo) => <SelectItem key={codigo}>{nombreRol(codigo, roles)}</SelectItem>),
        ]}
      </Select>

      <Select
        label="Entidad"
        labelPlacement="outside"
        variant="bordered"
        disallowEmptySelection
        selectedKeys={[controles.entidad]}
        onSelectionChange={(claves) => {
          const valor = Array.from(claves)[0];
          if (valor) cambiar({ entidad: valor as ControlesFiltro["entidad"] });
        }}
      >
        {[
          <SelectItem key="todas">Todas las entidades</SelectItem>,
          ...opcionesEntidad.map((opcion) => <SelectItem key={opcion.codigo}>{opcion.nombre}</SelectItem>),
        ]}
      </Select>

      <Button
        color="primary"
        className="h-10 sm:col-span-2 lg:col-span-1"
        startContent={<UserPlus className="h-4 w-4" aria-hidden />}
        onPress={alAgregar}
      >
        Agregar usuario
      </Button>
    </div>
  );
}

// ── Estados vacíos y de error ───────────────────────────────────────────────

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

function EsqueletoFilas() {
  return (
    <div className="flex flex-col gap-3 p-4" aria-label="Cargando usuarios" role="status">
      {Array.from({ length: 6 }, (_, indice) => (
        <div key={indice} className="flex items-center gap-3">
          <Skeleton className="h-9 w-9 shrink-0 rounded-full" />
          <div className="flex flex-1 flex-col gap-1.5">
            <Skeleton className="h-3 w-2/5 rounded-md" />
            <Skeleton className="h-3 w-3/5 rounded-md" />
          </div>
          <Skeleton className="hidden h-6 w-24 rounded-full md:block" />
          <Skeleton className="hidden h-6 w-20 rounded-full md:block" />
        </div>
      ))}
    </div>
  );
}

// ── Celdas ──────────────────────────────────────────────────────────────────

function IdentidadUsuario({ usuario, esOperador }: { usuario: UsuarioAdministrado; esOperador: boolean }) {
  return (
    <User
      name={
        <span className="flex items-center gap-1.5">
          <span className="truncate">{usuario.nombre}</span>
          {esOperador && <span className="text-[11px] font-normal text-default-400">(tú)</span>}
        </span>
      }
      description={<span className="truncate">{usuario.correo}</span>}
      avatarProps={{ name: usuario.nombre, size: "sm", showFallback: true, className: "shrink-0" }}
      classNames={{ base: "max-w-full justify-start", wrapper: "min-w-0", name: "text-sm font-medium", description: "max-w-[16rem]" }}
    />
  );
}

// ── Pestaña ─────────────────────────────────────────────────────────────────

export function PestanaUsuarios({
  listado,
  roles,
  entidades,
  recargarEntidades,
  manejar,
  idOperador,
}: Props) {
  const { controles, cambiarControles, limpiarFiltros, pagina, setPagina, tamano, cambiarTamano, recargar } = listado;
  const datos = listado.listado.datos;
  const cargando = listado.listado.estado === "cargando";
  const primeraCarga = cargando && !datos;
  const errorListado = listado.listado.estado === "error" ? listado.listado.decision : null;

  const listaRoles = roles.datos;
  const catalogo = entidades.estado === "listo" ? entidades.datos : null;

  const [apertura, setApertura] = React.useState<Apertura | null>(null);
  const [abierta, setAbierta] = React.useState(false);
  // La recuperación del login es una capacidad aparte de `usuarios:gestionar`.
  const puedeRestablecerLogin = useAccesoRestablecerLogin() === "permitido";

  const abrir = React.useCallback((tipo: AccionUsuario, usuario: UsuarioAdministrado) => {
    setApertura({ tipo, usuario, clave: Date.now() });
    setAbierta(true);
  }, []);
  const cerrar = React.useCallback(() => setAbierta(false), []);
  const refrescar = React.useCallback(() => {
    void recargar();
  }, [recargar]);

  const trasGuardar = React.useCallback(() => {
    setAbierta(false);
    void recargar();
    // Las asignaciones cambian los contadores del catálogo.
    recargarEntidades();
  }, [recargar, recargarEntidades]);

  const trasCrear = React.useCallback(
    async (creado: UsuarioAdministrado) => {
      setAbierta(false);
      recargarEntidades();
      const lista = await recargar();
      const visible = lista?.elementos.some((usuario) => usuario.id === creado.id) ?? true;
      notificaciones.exito(
        "Usuario creado",
        visible
          ? `${creado.nombre} · ${creado.correo}`
          : "Se creó correctamente, pero no aparece en esta vista por los filtros o la página actual.",
      );
    },
    [recargar, recargarEntidades],
  );

  const usuarios = datos?.elementos ?? [];
  const paginas = datos ? totalPaginas(datos.total, datos.tamano) : 1;
  const rango = datos ? rangoMostrado(datos) : { desde: 0, hasta: 0 };
  const filtrando = hayFiltrosActivos(controles);

  const vacio = datos && usuarios.length === 0 && !primeraCarga;
  const contenidoVacio = errorListado && !datos ? (
    <EstadoVacio
      icono={<RefreshCw className="h-5 w-5" aria-hidden />}
      titulo="No fue posible cargar los usuarios"
      mensaje={errorListado.mensaje}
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
      mensaje="Ningún usuario coincide con los filtros aplicados."
      accion={
        <Button size="sm" variant="flat" onPress={limpiarFiltros}>
          Limpiar filtros
        </Button>
      }
    />
  ) : (
    <EstadoVacio
      icono={<Users className="h-5 w-5" aria-hidden />}
      titulo="Todavía no hay usuarios"
      mensaje="Crea la primera cuenta de administrador o de personal."
    />
  );

  const usuarioAbierto = apertura && apertura.tipo !== "crear" ? apertura.usuario : null;

  return (
    <section className="flex flex-col gap-4" aria-label="Usuarios">
      <Card className={SUPERFICIE} shadow="none">
        <CardBody className="p-4 md:p-5">
          <BarraFiltros
            controles={controles}
            cambiar={cambiarControles}
            roles={listaRoles}
            catalogo={catalogo}
            alAgregar={() => {
              setApertura({ tipo: "crear", clave: Date.now() });
              setAbierta(true);
            }}
          />
        </CardBody>
      </Card>

      <Card className={SUPERFICIE} shadow="none">
        <div className="flex items-center justify-between gap-3 border-b border-default-100 px-4 py-3 md:px-5">
          <p className="text-sm text-default-500" aria-live="polite">
            {primeraCarga
              ? "Cargando usuarios…"
              : datos
                ? datos.total === 0
                  ? "0 usuarios"
                  : `Mostrando ${rango.desde}–${rango.hasta} de ${datos.total} ${datos.total === 1 ? "usuario" : "usuarios"}`
                : "Sin datos"}
          </p>
          <div className="flex items-center gap-2">
            {cargando && !primeraCarga && <Spinner size="sm" aria-label="Actualizando" />}
            <Button
              isIconOnly
              size="sm"
              variant="light"
              radius="full"
              aria-label="Volver a consultar"
              onPress={refrescar}
              isDisabled={cargando}
            >
              <RefreshCw className="h-4 w-4" aria-hidden />
            </Button>
          </div>
        </div>

        {errorListado && datos && (
          <div className="px-4 pt-3 md:px-5">
            <Alert
              color="danger"
              variant="flat"
              title="No se pudo actualizar el listado"
              description={`${errorListado.mensaje} Se muestran los últimos datos cargados.`}
              endContent={
                <Button size="sm" variant="flat" color="danger" onPress={refrescar}>
                  Reintentar
                </Button>
              }
            />
          </div>
        )}

        {primeraCarga ? (
          <EsqueletoFilas />
        ) : vacio || (!datos && errorListado) ? (
          contenidoVacio
        ) : (
          <div className={`transition-opacity duration-200 ${cargando ? "opacity-60" : "opacity-100"}`}>
            {/* Escritorio: tabla. */}
            <div className="hidden overflow-x-auto md:block">
              <Table
                aria-label="Usuarios registrados"
                removeWrapper
                classNames={{
                  th: "bg-default-100/70 text-xs uppercase tracking-wide text-default-500 first:rounded-s-none last:rounded-e-none",
                  td: "py-3 align-middle",
                  tr: "border-b border-default-100 last:border-b-0 transition-colors hover:bg-default-50/80",
                  table: "min-w-[960px]",
                }}
              >
                <TableHeader>
                  <TableColumn key="usuario">Usuario</TableColumn>
                  <TableColumn key="rol">Rol</TableColumn>
                  <TableColumn key="entidades">Entidades</TableColumn>
                  <TableColumn key="permisos">Permisos</TableColumn>
                  <TableColumn key="estado">Estado</TableColumn>
                  <TableColumn key="acceso">Último acceso</TableColumn>
                  <TableColumn key="acciones" align="end">
                    <span className="sr-only">Acciones</span>
                  </TableColumn>
                </TableHeader>
                <TableBody items={usuarios}>
                  {(usuario) => (
                    <TableRow key={usuario.id}>
                      <TableCell className="max-w-[18rem]">
                        <IdentidadUsuario usuario={usuario} esOperador={usuario.id === idOperador} />
                      </TableCell>
                      <TableCell>
                        <ChipRol codigo={usuario.codigo_rol} roles={listaRoles} />
                      </TableCell>
                      <TableCell>
                        <ListaEntidades codigoRol={usuario.codigo_rol} entidades={usuario.entidades} catalogo={catalogo} />
                      </TableCell>
                      <TableCell>
                        <ResumenPermisosUsuario codigoRol={usuario.codigo_rol} roles={listaRoles} />
                      </TableCell>
                      <TableCell>
                        <ChipEstado activo={usuario.activo} />
                      </TableCell>
                      <TableCell>
                        <span className={`whitespace-nowrap text-xs ${usuario.ultimo_acceso ? "text-default-600" : "text-default-400"}`}>
                          {formatearUltimoAcceso(usuario.ultimo_acceso)}
                        </span>
                      </TableCell>
                      <TableCell>
                        <MenuAccionesUsuario
                          usuario={usuario}
                          alElegir={(accion) => abrir(accion, usuario)}
                          puedeRestablecerLogin={puedeRestablecerLogin}
                        />
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>

            {/* Móvil: tarjetas. */}
            <ul className="flex flex-col divide-y divide-default-100 md:hidden">
              <AnimatePresence initial={false}>
                {usuarios.map((usuario) => (
                  <motion.li
                    key={usuario.id}
                    layout
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.18 }}
                    className="flex flex-col gap-3 px-4 py-4"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <IdentidadUsuario usuario={usuario} esOperador={usuario.id === idOperador} />
                      </div>
                      <MenuAccionesUsuario
                          usuario={usuario}
                          alElegir={(accion) => abrir(accion, usuario)}
                          puedeRestablecerLogin={puedeRestablecerLogin}
                        />
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <ChipRol codigo={usuario.codigo_rol} roles={listaRoles} />
                      <ChipEstado activo={usuario.activo} />
                    </div>
                    <ListaEntidades codigoRol={usuario.codigo_rol} entidades={usuario.entidades} catalogo={catalogo} />
                    <div className="flex items-center justify-between gap-2 text-xs text-default-500">
                      <ResumenPermisosUsuario codigoRol={usuario.codigo_rol} roles={listaRoles} />
                      <span className="shrink-0">{formatearUltimoAcceso(usuario.ultimo_acceso)}</span>
                    </div>
                  </motion.li>
                ))}
              </AnimatePresence>
            </ul>
          </div>
        )}

        {datos && datos.total > 0 && (
          <div className="flex flex-col items-center justify-between gap-3 border-t border-default-100 px-4 py-3 sm:flex-row md:px-5">
            <Select
              aria-label="Usuarios por página"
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
                aria-label="Páginas de usuarios"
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
      </Card>

      {/* Formularios: se montan por apertura para empezar siempre limpios. */}
      {apertura?.tipo === "crear" && (
        <ModalCrearUsuario
          key={apertura.clave}
          abierto={abierta}
          alCerrar={cerrar}
          alCrear={(creado) => void trasCrear(creado)}
          alRefrescar={refrescar}
          manejar={manejar}
          roles={roles.estado === "listo" ? roles.datos : null}
          catalogo={catalogo}
        />
      )}
      {usuarioAbierto && apertura?.tipo === "detalle" && (
        <PanelDetalleUsuario
          key={apertura.clave}
          abierto={abierta}
          usuario={usuarioAbierto}
          esOperador={usuarioAbierto.id === idOperador}
          alCerrar={cerrar}
          alDesaparecer={refrescar}
          manejar={manejar}
          roles={listaRoles}
          catalogo={catalogo}
        />
      )}
      {usuarioAbierto && apertura?.tipo === "editar" && (
        <ModalEditarUsuario
          key={apertura.clave}
          abierto={abierta}
          usuario={usuarioAbierto}
          alCerrar={cerrar}
          alGuardar={trasGuardar}
          alRefrescar={refrescar}
          manejar={manejar}
          roles={roles.estado === "listo" ? roles.datos : null}
        />
      )}
      {usuarioAbierto && apertura?.tipo === "entidades" && (
        <ModalEntidadesUsuario
          key={apertura.clave}
          abierto={abierta}
          usuario={usuarioAbierto}
          alCerrar={cerrar}
          alGuardar={trasGuardar}
          alRefrescar={refrescar}
          manejar={manejar}
          catalogo={catalogo}
        />
      )}
      {usuarioAbierto && apertura?.tipo === "contrasena" && (
        <ModalContrasenaUsuario
          key={apertura.clave}
          abierto={abierta}
          usuario={usuarioAbierto}
          alCerrar={cerrar}
          alGuardar={trasGuardar}
          alRefrescar={refrescar}
          manejar={manejar}
        />
      )}
      {usuarioAbierto && apertura?.tipo === "restablecer-login" && (
        <ModalRestablecerLogin
          key={apertura.clave}
          abierto={abierta}
          objetivo={usuarioAbierto}
          alCerrar={cerrar}
          alRestablecer={trasGuardar}
          alRefrescar={refrescar}
          manejar={manejar}
        />
      )}
      {usuarioAbierto &&
        (apertura?.tipo === "activar" || apertura?.tipo === "desactivar" || apertura?.tipo === "revocar") && (
          <ModalConfirmarAccion
            key={apertura.clave}
            abierto={abierta}
            usuario={usuarioAbierto}
            accion={apertura.tipo}
            alCerrar={cerrar}
            alGuardar={trasGuardar}
            alRefrescar={refrescar}
            manejar={manejar}
          />
        )}
    </section>
  );
}

