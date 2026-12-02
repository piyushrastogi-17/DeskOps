export type ButtonVariant = "primary" | "secondary";

const variants: Record<ButtonVariant, string> = {
  primary: "bg-primary-600 text-surface hover:bg-primary-700",
  secondary: "border border-border bg-surface text-ink hover:bg-canvas",
};

/** Button styles, also used for links that look like buttons. */
export function buttonClass(variant: ButtonVariant = "primary") {
  return `inline-flex h-12 items-center justify-center rounded-lg px-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 disabled:cursor-not-allowed disabled:opacity-60 lg:h-10 ${variants[variant]}`;
}
