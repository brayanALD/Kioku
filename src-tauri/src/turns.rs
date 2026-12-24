use std::sync::{Condvar, Mutex};

use crate::state::lock;

/// Reparte un número fijo de turnos, para limitar cuántos trabajos pesados hay a la vez.
pub struct Turns {
    free: Mutex<usize>,
    released: Condvar,
}

/// Turno en uso. Se devuelve al soltarlo.
pub struct Turn<'a>(&'a Turns);

impl Turns {
    pub fn new(count: usize) -> Self {
        Self {
            free: Mutex::new(count),
            released: Condvar::new(),
        }
    }

    /// Espera hasta que haya un turno libre.
    pub fn take(&self) -> Turn<'_> {
        let mut free = self
            .released
            .wait_while(lock(&self.free), |free| *free == 0)
            .unwrap_or_else(|error| error.into_inner());
        *free -= 1;
        Turn(self)
    }
}

impl Drop for Turn<'_> {
    fn drop(&mut self) {
        *lock(&self.0.free) += 1;
        self.0.released.notify_one();
    }
}

#[cfg(test)]
mod tests {
    use std::{
        sync::atomic::{AtomicUsize, Ordering},
        thread,
        time::Duration,
    };

    use super::*;

    #[test]
    fn never_exceeds_the_limit() {
        let (turns, running, most) = (Turns::new(2), AtomicUsize::new(0), AtomicUsize::new(0));
        thread::scope(|scope| {
            for _ in 0..8 {
                scope.spawn(|| {
                    let _turn = turns.take();
                    most.fetch_max(running.fetch_add(1, Ordering::SeqCst) + 1, Ordering::SeqCst);
                    thread::sleep(Duration::from_millis(5));
                    running.fetch_sub(1, Ordering::SeqCst);
                });
            }
        });
        assert_eq!(most.into_inner(), 2);
    }
}
