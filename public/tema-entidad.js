// Paleta de la entidad y preferencias visuales antes del primer dibujo.
//
// Se carga desde el <head> para que la aplicación no aparezca con los colores
// de otra entidad (o con el fondo equivocado) y luego cambie: al iniciar
// sesión, al recargar y al navegar. Después de hidratar mandan
// `components/tema/tema-entidad.tsx` y `components/tema/fondo-aplicacion.tsx`.
//
// Va en public/ y no en un módulo porque tiene que ejecutarse antes que React.
// Si cambian las claves de almacenamiento, los códigos, los estilos o los
// tonos, hay que tocarlo aquí también: `src/lib/tema/entidad/tema-entidad.test.ts` y
// `src/lib/tema/preferencias/preferencias.test.ts` lo comprueban.
(function () {
  var CLAVE = "one2notify.entidad_operacion";
  var CODIGOS = ["one2credit", "horizonte", "coopreser"];
  var POR_DEFECTO = "one2credit";
  var ESTILOS = { adminlte: "oscura", tabler: "clara", gentelella: "oscura", sufee: "oscura" };
  var TONO = /^(gris-claro|azul-claro|gris-oscuro)-[0-4]$/;
  // Preferencias por defecto (PREFERENCIAS_POR_DEFECTO en src/lib/tema/preferencias/preferencias.ts):
  // fondo neutro gris claro, sin video ni estilo. Y su fondo para el acceso.
  var PREFERENCIAS_POR_DEFECTO = { video: false, fondo: "gris-claro-1", estilo: null };
  var ACCESO_POR_DEFECTO = { claro: "#f2f3f5", oscuro: "#2e3135" };
  var raiz = document.documentElement;
  try {
    var codigo = window.sessionStorage.getItem(CLAVE);
    var entidad = CODIGOS.indexOf(codigo) >= 0 ? codigo : POR_DEFECTO;

    // Preferencias: dentro del menú principal. Las de la cuenta en sesión o,
    // si no tiene guardadas (o se entra con API Key), las predeterminadas.
    var usuario = null;
    try {
      usuario = JSON.parse(window.sessionStorage.getItem("one2notify.usuario") || "null");
    } catch (e) {
      usuario = null;
    }
    if (window.location.pathname.indexOf("/main-menu") === 0) {
      // Barra lateral abierta o cerrada (src/components/sidenav/estado-barra.ts).
      try {
        var barra = window.localStorage.getItem("one2notify.barra_lateral");
        raiz.setAttribute("data-barra-lateral", barra === "abierta" ? "abierta" : "cerrada");
      } catch (e) {
        // Sin almacenamiento queda cerrada (el ancho por defecto del CSS).
      }
      var prefs = null;
      if (usuario && usuario.id && !window.localStorage.getItem("api_key")) {
        try {
          var copia = JSON.parse(window.sessionStorage.getItem("one2notify.preferencias") || "null");
          prefs = copia && copia.usuarioId === usuario.id
            ? copia.preferencias
            : JSON.parse(window.localStorage.getItem("one2notify.preferencias." + usuario.id) || "null");
        } catch (e) {
          prefs = null;
        }
      }
      if (!prefs || typeof prefs !== "object") prefs = PREFERENCIAS_POR_DEFECTO;
      var estilo = ESTILOS.hasOwnProperty(prefs.estilo) ? prefs.estilo : null;
      var video = estilo ? false : typeof prefs.video === "boolean" ? prefs.video : PREFERENCIAS_POR_DEFECTO.video;
      raiz.setAttribute("data-video", video ? "on" : "off");
      if (estilo) {
        raiz.setAttribute("data-estilo", estilo);
        raiz.setAttribute("data-barra", ESTILOS[estilo]);
        // Con un estilo, el color por entidad queda bloqueado.
        entidad = POR_DEFECTO;
      } else if (!video) {
        raiz.setAttribute("data-fondo", TONO.test(prefs.fondo) ? prefs.fondo : PREFERENCIAS_POR_DEFECTO.fondo);
      }
    }
    // Acceso: fondo de la última cuenta que entró (sin datos de la cuenta) o,
    // si no hay nada guardado, el de las preferencias por defecto.
    // Ver `src/components/autenticacion/fondo-acceso.tsx`.
    if (window.location.pathname.indexOf("/main-menu") !== 0) {
      var acceso = null;
      try {
        acceso = JSON.parse(window.localStorage.getItem("one2notify.fondo_acceso") || "null");
      } catch (e) {
        acceso = null;
      }
      var HEX = /^#[0-9a-fA-F]{6}$/;
      if (acceso && acceso.tipo === "video") {
        raiz.setAttribute("data-fondo-acceso", "video");
      } else {
        var valido = acceso && acceso.tipo === "color" && HEX.test(acceso.claro) && HEX.test(acceso.oscuro);
        var colores = valido ? acceso : ACCESO_POR_DEFECTO;
        raiz.setAttribute("data-fondo-acceso", "color");
        raiz.style.setProperty("--acceso-claro", colores.claro);
        raiz.style.setProperty("--acceso-oscuro", colores.oscuro);
      }
    }
    raiz.setAttribute("data-entidad", entidad);
  } catch (e) {
    // Sin almacenamiento se queda la paleta por defecto del CSS.
  }
})();
