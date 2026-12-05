import { useEffect, useId, useRef, useState, type ReactNode } from "react";

type ModalProps = {
  className: string;
  eyebrow: string;
  title: string;
  error: string;
  submitLabel: string;
  submitDisabled: boolean;
  onCancel: () => void;
  onSubmit: () => void;
  children: ReactNode;
};

export function Modal({
  className,
  eyebrow,
  title,
  error,
  submitLabel,
  submitDisabled,
  onCancel,
  onSubmit,
  children,
}: ModalProps) {
  const titleId = useId();
  const dialog = useRef<HTMLDivElement>(null);
  // Captured during render, before any autoFocus field inside takes focus.
  const [opener] = useState(() =>
    document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null,
  );

  useEffect(() => {
    const node = dialog.current;
    return () => {
      // Return focus to the control that opened the dialog, unless the dialog
      // is still mounted (StrictMode re-run) or something else took focus.
      setTimeout(() => {
        if (node?.isConnected || !opener?.isConnected) return;
        if (document.activeElement && document.activeElement !== document.body)
          return;
        opener.focus();
      });
    };
  }, [opener]);

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onCancel();
      }}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.stopPropagation();
        onCancel();
      }}
    >
      <div
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`card ${className}`}
      >
        <form
          onSubmit={(event) => {
            event.preventDefault();
            onSubmit();
          }}
        >
          <div className="modal-title">
            <div>
              <span className="eyebrow">{eyebrow}</span>
              <h2 id={titleId}>{title}</h2>
            </div>
            <button
              type="button"
              className="icon-button"
              aria-label="Close"
              onClick={onCancel}
            >
              ×
            </button>
          </div>
          {children}
          {error && (
            <div className="error" role="alert">
              {error}
            </div>
          )}
          <div className="modal-actions">
            <button type="button" className="secondary" onClick={onCancel}>
              Cancel
            </button>
            <button className="primary compact" disabled={submitDisabled}>
              {submitLabel}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
