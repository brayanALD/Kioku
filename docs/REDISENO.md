# Rediseño y lectura inmersiva

Plan de la segunda gran fase de Kioku. Recoge la auditoría, el análisis de Folio, la matriz
de funcionalidades, la arquitectura y el orden de trabajo.

**Estado:** Fase 1 (auditoría) terminada y Fase 2 (diseño) propuesta el 24-12-2026, a falta de
aprobación. Fases 3 a 6 pendientes.

## 1. Auditoría de Kioku

### Qué funciona y no se debe romper

- Motor en Rust con siete formatos, límites de memoria y PDF en un proceso aparte.
- Biblioteca virtualizada: búsqueda, series, autores, editoriales, géneros, favoritos,
  colecciones, historial, cuadrícula y lista.
- Lector: una o dos páginas, manga, cuatro ajustes, zoom, miniaturas, marcadores, atajos
  configurables, controles que se ocultan solos y pantalla completa.
- 71 pruebas de Rust, todas correctas. La interfaz ocupa 320 KB de JavaScript.

### Qué hay que resolver antes o durante el rediseño

| Hallazgo | Consecuencia | Propuesta |
|---|---|---|
| Un solo `styles.css` de 1.095 líneas y 8 radios de borde distintos | Difícil mantener cuatro temas | Dividirlo por zonas y definir variables de diseño comunes |
| Las preferencias son textos sueltos en `localStorage` | No sirven para colores, mallas o distribuciones | Un módulo de ajustes con tipos, valores por defecto y versión |
| No existe una pantalla de configuración | Los ajustes están repartidos entre la barra lateral y el lector | Crear la sección de Configuración por categorías |
| La interfaz no tiene pruebas automáticas en el proyecto | Un rediseño completo puede romper cosas sin avisar | Probar la lógica pura: ajustes, malla, Bento y vistas |
| `VirtualGrid` supone filas iguales | No sirve para tarjetas de distinto tamaño | Un `BentoGrid` propio que solo dibuje lo visible |
| Las portadas guardadas miden 400 × 600 | Se verían borrosas en tarjetas grandes | Una segunda versión mayor, creada solo para las destacadas |
| El modo de lectura guarda tres opciones por cómic | No cabe el modo libro | Un paso nuevo al final de `MIGRATIONS` |
| La pantalla completa ya es la nativa, pero solo desde el lector | No hay modo para la biblioteca ni ajustes | Separar los tres estados y sincronizarlos con la ventana |
| La ventana no recuerda su tamaño ni su monitor | Molesto con dos monitores | Guardarlos al cerrar |

## 2. Análisis de Folio

Se probó en un navegador real con PDF sintéticos, grabando los fotogramas. Folio **no tiene
licencia**: no se puede copiar su código, sus texturas ni sus imágenes. Aquí solo se describe
lo que hace; la implementación de Kioku es propia.

### Comprobado

- **Libro:** objeto 3D real con cámara inclinada. Las páginas se curvan hacia el lomo, el
  bloque de hojas cambia de grosor según el avance y las tapas asoman por detrás.
- **Paso de página:** dura cerca de 1,1 s. La hoja se dobla, muestra su reverso, proyecta
  sombra y deja ver al trasluz la otra cara. Puede haber varias hojas en el aire.
- **Arrastre:** la hoja sigue al cursor y se tuerce desde la esquina. Una hoja en movimiento
  se puede sujetar y detener.
- **Luces:** vela, quinqué, lámpara de banquero, chimenea, ventana con sol y ventana con
  lluvia. Cada una regula intensidad, calidez o parpadeo; se colocan a la izquierda o a la
  derecha y se combinan. Con el sol se elige la hora, que cambia el tono y las sombras.
- **Vela como temporizador** de 10, 15, 25 o 45 minutos.
- **Papel:** siete tipos, con peso, textura, brillo, sombra, envejecido y desgaste.
- **Ambiente:** tres paredes, cuatro baldas y luz de día regulable. Los paneles se aclaran u
  oscurecen con la luz elegida.
- **Estantería 3D:** el libro sale de la balda y se abre en unos 2 s; al cerrar, vuelve.
- **Otros:** lupa, zoom, índice con miniaturas, salto a página, encuadernación por libro y
  ventana estrecha con una sola página.
