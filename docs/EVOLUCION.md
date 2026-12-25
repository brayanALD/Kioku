# Evolución de Kioku tras la auditoría

Diagnóstico y plan a partir de la auditoría independiente del 24-12-2026 (Kioku 0.10.0,
commit `0b94f90`) y de la comparación con Folio.

**Estado:** plan aprobado el 25-12-2026, con las seis decisiones de la sección 9. Las ocho
fases están terminadas; resultados en las secciones 10 a 16.

## 1. Cómo se ha comprobado

Se leyeron el informe, sus anexos, las 97 capturas y los guiones de prueba, y se buscó cada
problema en el código. Cada causa lleva una de estas marcas:

- **Medida:** reproducida con una prueba propia, fuera del proyecto.
- **Leída:** el código lo hace de forma inequívoca.

Punto de partida: 77 pruebas de Rust y 65 de la interfaz, todas correctas.

### Límites de la propia auditoría

- `k53-libro-vela`, `k54-libro-ventana`, `k55-libro-lampara` y `k56-libro-girando` son la misma
  imagen, y muestran la biblioteca, no el libro. Las luces solo se ven en `k54-libro-vela`,
  `k55-libro-ventana` y `k56-libro-lampara`.
- `k23` y `k24` son idénticas, y `k52` es en realidad la vela.
- Folio se probó en 603 × 772 y Kioku en 1200 × 800: sus tiempos no son comparables sin reservas.

## 2. Causas demostradas

### P01 · El manga se contagia (medida)

`reading_mode` (`crates/library/src/reading.rs`) busca, si un cómic no tiene modo propio, el del
último leído **en su carpeta**. Y al importar, `register` (`src-tauri/src/state.rs`) guarda el
manga detectado como si la persona lo hubiera elegido. La prueba encontró además algo que el
informe no recoge:

| Paso | Resultado |
|---|---|
| Carpeta con un manga detectado, un PDF y un CBT | Los dos últimos se abren como manga |
| En el PDF se elige solo «Dos páginas» | Queda guardado como manga **propio** del PDF |
| Se apaga el manga en el PDF | Cambia también el CBT, que nadie ha tocado |

El segundo paso convierte el contagio en permanente. No basta con quitar la detección: hay que
distinguir lo **detectado** de lo **elegido** y dejar de mirar la carpeta.

### P02 · Los PDF grandes no abren (medida)

No es por dibujar páginas ni por la caché. `PdfSource::open` lee el archivo en un búfer que
crece duplicándose: para pasar de 512 MB necesita a la vez el búfer viejo y uno de 1.024 MB. Son
1.536 MB, justo el límite del proceso lector. Por eso falla cualquier PDF de más de 512 MB,
aunque el máximo anunciado sea 1 GB.

Prueba con los PDF de la auditoría y el mismo límite de 1.536 MB:

| Archivo | Ahora | Reservando el tamaño exacto | Proyectando el archivo |
|---|---|---|---|
| 171 MB | 308 ms · pico 386 MB | 88 ms · 163 MB | 1 ms · 1 MB |
| 341 MB | 746 ms · pico 771 MB | 195 ms · 326 MB | 2 ms · 1 MB |
| 682 MB | **error** | 527 ms · 653 MB | 3 ms · 2 MB |

Tiempo de abrir el documento y memoria privada. Leer 40 páginas repartidas cuesta 52–63 ms en
memoria y 94–104 ms proyectando (unos 2 ms por página). Con solo 256 MB permitidos, el de 682 MB
sigue abriendo. Falta medir la aplicación completa y archivos de más de 1 GB.

El texto «out of memory» viene de la biblioteca estándar de Rust: `ComicError::Io` muestra tal
cual cualquier error del sistema. Puede pasar con otros errores, no solo con este.

### Las demás

| ID | Causa | Cómo |
|---|---|---|
| P03 | Solo hay vistas de páginas sueltas. El ajuste inicial, «Página entera», reduce 9.000 px de alto a la ventana | Leída |
| P04 | Ninguna tecla vuelve atrás fuera del lector; no existe un historial de lugares | Leída |
| P05 | La zona de lectura ocupa toda la ventana y las barras flotan encima | Leída |
| P06 | La barra no muestra el ajuste. Además, con páginas verticales «Entera» y «Alto» dan la misma imagen (`k44-2` y `k44-4` son idénticas): pulsar `A` parece no hacer nada | Medida |
| P07 | La biblioteca no comprueba si los archivos existen. Reimportar sí los reconoce por su huella (hay prueba automática), pero la interfaz no lo dice | Leída |
| P08 | Una sola opción gobierna el deslizamiento y el giro de la hoja, y «Como el resto» sigue a Windows. Para girar hojas hay que elegir «Deslizar» | Leída |
| P09 | `turn()` no hace nada si no hay página siguiente. No existe el orden dentro de una serie | Leída |
| P10 | La cabecera es una fila que salta de línea sin control sobre qué salta | Leída |
| P11 | Bento y Cuadrícula usan `LayoutDashboard` y `LayoutGrid`: cuatro cuadros los dos | Leída |
| P12 | La tarjeta pequeña mide 0,60 de proporción y la portada, 0,67: se recorta. Su título está oculto hasta acercar el ratón | Leída |
| P13 | `useLoupe` multiplica el zoom de toda la página por 2,4 | Leída |
| P14 | El clic divide la página en dos mitades: justo a la izquierda del centro, retrocede | Leída |
| P15 | `goTo` vacía la búsqueda en cada cambio de sección | Leída |
| P16 | Apariencia trabaja sobre un borrador; el resto de Configuración guarda al momento | Leída |
| P17 | Seis tamaños con texto más cuatro botones no caben, y el último salta de línea | Leída |
| P18 | Cada cómic son dos botones independientes; no hay movimiento con flechas | Leída |
| P19 | Abrir y registrar son la misma operación: el progreso necesita una ficha | Leída |
| P20 | La sombra del marco cae sobre el lomo y se confunde con él. La mesa es casi negra (0,05), así que ninguna luz puede iluminarla | Leída y vista |

