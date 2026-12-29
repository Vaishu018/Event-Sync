import { createContext, useCallback, useContext, useState } from 'react';

const ToastContext = createContext(null);

let idCounter = 0;

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  const dismiss = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback(
    (message, tone = 'success') => {
      const id = ++idCounter;
      setToasts((prev) => [...prev, { id, message, tone }]);
      setTimeout(() => dismiss(id), 5000);
    },
    [dismiss]
  );

  return (
    <ToastContext.Provider value={notify}>
      {children}
      <div className="fixed bottom-4 right-4 z-50 flex w-full max-w-sm flex-col gap-2" role="status" aria-live="polite">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`glass-panel flex items-start gap-3 px-4 py-3 text-sm ${
              toast.tone === 'error' ? 'border-red-300/60' : 'border-emerald-300/60'
            }`}
          >
            <span
              className="mt-0.5 h-2 w-2 shrink-0 rounded-full"
              style={{
                background: toast.tone === 'error' ? 'linear-gradient(135deg, #ef4444, #f97316)' : 'linear-gradient(135deg, #22c55e, #3b82f6)',
              }}
              aria-hidden="true"
            />
            <span className="flex-1 text-ink">{toast.message}</span>
            <button
              type="button"
              onClick={() => dismiss(toast.id)}
              aria-label="Dismiss message"
              className="text-muted transition hover:text-ink"
            >
              &times;
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const notify = useContext(ToastContext);
  if (!notify) throw new Error('useToast must be used within a ToastProvider');
  return notify;
}
