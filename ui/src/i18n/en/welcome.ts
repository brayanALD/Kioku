import type { Messages } from "..";

export const welcome: Messages["welcome"] = {
  title: "Welcome to Kioku",
  hello: "Welcome to Kioku",
  helloText:
    "A quiet place to read and organize your comics and manga. Shall we show you the basics? It is eight steps and takes a minute.",
  start: "Start",
  skip: "Skip",
  next: "Next",
  previous: "Back",
  finish: "Finish",
  step: (step, total) => `Step ${step} of ${total}`,
  again: "Tutorial",
  againHint: "A quick look at the basics, in eight steps.",
  againOpen: "See the tutorial",
  steps: {
    import: {
      title: "Bring in your comics",
      text: "Click Import and choose a folder, or drag it onto the window. Kioku looks in its subfolders too. Your files stay where they are and are never modified.",
    },
    library: {
      title: "A library that sorts itself",
      text: "Kioku works out the series, author and publisher of each comic and groups them in the sidebar. If something is wrong, right-click the comic and fix it in Details.",
    },
    collections: {
      title: "Your own collections",
      text: "Gather any comics you like with the + button. Unfold a collection in the sidebar to see what to read next, and sort it by hand if you feel like it.",
    },
    bento: {
      title: "Bento: your front page",
      text: "A board with tiles in six sizes. Click Organize to move them, make them bigger or feature your favorites. There is also a grid, a list and a shelf.",
    },
    search: {
      title: "Find what you are after",
      text: "Ctrl + F searches titles, authors and collections, and forgives typos. Filters work together: unread, in progress, format, series…",
    },
    reader: {
      title: "Read it your way",
      text: "Click the sides to turn the page and the middle to see the controls. Choose one page, two, a book you leaf through or a vertical strip. Kioku remembers where you are.",
    },
    direction: {
      title: "Western or manga",
      text: "Every comic keeps its own reading direction. Change it in the reader with the M key or the Manga switch. When Kioku spots a manga, it asks you.",
    },
    settings: {
      title: "Make it yours",
      text: "Settings has the themes, the color, the language, the shortcuts and the backups. Everything is saved right away and can be undone.",
    },
  },
  scene: { search: "harbor 5", unread: "Unread", reading: "In progress", collection: "For the summer" },
};