### Hallazgos nuevos

| ID | Hallazgo | Consecuencia |
|---|---|---|
| N1 | «Leído» no es un dato: se deduce de estar en la última página. Volver a la 4 lo borra (medido; se ve entre `k66` y `k68`) | Un filtro por estado mentiría. Debe resolverse antes |
| N2 | La portada de una tira de 800 × 9000 se guarda en 53 × 600 y se amplía | Portadas borrosas en webtoon (`k04`, `k16`) |
| N3 | Una biblioteca real tiene números como «1-10», tomos repetidos en otro formato y series que mezclan volumen y número | «Siguiente tomo» no puede limitarse a sumar uno |
| N4 | En una tira de 9.000 px, recordar solo la página pierde el punto de lectura | La vista vertical debe guardar también la altura |

## 3. Matriz de seguimiento

Prioridad: crítica, alta, media o baja. Tamaño: S, M o L. La fase es la de la sección 6.

| ID | Problema | Archivos | Solución | Prioridad | Tam. | Fase | Estado |
|---|---|---|---|---|---|---|---|
| P01 | Manga heredado | `library/reading.rs`, `library/schema.rs`, `state.rs`, `Panel.tsx`, `mode.ts` | Columna aparte para lo detectado; orden: elegido, detectado, general. Sin carpeta. Botón «Aplicar a toda la serie» | Crítica | M | 2 | Resuelto |
| P02 | PDF grandes | `pdf_source.rs`, `pdf_worker.rs`, `memory.rs`, `error.rs` | Proyectar el archivo dentro del proceso lector; si no se puede, reservar el tamaño exacto. Errores siempre en español | Alta | M | 2 | Resuelto |
| N1 | «Leído» se pierde | `library/schema.rs`, `library/lib.rs`, `collections.rs`, `collection.ts` | Guardar el estado de terminado; releer no lo borra | Alta | S | 2 | Resuelto |
| P04 | Sin Atrás | nuevo `library/history.ts`, `App.tsx`, `Library.tsx`, `Reader.tsx` | Historial de lugares con teclado, ratón y botones | Alta | M | 2 | Resuelto |
| P15 | Búsqueda perdida | los de P04 | Cada entrada del historial guarda su búsqueda, filtros y posición | Media | — | 2 | Resuelto |
| P09 | Fin de tomo | nuevo `library/series.ts`, `Reader.tsx`, `App.tsx` | Tarjeta final con el siguiente; tomos anterior y siguiente en la barra | Alta | M | 2 | Resuelto |
| P05 | Controles que tapan | `Reader.tsx`, `reader.css` | En ventana, la página deja sitio a barras más finas; a pantalla completa, flotan | Media | M | 2 | Resuelto |
| P06 | Ajuste sin indicador | `Reader.tsx`, `Panel.tsx` | Botón con el nombre del ajuste y aviso breve al cambiarlo | Media | S | 2 | Resuelto |
| P08 | Giro y Windows | `preferences.ts`, `Panel.tsx`, `SettingsScreen.tsx` | Ajuste propio «Girar la hoja», y aviso con botón la primera vez | Media | S | 2 | Resuelto |
| P13 | «Lupa» | `zoom.ts`, `Reader.tsx` | Lupa circular nítida; el zoom momentáneo toma otro nombre | Baja | M | 2 | Resuelto |
| P14 | Clic central | `Stage.tsx`, `BookView.tsx` | Tres zonas: atrás, controles, adelante | Baja | S | 2 | Resuelto |
| P10 | Cabeceras | `Library.tsx`, `library.css` | Una fila siempre; lo que no cabe pasa a icono o a menú | Baja | S | 2 | Resuelto |
| P11 | Iconos iguales | `views.ts` | Icono de Bento con piezas desiguales | Baja | S | 2 | Resuelto |
| P12 | Bento recorta | `bento.css`, `BentoTile.tsx`, `layout.ts` | Portada entera y título siempre visible | Baja | M | 2 | Resuelto |
| P16 | Aplicar temas | `SettingsScreen.tsx`, `Appearance.tsx` | Todo al momento, con «Deshacer» | Baja | M | 2 | Resuelto |
| P17 | Barra de Organizar | `Organizer.tsx`, `bento.css` | Tamaños en un selector compacto; quitar siempre en la misma fila | Baja | S | 2 | Resuelto |
| P18 | Teclado | `VirtualGrid.tsx`, `ComicList.tsx`, `BentoGrid.tsx` | Una parada de Tab por lista y flechas dentro | Baja | M | 2 | Resuelto |
| P19 | Apertura externa | `App.tsx`, `state.rs` | Aviso «Añadido a tu biblioteca» con «Quitar», y ajuste para no añadir | Baja | S | 2 | Resuelto |
| P07 | Archivos perdidos | `library/lib.rs`, `commands.rs`, `ComicList.tsx`, `Details.tsx` | F2: el aviso ofrece «Localizar» o «Quitar». F6: revisión general | Media | M | 2 y 6 | Resuelto |
| N2 | Portadas de webtoon | `imaging/lib.rs`, `covers.rs` | Recortar la parte de arriba antes de reducir | Baja | S | 3 | Resuelto |
| P03 | Webtoon | nuevo `reader/strip/`, `reading.rs`, `pageWorker.ts`, `Reader.tsx` | Cuarta vista «Vertical» | Alta | L | 4 | Resuelto |
| P20 | Luces iguales | `renderer.ts`, `shaders.ts`, `look.ts` | Resuelto con la habitación iluminada | Baja | M | 5 | Resuelto |

