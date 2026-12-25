# Guía del proyecto

Kioku ("memoria" en japonés) es un lector de cómics y manga de escritorio, local y rápido. Rust + Tauri 2 en el motor;
React + TypeScript en la interfaz.

La persona dueña del proyecto está aprendiendo Rust: explica los conceptos nuevos
de forma sencilla y en español.

## Estructura

| Ruta | Responsabilidad |
|---|---|
| `crates/core` | Modelos y reglas puras. No depende de Tauri ni de la interfaz. En `messages.rs`, todo lo que dice el motor |
| `crates/formats` | Lee cada formato mediante el trait `ComicSource` |
| `crates/imaging` | Reduce páginas a portadas |
| `crates/library` | Biblioteca y progreso en SQLite, su copia de seguridad, y archivos en carpetas |
| `src-tauri` | Ventana, comandos y protocolo `comic://` que sirve páginas y portadas |
| `src-tauri/installer-hooks.nsh` | Añadidos al instalador de Windows |
| `scripts` | Tareas de mantenimiento |
| `ui` | Interfaz React. Habla con Rust solo a través de `ui/src/engine.ts` |
| `ui/src/navigation` | Historial de Atrás y Adelante, y las teclas y botones que lo recorren |
| `ui/src/i18n` | Textos de la interfaz, una carpeta por idioma |
| `ui/src/welcome` | Tutorial de la primera vez |
| `ui/src/library` | Biblioteca: cuadrícula, lista, el tablero (`bento/`), la estantería (`shelf/`) y las tarjetas de cultura (`culture/`) |
| `ui/src/reader` | Lector: vista plana y, en `book/`, el libro en WebGL2 |
| `ui/src/window` | Pantalla completa y cierre ordenado |
| `ui/src/settings`, `ui/src/theme` | Ajustes, Configuración y los cuatro temas. En `data/`, carpetas, copias y espacio |
| `ui/src/controls`, `ui/src/styles` | Controles compartidos y estilos por zonas |

## Reglas de arquitectura

- Las dependencias van hacia dentro: `ui` → `src-tauri` → `crates/*` → `core`.
- Cada formato implementa un trait común; añadir uno no debe cambiar los demás.
- En PDF, una página que solo es un JPEG se entrega tal cual; las demás se dibujan con
  `hayro` (versión fija) y viajan en BMP, porque comprimirlas tarda más que dibujarlas.
- Los PDF se leen en otro proceso (`pdf_worker.rs`), que es el mismo ejecutable con la
  memoria limitada: uno malicioso solo se lleva por delante ese proceso.
- Un PDF se proyecta con `mmap` en vez de cargarse entero, pero solo dentro de ese otro
  proceso: si se desconecta una memoria USB, Windows cierra el lector y no la aplicación.
  Mientras está abierto, ningún programa puede modificarlo.
- En un RAR o 7Z sólido cada página depende de las anteriores: `solid.rs` continúa la
  lectura en marcha y guarda las últimas. Evita recorridos que salten hacia atrás.
- No uses código de UnRAR: su licencia no es libre y ha tenido fallos de seguridad.
- Nunca cargues todas las páginas en memoria. Las cachés tienen un límite.
- El trabajo pesado no se ejecuta en el hilo de la ventana, y `Turns` limita cuánto hay a
  la vez.
- Cerrar la ventana espera (`closing.rs`): la interfaz guarda lo pendiente (`useBeforeClosing`) y pregunta si
  algo se perdería (`useClosingDoubt`); luego `AppState::shut_down` detiene lo que haya y cierra la base de
  datos. Todo tiene un límite de tiempo, y repetirlo no hace nada. Si Windows se apaga, solo se ejecuta esto último.
- Lo que se importe o escriba y no deba quedar a medias lleva un `ImportPermit` o el candado `writing`: así el
  cierre lo espera. Mientras un diálogo está abierto no hay nada a medias (`start_choosing` y `begin`).
