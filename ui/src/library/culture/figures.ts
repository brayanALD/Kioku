// Quién sale en las tarjetas de cultura. Los textos, en cada idioma, están en `es.ts` y `en.ts`.
//
// Los datos se contrastaron con Wikipedia en diciembre de 2026. De quien vive solo se da el año en
// que nació: así la ficha no caduca.

export type Kind =
  | "writer"
  | "artist"
  | "author"
  | "colorist"
  | "inker"
  | "editor"
  | "character"
  | "work"
  | "publisher"
  | "movement";

export type Region = "us" | "uk" | "japan" | "france" | "belgium" | "switzerland" | "italy" | "spain" | "argentina" | "brazil" | "colombia" | "mexico" | "china" | "korea";

export interface Figure {
  kind: Kind;
  region: Region;
  name: string;
  /** De una persona, su vida; de lo demás, cuándo empezó y, si acabó, cuándo. */
  years?: readonly [from: number, to?: number];
  /** Cómo aparece en los datos de un cómic, para encontrar los que ya se tienen. */
  find?: { field: "author" | "series" | "publisher"; name: string };
}

const author = (name: string) => ({ field: "author", name }) as const;
const series = (name: string) => ({ field: "series", name }) as const;
const publisher = (name: string) => ({ field: "publisher", name }) as const;