## 4. Frente a Folio

| Aspecto | Por qué gana quien gana | Qué hará Kioku |
|---|---|---|
| Ambiente (Folio) | La pared y la mesa son claras y reciben la luz; los menús se oscurecen con ella | Mesa y fondo con materiales propios, y controles que siguen la luz |
| Libro (Folio) | Tapa con relieve, bloque de hojas visible, trasluz con la página quieta, abrir y cerrar | Tapa y lomo con el color de la portada, trasluz regulable, apertura desde la biblioteca |
| Fluidez y memoria (Kioku) | Dibuja menos y solo cuando cambia algo | Se mantiene. Cada efecto nuevo tiene un nivel de calidad y se puede apagar |
| Color fiel (Kioku) | Con luz neutra, los colores son los del archivo | Se mantiene, con prueba. El papel no se pone sobre el dibujo salvo que se pida |
| Estantería (Folio) | Es memorable, pero solo enseña un libro cada vez | Baldas con las portadas reales, para destacados y colecciones. La cuadrícula sigue siendo la vista de trabajo |
| Agrupar por estado, orden manual, copia de seguridad, ir a página (Folio) | Kioku no lo tiene | Se añaden |
| Anotaciones (Folio) | Kioku no lo tiene | Ver la decisión 5 |

Folio no tiene licencia: se estudia lo que hace, sin copiar código, texturas ni imágenes.

## 5. Arquitectura de las soluciones

**Datos.** Cada fase añade como mucho un paso a `MIGRATIONS`. El primero agrega `detected_rtl` y
`finished`. Lo que ya tiene cada cómic se conserva como elección propia, porque no se puede saber
si vino de un contagio. Una versión anterior de Kioku no abre una base de datos más nueva: por
eso se seguirá probando con otro identificador, sin tocar la biblioteca real.

**PDF.** La regla de `AGENTS.md` prohíbe `mmap` porque, al desconectar una memoria USB, Windows
cerraría la aplicación. Se escribió por un riesgo que ahora solo afecta al proceso lector, que ya
está aislado y se vuelve a crear si termina. Mientras el PDF esté abierto se impide que otro
programa escriba en él, para que la proyección no cambie. Exige un `unsafe` más, justificado, y
usar directamente `memmap2`, que ya está en `Cargo.lock` como dependencia de otra (MIT o Apache).

**Navegación.** `history.ts` será lógica pura, con pruebas: una lista de entradas con lugar,
búsqueda, filtros y desplazamiento, y una posición. Esc cierra primero lo que esté abierto y
después sube un nivel; Alt + flechas, Retroceso y los botones laterales recorren el historial. En
el lector, Atrás sale a la biblioteca y nunca pasa páginas.

**Filtros y búsqueda.** Siguen en la interfaz, sobre la lista completa que ya tiene. Un filtro es
un dato (`campo → valores`): dentro de un campo se suman y entre campos se cruzan. Las erratas
solo se buscan si no hay resultados exactos, para no perder rapidez.

**Orden de una serie.** `series.ts`: volumen, número y título, entendiendo intervalos («1-10») y
saltando el mismo tomo en otro formato. Si el orden no está claro, no propone nada.

**Vista vertical.** Un componente aparte que no toca `Stage` ni el libro. Conoce el alto de todas
las páginas por sus cabeceras y solo dibuja lo visible y una pantalla más. Las tiras se cortan en
trozos: una página de 800 × 9000 a 1.200 px de ancho ocuparía 65 MB entera.

**Libro.** La habitación es una superficie más del sombreador actual, no un motor nuevo. Se pensó
en tres niveles de calidad; al medir sobraron (sección 13).

