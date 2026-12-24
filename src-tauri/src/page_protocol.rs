//! Sirve las páginas a la interfaz como `comic://localhost/<id>/<página>`.
//!
//! Así viajan los bytes originales, sin convertirlos a texto ni copiarlos al disco.

use tauri::http::{Response, StatusCode, header};

use crate::state::AppState;

pub const SCHEME: &str = "comic";

pub fn respond(state: &AppState, path: &str) -> Response<Vec<u8>> {
    let page = parse(path)
        .and_then(|(id, index)| Some((state.book(id)?, index)))
        .map(|(book, index)| book.read_page(index));
    match page {
        Some(Ok(page)) => build(StatusCode::OK, page.mime, page.bytes),
        Some(Err(error)) => build(
            StatusCode::UNPROCESSABLE_ENTITY,
            "text/plain; charset=utf-8",
            error.to_string().into_bytes(),
        ),
        None => build(StatusCode::NOT_FOUND, "text/plain", Vec::new()),
    }
}

fn parse(path: &str) -> Option<(u64, usize)> {
    let (id, index) = path.strip_prefix('/')?.split_once('/')?;
    Some((id.parse().ok()?, index.parse().ok()?))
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
        assert_eq!(parse("/17/3"), Some((17, 3)));
        for path in ["", "/", "/17", "/17/", "/a/3", "/17/-1", "/17/3/4", "/../3"] {
            assert_eq!(parse(path), None, "{path}");
        }
    }
}
