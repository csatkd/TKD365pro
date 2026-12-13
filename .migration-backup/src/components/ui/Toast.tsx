'use client';
import React, { useEffect, useState } from 'react';
import { CheckCircle2, XCircle, AlertTriangle, X } from 'lucide-react';
import Icon from '@/components/ui/AppIcon';


export type ToastType = 'success' | 'error' | 'warning';

export interface ToastMessage {
  id: string;
  type: ToastType;
  message: string;
}

interface ToastContainerProps {
  toasts: ToastMessage[];
  removeToast: (id: string) => void;
  // Legacy prop alias support
  onRemove?: (id: string) => void;
}

function ToastItem({ toast, onRemove }: { toast: ToastMessage; onRemove: () => void }) {
  useEffect(() => {
    const timer = setTimeout(onRemove, 4000);
    return () => clearTimeout(timer);
  }, [onRemove]);

  const isSuccess = toast.type === 'success';
  const isWarning = toast.type === 'warning';

  const styles = isSuccess
    ? 'bg-green-50 border-green-200 text-green-800'
    : isWarning
    ? 'bg-amber-50 border-amber-200 text-amber-800' :'bg-red-50 border-red-200 text-red-800';

  const Icon = isSuccess ? CheckCircle2 : isWarning ? AlertTriangle : XCircle;
  const iconColor = isSuccess ? 'text-green-600' : isWarning ? 'text-amber-600' : 'text-red-500';
  const btnHover = isSuccess ? 'hover:bg-green-200 text-green-600' : isWarning ? 'hover:bg-amber-200 text-amber-600' : 'hover:bg-red-200 text-red-500';

  return (
    <div className={`flex items-start gap-3 px-4 py-3 rounded-xl shadow-lg border text-sm font-500 animate-fade-in max-w-sm w-full ${styles}`}>
      <Icon size={16} className={`${iconColor} shrink-0 mt-0.5`} />
      <span className="flex-1 leading-snug">{toast.message}</span>
      <button onClick={onRemove} className={`p-0.5 rounded transition-colors shrink-0 ${btnHover}`}>
        <X size={13} />
      </button>
    </div>
  );
}

export function ToastContainer({ toasts, removeToast, onRemove }: ToastContainerProps) {
  const handleRemove = removeToast || onRemove || (() => {});
  if (!toasts || toasts.length === 0) return null;
  return (
    <div className="fixed bottom-6 right-4 sm:right-6 z-[100] flex flex-col gap-2 items-end">
      {toasts.map((t) => (
        <ToastItem key={t.id} toast={t} onRemove={() => handleRemove(t.id)} />
      ))}
    </div>
  );
}

export function useToast() {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  // Support both calling styles:
  // addToast('success', 'message')  — legacy
  // addToast({ type: 'success', message: 'message' })  — object style used across app
  function addToast(typeOrObj: ToastType | { type: ToastType; message: string }, message?: string) {
    const id = `${Date.now()}-${Math.random()}`;
    if (typeof typeOrObj === 'object') {
      setToasts((prev) => [...prev, { id, type: typeOrObj.type, message: typeOrObj.message }]);
    } else {
      setToasts((prev) => [...prev, { id, type: typeOrObj, message: message || '' }]);
    }
  }

  function removeToast(id: string) {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }

  function success(message: string) { addToast('success', message); }
  function error(message: string) { addToast('error', message); }
  function warning(message: string) { addToast('warning', message); }

  return { toasts, addToast, removeToast, success, error, warning };
}
