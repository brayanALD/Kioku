# Kioku

Lector de cómics y manga para escritorio: local, rápido y sin anuncios.
Kioku significa "memoria" en japonés: recuerda dónde quedó cada lectura.

- **Formatos:** CBZ/ZIP, CBR/RAR, CB7/7Z, CBT, PDF y carpetas de imágenes (JPG, PNG, GIF,
  WEBP y AVIF).
- **Biblioteca:** portadas, búsqueda, series, autores, editoriales, géneros, favoritos,
  colecciones propias y lectura reciente.
- **Bento:** un tablero con tarjetas de seis tamaños que colocas a tu gusto. También hay
  cuadrícula, lista y una estantería con los tomos de canto.
- **Apariencia:** temas Oscuro, Claro, Cristal oscuro y Cristal claro, con color de acento,
  fondo de color editable y relieve ajustable.
- **Lector:** una página, dos, un libro que se hojea o una tira vertical para webtoon, con modo
  manga, zoom, viñeta a viñeta, miniaturas, marcadores y atajos configurables.
- **Libro:** hojas que se doblan al arrastrarlas, siete luces, cuatro mesas y papel ajustable. Sale
  de la estantería al abrirlo y vuelve a su sitio al cerrarlo.
- **Pantalla completa** en cualquier monitor, y lectura sin distracciones.
- **Seguro:** busca novedades en tus carpetas cuando se lo pides, avisa de los archivos que faltan
  sin borrar nada, y guarda copias de tu progreso.
- **Privado:** no se conecta a Internet y nunca copia, mueve ni modifica tus cómics.

Está hecho con Rust, Tauri 2 y React.

## Instalación en Windows

Necesitas Windows 10 u 11 de 64 bits.

1. Descarga `Kioku_x.y.z_x64-setup.exe` de la sección **Releases** de este repositorio.
2. Ábrelo. Como no lleva una firma digital de pago, Windows puede mostrar "Windows protegió
   su PC". Elige **Más información → Ejecutar de todas formas**.
3. Sigue los pasos. Se instala solo para tu usuario y no pide permisos de administrador.

Para comprobar que la descarga es la original, compara este resultado con `SHA256SUMS.txt`:

```powershell
Get-FileHash .\Kioku_*_x64-setup.exe
```

Kioku se ofrece para abrir archivos `.cbz`, `.cbr`, `.cb7` y `.cbt` con doble clic. Si ya
tienes otro programa para ellos, Windows te preguntará la primera vez: elige Kioku y **Siempre**. Los
`.pdf` y `.zip` siguen abriéndose con tu programa habitual; para ellos usa "Abrir con".

**Actualizar:** instala la versión nueva encima. Se conservan la biblioteca y el progreso, y
queda una copia de la biblioteca anterior.

**Desinstalar:** desde Configuración → Aplicaciones. Tus cómics no se tocan. La biblioteca
se conserva por si vuelves, salvo que marques la opción de borrar los datos.

Kioku está pensado también para macOS y Linux, pero allí aún no se ha probado.

## Cómo funciona la biblioteca

- **Importar:** elige una carpeta, o arrástrala hasta la ventana, y Kioku busca los cómics también en
  sus subcarpetas. Con archivos sueltos es igual. Los originales se quedan donde están.
- **Carpetas de imágenes:** una carpeta cuenta como cómic si contiene al menos tres imágenes,
  son mayoría entre sus archivos y no hay otros cómics en ella.
- **Novedades:** Kioku recuerda las carpetas que importas. **Importar → Buscar novedades** añade lo
  que haya de nuevo. También puede hacerlo al abrirse: se activa en Configuración → Carpetas y copias.
- **Archivos que faltan:** esa revisión marca los cómics que ya no están en su sitio, pero no quita
  ninguno. Si has movido la carpeta, dile dónde está ahora y conservarán el progreso. Los de un disco
  desconectado se quedan como estaban.
- **Datos:** la serie, el volumen y el número salen del nombre del archivo y sus carpetas. El
  autor, la editorial y el género, de `ComicInfo.xml` si el cómic lo incluye. Puedes
  corregirlos en Detalles; el archivo no cambia.
