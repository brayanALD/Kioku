//! Interpreta nombres de archivo como `Akira v02 #015 (1988) [Digital]`.

use crate::Details;

#[derive(Clone, Copy, PartialEq, Eq)]
enum Kind {
    Volume,
    Number,
}

/// Separa serie, volumen, número y título. Ante la duda, todo es la serie.
pub(crate) fn parse_name(name: &str) -> Details {
    let mut details = Details::default();
    let (text, groups) = split_groups(&with_spaces(name));
    let words: Vec<&str> = text.split_whitespace().collect();

    // Palabras que ocupan los números encontrados: antes va la serie, después el título.
    let mut found: Option<(usize, usize)> = None;
    let mut index = 0;
    while index < words.len() {
        let (marks, used) = read_marks(&words[index..]);
        if used == 0 {
            index += 1;
            continue;
        }
        for (kind, value) in marks {
            set(&mut details, kind, value);
        }
        found = Some((found.map_or(index, |(start, _)| start), index + used));
        index += used;
    }

    for group in &groups {
        read_group(&mut details, group);
    }
    if found.is_none() && details.number.is_empty() && details.volume.is_empty() {
        found = bare_number(&words).map(|position| {
            details.number = parse_number(words[position]).unwrap_or_default();
            (position, position + 1)
        });
    }

    let (start, end) = found.unwrap_or((words.len(), words.len()));
    details.series = clean(&words[..start]);
    details.title = clean(&words[end..]);
    details
}

fn set(details: &mut Details, kind: Kind, value: String) {
    let field = match kind {
        Kind::Volume => &mut details.volume,
        Kind::Number => &mut details.number,
    };
    if field.is_empty() {
        *field = value;
    }
}

/// Cambia por espacios los separadores de nombres como `one.piece_v03-012`.
fn with_spaces(name: &str) -> String {
    let name = name.replace('_', " ");
    if name.trim().contains(' ') {
        return name;
    }
    let dots = name.matches('.').count() > 1;
    let chars: Vec<char> = name.chars().collect();
    let digit = |index: usize| chars.get(index).is_some_and(char::is_ascii_digit);
    chars
        .iter()
        .enumerate()
        .map(|(index, &c)| {
            let after_digit = index > 0 && digit(index - 1);
            let before_digit = digit(index + 1);
            let separator = match c {
                '.' => dots && !(after_digit && before_digit),
                '-' => before_digit && !after_digit,
                _ => false,
            };
            if separator { ' ' } else { c }
        })
        .collect()
}

/// Aparta lo que va entre paréntesis o corchetes. Un cierre que falta no cuenta.
fn split_groups(text: &str) -> (String, Vec<String>) {
    let mut outside = String::new();
    let mut groups = Vec::new();
    let mut rest = text;
    while let Some(start) = rest.find(['(', '[', '{']) {
        let close = match rest.as_bytes()[start] {
            b'(' => ')',
            b'[' => ']',
            _ => '}',
        };
        let Some(length) = rest[start..].find(close) else {
            break;
        };
        outside += &rest[..start];
        outside.push(' ');
        groups.push(rest[start..start + length + 1].to_owned());
        rest = &rest[start + length + 1..];
    }
    outside += rest;
    (outside, groups)
}

/// Un grupo solo aporta datos si todo él es un número: `[01-10]` o `(Vol. 3)`.
/// El resto son años, idiomas o firmas de quien lo digitalizó.
fn read_group(details: &mut Details, group: &str) {
    let square = group.starts_with('[');
    let words: Vec<&str> = group[1..group.len() - 1].split_whitespace().collect();
    let (marks, used) = read_marks(&words);
    if used > 0 && used == words.len() {
        for (kind, value) in marks {
            set(details, kind, value);
        }
    } else if let [word] = words[..]
        && !is_year(word)
        && let Some(value) = parse_number(word)
        // Windows añade "(1)" a las copias.
        && (square || value.contains('-'))
    {
        set(details, Kind::Number, value);
    }
}

/// Lee los números marcados al principio de `words`, como `v02c015`, `#7` o
/// `Tomo 3`. Devuelve también cuántas palabras ocupan.
fn read_marks(words: &[&str]) -> (Vec<(Kind, String)>, usize) {
    let Some(first) = words.first() else {
        return (Vec::new(), 0);
    };
    let word = first.trim_end_matches([',', ';', ':']).to_lowercase();
    if let Some(marks) = attached_marks(&word) {
        return (marks, 1);
    }
    // Una letra suelta es más probablemente parte del nombre: "Mr. T 3".
    let separate = marker(&word).filter(|_| word.chars().count() > 1 || word == "#");
    if let (Some(kind), Some(value)) = (separate, words.get(1).and_then(|word| parse_number(word)))
    {
        return (vec![(kind, value)], 2);
    }
    (Vec::new(), 0)
}

fn attached_marks(word: &str) -> Option<Vec<(Kind, String)>> {
    let mut marks = Vec::new();
    let mut rest = word;
    while !rest.is_empty() {
        let digits = rest.find(|c: char| c.is_ascii_digit())?;
        let kind = marker(&rest[..digits])?;
        let end = rest[digits..]
            .find(|c: char| !(c.is_ascii_digit() || c == '.' || c == '-'))
            .map_or(rest.len(), |length| digits + length);
        marks.push((kind, parse_number(&rest[digits..end])?));
        rest = &rest[end..];
    }
    (!marks.is_empty()).then_some(marks)
}

