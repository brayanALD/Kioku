//! Límite de memoria para el proceso que lee los PDF.

use std::io;

/// Suficiente para el PDF más grande que se admite y dibujar una página.
const MAX_BYTES: usize = 1536 * 1024 * 1024;

/// Impide que este proceso use más memoria de la permitida. Al superarla, termina.
///
/// Es la única función del proyecto con código `unsafe`: llama directamente a
/// Windows, y el compilador no puede comprobar lo que hace el sistema.
#[cfg(windows)]
pub fn limit_this_process() -> io::Result<()> {
    use std::{mem::size_of, ptr::null};

    use windows_sys::Win32::System::{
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
