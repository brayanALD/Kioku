use std::cmp::Ordering;

/// Compara textos como lo haría una persona: `pagina2` va antes que `pagina10`.
///
/// No distingue mayúsculas; si solo difieren en eso, desempata por el texto exacto.
pub fn natural_cmp(a: &str, b: &str) -> Ordering {
    let (mut left, mut right) = (a, b);
    loop {
        let (Some(l), Some(r)) = (left.chars().next(), right.chars().next()) else {
            return left.len().cmp(&right.len()).then_with(|| a.cmp(b));
        };
        let order = if l.is_ascii_digit() && r.is_ascii_digit() {
            compare_numbers(take_digits(&mut left), take_digits(&mut right))
        } else {
            left = &left[l.len_utf8()..];
            right = &right[r.len_utf8()..];
            l.to_lowercase().cmp(r.to_lowercase())
        };
        if order != Ordering::Equal {
            return order;
        }
    }
}

/// Separa los dígitos iniciales y avanza el texto hasta después de ellos.
fn take_digits<'a>(text: &mut &'a str) -> &'a str {
    let end = text
        .find(|c: char| !c.is_ascii_digit())
        .unwrap_or(text.len());
    let (digits, rest) = text.split_at(end);
    *text = rest;
    digits
}

/// Compara números de cualquier longitud sin convertirlos, así no pueden desbordar.
fn compare_numbers(a: &str, b: &str) -> Ordering {
    let (a, b) = (a.trim_start_matches('0'), b.trim_start_matches('0'));
    a.len().cmp(&b.len()).then_with(|| a.cmp(b))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sorts_pages_in_reading_order() {
        let mut pages = vec!["p10.jpg", "P2.jpg", "p1.jpg", "cap2/01.jpg", "cap10/01.jpg"];
        pages.sort_by(|a, b| natural_cmp(a, b));
        assert_eq!(
            pages,
            ["cap2/01.jpg", "cap10/01.jpg", "p1.jpg", "P2.jpg", "p10.jpg"]
        );
    }

    #[test]
    fn handles_huge_numbers_accents_and_leading_zeros() {
        let huge = "9".repeat(60);
        assert_eq!(natural_cmp("1", &huge), Ordering::Less);
        assert_eq!(natural_cmp("ñ002", "Ñ10"), Ordering::Less);
        assert_ne!(natural_cmp("01", "1"), Ordering::Equal);
        assert_eq!(natural_cmp("", ""), Ordering::Equal);
    }
}
