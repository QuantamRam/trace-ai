import React from 'react';
import { AlertCircle, CheckCircle2, Info } from 'lucide-react';

export interface ToastItem {
  id: string;
  message: string;
  type: 'info' | 'success' | 'error';
}

export const ToastContainer: React.FC<{ toasts: ToastItem[] }> = ({ toasts }) => {
  if (toasts.length === 0) return null;
  return (
    <div className="toast-container" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.type}`}>
          {t.type === 'success' ? (
            <CheckCircle2 size={15} />
          ) : t.type === 'error' ? (
            <AlertCircle size={15} />
          ) : (
            <Info size={15} />
          )}
          <span>{t.message}</span>
        </div>
      ))}
    </div>
  );
};