- **Movimiento reducido:** si el sistema lo pide, la animación dura menos de 0,3 s.
- **En reposo no dibuja nada**, salvo con luces que parpadean.

### Visto en los menús, pero no probado

Pluma, lápiz, marcadores y goma; notas; copia de seguridad; orden manual de la estantería;
"se desgasta al leer" y "trasluz intenso". Tampoco se probaron los libros de texto.

### No encontrado

Sentido de lectura manga para PDF, elección de la velocidad de la animación, luz con posición
libre y sonido.

### Rendimiento en el equipo de desarrollo

Intel UHD integrada, 1920 × 1080. El prototipo es una prueba propia con la misma idea: dos
páginas y hasta tres hojas en el aire.

| Medida | Folio | Prototipo propio |
|---|---|---|
| Hojas seguidas, luz de día | 13–25 fps | 49–58 fps |
| Lo mismo, a escala 1 en vez de 1,25 | no medido | 72 fps |
| Hojas seguidas, vela | 13 fps | 42–45 fps; 71 a escala 1 |
| Memoria gráfica añadida | unos 1.500 MB | unos 260 MB |

No es una comparación entre iguales: Folio dibuja más cosas (tapas, texturas de papel, sombras
suaves). Sirve para saber qué puede permitirse este equipo.

El cristal translúcido con fondo de malla mantiene 72 fps en la barra y el panel, incluso con
la malla en movimiento. Aplicado además a 60 tarjetas baja a 62.

## 3. Matriz de funcionalidades

Prioridad: 1 es lo primero. Salvo que se indique, sirven para todos los formatos, porque el
motor siempre entrega imágenes.

| Funcionalidad | Qué hace | Tecnología | Dificultad | Rendimiento | Compatibilidad | Prioridad | Estado |
|---|---|---|---|---|---|---|---|
| Libro abierto | Dos páginas con curvatura, lomo y perspectiva | WebGL2 propio | Alta | Medio | Todos; sin WebGL2 se usa la doble página actual | 1 | Probada |
| Sombra del lomo y volumen | Oscurece hacia el centro | Sombreador | Baja | Bajo | Todos | 1 | Probada |
| Paso de hoja curvado | La hoja se dobla y muestra el reverso | WebGL2, perfil calculado | Alta | Medio | Todos | 1 | Probada |
| Sombra dinámica de la hoja | Se mueve con ella | Cálculo directo en el sombreador | Media | Bajo | Todos | 1 | Probada |
| Arrastrar la hoja | Sigue al cursor y se puede soltar o devolver | Eventos de puntero | Media | Bajo | Todos | 2 | Probada, también con el dedo |
| Varias hojas a la vez | Avanzar rápido sin esperar | Cola de hojas, máximo 3 | Media | Medio | Todos; más lento en CBR y CB7 sólidos | 2 | Adaptada: con prisa, cada hoja acorta a la anterior |
| Luz neutra regulable | Intensidad, ángulo y sombra sin alterar el color | Sombreador | Baja | Bajo | Todos | 1 | Probada |
| Ambientes de luz | Lámpara, vela, sol y lluvia | Sombreador con texturas propias | Media | Medio | Todos | 3 | Probada: lámpara, vela y ventana. Sin lluvia |
| Fidelidad del color | Cuánto tiñe la luz al dibujo | Mezcla en el sombreador | Baja | Nulo | Todos | 1 | Probada |
| Parpadeo y movimiento de la luz | Vela y ventana vivas | Dibujo continuo a 30 fps | Media | Alto | Todos; se apaga solo en reposo largo | 4 | Probada en la vela |
| Grosor del libro y tapas | Refleja cuánto falta | WebGL2 | Media | Bajo | Todos | 3 | Probada |
| Papel | Textura, trasluz y brillo | Textura generada por código | Media | Bajo | Todos | 3 | Probada |
| Velocidad de la animación | De 0,3 a 1,5 s | Ajuste | Baja | Nulo | Todos | 1 | Probada |
| Otras transiciones | Deslizar, fundir y ninguna | CSS | Baja | Nulo | Todos | 2 | Probada |
| Libro en manga | Todo invertido de derecha a izquierda | Mismo motor, reflejado | Media | Nulo | Todos | 1 | Probada |
| Ilustraciones dobles | Una imagen ocupa las dos páginas | Repartir la textura | Media | Bajo | Todos | 1 | Probada |
| Atenuar páginas de noche | Baja el blanco sin invertir | Filtro | Baja | Nulo | Todos | 2 | Probada |
| Lupa | Amplía bajo el cursor | Canvas | Media | Bajo | Todos | 4 | Probada: amplía toda la página bajo el cursor |
| Temporizador de lectura | Avisa al terminar | Interfaz | Baja | Nulo | Todos | 5 | Probada |
| Apertura desde la portada | La portada se abre como libro | WebGL2 | Alta | Medio | Todos | 5 | Probada dentro del lector; no desde la biblioteca |