**Copias de seguridad.** Un único archivo con progreso, marcadores, colecciones, correcciones,
distribuciones y ajustes, sin cómics. Al importar se empareja por huella y luego por ruta, se
enseña qué cambiará y se guarda antes una copia de lo actual.

## 6. Orden de trabajo

Cada paso termina con sus pruebas y su commit local. Cada fase, con un resumen y tu visto bueno.

**Fase 2 · Correcciones**

1. P01 y N1: datos de lectura, con el escenario exacto de la auditoría como prueba.
2. P02 y errores en español: 171, 341, 682 MB y uno de más de 1 GB.
3. P04 y P15: historial.
4. P09: siguiente y anterior tomo.
5. P05, P06, P14, P08, P13: controles y gestos del lector.
6. P10, P11, P12, P16, P17, P18, P19 y el aviso de P07.

**Fase 3 · Biblioteca:** filtros combinables, búsqueda por campos y con erratas, selección
múltiple y acciones en lote, tamaño de portada y salto A–Z.

**Fase 4 · Lectura:** vista vertical, ir a página, mejores miniaturas, zoom con doble clic,
recorte visual de márgenes, y búsqueda de texto en PDF que lo tengan (la biblioteca `hayro` ya
da acceso a él).

**Fase 5 · Experiencia visual:** habitación y luces (quinqué, chimenea, dos ventanas), libro con
más cuerpo, apertura y cierre, estantería y orden manual. Primero una muestra para que la veas.

**Fase 6 · Seguridad de la biblioteca:** carpetas vigiladas a petición, archivos perdidos, copia
de seguridad y espacio utilizado. Una unidad desconectada no cuenta como archivos borrados.

**Fase 7 · Pulido** y **Fase 8 · Nueva auditoría**, con los mismos guiones y cómics.

## 7. Riesgos

| Riesgo | Cómo se evita |
|---|---|
| Perder datos al migrar | Copia automática, prueba desde cada versión anterior y sobre una copia de una biblioteca real |
| Una serie manga sin datos internos abre cada tomo en occidental | «Aplicar a toda la serie», y el sentido general de Configuración |
| Desconectar un disco con un PDF abierto | Prueba con una memoria USB real antes de darlo por bueno. Si falla, se usa la reserva exacta |
| Retroceso o los botones laterales chocan con atajos propios | Si la persona asignó esa tecla, manda su elección |
| Más funciones hacen la interfaz densa | Los filtros y la selección solo ocupan sitio al usarlos |
| Los efectos restan fluidez | Límites de la sección 8 en cada paso, no al final |
| Guardar sitio a las barras reduce la página | Se mide la pérdida; a pantalla completa no hay |

## 8. Límites de rendimiento

Se medirán en el mismo equipo y con los mismos guiones. Superarlos detiene el paso.

| Medida | Auditoría | Límite |
|---|---|---|
| Arranque con 290 cómics | 2,27 s | 2,5 s |
| Primera página, PDF de 10 MB | 245 ms | 260 ms |
| Cambio de página, mediana y p95 | 14 y 22 ms | 16 y 25 ms |
| Desplazar la biblioteca, mediana | 14 ms | 16 ms |
| Reposo, biblioteca y lector | 0,0–0,1 % | 0,2 % |
| PDF de 341 MB abierto, memoria total | 1.126 MB | 700 MB |

## 9. Decisiones aprobadas

1. **Proyectar los PDF** en su proceso, lo que cambia una regla de `AGENTS.md`. Alternativa sin
   cambiarla: reservar el tamaño exacto, que abre 682 MB pero ocupa lo que pese el archivo.
2. **Sentido por cómic, sin herencia**, con «Aplicar a toda la serie» como acción expresa.
3. **Barras con sitio propio en ventana** y flotantes a pantalla completa.
4. **Apariencia al momento**, con «Deshacer», en lugar de «Aplicar».
5. **Anotaciones al final** y solo si, tras la Fase 6, siguen aportando. La auditoría las
   desaconseja en un lector de cómics; si se hacen, serán lápiz, resaltador y goma, en su propia
   tabla. *Tras la Fase 6 se decidió dejarlas fuera.*
6. **Estantería en dos dimensiones** con portadas reales, no una escena 3D como la de Folio.

## 10. Resultados de la Fase 2

Comprobado en la ventana real con teclado y ratón simulados, con los 288 cómics de la auditoría y
sobre una copia de una biblioteca real de 217. Pruebas automáticas: 86 de Rust y 88 de la interfaz.

| Medida | Auditoría | Ahora | Límite |
|---|---|---|---|
| Arranque | 2,27 s | 2,1 s en frío; 0,9–1,1 s después | 2,5 s |
| Cambio de página, mediana y p95 | 14 y 22 ms | 15–17 y 21–25 ms | 16 y 25 ms |
| Desplazar la cuadrícula, mediana y p95 | 14 y 28 ms | 14 y 28 ms | 16 ms |
| Pasar hojas del libro, mediana y p95 | 13,9 y 14,2 ms | 13,9 y 14,6 ms | — |
| Memoria total con el PDF de 341 MB | 1.126 MB | 424 MB | 700 MB |
| PDF de 682 MB | error | abre; 538 MB en total | abre |
| PDF de 1,3 y 4,7 GB | no probado | abren en 1,2 y 17 s | — |
| CPU en reposo | 0,0–0,1 % | 0,1–0,5 %, en muestras de 5 s justo tras usarla | 0,2 % |

