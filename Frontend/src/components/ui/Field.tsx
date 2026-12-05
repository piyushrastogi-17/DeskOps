import type { ReactNode } from "react";

type FieldProps = {
  id: string;
  label: string;
  description?: string;
  error?: string;
  /** Gets the props that tie the control to its label and messages. */
  children: (control: {
    id: string;
    className: string;
    "aria-invalid": boolean;
    "aria-describedby": string | undefined;
  }) => ReactNode;
};

export function Field({ id, label, description, error, children }: FieldProps) {
  const describedBy = [description && `${id}-description`, error && `${id}-error`]
    .filter(Boolean)
    .join(" ");

  return (
    <div className="flex w-full flex-col gap-2">
      <label htmlFor={id}>{label}</label>
      {description && (
        <p id={`${id}-description`} className="text-muted">
          {description}
        </p>
      )}
      {children({
        id,
        className: `w-full rounded-lg border bg-surface px-4 py-2 placeholder:text-muted focus-visible:outline-2 focus-visible:outline-primary-600 ${error ? "border-danger" : "border-border"}`,
        "aria-invalid": Boolean(error),
        "aria-describedby": describedBy || undefined,
      })}
      {error && (
        <p id={`${id}-error`} className="text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