### Se pueden reproducir

Libro, curvatura, paso de hoja, arrastre, sombras, luces, papel, velocidad y temporizador.

### Necesitan adaptarse a cómics

- **Luces cálidas:** alteran los colores del dibujo. La luz inicial será neutra y habrá un
  control de fidelidad.
- **Páginas oscuras:** Folio invierte los colores, lo que estropea un cómic. Kioku atenuará.
- **Perspectiva:** deforma las viñetas. La inclinación será regulable hasta cero.
- **Hojas dobles y manga:** Folio no los contempla.

### Tienen límites técnicos

- **Zoom:** en modo libro la página es una textura. Al ampliar se cargará otra mayor; para
  detalle máximo se podrá volver a la vista plana con una tecla.
- **Archivos sólidos:** una ráfaga de hojas puede adelantar a la descompresión. La hoja
  esperará en vez de mostrarse en blanco.
- **Equipos sin aceleración gráfica:** se usará la doble página actual.

### Se propone dejar fuera

Estantería 3D, encuadernaciones, dibujo a mano y libros de texto. No son lectura de cómics o
duplican la biblioteca Bento.

## 4. Decisiones técnicas

| Necesidad | Elegida | Alternativas y motivo |
|---|---|---|
| Libro 3D | WebGL2 directo, sin biblioteca | three.js añade 692 KB, más del doble de toda la interfaz, para dibujar unas pocas hojas. CSS 3D no puede curvar una página |
| Malla de color | Canvas de 64 × 36 ampliado | Se calcula poco y el navegador lo suaviza. Un `blur` grande en CSS cuesta más |
| Cristal | `backdrop-filter` solo en paneles | En las tarjetas empeora el rendimiento y la lectura |
| Relieve (neumorfismo) | Sombras CSS con borde visible | Solo en controles. Sin borde no se distinguirían bien |
| Bento | Algoritmo propio con posiciones absolutas | CSS Grid no permite dibujar solo lo visible |
| Arrastrar y soltar | Eventos de puntero | Evita otra dependencia y admite teclado |
| Dependencias nuevas | Ninguna en la aplicación | Vitest, solo para pruebas |

## 5. Arquitectura

```
ui/src/
  settings/    Ajustes con tipos y versión; pantalla de Configuración
  theme/       Variables de los cuatro temas y malla de color
  controls/    Botón, interruptor, selector, deslizador y diálogo
  library/     Vistas: cuadrícula, lista y Bento
  reader/
    views/     Plana (la actual) y Libro, con el mismo contrato
    book/      Geometría, luces y dibujo WebGL2; no conoce React
```

- La vista plana actual se conserva y sigue siendo la inicial. El libro es otra vista que
  recibe las mismas páginas y avisa de los mismos eventos.
- Las páginas se cargan con la misma cola que `PageCanvas`, para no descomprimirlas dos veces.
- El libro solo dibuja cuando algo cambia. Mientras se mueve, baja la escala; al parar, dibuja
  nítido. Conserva como mucho ocho páginas.
- Los ajustes se guardan en el equipo y se aplican antes de dibujar la ventana, sin destellos.
  Las distribuciones Bento van en SQLite, porque dependen de cómics y colecciones.
- Rust apenas cambia: portadas grandes, distribuciones, modo de lectura y ventana.