- **Cambio de página:** con el mismo guion, la 0.10.0 dio 21 y 45 ms, y esta versión, 15 y 25. La
  variación es de la medida, no del cambio.
- **Primera página:** la primera apertura tras arrancar tardó 342 ms y las siguientes, 56–72 ms;
  la 0.10.0, con el mismo guion, 57–81 ms.
- **PDF de más de 2 GB:** la biblioteca de PDF no acepta índices tan grandes y recorre el archivo
  entero para rehacerlos. Por eso tarda, pero abre.

Sin comprobar: desconectar una memoria USB con un PDF abierto (hay una prueba que lo simula
cerrando el proceso lector), el diálogo de «Localizar» manejado a mano, y un ratón con botones
laterales físicos.

## 11. Resultados de la Fase 3

- **Filtros:** estado, favoritos, sentido, formato, colección, serie, autor, editorial y género.
  Dentro de un criterio se suman y entre criterios se cruzan. Cada valor dice cuántos cómics
  quedarían. Siguen puestos al cambiar de sección y Atrás los recupera.
- **Búsqueda:** mira también colecciones, formato y sentido; trata los números como números; corrige
  erratas solo si no hay nada, y propone filtros por nombre.
- **Selección múltiple:** Ctrl, Mayús, Espacio y Ctrl + A, sobre cómics o series enteras. Se
  confirma lo que hace perder datos: quitar, y cambiar el estado de un cómic a medias.
- **Recorrido:** tamaño de portada, salto por letra y escribir para saltar.
- **Portadas de tiras verticales (N2):** adelantado de la Fase 4, porque al dejar de recortar las
  portadas se veían como una línea.

Medido con 5.000 cómics en la versión optimizada, en el mismo equipo:

| Medida | Resultado |
|---|---|
| Escribir en la búsqueda, por tecla | mediana 31–50 ms, máximo 76; la primera, 124 |
| Con una errata | mediana 73 ms |
| Poner o quitar un filtro | 10–42 ms; elegir una serie, 52 |
| Elegir los 5.000 | 19 ms |
| Desplazar la cuadrícula | mediana 13,9 ms, p95 27,7 |
| Marcar los 5.000 como favoritos | 19 ms |

Pruebas automáticas: 89 de Rust y 106 de la interfaz. Contraste correcto en los cuatro temas.

## 12. Resultados de la Fase 4

- **Vista vertical (P03, N4):** páginas seguidas, cortadas en trozos; solo existen los cercanos.
  Ancho cómodo, de la ventana o real; separación ajustable; recuerda el punto exacto. Un webtoon se
  reconoce por el tamaño de sus páginas y se abre así solo.
- **Páginas:** ir a una por su número, anterior y siguiente en la barra, miniatura al señalar la
  barra (la página no cambia hasta soltar) y miniaturas que se recorren con las flechas.
- **Viñeta a viñeta:** corta la página por sus calles, rectas o inclinadas, aunque un globo las
  cruce. Si no las distingue, amplía el punto. La primera versión solo veía calles vacías y rectas:
  pasaba las pruebas, pero en 216 páginas de una biblioteca real encontraba viñetas en 74. La
  actual, en 152; de las demás, la mayoría son portadas e ilustraciones de página entera.
- **Márgenes:** se quitan solo si son papel claro o negro, hasta un cuarto por lado. Por cómic.
- **Texto en PDF:** lo entrega el proceso aislado, con el sitio de cada palabra, y se resalta.

Medido en la versión optimizada, con un webtoon de 30 tiras de 800 × 9000:

| Medida | Resultado |
|---|---|
| Abrir el webtoon | 213 ms |
| Desplazar, leyendo y a 18.000 px/s | mediana 13,9 ms, p95 14,1, máximo 15,1 |
| Memoria tras recorrer 16 tiras deprisa | 983 MB; unos 25 s después de parar, cerca de 440 |
| Cambio de página, mediana y p95 | 13 y 16 ms |
| Lo mismo sin márgenes | mediana 13 ms, máximo 33 |
| Abrir un PDF de 10 MB | 194 ms |
| Distinguir las viñetas de una página | mediana 81 ms, p95 270 (en otro hilo) |
| Buscar en 40 páginas de texto | unos 0,3 s |
| CPU en reposo, biblioteca y tira | 0,12 y 0,00 % |

La memoria que tarda en bajar es del sistema gráfico de Windows, no de Kioku. La medida de CPU en
reposo que quedó pendiente en la Fase 2 está dentro de su límite.

Pruebas automáticas: 92 de Rust y 130 de la interfaz.

Límites conocidos: no se distinguen las viñetas que se tocan, las de formas curvas ni las que
flotan sobre un dibujo; y en un PDF escaneado no hay texto que buscar.

## 13. Resultados de la Fase 5

