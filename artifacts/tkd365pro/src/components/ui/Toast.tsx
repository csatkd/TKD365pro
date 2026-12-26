'use client';
import React, { useEffect, useRef, useSyncExternalStore } from 'react';
import { CheckCircle2, XCircle, AlertTriangle, Info, X } from 'lucide-react';
import {
  addToast,
  error,
  getPrimaryContainerSnapshot,
  getServerPrimaryContainerSnapshot,
  getServerToastSnapshot,
  getToastSnapshot,
  info,
  registerContainer,
  removeToast,
  shouldRenderToastContainer,
  showToast,
  subscribe,
  success,
  warning,
  type ToastMessage,
  type ToastType,
} from './toastStore';

export type { ToastMessage, ToastType } from './toastStore';

interface ToastContainerProps {
  toasts?: ToastMessage[];
  removeToast?: (id: string) => void;
  // Legacy prop alias support
  onRemove?: (id: string) => void;
}

let containerSeq = 0;

const TYPE_LABELS: Record<ToastType, string> = {
  success: 'Succès',
  error: 'Erreur',
  warning: 'Avertissement',
  info: 'Information',
};

/**
 * Screen-reader announcements for every toast. Mount once, at the app root:
 * live regions must already be in the page when a message is added to them,
 * which the visible containers (per page, removed when empty) cannot guarantee.
 */
export function ToastAnnouncer() {
  const toasts = useSyncExternalStore(subscribe, getToastSnapshot, getServerToastSnapshot);
  const isUrgent = (toast: ToastMessage) => toast.type === 'error' || toast.type === 'warning';
  const messages = (urgent: boolean) =>
    toasts
      .filter((toast) => isUrgent(toast) === urgent)
      .map((toast) => <p key={toast.id}>{`${TYPE_LABELS[toast.type]} : ${toast.message}`}</p>);

  // aria-atomic="false": only the new message is read, not the ones already there.
  return (
    <div className="sr-only">
      <div role="status" aria-atomic="false">{messages(false)}</div>
      <div role="alert" aria-atomic="false">{messages(true)}</div>
    </div>
  );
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
      <StatusIcon size={16} aria-hidden="true" className={`${iconColor} shrink-0 mt-0.5`} />
      <span className="flex-1 leading-snug">
        <span className="sr-only">{TYPE_LABELS[toast.type]} : </span>
        {toast.message}
      </span>
      <button type="button" aria-label="Fermer la notification" onClick={() => onRemove(toast.id)} className={`p-0.5 rounded transition-colors shrink-0 ${btnHover}`}>
        <X size={13} aria-hidden="true" />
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
  if (usingStore && !shouldRenderToastContainer(instanceId, primaryContainerId)) {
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
    ...toastApi,
  };
}

export const toastApi = {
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
