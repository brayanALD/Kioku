//! Imágenes BMP sin comprimir: la forma más rápida de pasar a la ventana una
//! página recién dibujada. Comprimirla tardaría más que dibujarla.

pub(crate) const HEADER_BYTES: usize = 54;

/// Escribe la cabecera de una imagen de 24 bits, con las filas de arriba abajo.
pub(crate) fn write_header(out: &mut Vec<u8>, width: u32, height: u32) {
    let pixels = row_bytes(width) * height as usize;
    out.extend(b"BM");
    for value in [
        (HEADER_BYTES + pixels) as u32,
        0,
        HEADER_BYTES as u32,
        40,
        width,
    ] {
        out.extend(value.to_le_bytes());
    }
    // Altura negativa: la primera fila es la de arriba.
    out.extend((-(height as i32)).to_le_bytes());
    out.extend(1u16.to_le_bytes());
    out.extend(24u16.to_le_bytes());
    for value in [0, pixels as u32, 0, 0, 0, 0] {
        out.extend(value.to_le_bytes());
    }
}

/// Convierte píxeles RGBA opacos en un BMP.
pub(crate) fn encode(width: u32, height: u32, rgba: &[u8]) -> Vec<u8> {
    let row = row_bytes(width);
    let mut out = Vec::with_capacity(HEADER_BYTES + row * height as usize);
    write_header(&mut out, width, height);
    for (index, pixels) in rgba.chunks_exact(width as usize * 4).enumerate() {
        out.extend(
            pixels
                .as_chunks()
                .0
                .iter()
                .flat_map(|[r, g, b, _]| [*b, *g, *r]),
        );
        out.resize(HEADER_BYTES + row * (index + 1), 0);
    }
    out
}

/// Cada fila ocupa un múltiplo de 4 bytes.
fn row_bytes(width: u32) -> usize {
    (width as usize * 3).next_multiple_of(4)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn stores_rows_from_top_to_bottom_with_padding() {
        let red = [255, 0, 0, 255];
        let blue = [0, 0, 255, 255];
        let bytes = encode(1, 2, &[red, blue].concat());
        assert_eq!(bytes.len(), HEADER_BYTES + 8);
        assert_eq!(bytes[HEADER_BYTES..], [0, 0, 255, 0, 255, 0, 0, 0]);
    }
}