Antes se enseñó una muestra aparte, con cómics inventados, y se aprobó.

- **Luces (P20):** neutra, día con ventana, noche con persiana, lámpara, quinqué, vela y chimenea. Se
  distinguen por dónde están, cómo se apagan y qué sombra dejan en la mesa, no solo por su tono. Se
  cambian en la barra, en Ajustes o con las teclas 1 a 7, y las barras toman algo de su color.
- **Libro:** cuatro mesas, tapa del color de la portada, grosor según las páginas y trasluz.
- **Abrir y cerrar:** la portada sale de su sitio en cualquier vista de la biblioteca, el libro se
  abre por la página guardada y al salir vuelve. Respeta el ajuste de Windows, se puede forzar o
  quitar, y cualquier gesto la salta. No viaja si la ventana cambia de tamaño, si el cómic se abre
  desde Windows o si su primera página ocupa las dos caras.
- **Estantería:** cuarta vista. Series con los tomos de canto y lo que se lee de frente, con una
  cinta. Funcionan en ella la selección, los filtros, las flechas, el salto por letra y los detalles.
- **Orden a mano:** en cada colección, arrastrando o con Ctrl y las flechas, en cuadrícula, lista y
  estantería. Migración 10. En el Bento se respeta, pero no se arrastra.
- **Temporizador:** cinco minutos más, al terminar o antes.

**Calidad del dibujo.** La muestra costaba casi el doble que el libro anterior con quinqué, vela y
chimenea. El motivo era una sola instrucción, `discard`, que impedía a la tarjeta saltarse lo tapado.
Sin ella, todas las luces cuestan parecido y quitar efectos ahorra menos de 2 ms, así que el modo
sencillo previsto no aportaba nada. En su lugar, si un equipo no llega a 50 dibujos por segundo
mientras se pasa una hoja, Kioku baja solo la resolución de ese movimiento y, si no sirve, la
devuelve.

Medido en la versión optimizada, con una copia de la biblioteca real de 217 cómics:

| Medida | Resultado |
|---|---|
| Dibujar el libro a 1920 × 1080, en la tarjeta gráfica | 6,5–8,0 ms según la luz; el anterior, 6,0–6,7 |
| Pasar hojas a 1920 × 1080, las siete luces | mediana 13,9 ms, p95 14,3–14,5; un máximo suelto de 51 |
| Lo mismo con la pantalla al 150 % | mediana 13,9 ms, p95 33: las páginas pesan más del doble al prepararse |
| Color del papel con luz neutra y página plana | idéntico al del archivo |
| Del clic al libro listo | 0,5–0,9 s, con la animación; tomos de más de 400 páginas, hasta 1,6 |
| Cerrar y volver a la biblioteca | 1,4–1,7 s; con cualquier tecla, al momento |
| Desplazar la estantería | mediana 14 ms, p95 28–33; la primera vez, mientras saca los colores, 44–48 |
| Arranque | 1,3 s en frío; 1,0 s después |
| CPU en reposo: estantería, y libro con luz neutra | 0,06 y 0,19 % |
| CPU con la vela temblando | 2,9 %; se detiene a los 45 s sin actividad |

Se abrieron, hojearon y cerraron 24 cómics reales repartidos por la biblioteca, sin errores. Pruebas
automáticas: 94 de Rust y 152 de la interfaz. Contraste correcto en los cuatro temas.

La estantería empezó con un p95 de 88 ms: pintar los degradados y las sombras de cientos de lomos
pesaba más que todo lo demás. Ahora el brillo del lomo es una imagen de un punto de alto y no hay
sombras desenfocadas.

Sin comprobar: un equipo lento de verdad, donde actuaría el ajuste de resolución (hay pruebas de su
lógica).

## 14. Resultados de la Fase 6

- **Carpetas:** Kioku recuerda las que se importan y busca en ellas a petición, desde Importar o
  Configuración. Hay una opción, apagada, para hacerlo al abrir; entonces solo avisa si hay algo. No
  hay nada vigilando en segundo plano.
- **Archivos perdidos (P07):** la revisión marca los que faltan, que se ven con su propio filtro. Si la
  carpeta se movió, basta con decir dónde está: se reconocen por su contenido y conservan todo. Nada se
  quita solo, y lo que alguien quitó no vuelve.
- **Unidades desconectadas:** antes de dar un archivo por perdido se mira si responde su unidad o su
  carpeta de red. Si no, el cómic se queda como estaba y el aviso lo dice.
- **Copia de seguridad:** un archivo `.kioku`, que por dentro es un JSON. Al recuperarla se ensaya
  primero sobre la biblioteca y se deshace el ensayo: lo que se enseña es lo que pasará. Se puede
  sumar, y entonces de cada cómic queda la lectura más reciente, o volver a ella. Un cómic que no está
  en el equipo conserva su ficha y la recupera al importarlo.
- **Seguridad de la copia:** se trata como un archivo ajeno. Se rechazan rutas que Kioku nunca
  escribiría, se ajustan los valores imposibles y, si añade carpetas de red, se avisa antes de llamar a
  ninguna. El archivo termina siempre en `.kioku`, así que no puede sustituir a un cómic.