## 6. Riesgos y cómo tratarlos

- **Contraste:** el cristal y el relieve pueden restar legibilidad. Cada tema se comprobará con
  la norma WCAG AA (4,5:1 en texto y 3:1 en controles), también con mallas personalizadas.
- **Relieve sobre cristal:** necesita una superficie opaca. En los temas de cristal, los
  controles llevarán su propia base.
- **Movimiento:** si el sistema pide reducirlo, Kioku lo respeta. Habrá un ajuste para
  activarlo solo en Kioku.
- **Bibliotecas grandes:** el usuario coloca unas pocas tarjetas; el resto se reparte solo. Se
  medirá con 1.500 cómics.

## 7. Orden de trabajo

| Fase | Contenido | Se da por terminada cuando |
|---|---|---|
| 2. Diseño | Identidad, cuatro temas, relieve, Bento, configuración y lector | Se aprueba una propuesta visual |
| 3a. Base | Ajustes, variables, controles y pantalla de Configuración | Nada existente cambia de comportamiento |
| 3b. Temas | Cuatro temas, malla editable y vista previa | Contraste y persistencia comprobados |
| 3c. Biblioteca | Nueva distribución y Bento con arrastre y diseños guardados | 1.500 cómics sin tirones |
| 4a. Pantalla completa | Tres estados, ajustes y varios monitores | Probada en los dos monitores |
| 4b. Libro | Curvatura, paso de hoja, manga y dobles | 60 fps en el equipo de desarrollo |
| 4c. Luz y papel | Luz neutra, ambientes y papel | Color fiel con la luz neutra |
| 5. Integración | Todo junto, migraciones y ajustes | Una biblioteca anterior se abre sin pérdidas |
| 6. Validación | Temas, resoluciones, memoria y regresión | Resultados anotados en este documento |

Todas las fases están terminadas.

Medidas de la fase 3 en el equipo de desarrollo, con 1.500 cómics y las portadas ya creadas:

| | Bento | Cuadrícula |
|---|---|---|
| Desplazarse, tema oscuro | 67 fps | 72 fps |
| Desplazarse, cristal oscuro | 65 fps | 72 fps |
| Tarjetas dibujadas a la vez | 37 | 28 |

Arrastrar una tarjeta va a 71 fps y cambiar su tamaño tarda menos de 20 ms.

Medidas de la fase 4, con un cómic real de 329 páginas y 738 MB:

| Modo libro | |
|---|---|
| Girar hojas sin parar, en ventana | 68 fps |
| Girar hojas sin parar, a pantalla completa | 61 fps |
| Teclas seguidas, cuatro por segundo | 71 fps |
| Con el libro quieto | no dibuja nada |
| Memoria añadida respecto a dos páginas planas | unos 245 MB, 130 de ellos gráficos |
| Diferencia de color con luz neutra | 1 sobre 255 como máximo; junto al lomo hay sombra |

La primera versión iba a 20 fps. Las causas y su arreglo, por si se toca el motor:

- Se dibujaba de atrás adelante. Ahora, de delante atrás: lo tapado no se calcula.
- El grano del papel y los márgenes se calculaban en cada píxel. Ahora se preparan una vez.
- Reducir una página detenía la ventana unos 70 ms. Ahora ocurre en otro hilo
  (`pageWorker.ts`), también para la vista plana.

No se publica nada en GitHub hasta la autorización expresa.

Comprobaciones de la fase 5:

- Una biblioteca creada con la 0.9.0 real se abre con sus cómics, datos corregidos, avance,
  marcadores, modos, colecciones, tema y atajos. La 0.9.0 avisa si se vuelve atrás.
- Sin WebGL2 se leen dos páginas planas y se explica por qué.
- AVIF, WEBP, GIF, PNG, CBT y carpetas se ven con sus colores en la vista plana y en el libro.
- De 1.383 textos medidos en 36 pantallas de los cuatro temas, ninguno visible baja de 4,5 de
  contraste (3 en los grandes).

Comprobaciones de la fase 6:

- **Pantallas:** 152 combinaciones de pantalla y tamaño, de 720 × 480 a 3840 × 2160, sin textos
  cortados, controles encimados ni barras de más.