fn marker(text: &str) -> Option<Kind> {
    match text.trim_end_matches('.') {
        "v" | "vol" | "volumen" | "volume" | "t" | "tomo" | "tome" | "libro" | "book" => {
            Some(Kind::Volume)
        }
        "#" | "c" | "ch" | "chap" | "chapter" | "cap" | "capitulo" | "capítulo" | "ep"
        | "episodio" | "nº" | "n°" | "num" | "núm" | "número" | "numero" | "issue" => {
            Some(Kind::Number)
        }
        _ => None,
    }
}

/// Posición de un número sin marca: al final, delante de un guion, o solo.
fn bare_number(words: &[&str]) -> Option<usize> {
    let is_number = |index: usize| {
        words
            .get(index)
            .is_some_and(|word| !is_year(word) && parse_number(word).is_some())
    };
    let last = words.len().checked_sub(1)?;
    if is_number(last) {
        return Some(last);
    }
    (0..last).find(|&index| is_number(index) && matches!(words[index + 1], "-" | "–" | "—"))
}

fn is_year(word: &str) -> bool {
    word.split('-').all(|part| {
        part.len() == 4
            && part
                .parse()
                .is_ok_and(|year: u32| (1900..2100).contains(&year))
    })
}

/// Admite `015`, `10.5` y `01-10`, y quita los ceros sobrantes.
pub(crate) fn parse_number(text: &str) -> Option<String> {
    let single = |text: &str| {
        let (whole, decimals) = match text.split_once('.') {
            Some((whole, decimals)) => (whole, Some(decimals)),
            None => (text, None),
        };
        let digits = |text: &str| !text.is_empty() && text.bytes().all(|b| b.is_ascii_digit());
        if !digits(whole) || whole.len() > 6 || !decimals.is_none_or(digits) {
            return None;
        }
        let whole = whole.trim_start_matches('0');
        let whole = if whole.is_empty() { "0" } else { whole };
        Some(decimals.map_or(whole.to_owned(), |decimals| format!("{whole}.{decimals}")))
    };
    match text.split_once('-') {
        Some((from, to)) => Some(format!("{}-{}", single(from)?, single(to)?)),
        None => single(text),
    }
}

/// Une las palabras sin los separadores que hubieran quedado en los extremos.
fn clean(words: &[&str]) -> String {
    words
        .join(" ")
        .trim_matches(|c: char| c.is_whitespace() || matches!(c, '-' | '–' | '—' | ':' | ',' | '~'))
        .to_owned()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn understands_common_names() {
        // Nombre, serie, volumen, número y título.
        let cases = [
            ("[01-10] Pumpkin Night", "Pumpkin Night", "", "1-10", ""),
            ("Pumpkin Night - 90", "Pumpkin Night", "", "90", ""),
            ("Serie 1 - Volumen 12", "Serie 1", "12", "", ""),
            ("Batman v02 #015 (2016) (Digital)", "Batman", "2", "15", ""),
            ("One Piece Vol. 3 Cap. 21.5", "One Piece", "3", "21.5", ""),
            ("naruto_c012", "naruto", "", "12", ""),
            ("one.piece.v03c021", "one piece", "3", "21", ""),
            ("Aventuras Ñ 01", "Aventuras Ñ", "", "1", ""),
            ("20th Century Boys 05", "20th Century Boys", "", "5", ""),
            ("Akira (Vol. 3) [ES]", "Akira", "3", "", ""),
            ("Capítulo 1", "", "", "1", ""),
            ("007", "", "", "7", ""),
            (
                "Batman 015 - La corte de los búhos",
                "Batman",
                "",
                "15",
                "La corte de los búhos",
            ),
            ("Saga #7: Regreso", "Saga", "", "7", "Regreso"),
        ];
        for (name, series, volume, number, title) in cases {
            let found = parse_name(name);
            assert_eq!(
                (
                    found.series.as_str(),
                    found.volume.as_str(),
                    found.number.as_str(),
                    found.title.as_str()
                ),
                (series, volume, number, title),
                "{name}"
            );
        }
    }

    #[test]
    fn does_not_mistake_other_numbers() {
        for name in [
            "Kingdom Come - 30th Anniversary Deluxe Edition",
            "Blade Runner 2049",
            "Spider-Man",
            "Mr. T y el Equipo A",
            "Nombre nuevo",
        ] {
            let found = parse_name(name);
            assert_eq!(found.series, name);
            assert!(found.number.is_empty() && found.volume.is_empty(), "{name}");
        }
        // Copias de Windows y años entre paréntesis.
        assert_eq!(parse_name("Akira (1)").number, "");
        assert_eq!(parse_name("Akira (1982-1990)").number, "");
    }

    #[test]
    fn survives_strange_names() {
        for name in [
            "", " ", "((", "[", "[]", "#", "v", "-", "ñ(", "1-", "...", "(]#9",
        ] {
            parse_name(name);
        }
    }
}