- **Espacio:** cuánto ocupa cada cosa, y botones para borrar portadas y copias automáticas.

Migración 11: `folders`, `removed_files` y `comics.lost`. Una prueba avisa si una columna nueva se
queda fuera de la copia.

Medido en la versión optimizada:

| Medida | 217 cómics reales | 5.000 de prueba |
|---|---|---|
| Buscar novedades, sin nada nuevo | 38 ms | 0,5 s |
| Lo mismo si desaparece la carpeta | — | 0,5 s; no se quita ninguno |
| Leer una copia y ensayar las dos formas | 177 ms | 0,4 s |
| Recuperarla y deshacerla | 27 y 9 ms | 113 y 28 ms |
| Tamaño de la copia | 193 kB | 3,5 MB |
| Medir el espacio | 95 ms | 1,5 s |

Comprobado en la ventana real, con los diálogos de Windows: importar, mover, borrar y añadir
archivos; mover la carpeta entera; guardar, estropear, recuperar y deshacer; y pasar la biblioteca a
una vacía, como en otro equipo. Pruebas automáticas: 118 de Rust y 158 de la interfaz. Contraste
correcto en los cuatro temas.

Sin comprobar: desconectar un disco de verdad durante una revisión (se ha probado con una letra que no
existe) y una carpeta de red real.

## 15. Resultados de la Fase 7

Se fotografiaron todas las pantallas en los cuatro temas y a 720, 900, 1200 y 1536 px, antes y
después. De ahí salió la lista de defectos.

- **Biblioteca:** la lista tiene columnas; los leídos llevan una marca en la portada; cada sección dice
  cuántas series, autores, editoriales o géneros hay; la Biblioteca y la Estantería ya no comparten
  icono. Una búsqueda sin resultados se puede borrar desde el aviso, y la corregida, el orden y las
  sugerencias no se quitan sitio.
- **Cabecera:** con los detalles abiertos sigue en una fila a 1200 px. El título solo se corta si no
  cabe: primero cede la búsqueda. En la ventana mínima, Organizar acompaña a la búsqueda.
- **Lector:** la barra de páginas tiene un ancho mínimo; antes, con un título largo, se quedaba en
  40 px. Los avisos se centran en lo que deja libre el panel. Los botones enseñan su atajo. La primera
  vez se explica cómo pasar página, y el aviso se va solo al hacerlo.
- **Textos:** «Una página» y «Dos páginas» en lugar de «Una» y «Dos»; «Según Windows», «Siempre» y
  «Nunca» en todo lo que se mueve; «Eliminar» para lo que crea la persona, «Quitar» para sacar algo de
  un sitio y «Borrar» para lo que ocupa espacio.
- **Configuración:** Deshacer solo alcanzaba a parte de los ajustes; ahora compara todo lo guardado, y
  sirve también para la vista, el orden, el tamaño de las portadas, los atajos y la distribución del
  Bento. El fondo de cristal se pliega en los temas que no lo usan, y el ajuste fino del libro, siempre.
  Los atajos van por grupos y se suman los de la biblioteca. Tamaño de los textos: de 90 a 125 %.
- **Teclado:** un grupo de opciones es una sola parada de Tab y dentro se usan las flechas; los menús
  se recorren con ellas. Al cerrar los detalles o el panel, el foco vuelve a donde estaba. Lo elegido
  y lo enfocado se distinguen también en las muestras de tema y de color.

Fallos que no estaban en la auditoría:

- Ningún deslizador tenía nombre para un lector de pantalla: la etiqueta se asociaba al número.
- «Restaurar la apariencia» apagaba también la búsqueda de novedades al abrir.
- El panel de filtros se salía de la ventana a 900 px.

Los controles se repasan con un guion que recorre cada pantalla en los cuatro temas: nombre accesible,
título en los botones que son solo un icono, 24 px como mínimo, contraste de 4,5, foco visible con Tab,
y respuesta distinta al señalar, pulsar y enfocar.

Medido en la versión optimizada, con 217 cómics reales:

| Medida | Resultado |
|---|---|
| Arranque | 1,8 s en frío; 0,9 s después |
| Desplazar la cuadrícula y la lista | mediana 14 ms, p95 18–21 |
| Pasar 25 páginas seguidas | mediana 13,9 ms, p95 14,7; un máximo suelto de 53 |
| CPU en reposo, en la estantería | 0,04 % |

Pruebas automáticas: 118 de Rust y 164 de la interfaz. Contraste correcto en los cuatro temas.

Al repetir los guiones apareció un fallo recién hecho: Configuración se quedaba en blanco al cambiar de
apartado. En los motores recientes `scrollIntoView` devuelve una promesa, y un efecto de React que la
devuelva la toma por su limpieza. Está corregido y se buscaron más casos: no hay.

Sin comprobar: un lector de pantalla de verdad. Los nombres se han leído del árbol de accesibilidad.

## 16. Resultados de la Fase 8

Se conservaba el ejecutable auditado, así que se midieron las dos versiones el mismo día, con los mismos
cómics y la misma biblioteca. El ensayo entero empieza por una instalación vacía.