- El proceso que lee los PDF termina en cuanto se cierra su entrada, aunque esté dibujando: nunca queda suelto.
- La interfaz no envía rutas de archivos: abre lo elegido en el diálogo del sistema,
  lo recibido al arrancar, lo soltado en la ventana (`dropping.rs`) o lo ya guardado.
- Para cambiar la base de datos, añade un paso al final de `MIGRATIONS`
  (`crates/library/src/schema.rs`); no edites los anteriores. Antes de actualizar se guarda una
  copia junto a la original.
- El modo de lectura es de cada cómic: manda lo elegido, luego lo que dice su archivo y al
  final lo general. Nunca se hereda de la carpeta ni de otro cómic.
- Lo que parece manga por su carpeta o su nombre (`ui/src/library/manga.ts`) solo se propone: quien
  decide es la persona.
- «Leído» se guarda (`finished`); no se deduce de la página en la que se quedó. Es llegar al final
  leyendo, o quedarse allí un rato si se llegó de un salto (`createEnding`, `progress.ts`).
- Lo que guarde de la persona una columna nueva va también en la copia (`backup.rs`); una prueba
  lo recuerda. La copia se lee como un archivo ajeno: se comprueba todo, y no se llama a una carpeta
  de red sin avisar antes.
- Un archivo falta (`lost`) solo si su unidad responde (`presence.rs`). Nada se quita de la
  biblioteca por no estar. Lo que alguien quitó no vuelve con una revisión (`removed_files`).
- Las carpetas se revisan a petición; no hay nada vigilándolas en segundo plano.
- Un cómic es un archivo o una carpeta de imágenes (`is_comic_folder` decide cuáles).
  Se reconoce por su ruta y, si se movió, por la huella de su contenido.
- Los datos descriptivos salen, por este orden, de la corrección a mano, `ComicInfo.xml` y
  el nombre (`crates/core/src/naming.rs`). Importar nunca pisa una corrección.
- Las portadas son caché: se pueden borrar y se vuelven a crear. De una cubierta desplegada se
  guarda solo la tapa (`front_of`), que en un manga está a la izquierda del lomo.
- Las medidas de una imagen son las que se ven: `dimensions` cuenta con la orientación que anotan las
  cámaras, igual que la ventana al dibujarla.
- Las páginas se descomprimen y reducen en otro hilo (`ui/src/pageWorker.ts`), a través de
  `pageImages.ts`. En el de la ventana, cada una causaría un tirón. Ese hilo se renueva cada
  cierto número de páginas: si no, retendría los archivos ya leídos.
- Las páginas se dibujan con `PageCanvas` al tamaño visible. Con `<img>`, el navegador
  guardaría cada una a tamaño original (hasta 50 MB).
- La vista vertical (`ui/src/reader/strip/`) corta cada página en trozos y dibuja solo los
  cercanos: una tira entera ocuparía decenas de megas y no cabe en una textura. Los bordes caen
  en puntos enteros de la pantalla, o se vería la unión.
- Los márgenes (`ui/src/pageShape.ts`) y las viñetas (`ui/src/pagePanels.ts`) se calculan sobre
  una copia pequeña, en el hilo de las páginas. Ante la duda no se recorta ni se inventa nada.
  Si cambias las viñetas, compruébalo con páginas reales: las de prueba son demasiado limpias.
- En vertical, haber terminado es llegar al final de la tira, no ver la última página.
- El texto de un PDF lo lee el proceso aislado; buscar en él ocurre en la interfaz (`text.ts`).
- El libro (`ui/src/reader/book/`) se separa en forma (`geometry.ts`), caras (`pages.ts`), paso
  de hoja (`turn.ts`), texturas, dibujo, detalle en movimiento (`detail.ts`) y `stage.ts`, que los une. Solo `BookView.tsx` y
  `BookControls.tsx` conocen React. Recibe y avisa de lo mismo que `Stage`.
- El grosor, el canto y la tapa salen de `binding.ts`: lo que está más abajo se ve más pequeño, y sin
  compensarlo las páginas de un tomo grueso lo taparían.