- **Quitar un cómic** solo elimina su ficha: progreso, marcadores, datos corregidos y
  colecciones. Una revisión no lo trae de vuelta; importarlo otra vez, sí.

No se pueden leer archivos protegidos con contraseña ni RAR divididos en varias partes.

### Copia de seguridad

En **Configuración → Carpetas y copias** puedes guardar en un archivo tu progreso, los marcadores, las
colecciones, los datos corregidos, el Bento y los ajustes. Los cómics no van dentro.

Al recuperarla, Kioku enseña antes qué cambiará. Puedes **sumarla** a lo que hay, sin perder nada, o
**volver** a como estaba todo entonces. En los dos casos se puede deshacer.

Para cambiar de equipo, recupera la copia en el nuevo e importa allí tus cómics, estén donde estén:
Kioku los reconoce por su contenido.

La copia incluye los nombres y las carpetas de tus cómics. Tenlo en cuenta si la compartes.

## Organizar el Bento

En la Biblioteca, elige la vista **Bento** y pulsa **Organizar**.

- Arrastra una tarjeta para moverla, o elígela y usa las flechas del teclado.
- Al elegirla puedes cambiar su tamaño, destacarla o quitarla del tablero.
- Busca un cómic, una serie o una colección para darle su propia tarjeta.
- Guarda varias distribuciones y cambia de una a otra. El tablero no cambia de
  verdad hasta pulsar **Listo**.

Si no eliges nada, Kioku propone una distribución: la lectura a medias, lo último que llegó,
tus series y tus colecciones.

## La estantería

En la vista **Estantería** cada serie tiene su sitio en la balda. Lo que estás leyendo se ve de
frente, con una cinta que marca por dónde vas; lo demás, de canto, con el color de su portada.

- Señala un lomo para ver su portada.
- Pulsa el nombre de una serie para verla sola.
- **De frente** enseña todas las portadas.

## Ordenar una colección a mano

En una colección, elige **Ordenar por → A mano** y arrastra los cómics en la cuadrícula, la lista
o la estantería. Con el teclado, `Ctrl` y las flechas. Si hay varios elegidos, se mueven juntos.
Puedes volver a otro orden sin perder el tuyo.

## Controles del lector

| Acción | Tecla o ratón |
|---|---|
| Pasar página | `←` `→`, `Re Pág` `Av Pág`, rueda o clic a cada lado |
| Mostrar u ocultar los controles | Clic en el centro |
| Tomo anterior o siguiente | `Mayús + Re Pág`, `Mayús + Av Pág`, o seguir tras la última página |
| Bajar por la página y avanzar | `Espacio` (`Mayús + Espacio` para volver) |
| Primera o última página | `Inicio`, `Fin` |
| Zoom | `+`, `-`, `0`, o `Ctrl` + rueda. Arrastra para moverte |
| Lupa | Mantén `Z`, o púlsala para dejarla fija. La rueda cambia su aumento |
| Cambiar el ajuste de página | `A` |
| Una o dos páginas | `D` |
| Modo libro | `L`. Arrastra una hoja para pasarla |
| Luz del libro | `1` a `7`: neutra, día, noche, lámpara, quinqué, vela y chimenea |
| Vista vertical, para webtoon | `W` |
| Modo manga | `M` |
| Leer viñeta a viñeta | `V` o clic derecho sobre una. Las flechas pasan a la siguiente |
| Quitar los márgenes vacíos | `R`. El archivo no cambia |
| Ir a una página | `G`, o clic en su número |
| Buscar texto en un PDF | `Ctrl + F`, si el PDF lo guarda |
| Poner o quitar marcador | `B` |
| Panel de páginas | `P` |
| Leer sin distracciones | `S`. Los controles solo salen al acercarse a los bordes |
| Pantalla completa | `F` o `F11`. En la biblioteca también funciona |
| Cerrar el panel, salir de pantalla completa o volver a la biblioteca | `Esc` |

En modo manga, `←` avanza. El sentido y la vista son de cada cómic; en Ajustes puedes
aplicarlos a toda su serie. Las teclas se cambian en Configuración → Atajos, y cada botón enseña la
suya al señalarlo.

