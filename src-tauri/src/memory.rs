//! Memoria del proceso que lee los PDF: su límite y la proyección del archivo.
//!
//! Aquí está todo el código `unsafe` del proyecto. Son llamadas en las que el compilador
//! no puede comprobar lo que hace el sistema.

use std::{fs::File, io};

use memmap2::Mmap;

/// Suficiente para cargar un PDF que no se pueda proyectar y dibujar una página.
const MAX_BYTES: usize = 1536 * 1024 * 1024;

/// Proyecta un archivo: se lee como si estuviera en memoria, pero Windows trae del disco
/// solo las partes que se usan y las descarta cuando hace falta sitio.
///
/// Solo debe usarse en el proceso que lee los PDF. Si la unidad se desconecta, Windows
/// cierra el proceso que toque la parte que falta.
pub fn map_file(file: &File) -> io::Result<Mmap> {
    // SAFETY: el contenido no puede cambiar mientras se usa. Quien llama tiene el archivo
    // abierto sin permitir que otros programas escriban en él.
    unsafe { Mmap::map(file) }
}

/// Impide que este proceso use más memoria de la permitida. Al superarla, termina.
///
/// Tampoco muestra ventanas de error: si termina, ya lo explica Kioku.
#[cfg(windows)]
pub fn limit_this_process() -> io::Result<()> {
    use std::{mem::size_of, ptr::null};

    use windows_sys::Win32::System::{
        Diagnostics::Debug::{SEM_FAILCRITICALERRORS, SEM_NOGPFAULTERRORBOX, SetErrorMode},
        JobObjects::{
            AssignProcessToJobObject, CreateJobObjectW, JOB_OBJECT_LIMIT_PROCESS_MEMORY,
            JOBOBJECT_EXTENDED_LIMIT_INFORMATION, JobObjectExtendedLimitInformation,
            SetInformationJobObject,
        },
        Threading::GetCurrentProcess,
    };

    let mut limits = JOBOBJECT_EXTENDED_LIMIT_INFORMATION::default();
    limits.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_PROCESS_MEMORY;
    limits.ProcessMemoryLimit = MAX_BYTES;

    // SAFETY: `limits` vive durante toda la llamada y se indica su tamaño exacto.
    // El grupo no se cierra a propósito: debe durar tanto como el proceso.
    let applied = unsafe {
        SetErrorMode(SEM_FAILCRITICALERRORS | SEM_NOGPFAULTERRORBOX);
        let job = CreateJobObjectW(null(), null());
        !job.is_null()
            && SetInformationJobObject(
                job,
                JobObjectExtendedLimitInformation,
                (&raw const limits).cast(),
                size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32,
            ) != 0
            && AssignProcessToJobObject(job, GetCurrentProcess()) != 0
    };
    if applied {
        Ok(())
    } else {
        Err(io::Error::last_os_error())
    }
}

#[cfg(not(windows))]
pub fn limit_this_process() -> io::Result<()> {
    Ok(())
}
