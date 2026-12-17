export type ToastType = 'success' | 'error' | 'warning' | 'info';

export interface ToastMessage {
  id: string;
  type: ToastType;
  message: string;
}

const VALID_TYPES = new Set<string>(['success', 'error', 'warning', 'info']);

function isToastType(value: unknown): value is ToastType {
  return typeof value === 'string' && VALID_TYPES.has(value);
}

let toastStore: ToastMessage[] = [];
let mountedContainers: string[] = [];
const listeners = new Set<() => void>();

function emitChange() {
  for (const listener of listeners) listener();
}

export function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getToastSnapshot(): ToastMessage[] {
  return toastStore;
}

export function getServerToastSnapshot(): ToastMessage[] {
  return [];
}

export function getPrimaryContainerSnapshot(): string | undefined {
  return mountedContainers[0];
}

export function getServerPrimaryContainerSnapshot(): string | undefined {
  return undefined;
}

export function registerContainer(id: string) {
  mountedContainers = [...mountedContainers, id];
  emitChange();
  return () => {
    mountedContainers = mountedContainers.filter((containerId) => containerId !== id);
    emitChange();
  };
}

export function shouldRenderToastContainer(
  instanceId: string,
  primaryContainerId: string | undefined
): boolean {
  return !primaryContainerId || primaryContainerId === instanceId;
}

function pushToast(type: ToastType, message: string) {
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
  toastStore = [...toastStore, { id, type, message }];
  emitChange();
}

export function removeToast(id: string) {
  if (!toastStore.some((toast) => toast.id === id)) return;
  toastStore = toastStore.filter((toast) => toast.id !== id);
  emitChange();
}

// Support every calling style already used across TKD365 pro.
export function addToast(
  first: ToastType | string | { type?: ToastType; message: string },
  second?: ToastType | string
) {
  if (typeof first === 'object' && first !== null) {
    const type = isToastType(first.type) ? first.type : 'success';
    pushToast(type, first.message || '');
    return;
  }
  if (second === undefined) {
    pushToast('success', first || '');
    return;
  }
  if (isToastType(first) && !isToastType(second)) {
    pushToast(first, second);
  } else if (isToastType(second)) {
    pushToast(second, first);
  } else if (isToastType(first)) {
    pushToast(first, second);
  } else {
    pushToast('success', first || second || '');
  }
}

export function showToast(
  messageOrObj: string | { type?: ToastType; message: string },
  type?: ToastType | string
) {
  if (typeof messageOrObj === 'object' && messageOrObj !== null) {
    addToast(messageOrObj);
    return;
  }
  if (type === undefined) {
    pushToast('success', messageOrObj || '');
    return;
  }
  if (isToastType(type)) {
    pushToast(type, messageOrObj);
  } else if (isToastType(messageOrObj)) {
    pushToast(messageOrObj, type);
  } else {
    pushToast('success', messageOrObj);
  }
}

export function success(message: string) {
  pushToast('success', message);
}

export function error(message: string) {
  pushToast('error', message);
}

export function warning(message: string) {
  pushToast('warning', message);
}

export function info(message: string) {
  pushToast('info', message);
}
