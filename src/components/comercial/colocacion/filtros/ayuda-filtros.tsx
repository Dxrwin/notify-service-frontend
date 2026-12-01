"use client";

// «Cómo usar los filtros», junto a «Consultar». En escritorio es un popover;
// en móvil, un diálogo con título, cierre y foco contenido. No depende del
// hover: se abre con clic, Enter o Espacio; Escape cierra y el foco vuelve al
// botón (ambos componentes de HeroUI lo hacen con react-aria).
import React from "react";
import {
  Button,
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@heroui/react";
import { HelpCircle } from "lucide-react";
import { useEsEscritorio } from "../../hooks/use-en-pantalla";

interface Punto {
  titulo: string;
  texto: string;
}

const SECCIONES: { titulo: string; puntos: Punto[] }[] = [
  {
    titulo: "Filtros de la consulta",
    puntos: [
      {
        titulo: "Periodo y agrupación",
        texto: "El periodo elige la ventana y la agrupación sus puntos: trimestre por meses compara los meses del trimestre; mes por días muestra cada día.",
      },
      {
        titulo: "Calendario o rango exacto",
        texto: "Un periodo anterior se elige con su año, mes, semana o trimestre. El rango exacto usa dos fechas incluidas. No se mezclan. En Periodo, «Cosechas» consulta las fechas de una cosecha configurada (una en curso llega hasta hoy).",
      },
      {
        titulo: "Criterio de fecha",
        texto: "Desembolso cuenta cada crédito por su fecha de desembolso, aunque hoy ya esté pagado. Creación estudia la originación.",
      },
      {
        titulo: "Estados, asesor y universidad",
        texto: "El estado es el estado actual del crédito. Con asesor y universidad a la vez se ven los créditos que cumplen ambos.",
      },
      {
        titulo: "Consultas anuales",
        texto: "Un año puede tardar más: verás las páginas leídas y el tiempo. Cancelar deja de esperar sin borrar lo que ya ves.",
      },
    ],
  },
  {
    titulo: "Casos de uso",
    puntos: [
      {
        titulo: "¿Cuánto colocó un asesor este mes?",
        texto: "Periodo Mes, elige el mes y pulsa el asesor en «Reparto de créditos»: la tabla muestra sólo sus créditos y puedes exportarlos.",
      },
      {
        titulo: "¿Qué créditos entraron en octubre?",
        texto: "Pulsa octubre en la gráfica: la tabla cambia a ese mes sin perder la gráfica. «Ver todo el rango» vuelve al periodo completo.",
      },
      {
        titulo: "Ver todos los asesores o universidades",
        texto: "En «Reparto de créditos» usa «Ver lista completa»: muestra todos, con valor, créditos con importe y ticket promedio, y permite buscar y ordenar.",
      },
      {
        titulo: "Revisar los primeros créditos del periodo",
        texto: "En la tabla cambia el orden a «Más antiguos» (lo ordena el servidor) y elige cuántas filas ver (10, 25 o 50).",
      },
      {
        titulo: "Filtrar la tabla por columna",
        texto: "Asesor, universidad y estado filtran sólo la tabla y su exportación. El estado se elige entre los ya consultados; para otros estados, elígelos arriba y consulta.",
      },
    ],
  },
  {
    titulo: "Datos guardados",
    puntos: [
      {
        titulo: "Versiones de los datos",
        texto: "Los datos reutilizados indican cuándo se actualizaron y hasta cuándo se guardan. «Actualizar datos» prepara otra versión y mantiene la anterior a la vista mientras tanto.",
      },
    ],
  },
  {
    titulo: "Si algo no carga",
    puntos: [
      {
        titulo: "Un componente marcado en rojo",
        texto: "Ese componente falló; el resto sigue disponible. Sólo se reintenta solo cuando el servidor lo permite. Usa su botón de recarga (flecha circular) o «Reintentar todos» en el aviso de arriba.",
      },
      {
        titulo: "«Reintentando (1 de 3)»",
        texto: "El servidor indicó que se puede repetir y se está reintentando sola, con la espera que él pide. No hace falta hacer nada.",
      },
      {
        titulo: "«Sin nombre disponible» u «Opción ambigua»",
        texto: "El servidor no pudo resolver el nombre de ese asesor o universidad: se muestra su código con el motivo. El crédito y su importe siguen contando.",
      },
      {
        titulo: "«Servidor ocupado»",
        texto: "El servidor está atendiendo otras consultas. Se reintenta solo cuando él lo indica.",
      },
      {
        titulo: "«Los datos guardados vencieron»",
        texto: "La versión preparada caducó. Se prepara de nuevo sola; si estabas exportando, vuelve a exportar cuando termine.",
      },
      {
        titulo: "Sin conexión o pestaña oculta",
        texto: "La carga se pausa y continúa al volver. Si un componente quedó con error, recárgalo.",
      },
      {
        titulo: "Si nada de esto funciona",
        texto: "Pulsa «Actualizar datos». Si sigue fallando, prueba más tarde o elige otra entidad en la cabecera.",
      },
    ],
  },
];

function Contenido() {
  return (
    <div className="flex flex-col gap-5 text-sm">
      {SECCIONES.map((seccion) => (
        <section key={seccion.titulo} className="flex flex-col gap-2.5">
          <h5 className="text-xs font-semibold uppercase tracking-wide text-default-500">{seccion.titulo}</h5>
          <ul className="flex flex-col gap-3">
            {seccion.puntos.map((punto) => (
              <li key={punto.titulo} className="flex flex-col gap-0.5">
                <span className="font-medium">{punto.titulo}</span>
                <span className="text-default-600">{punto.texto}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

const TITULO = "Cómo usar los filtros";

export function AyudaFiltros() {
  const escritorio = useEsEscritorio();
  const [abierta, setAbierta] = React.useState(false);

  const boton = (
    <Button
      type="button"
      radius="full"
      variant="light"
      startContent={<HelpCircle className="h-4 w-4" aria-hidden />}
      aria-haspopup="dialog"
      aria-expanded={abierta}
      onPress={escritorio ? undefined : () => setAbierta(true)}
    >
      <span className="hidden sm:inline">{TITULO}</span>
      <span className="sm:hidden">Ayuda</span>
    </Button>
  );

  if (escritorio) {
    return (
      <Popover placement="bottom-end" isOpen={abierta} onOpenChange={setAbierta} showArrow>
        <PopoverTrigger>{boton}</PopoverTrigger>
        <PopoverContent className="max-w-md p-0" aria-labelledby="titulo-ayuda-filtros">
          <div className="flex max-h-[70vh] flex-col gap-3 overflow-y-auto p-4">
            <h4 id="titulo-ayuda-filtros" className="text-base font-semibold">
              {TITULO}
            </h4>
            <Contenido />
          </div>
        </PopoverContent>
      </Popover>
    );
  }

  return (
    <>
      {boton}
      <Modal isOpen={abierta} onOpenChange={setAbierta} placement="bottom-center" scrollBehavior="inside" size="full">
        <ModalContent>
          {(cerrar) => (
            <>
              <ModalHeader>{TITULO}</ModalHeader>
              <ModalBody>
                <Contenido />
              </ModalBody>
              <ModalFooter>
                <Button radius="full" color="primary" onPress={cerrar}>
                  Entendido
                </Button>
              </ModalFooter>
            </>
          )}
        </ModalContent>
      </Modal>
    </>
  );
}
