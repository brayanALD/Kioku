//! Sirve imágenes a la interfaz:
//! - `comic://localhost/page/<apertura>/<página>`: página del cómic abierto.
//! - `comic://localhost/thumb/<apertura>/<página>`: su miniatura.
//! - `comic://localhost/cover/<cómic>`: portada de la biblioteca.
//! - `comic://localhost/cover-large/<cómic>`: la misma, para tarjetas grandes.
//!
//! Así viajan los bytes originales, sin convertirlos a texto ni copiarlos al disco.

use tauri::http::{Response, StatusCode, header};

use crate::{covers, state::AppState};

pub const SCHEME: &str = "comic";
/// Avisa de que la imagen es una foto girada: hay que enderezarla antes de recortarla.
const TURNED: &str = "x-turned";
/// Bytes de una imagen en los que se busca cómo está girada.
const START: usize = 64 * 1024;

pub fn respond(state: &AppState, path: &str) -> Response<Vec<u8>> {
    let image = match parse(path) {
        Some(Address::Page { book, index }) => state
            .book(book)
            .map(|book| book.read_page(index).map_err(|error| error.to_string())),
        Some(Address::Thumbnail { book, index }) => state.book(book).map(|book| {
            state
                .thumbnail(&book, index)
                .map_err(|error| error.to_string())
        }),
        Some(Address::Cover { comic, large }) => Some(covers::cover(state, comic, large)),
        None => None,
    };
    match image {
        Some(Ok(image)) => {
            let start = &image.bytes[..image.bytes.len().min(START)];
            let turned = comic_imaging::is_turned(start);
            let mut response = build(StatusCode::OK, image.mime, image.bytes);
            if turned {
                let yes = header::HeaderValue::from_static("1");
                response.headers_mut().insert(TURNED, yes);
            }
            response
        }
        Some(Err(error)) => build(
            StatusCode::UNPROCESSABLE_ENTITY,
            "text/plain; charset=utf-8",
            error.into_bytes(),
        ),
        None => build(StatusCode::NOT_FOUND, "text/plain", Vec::new()),
    }
}

#[derive(Debug, PartialEq, Eq)]
enum Address {
    Page { book: u64, index: usize },
    Thumbnail { book: u64, index: usize },
    Cover { comic: i64, large: bool },
}

fn parse(path: &str) -> Option<Address> {
    let (kind, rest) = path.strip_prefix('/')?.split_once('/')?;
    match kind {
        "page" | "thumb" => {
            let (book, index) = rest.split_once('/')?;
            let (book, index) = (book.parse().ok()?, index.parse().ok()?);
            Some(if kind == "page" {
                Address::Page { book, index }
            } else {
                Address::Thumbnail { book, index }
            })
        }
        "cover" | "cover-large" => Some(Address::Cover {
            comic: rest.parse().ok()?,
            large: kind == "cover-large",
        }),
        _ => None,
    }
}

fn build(status: StatusCode, mime: &str, body: Vec<u8>) -> Response<Vec<u8>> {
    let mut response = Response::new(body);
    *response.status_mut() = status;
    let headers = response.headers_mut();
    if let Ok(value) = mime.parse() {
        headers.insert(header::CONTENT_TYPE, value);
    }
    // Evita que WebView2 deje copias de los cómics en su caché de disco.
    headers.insert(
        header::CACHE_CONTROL,
        header::HeaderValue::from_static("no-store"),
    );
    // La interfaz tiene otro origen y necesita leer las páginas para reducirlas.
    // Solo ella puede usar este protocolo: no existe fuera de la aplicación.
    headers.insert(
        header::ACCESS_CONTROL_ALLOW_ORIGIN,
        header::HeaderValue::from_static("*"),
    );
    headers.insert(
        header::ACCESS_CONTROL_EXPOSE_HEADERS,
        header::HeaderValue::from_static(TURNED),
    );
    headers.insert(
        header::X_CONTENT_TYPE_OPTIONS,
        header::HeaderValue::from_static("nosniff"),
    );
    response
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_only_well_formed_addresses() {
        assert_eq!(
            parse("/page/17/3"),
            Some(Address::Page { book: 17, index: 3 })
        );
        assert_eq!(
            parse("/thumb/17/3"),
            Some(Address::Thumbnail { book: 17, index: 3 })
        );
        for (path, large) in [("/cover/5", false), ("/cover-large/5", true)] {
            assert_eq!(parse(path), Some(Address::Cover { comic: 5, large }));
        }
        for path in [
            "",
            "/",
            "/17/3",
            "/page/17",
            "/page/a/3",
            "/page/17/-1",
            "/page/17/3/4",
            "/cover/",
            "/cover/../x",
            "/otro/1",
        ] {
            assert_eq!(parse(path), None, "{path}");
        }
    }
}
