use std::io::{self, Read};

use crate::ComicError;

pub(crate) const MAX_ENTRIES: usize = 50_000;
pub(crate) const MAX_PAGE_BYTES: u64 = 128 * 1024 * 1024;

/// Lee hasta `limit` bytes reales. No confía en el tamaño que declara el archivo.
pub(crate) fn read_limited(reader: impl Read, limit: u64) -> Result<Vec<u8>, ComicError> {
    let mut bytes = Vec::new();
    reader
        .take(limit + 1)
        .read_to_end(&mut bytes)
        .map_err(from_read_error)?;
    if bytes.len() as u64 > limit {
        return Err(ComicError::PageTooLarge);
    }
    Ok(bytes)
}

/// Distingue un archivo dañado de un fallo del disco.
pub(crate) fn from_read_error(error: io::Error) -> ComicError {
    match error.kind() {
        // Un CRC incorrecto o datos cortados: el problema es el archivo.
        io::ErrorKind::InvalidData
        | io::ErrorKind::InvalidInput
        | io::ErrorKind::UnexpectedEof
        | io::ErrorKind::Other => ComicError::Damaged,
        _ => ComicError::Io(error),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn stops_reading_past_the_limit() {
        assert_eq!(read_limited(&b"1234"[..], 4).unwrap(), b"1234");
        assert!(matches!(
            read_limited(io::repeat(0), 1024),
            Err(ComicError::PageTooLarge)
        ));
    }
}