- **Efectos:** cada control del libro cambia la imagen en los cuatro ambientes y en los dos
  sentidos, sin errores de WebGL.
- **Contraste:** 1.122 textos sobre páginas blancas y negras, 12 fondos de cristal y 18
  combinaciones de acento; ninguno por debajo del mínimo.
- **Bento:** 112 operaciones al azar en cuatro tamaños de ventana, sin tarjetas encimadas.
- **Memoria:** estable al leer a 5 s por página y al abrir y cerrar 48 veces un cómic.
- **5.000 cómics:** el Bento se desplaza a 69–71 fps, buscar tarda unos 50 ms y la biblioteca
  se ve 1,1 s después de abrir Kioku.
- **Instalación real en Windows 11:** 0.9.0, actualización a 0.10.0 y desinstalación. Conserva la
  lectura y las colecciones, y al quitarla no deja restos en los tipos de archivo.

Un límite conocido: al pasar muchas páginas planas a toda velocidad, la memoria gráfica sube
hasta unos 900 MB y baja sola tras 30 s de calma. Es el sistema de presentación de Windows
(DirectComposition) dentro de WebView2; desactivarlo exige una opción desaconsejada para
aplicaciones publicadas. Al libro no le ocurre.

## 8. Propuesta de diseño

Preparada en Claude Design: biblioteca en los cuatro temas, Organizar, Apariencia, controles,
lector y modo libro interactivo.

### Principios

- **La portada manda.** La interfaz usa grises casi neutros y un solo acento, el bermellón del
  logo. El color lo ponen los cómics.
- **Nada tapa una portada.** Los datos van debajo o al lado, nunca sobre el título.
- **Un solo tipo de letra:** M PLUS 1, de la misma familia que el logo, con pesos de 500 a 800.
  Tamaño mínimo de 13 px.
- **Formas:** 24 px de radio en paneles, 22 en tarjetas, 14 en botones y 12 dentro de ellos.

### Temas

| | Oscuro | Claro | Cristal oscuro | Cristal claro |
|---|---|---|---|---|
| Fondo | `#141416` | `#e8e7ea` | `#0c0d13` y malla | `#eceef4` y malla |
| Panel | `#1c1c1f` | `#f2f1f4` | `#101119` al 60 % | blanco al 62 % |
| Texto | `#f4f2ef` | `#1a191d` | `#ffffff` | `#17181f` |
| Texto secundario | `#b6b3ba` | `#55525c` | `#e3e4ec` | `#424552` |
| Acento | `#ff6d50` | `#b32812` | `#ff9a82` | `#ad2511` |
| Menor contraste de texto | 4,9 | 4,7 | 4,8 | 4,7 |

El contraste se ha calculado en el peor punto de la malla inicial. Con mallas propias, el
editor lo recalcula y avisa si baja de 4,5.

### Relieve

Solo en controles: botones, selectores, interruptores y deslizadores. Siempre llevan borde. Al
pulsar, la sombra pasa de fuera a dentro y el icono toma el color de acento; el estado inactivo
pierde la sombra y su borde es discontinuo. Sobre ilustraciones no hay luz blanca alrededor.

### Biblioteca

- El panel lateral flota y agrupa secciones, colecciones, tema y configuración.
- Bento con un número par de columnas según el ancho, nunca menos de cuatro. Tamaños: pequeña
  1×2, media 2×2, vertical 2×3, alta 2×4, ancha 3×3 y grande 4×4. Si queda un hueco pequeño, la
  tarjeta de al lado crece una celda.
- Las portadas reales son verticales: en las tarjetas anchas la portada va entera a un lado y su
  imagen desenfocada da color al fondo.
- Organizar es un modo aparte: arrastrar, mover con botones, cambiar tamaño, destacar, quitar,
  espaciado, varias distribuciones y restaurar.

### Lector

- Controles flotantes de cristal que se ocultan solos; la página ocupa todo el alto.
- El selector Una, Dos y Libro está siempre a la vista. Manga es un interruptor aparte, porque
  se combina con los tres.
- Libro: cuatro ambientes de luz, intensidad, dirección, sombras, conservación del color,
  inclinación y duración.