Un cómic queda **leído** al llegar a su final pasando páginas. Si saltas al final para mirarlo, solo
cuenta si te quedas unos segundos.

### Manga

Si un cómic parece manga por su carpeta, su nombre o su género, Kioku lo dice en la biblioteca y te
ofrece leerlo de derecha a izquierda. No cambia nada por su cuenta. Un filtro, **Sentido → Parecen
manga**, enseña cuáles son.

### Webtoon

Los webtoon se reconocen por la forma de sus páginas y se abren en vertical. Cualquier otro
cómic se puede ver así con `W`. En **Ajustes** se elige el ancho de la tira y el espacio entre
páginas. Al volver, sigues en el mismo punto, no solo en la misma página.

### Viñeta a viñeta

Kioku busca las viñetas por las calles que las separan, rectas o inclinadas, aunque un globo las
cruce. Si no las distingue, porque el dibujo ocupa toda la página o las viñetas se tocan, amplía
el punto que señalas.

## Moverse por Kioku

| Acción | Tecla o ratón |
|---|---|
| Atrás | `Alt + ←`, `Retroceso` o el botón lateral del ratón |
| Adelante | `Alt + →` o el otro botón lateral |
| Subir un nivel, o cerrar lo que esté abierto | `Esc` |
| Buscar en lo que se está viendo | `Ctrl + F` |
| Recorrer los cómics | Flechas, `Inicio`, `Fin`, `Re Pág` y `Av Pág`; una letra salta a su inicial |
| Elegir varios | `Ctrl + clic`, `Mayús + clic`, `Espacio`, o `Ctrl + A` para todos |
| Tamaño de las portadas | `Ctrl` + rueda en la cuadrícula y la estantería |
| Ver los detalles de un cómic | Clic derecho o la tecla de menú |
| Deshacer cualquier cambio en Configuración | `Ctrl + Z` |

Atrás y Adelante recuerdan la sección, la búsqueda, los filtros y la altura a la que estabas.

## Encontrar y organizar

Encima de los cómics están los filtros: **Sin leer**, **En curso**, **Leídos** y **Favoritos**.
En **Más filtros** hay formato, sentido, colección, serie, autor, editorial y género. Se
combinan entre sí y con la búsqueda, y cada uno dice cuántos cómics quedarían.

La búsqueda mira todos los datos, las colecciones y el nombre del archivo, sin distinguir
acentos. Un número es ese número: "faro 5" no encuentra el 15. Si no hay nada, corrige las
erratas y te dice qué ha buscado.

Al elegir varios cómics, o series enteras, puedes marcarlos como leídos, añadirlos a una
colección, corregir la serie, el autor, la editorial o el género, cambiar su sentido de lectura
o quitarlos de la biblioteca. Los archivos nunca se tocan.

## Modo libro

La luz **neutra** muestra los colores exactos del cómic. Las otras seis los tiñen; puedes elegir
cuánto en **Ajuste fino → Conservar los colores**, donde están también las sombras, el papel y la
inclinación. Las páginas apaisadas ocupan las dos caras.

Al entrar, la portada viaja hasta la mesa y el libro se abre por tu página; al salir, se cierra y
vuelve a su sitio. Cualquier tecla o clic salta la animación.

Si Windows tiene las animaciones reducidas, el libro aparece ya abierto y la hoja no gira sola:
arrástrala, o elige **Siempre** para las dos cosas en Configuración → Libro.

El modo libro necesita una tarjeta gráfica compatible con WebGL2. Si no la hay, Kioku muestra
dos páginas a la vez.

## Desarrollo

Requisitos: [Rust](https://rustup.rs) estable, [Node.js](https://nodejs.org) 24,
[pnpm](https://pnpm.io) y, en Windows, Microsoft C++ Build Tools.

```powershell
pnpm install
```

```powershell
pnpm app
```

La arquitectura y las reglas de trabajo están en [AGENTS.md](AGENTS.md), y los pasos para
publicar una versión, en [docs/PUBLICAR.md](docs/PUBLICAR.md).

## Licencia

Kioku se distribuye con la [licencia MIT](LICENSE). Las licencias de las bibliotecas que
incluye están en [THIRD-PARTY-NOTICES.txt](THIRD-PARTY-NOTICES.txt).
