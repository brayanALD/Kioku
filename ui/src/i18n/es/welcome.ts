/** Tutorial de bienvenida. */
export const welcome = {
  title: "Bienvenida a Kioku",
  hello: "Te damos la bienvenida a Kioku",
  helloText:
    "Un sitio tranquilo para leer y ordenar tus cómics y tu manga. ¿Te enseñamos lo básico? Son ocho pasos y dura un minuto.",
  start: "Empezar",
  skip: "Omitir",
  next: "Siguiente",
  previous: "Atrás",
  finish: "Terminar",
  step: (step: number, total: number) => `Paso ${step} de ${total}`,
  again: "Tutorial",
  againHint: "Un repaso de lo básico, en ocho pasos.",
  againOpen: "Ver el tutorial",
  steps: {
    import: {
      title: "Trae tus cómics",
      text: "Pulsa Importar y elige una carpeta, o arrástrala hasta la ventana. Kioku busca también en sus subcarpetas. Tus archivos se quedan donde están y nunca se modifican.",
    },
    library: {
      title: "Una biblioteca que se ordena sola",
      text: "Kioku saca la serie, el autor y la editorial de cada cómic y los agrupa en la barra lateral. Si algo no es correcto, corrígelo en Detalles, con un clic derecho.",
    },
    collections: {
      title: "Tus propias colecciones",
      text: "Junta los cómics que quieras con el botón +. Despliega una colección en la barra para ver qué toca leer, y ordénala a mano si te apetece.",
    },
    bento: {
      title: "Bento: tu portada",
      text: "Un tablero con tarjetas de seis tamaños. Pulsa Organizar para moverlas, agrandarlas o destacar tus favoritas. También hay cuadrícula, lista y estantería.",
    },
    search: {
      title: "Encuentra lo que buscas",
      text: "Ctrl + F busca en títulos, autores y colecciones, y perdona las erratas. Los filtros se combinan: sin leer, en curso, formato, serie…",
    },
    reader: {
      title: "Lee a tu manera",
      text: "Pulsa a los lados para pasar página y en el centro para ver los controles. Elige una página, dos, un libro que se hojea o una tira vertical. Kioku recuerda por dónde vas.",
    },
    direction: {
      title: "Occidental o manga",
      text: "Cada cómic guarda su sentido de lectura. Cámbialo en el lector con la tecla M o el interruptor Manga. Si Kioku reconoce un manga, te lo propone.",
    },
    settings: {
      title: "Hazlo tuyo",
      text: "En Configuración están los temas, el color, el idioma, los atajos y las copias de seguridad. Todo se guarda al momento y se puede deshacer.",
    },
  },
  /** Palabras que salen dentro de los dibujos. */
  scene: { search: "faro 5", unread: "Sin leer", reading: "En curso", collection: "Para el verano" },
};
