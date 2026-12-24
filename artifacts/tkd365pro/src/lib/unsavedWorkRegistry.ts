import { useLayoutEffect } from 'react';

export interface UnsavedWorkItem {
  id: string;
  label: string;
}

const unsavedWork = new Map<string, string>();
const listeners = new Set<() => void>();

export function getUnsavedWork(): UnsavedWorkItem[] {
  return Array.from(unsavedWork, ([id, label]) => ({ id, label }));
}

export function hasUnsavedWork(): boolean {
  return unsavedWork.size > 0;
}

export function guardBeforeUnload(
  event: Pick<BeforeUnloadEvent, 'preventDefault' | 'returnValue'>,
): boolean {
  if (!hasUnsavedWork()) return false;
  event.preventDefault();
  event.returnValue = '';
  return true;
}

export function setUnsavedWork(id: string, label: string, isUnsaved: boolean): void {
  const currentLabel = unsavedWork.get(id);
  const changed = isUnsaved ? currentLabel !== label : unsavedWork.has(id);
  if (!changed) return;

  if (isUnsaved) unsavedWork.set(id, label);
  else unsavedWork.delete(id);

  listeners.forEach((listener) => listener());
}

export function subscribeToUnsavedWork(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useUnsavedWork(id: string, label: string, isUnsaved: boolean): void {
  useLayoutEffect(() => {
    setUnsavedWork(id, label, isUnsaved);
    return () => setUnsavedWork(id, label, false);
  }, [id, label, isUnsaved]);
}
