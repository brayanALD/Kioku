import { useCallback, useEffect, useState } from "react";
import { engine, type Layout, type SavedLayout } from "../../engine";
import { DEFAULTS } from "./layout";

const STORAGE_KEY = "kioku.layout";
const FIRST_NAME = "Mi distribución";

/** `null` es la propuesta automática, que no se guarda. */
export type LayoutId = number | null;

export function loadLayoutId(): LayoutId {
  const id = Number(localStorage.getItem(STORAGE_KEY));
  return Number.isInteger(id) && id > 0 ? id : null;
}

export function saveLayoutId(id: LayoutId) {
  if (id === null) localStorage.removeItem(STORAGE_KEY);
  else localStorage.setItem(STORAGE_KEY, String(id));
}

const clean = ({ name, cell, gap, dense, showRest, tiles }: Layout): Layout => ({
  name,
  cell,
  gap,
  dense,
  showRest,
  tiles,
});

function freeName(saved: SavedLayout[]): string {
  const taken = new Set(saved.map(({ name }) => name.toLowerCase()));
  for (let count = 1; ; count++) {
    const name = count === 1 ? FIRST_NAME : `${FIRST_NAME} ${count}`;
    if (!taken.has(name.toLowerCase())) return name;
  }
}

/**
 * Distribuciones guardadas y cambios sin guardar.
 *
 * `changed` avisa de cambios en la biblioteca, que pueden llevarse tarjetas.
 * `propose` calcula la propuesta automática, de la que parte el primer cambio.
 */
export function useLayouts(changed: unknown, propose: () => Layout["tiles"]) {
  const [saved, setSaved] = useState<SavedLayout[] | null>(null);
  const [chosen, setChosen] = useState(loadLayoutId);
  const [edits, setEdits] = useState<ReadonlyMap<LayoutId, Layout>>(new Map());

  const reload = useCallback(async () => setSaved(await engine.layouts().catch(() => [])), []);
  useEffect(() => void reload(), [reload, changed]);

  const stored = saved?.find(({ id }) => id === chosen);
  // Una distribución borrada deja paso a la automática.
  const id: LayoutId = stored?.id ?? null;
  const layout: Layout | null = edits.get(id) ?? stored ?? null;

  function choose(next: LayoutId) {
    saveLayoutId(next);
    setChosen(next);
  }

  function edit(change: (layout: Layout) => Layout) {
    setEdits((all) => {
      const base = all.get(id) ?? stored ?? { ...DEFAULTS, name: "", tiles: propose() };
      return new Map(all).set(id, clean(change(base)));
    });
  }

  function forget(target: LayoutId) {
    setEdits((all) => {
      const rest = new Map(all);
      rest.delete(target);
      return rest;
    });
  }

  /** Guarda todo lo cambiado. Lo cambiado en la automática se vuelve una distribución. */
  async function apply() {
    const pending = new Map(edits);
    try {
      for (const [target, changes] of edits) {
        const name = changes.name || freeName(saved ?? []);
        const created = await engine.saveLayout(target, { ...changes, name });
        pending.delete(target);
        if (target === null && id === null) choose(created);
      }
    } finally {
      // Si una falla, solo queda pendiente lo que no se guardó.
      await reload();
      setEdits(pending);
    }
  }

  /** Guarda lo que se ve como otra distribución; la de partida queda como estaba. */
  async function saveAs(name: string) {
    const current = layout ?? { ...DEFAULTS, tiles: propose() };
    const created = await engine.saveLayout(null, clean({ ...current, name }));
    await reload();
    forget(id);
    choose(created);
  }

  async function rename(name: string) {
    if (!stored) return;
    await engine.saveLayout(stored.id, clean({ ...stored, name }));
    setEdits((all) => {
      const changes = all.get(stored.id);
      return changes ? new Map(all).set(stored.id, { ...changes, name }) : all;
    });
    await reload();
  }

  async function remove() {
    if (!stored) return;
    await engine.deleteLayout(stored.id);
    forget(stored.id);
    choose(null);
    await reload();
  }

  return {
    ready: saved !== null,
    saved: saved ?? [],
    id,
    layout,
    changed: edits.size > 0,
    choose,
    edit,
    apply,
    saveAs,
    rename,
    remove,
    /** Vuelve a la propuesta automática, conservando el nombre. */
    restore: () => (id === null ? forget(null) : edit(({ name }) => ({ ...DEFAULTS, name, tiles: propose() }))),
    discard: () => setEdits(new Map()),
  };
}

export type Layouts = ReturnType<typeof useLayouts>;