export const FIGURES = {
  kirby: { kind: "artist", region: "us", name: "Jack Kirby", years: [1917, 1994], find: author("Jack Kirby") },
  tezuka: { kind: "author", region: "japan", name: "Osamu Tezuka", years: [1928, 1989], find: author("Osamu Tezuka") },
  eternaut: { kind: "work", region: "argentina", name: "El Eternauta", years: [1957, 1959], find: series("Eternauta") },
  dc: { kind: "publisher", region: "us", name: "DC Comics", years: [1937], find: publisher("DC") },
  topffer: { kind: "author", region: "switzerland", name: "Rodolphe Töpffer", years: [1799, 1846] },
  severin: { kind: "colorist", region: "us", name: "Marie Severin", years: [1929, 2018], find: author("Marie Severin") },
  ligne: { kind: "movement", region: "belgium", name: "Ligne claire", years: [1929] },
  spiderman: { kind: "character", region: "us", name: "Spider-Man", years: [1962], find: series("Spider-Man") },
  quino: { kind: "author", region: "argentina", name: "Quino", years: [1932, 2020], find: author("Quino") },
  hagio: { kind: "author", region: "japan", name: "Moto Hagio", years: [1949], find: author("Moto Hagio") },
  watchmen: { kind: "work", region: "us", name: "Watchmen", years: [1986, 1987], find: series("Watchmen") },
  moebius: { kind: "artist", region: "france", name: "Moebius", years: [1938, 2012], find: author("Moebius") },
  darkhorse: { kind: "publisher", region: "us", name: "Dark Horse Comics", years: [1986], find: publisher("Dark Horse") },
  finger: { kind: "writer", region: "us", name: "Bill Finger", years: [1914, 1974], find: author("Bill Finger") },
  gekiga: { kind: "movement", region: "japan", name: "Gekiga", years: [1957] },
  dredd: { kind: "character", region: "uk", name: "Judge Dredd", years: [1977], find: series("Dredd") },
  ibanez: { kind: "author", region: "spain", name: "Francisco Ibáñez", years: [1936, 2023], find: author("Ibáñez") },
  ormes: { kind: "author", region: "us", name: "Jackie Ormes", years: [1911, 1985] },
  akira: { kind: "work", region: "japan", name: "Akira", years: [1982, 1990], find: series("Akira") },
  sinnott: { kind: "inker", region: "us", name: "Joe Sinnott", years: [1926, 2020], find: author("Joe Sinnott") },
  powerpaola: { kind: "author", region: "colombia", name: "Power Paola", years: [1977], find: author("Power Paola") },
  image: { kind: "publisher", region: "us", name: "Image Comics", years: [1992], find: publisher("Image") },
  herge: { kind: "author", region: "belgium", name: "Hergé", years: [1907, 1983], find: author("Hergé") },
  superman: { kind: "character", region: "us", name: "Superman", years: [1938], find: series("Superman") },
  takahashi: { kind: "author", region: "japan", name: "Rumiko Takahashi", years: [1957], find: author("Rumiko Takahashi") },
  webtoon: { kind: "movement", region: "korea", name: "Webtoon", years: [2003] },
  pratt: { kind: "author", region: "italy", name: "Hugo Pratt", years: [1927, 1995], find: author("Hugo Pratt") },
  moore: { kind: "writer", region: "uk", name: "Alan Moore", years: [1953], find: author("Alan Moore") },
  code: { kind: "movement", region: "us", name: "Comics Code", years: [1954] },
  mizuki: { kind: "author", region: "japan", name: "Shigeru Mizuki", years: [1922, 2015], find: author("Shigeru Mizuki") },
  lockekey: { kind: "work", region: "us", name: "Locke & Key", years: [2008], find: series("Locke & Key") },
  bretecher: { kind: "author", region: "france", name: "Claire Bretécher", years: [1940, 2020], find: author("Claire Bretécher") },
  marvel: { kind: "publisher", region: "us", name: "Marvel Comics", years: [1939], find: publisher("Marvel") },
  desousa: { kind: "author", region: "brazil", name: "Mauricio de Sousa", years: [1935], find: author("Mauricio de Sousa") },
  mccay: { kind: "author", region: "us", name: "Winsor McCay", years: [1869, 1934], find: author("Winsor McCay") },
  turtles: { kind: "character", region: "us", name: "Teenage Mutant Ninja Turtles", years: [1984], find: series("Ninja Turtles") },
  otomo: { kind: "author", region: "japan", name: "Katsuhiro Otomo", years: [1954], find: author("Katsuhiro Otomo") },
  berger: { kind: "editor", region: "us", name: "Karen Berger", years: [1958] },
  zhang: { kind: "author", region: "china", name: "Zhang Leping", years: [1910, 1992] },
  ec: { kind: "publisher", region: "us", name: "EC Comics", years: [1944], find: publisher("EC Comics") },
  satrapi: { kind: "author", region: "france", name: "Marjane Satrapi", years: [1969, 2026], find: author("Marjane Satrapi") },
  batman: { kind: "character", region: "us", name: "Batman", years: [1939], find: series("Batman") },
  toriyama: { kind: "author", region: "japan", name: "Akira Toriyama", years: [1955, 2024], find: author("Akira Toriyama") },
  underground: { kind: "movement", region: "us", name: "Underground comix", years: [1968] },
  eisner: { kind: "author", region: "us", name: "Will Eisner", years: [1917, 2005], find: author("Will Eisner") },
  campos: { kind: "artist", region: "spain", name: "Purita Campos", years: [1937, 2019], find: author("Purita Campos") },
  lonewolf: { kind: "work", region: "japan", name: "Lone Wolf and Cub", years: [1970, 1976], find: series("Lone Wolf") },
  claremont: { kind: "writer", region: "us", name: "Chris Claremont", years: [1950], find: author("Chris Claremont") },
  idw: { kind: "publisher", region: "us", name: "IDW Publishing", years: [1999], find: publisher("IDW") },
  breccia: { kind: "artist", region: "argentina", name: "Alberto Breccia", years: [1919, 1993], find: author("Breccia") },
  hasegawa: { kind: "author", region: "japan", name: "Machiko Hasegawa", years: [1920, 1992] },
  mignola: { kind: "author", region: "us", name: "Mike Mignola", years: [1960], find: author("Mike Mignola") },
  goscinny: { kind: "writer", region: "france", name: "René Goscinny", years: [1926, 1977], find: author("Goscinny") },
  wonderwoman: { kind: "character", region: "us", name: "Wonder Woman", years: [1941], find: series("Wonder Woman") },
  year24: { kind: "movement", region: "japan", name: "Year 24 Group", years: [1970] },
  herriman: { kind: "author", region: "us", name: "George Herriman", years: [1880, 1944], find: author("George Herriman") },
  jump: { kind: "publisher", region: "japan", name: "Weekly Shōnen Jump", years: [1968], find: publisher("Shueisha") },
  rius: { kind: "author", region: "mexico", name: "Rius", years: [1934, 2017], find: author("Rius") },
  stewart: { kind: "colorist", region: "us", name: "Dave Stewart", find: author("Dave Stewart") },
  panther: { kind: "character", region: "us", name: "Black Panther", years: [1966], find: series("Black Panther") },
  ito: { kind: "author", region: "japan", name: "Junji Ito", years: [1963], find: author("Junji Ito") },
  spiegelman: { kind: "author", region: "us", name: "Art Spiegelman", years: [1948], find: author("Art Spiegelman") },
  franquin: { kind: "artist", region: "belgium", name: "André Franquin", years: [1924, 1997], find: author("Franquin") },
  ditko: { kind: "artist", region: "us", name: "Steve Ditko", years: [1927, 2018], find: author("Steve Ditko") },
  miura: { kind: "author", region: "japan", name: "Kentaro Miura", years: [1966, 2021], find: author("Kentaro Miura") },
  oesterheld: { kind: "writer", region: "argentina", name: "Héctor Germán Oesterheld", years: [1919, 1977], find: author("Oesterheld") },
  fantagraphics: { kind: "publisher", region: "us", name: "Fantagraphics", years: [1976], find: publisher("Fantagraphics") },
  usagi: { kind: "character", region: "us", name: "Usagi Yojimbo", years: [1984], find: series("Usagi Yojimbo") },
  bechdel: { kind: "author", region: "us", name: "Alison Bechdel", years: [1960], find: author("Alison Bechdel") },
  oda: { kind: "author", region: "japan", name: "Eiichiro Oda", years: [1975], find: author("Eiichiro Oda") },
  lee: { kind: "editor", region: "us", name: "Stan Lee", years: [1922, 2018], find: author("Stan Lee") },
  yellowkid: { kind: "character", region: "us", name: "The Yellow Kid", years: [1895, 1898] },
  hernandez: { kind: "author", region: "us", name: "Los Bros Hernandez", years: [1981], find: author("Hernandez") },
  clamp: { kind: "author", region: "japan", name: "CLAMP", years: [1987], find: author("CLAMP") },
  miller: { kind: "author", region: "us", name: "Frank Miller", years: [1957, 2026], find: author("Frank Miller") },
  mcduffie: { kind: "writer", region: "us", name: "Dwayne McDuffie", years: [1962, 2011], find: author("Dwayne McDuffie") },
} as const satisfies Record<string, Figure>;

export type FigureId = keyof typeof FIGURES;

/** Lo que cuenta una ficha en un idioma. */
export interface FigureText {
  text: string;
  /** Un detalle que apetece contar a alguien. */
  fact: string;
  works?: readonly string[];
  /** Nombre en ese idioma, si no es el de siempre. */
  name?: string;
}
export type FigureTexts = Record<FigureId, FigureText>;
