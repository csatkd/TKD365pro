'use client';
import React, { useEffect, useRef, useSyncExternalStore } from 'react';
import { CheckCircle2, XCircle, AlertTriangle, Info, X } from 'lucide-react';

export type ToastType = 'success' | 'error' | 'warning' | 'info';

export interface ToastMessage {
  id: string;
  type: ToastType;
  message: string;
}

interface ToastContainerProps {
  toasts?: ToastMessage[];
  removeToast?: (id: string) => void;
  // Legacy prop alias support
  onRemove?: (id: string) => void;
}

const VALID_TYPES = new Set<string>(['success', 'error', 'warning', 'info']);

function isToastType(value: unknown): value is ToastType {
  return typeof value === 'string' && VALID_TYPES.has(value);
}

let toastStore: ToastMessage[] = [];
let mountedContainers: string[] = [];
const listeners = new Set<() => void>();
let containerSeq = 0;

function emitChange() {
  for (const listener of listeners) {
    listener();
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const EMPTY_TOASTS: ToastMessage[] = [];
function getToastSnapshot(): ToastMessage[] {
  return toastStore;
}
function getServerToastSnapshot(): ToastMessage[] {
  return EMPTY_TOASTS;
}

function getPrimaryContainerSnapshot(): string | undefined {
  return mountedContainers[0];
}
function getServerPrimaryContainerSnapshot(): string | undefined {
  return undefined;
}

function registerContainer(id: string) {
  mountedContainers = [...mountedContainers, id];
  emitChange();
  return () => {
    mountedContainers = mountedContainers.filter((c) => c !== id);
    emitChange();
  };
}

function pushToast(type: ToastType, message: string) {
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
  toastStore = [...toastStore, { id, type, message }];
  emitChange();
}

function removeToast(id: string) {
  if (!toastStore.some((t) => t.id === id)) return;
  toastStore = toastStore.filter((t) => t.id !== id);
  emitChange();
}

// Support all calling styles used across the app:
// - addToast('success', 'message')          — type first
// - addToast('message', 'success')          — message first
// - addToast({ type: 'success', message })  — object style
// - addToast('message')                     — defaults to 'success'
function addToast(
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

// showToast(message, type?) — also tolerates (type, message) and ({ type, message })
function showToast(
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

function success(message: string) {
  pushToast('success', message);
}
function error(message: string) {
  pushToast('error', message);
}
function warning(message: string) {
  pushToast('warning', message);
}
function info(message: string) {
  pushToast('info', message);
}

function ToastItem({ toast, onRemove }: { toast: ToastMessage; onRemove: (id: string) => void }) {
  useEffect(() => {
    const timer = setTimeout(() => onRemove(toast.id), 4000);
    return () => clearTimeout(timer);
  }, [onRemove, toast.id]);

  const isSuccess = toast.type === 'success';
  const isWarning = toast.type === 'warning';
  const isInfo = toast.type === 'info';

  const styles = isSuccess
    ? 'bg-green-50 border-green-200 text-green-800'
    : isWarning
    ? 'bg-amber-50 border-amber-200 text-amber-800'
    : isInfo
    ? 'bg-blue-50 border-blue-200 text-blue-800'
    : 'bg-red-50 border-red-200 text-red-800';

  const StatusIcon = isSuccess ? CheckCircle2 : isWarning ? AlertTriangle : isInfo ? Info : XCircle;
  const iconColor = isSuccess
    ? 'text-green-600'
    : isWarning
    ? 'text-amber-600'
    : isInfo
    ? 'text-blue-600'
    : 'text-red-500';
  const btnHover = isSuccess
    ? 'hover:bg-green-200 text-green-600'
    : isWarning
    ? 'hover:bg-amber-200 text-amber-600'
    : isInfo
    ? 'hover:bg-blue-200 text-blue-600'
    : 'hover:bg-red-200 text-red-500';

  return (
    <div className={`flex items-start gap-3 px-4 py-3 rounded-xl shadow-lg border text-sm font-500 animate-fade-in max-w-sm w-full ${styles}`}>
      <StatusIcon size={16} className={`${iconColor} shrink-0 mt-0.5`} />
      <span className="flex-1 leading-snug">{toast.message}</span>
      <button onClick={() => onRemove(toast.id)} className={`p-0.5 rounded transition-colors shrink-0 ${btnHover}`}>
        <X size={13} />
      </button>
    </div>
  );
}

export function ToastContainer({
  toasts: propToasts,
  removeToast: propRemoveToast,
  onRemove,
}: ToastContainerProps = {}) {
  const storeToasts = useSyncExternalStore(subscribe, getToastSnapshot, getServerToastSnapshot);
  const primaryContainerId = useSyncExternalStore(
    subscribe,
    getPrimaryContainerSnapshot,
    getServerPrimaryContainerSnapshot
  );
  const instanceIdRef = useRef<string | null>(null);
  if (instanceIdRef.current === null) {
    instanceIdRef.current = `toast-container-${++containerSeq}`;
  }
  const instanceId = instanceIdRef.current;

  useEffect(() => registerContainer(instanceId), [instanceId]);

  const usingStore = propToasts === undefined || propToasts === storeToasts;
  if (usingStore && primaryContainerId && primaryContainerId !== instanceId) {
    return null;
  }

  const activeToasts = propToasts ?? storeToasts;
  const handleRemove = propRemoveToast || onRemove || removeToast;
  if (!activeToasts || activeToasts.length === 0) return null;

  return (
    <div className="fixed bottom-6 right-4 sm:right-6 z-[100] flex flex-col gap-2 items-end">
      {activeToasts.map((t) => (
        <ToastItem key={t.id} toast={t} onRemove={handleRemove} />
      ))}
    </div>
  );
}

export function useToast() {
  const toasts = useSyncExternalStore(subscribe, getToastSnapshot, getServerToastSnapshot);

  return {
    toasts,
    addToast,
    removeToast,
    remove: removeToast,
    showToast,
    toast: showToast,
    success,
    error,
    warning,
    info,
    toastSuccess: success,
    toastError: error,
    toastWarning: warning,
    toastInfo: info,
  };
}