- **P01–P20:** ninguno se reproduce. Con los filtros, la búsqueda y el reinicio son 77 comprobaciones en
  la ventana real, todas correctas. Los filtros se compararon con una cuenta hecha aparte.
- **Originales:** los 303 archivos de prueba son idénticos byte a byte después de todo.
- **Actualizar desde la 0.10.0:** se conservan los 290 cómics, su progreso, la colección y el Bento.

| Medida | 0.10.0 | Actual | Límite (sección 8) |
|---|---|---|---|
| Arranque con 290 cómics | 0,9–1,1 s; 1,9 el primero | igual | 2,5 s |
| Primera página, PDF de 10 MB | 192–224 ms | 153–207 ms | 260 ms |
| Cambio de página, mediana y p95 | 14 y 18 ms | 13 y 18 ms | 16 y 25 ms |
| Desplazar la cuadrícula, mediana y p95 | 13,9 y 28,0 ms | 13,9 y 14,2 ms | 16 ms |
| Reposo, biblioteca y lector | 0,00 y 0,02 % | 0,02 y 0,00 % | 0,2 % |
| PDF de 341 MB abierto | 911 MB | 372 MB | 700 MB |
| PDF de 682 MB | no abre | 0,3 s, 417 MB | — |

Dos mejoras salieron de medir:

- **Memoria gráfica.** El navegador guardaba hasta 256 MB de páginas ya leídas, que con sus copias pasaban
  de 700, también en la 0.10.0. Con un tope de 96, tras 140 páginas ocupa 408 MB en lugar de 706, sin
  perder fluidez.
- **Buscar entre 5.000 cómics:** de 48 a 24 ms por tecla.

**Frente a Folio**, con ventanas iguales y el mismo PDF: pasar hojas, p95 de 14 ms frente a 139; memoria,
613 MB frente a 1.904; añadir 60 PDF, 2,9 s frente a 35,5; color del dibujo, exacto frente a alterado por
el papel. Kioku iguala o supera a Folio en organización, búsqueda, formatos, lectura y fluidez. Folio
sigue por delante en ambiente y en la sensación de tener un libro delante, aunque por menos que antes.

Pruebas automáticas: 118 de Rust y 165 de la interfaz.

Límites: lo ha medido quien ha escrito los cambios, y Folio corre dentro de Chrome. Falta que lo use una
persona con calma. Sin probar: una memoria USB que se desconecta con un PDF abierto, los botones laterales
de un ratón de verdad, una carpeta de red, un lector de pantalla y varios monitores.

## 17. Tras la tercera auditoría

Una auditoría con 217 cómics reales y 24 archivos raros encontró cinco problemas de gravedad media. Están
corregidos, cada uno en su commit y comprobado en la ventana con esos mismos cómics.

| Problema | Qué hace ahora |
|---|---|
| El manga sin datos se abría al revés, sin avisar | Lo reconoce por la carpeta más cercana, el nombre, el género o la escritura japonesa, y lo **propone**: un clic, y vuelta atrás. En la colección real encuentra los 98 y ningún cómic occidental |
| Los tomos gruesos perdían la tapa y el canto | Se ven con 24, 368 y 1.449 páginas. Cada capa sobresale lo que le quita la distancia |
| Con la portada doble no había tapa ni apertura | La portada es solo la tapa, también si la cubierta trae solapas. Vale igual en la cuadrícula, el Bento, la estantería y el libro |
| Mirar el final marcaba como leído | Cuenta al llegar pasando páginas, al querer seguir o al quedarse cinco segundos |
| Las fotos con orientación salían tumbadas | Se ven derechas en todas las vistas, el índice y la portada |
| Soltar archivos no hacía nada | Se añaden, mezclando archivos y carpetas. Con un cómic abierto, el que se suelta se lee |

Decisiones:

- **Proponer, no decidir.** El sentido sigue siendo de cada cómic y nunca se hereda de la carpeta. Una que
  se llama «Cómics y mangas» no dice nada, y manda la más cercana.
- **Rust guarda lo que se suelta.** La interfaz solo sabe cuántas cosas son. Se comprobó arrastrando desde el
  Explorador que el original no se mueve ni cambia.
- **La portada ya recortada se guarda.** Así todas las vistas enseñan lo mismo sin saber nada de cubiertas.
- **El navegador endereza las fotos a medias:** al recortarlas lo olvida. Se copian una vez, solo las giradas.

Pasar hojas de un tomo de 368 páginas, alternando la interfaz de antes y la de ahora: mediana 13,9 ms y p95
42 en las dos. El arranque, con el equipo recién salido de compilar, 1,4–1,7 s (límite: 2,5).

Pruebas automáticas: 123 de Rust y 171 de la interfaz. Los 218 archivos reales siguen iguales.

Límites: si la cubierta está cortada de otra forma, la tapa puede salir mal encuadrada; de los 19 Gantz
con cubierta desplegada le pasa a uno, el volumen 19. Una portada tumbada que ya se guardó en vertical no se
rehace sola: basta con borrar las portadas en Configuración.