- El libro dibuja solo cuando algo cambia (salvo las luces vivas, que se detienen sin actividad) y guarda como mucho ocho páginas. Las imágenes se
  envían a la tarjeta gráfica cuando no hay movimiento.
- Con luz neutra, una página plana debe verse con los colores exactos del archivo.
- No uses `discard` en el sombreador del libro: la tarjeta deja de saltarse lo tapado, y dibujar
  llega a costar un 50 % más. Mide en la tarjeta gráfica antes y después de cambiar un efecto.
- La portada que viaja entre la biblioteca y el libro va fuera de React (`flight.ts`) y busca su
  sitio por `data-cover`. La biblioteca solo convive con el lector mientras dura el viaje. Cualquier
  gesto salta la animación.
- `additionalBrowserArgs` (`tauri.conf.json`) limita la memoria gráfica. Sustituye a los argumentos que
  pone Tauri, por eso los repite: si se actualiza, compruébalos en `wry`.
- La pantalla completa cambia siempre a través de `changeScreen`: así el lector devuelve la
  ventana a como estaba.
- Las listas largas se muestran virtualizadas con `VirtualGrid` (solo las filas visibles).
- En el Bento, `bento/layout.ts` coloca y `bento/content.ts` elige qué se ve; ninguno conoce
  React. La posición es absoluta para dibujar solo las tarjetas visibles.
- En la estantería, `shelf/groups.ts` elige qué va junto y `shelf/boards.ts` lo coloca; ninguno
  conoce React. El color de cada lomo sale de su portada, se calcula una vez y se guarda.
- El orden a mano es de cada colección (`by_hand` y `position`). Dejar de usarlo no lo borra.
- Las distribuciones Bento guardan solo las tarjetas elegidas; el resto de la biblioteca se
  reparte solo. Van en SQLite para que se vayan con su cómic o su colección.
- Buscar (`search.ts`), filtrar (`filters.ts`), agrupar y ordenar ocurre en la interfaz, en
  `ui/src/library`, sobre la lista completa que ya tiene; Rust solo guarda los cambios.
- Un filtro nuevo es un criterio más en `filters.ts`: el panel y los recuentos salen solos.
- Las acciones sobre cómics reciben una lista y se guardan todas o ninguna (`for_each`).
- El orden de los tomos está en `ui/src/library/series.ts`. Si no está claro, no propone nada.
- Se cambia de lugar siempre a través de `navigation`: así Atrás recupera la búsqueda y la
  posición. Quien use `Esc` llama a `preventDefault`, para que no suba además un nivel.
- Las listas son una sola parada de Tab; dentro se usan las flechas (`roving.ts`).
- Los controles del lector no tapan la página en ventana: ocupan su propia barra.
- Configuración guarda al momento y se deshace con `useUndo.ts`, que compara todo lo guardado antes y
  después. No añadas botones de "Aplicar".
- Ningún texto que se vea va escrito en un componente: sale de `t` (`ui/src/i18n`) y, en el motor, de
  `messages.rs`. Una prueba busca los sueltos y los que falten por traducir.
- `t` se lee al dibujar. En una constante de módulo o dentro de un `useMemo` se quedaría en el idioma anterior:
  guarda la clave y tradúcela al mostrarla.
- Se sigue el idioma de Windows (español, o inglés para los demás) hasta que alguien elige uno.
- Las tarjetas de cultura (`culture/`) van detrás de las que colocó la persona y nunca al buscar, filtrar u
  organizar. No se guardan. Una ficha nueva necesita sus datos en `figures.ts`, contrastados con una fuente, y un
  texto propio en cada idioma. Sin imágenes ajenas ni citas largas.
- Lo que se guarda en este equipo pasa por `ui/src/stored.ts`: así se entera quien lo muestra y se
  puede deshacer. Una preferencia nueva va también en `PORTABLE` (`settings/data/preferences.ts`).
- La vista, el sentido y el recorte de márgenes se guardan por cómic; el resto de ajustes, por
  equipo.
- Los ajustes están en `ui/src/settings/settings.ts`: tipos, valores iniciales y lectura
  tolerante a datos dañados. Al añadir uno, inclúyelo en su prueba de ida y vuelta. `ui/src/theme/apply.ts` los convierte en variables CSS.
- Los tamaños de letra y los anchos con texto van en `rem`: la persona puede agrandar los textos.
- Los colores de los temas están en `ui/src/styles/themes.css`; no escribas colores sueltos.
  Todo texto debe alcanzar un contraste de 4,5 en los cuatro temas.
- Lo que se mueve detrás del cristal obliga a repetirlo entero: el fondo avanza a pasos, no a cada refresco.
- El cristal (`backdrop-filter`) se usa en paneles, nunca en cada tarjeta. El relieve, solo en
  controles y siempre con borde.
- Las acciones del lector se declaran en `ui/src/reader/shortcuts.ts`; así son configurables. Su botón
  enseña la tecla con `withKey`.
- Una opción entre varias se elige con `Choice`; una lista del sistema, con `Select`; lo que se usa
  poco se pliega con `Fold`. Todo control distingue señalado, pulsado y con foco.
- Avisar a la ventana es caro: agrupa los avisos frecuentes.

## Seguridad de archivos

- Los cómics originales se abren en solo lectura. Nunca se modifican.
- Un archivo dañado produce un error claro, no un cierre: sin `unwrap()` sobre datos externos.
- Los errores del sistema se muestran con `io_reason` (`crates/core`): Rust los da en inglés y sin explicar.
- El único código `unsafe` está en `src-tauri/src/memory.rs`. No añadas más sin justificarlo.
- Valida las rutas internas y limita tamaño y número de entradas al descomprimir.
- La lectura es local. No envíes archivos ni metadatos a Internet.
- Concede a la ventana solo los permisos de Tauri que necesite.

## Convenciones

- Código e identificadores en inglés; comentarios y documentación en español. El `README.md`, en inglés.
- La interfaz está en español e inglés. Cada texto nuevo va en los dos.
- Versiones estables y dependencias justificadas, con licencia compatible con MIT (nada de
  GPL ni AGPL). Conserva los archivos `lock`.
- Los iconos son de Lucide y acompañan a un texto; si solo se ve el icono, el botón lleva
  `aria-label` y `title`.
- Las animaciones son breves y respetan el ajuste de movimiento (`data-motion`), que por
  defecto sigue al sistema.
- Folio (referencia visual) no tiene licencia: no copies su código, texturas ni imágenes. El
  plan del rediseño está en `docs/REDISENO.md`.
- Sin botones decorativos ni datos simulados presentados como funciones terminadas.
- No sobrescribas código funcional ni hagas cambios destructivos sin autorización.

## Comandos

| Comando | Qué hace |
|---|---|
| `pnpm install` | Instala las dependencias de la interfaz |
| `pnpm app` | Abre la aplicación en modo desarrollo |
| `pnpm app:build` | Genera el ejecutable y el instalador |
| `pnpm notices` | Actualiza las licencias de terceros; hazlo si cambian las dependencias |
| `cargo test --workspace` | Ejecuta las pruebas de Rust |
| `cargo clippy --workspace --all-targets -- -D warnings` | Busca errores comunes |
| `cargo fmt --all --check` | Comprueba el formato |
| `pnpm build:ui` | Comprueba los tipos y compila la interfaz |
| `pnpm test:ui` | Ejecuta las pruebas de la interfaz |

Los cinco últimos deben pasar antes de cada commit. Los cambios visibles se
comprueban además en la ventana real.

## Commits

- Uno por cada cambio importante, pequeño y funcional. Mensajes en español:
  `feat:`, `fix:`, `docs:`, `test:`, `refactor:`, `chore:`.
- El autor es la identidad de Git ya configurada. Si Claude participó, el mensaje
  termina con su línea `Co-Authored-By`. No atribuyas commits a quien no participó.
- No subas a GitHub (`push`) sin que se pida.
