"use client";

import Link from "next/link";
import { useEffect, useRef, type ComponentProps, type ReactNode } from "react";
import { AlertTriangle, ArrowUpRight, Loader2, X } from "lucide-react";

export function cx(...values: (string | false | null | undefined)[]) {
  return values.filter(Boolean).join(" ");
}

const buttonVariants = {
  primary: "bg-brand-700 text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.12)] hover:bg-brand-800 active:bg-brand-900 disabled:bg-brand-700/45",
  secondary: "border border-line bg-surface text-ink hover:border-brand-200 hover:bg-brand-50/60 disabled:text-muted",
  danger: "bg-red-600 text-white hover:bg-red-700 disabled:bg-red-600/50",
  ghost: "text-ink hover:bg-brand-50 disabled:text-muted",
  soft: "bg-brand-50 text-brand-800 hover:bg-brand-100 disabled:text-muted",
  light: "bg-white text-brand-800 hover:bg-brand-50 disabled:text-muted",
};

type ButtonProps = ComponentProps<"button"> & {
  variant?: keyof typeof buttonVariants;
  size?: "sm" | "md" | "lg";
  loading?: boolean;
};

export function Button({ variant = "primary", size = "md", loading, className, children, disabled, ...props }: ButtonProps) {
  return (
    <button
      type="button"
      {...props}
      disabled={disabled || loading}
      className={cx(
        "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full font-semibold transition-colors disabled:cursor-not-allowed",
        size === "sm" && "min-h-9 px-3.5 text-[13px]",
        size === "md" && "min-h-11 px-5 text-sm",
        size === "lg" && "min-h-12 px-6 text-[15px]",
        buttonVariants[variant],
        className,
      )}
    >
      {loading ? <Loader2 aria-hidden className="size-4 animate-spin" /> : null}
      {children}
    </button>
  );
}

export function ButtonLink({
  variant = "primary",
  className,
  ...props
}: ComponentProps<typeof Link> & { variant?: keyof typeof buttonVariants }) {
  return (
    <Link
      {...props}
      className={cx(
        "inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold transition-colors",
        buttonVariants[variant],
        className,
      )}
    />
  );
}

export const inputClass =
  "w-full min-h-11 rounded-xl border border-line bg-surface px-3.5 text-base text-ink placeholder:text-muted/70 focus:border-brand-400 focus:outline-none focus:ring-4 focus:ring-brand-100 disabled:bg-canvas sm:text-sm";

// Une largeur passée en className remplace la largeur pleine par défaut
function fieldClass(className?: string) {
  const ownWidth = /(^|\s)w-/.test(className ?? "");
  return cx(ownWidth ? inputClass.replace("w-full ", "") : inputClass, className);
}

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input {...props} className={fieldClass(className)} />;
}

export function Select({ className, ...props }: ComponentProps<"select">) {
  return <select {...props} className={cx(fieldClass(className), "pr-8")} />;
}

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return <textarea rows={3} {...props} className={cx(fieldClass(className), "py-2")} />;
}

export function Field({
  label,
  hint,
  error,
  children,
  className,
}: {
  label: string;
  hint?: ReactNode;
  error?: string | null;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={cx("flex flex-col gap-1.5 text-sm", className)}>
      <span className="text-[13px] font-semibold text-ink">{label}</span>
      {children}
      {hint ? <span className="text-xs text-muted">{hint}</span> : null}
      {error ? <span className="text-xs text-red-700">{error}</span> : null}
    </label>
  );
}

export function Card({ className, ...props }: ComponentProps<"div">) {
  return <div {...props} className={cx("rounded-card bg-surface p-4 shadow-card ring-1 ring-black/[0.03]", className)} />;
}

// Titre de carte avec bouton rond optionnel, comme dans les tableaux de bord
export function CardTitle({ title, subtitle, href, action }: { title: ReactNode; subtitle?: ReactNode; href?: string; action?: ReactNode }) {
  return (
    <div className="mb-3 flex items-start justify-between gap-3">
      <div className="min-w-0">
        <h2 className="text-[15px] font-bold leading-tight tracking-tight">{title}</h2>
        {subtitle ? <p className="mt-0.5 text-xs text-muted">{subtitle}</p> : null}
      </div>
      {action}
      {href ? <CornerLink href={href} /> : null}
    </div>
  );
}

export function CornerLink({ href, label = "Ouvrir", light }: { href: string; label?: string; light?: boolean }) {
  return (
    <Link
      href={href}
      aria-label={label}
      className={cx(
        "grid size-9 shrink-0 place-items-center rounded-full border transition-colors",
        light ? "border-white/30 text-white hover:bg-white/10" : "border-line text-ink hover:bg-brand-50",
      )}
    >
      <ArrowUpRight aria-hidden className="size-4" />
    </Link>
  );
}

// Pastille d'icône carrée arrondie
export function IconChip({ children, tone = "green", className }: { children: ReactNode; tone?: "green" | "amber" | "red" | "gray"; className?: string }) {
  return (
    <span
      className={cx(
        "grid size-8 shrink-0 place-items-center rounded-full",
        tone === "green" && "bg-brand-50 text-brand-700",
        tone === "amber" && "bg-accent-100 text-amber-700",
        tone === "red" && "bg-red-50 text-red-600",
        tone === "gray" && "bg-canvas text-muted",
        className,
      )}
    >
      {children}
    </span>
  );
}

const tones = {
  green: "bg-brand-50 text-brand-700 ring-brand-100",
  gray: "bg-canvas text-muted ring-line",
  amber: "bg-accent-100 text-amber-800 ring-amber-200/70",
  red: "bg-red-50 text-red-700 ring-red-200",
  blue: "bg-sky-50 text-sky-800 ring-sky-200",
};

export function Badge({ tone = "gray", children, className }: { tone?: keyof typeof tones; children: ReactNode; className?: string }) {
  return (
    <span className={cx("inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset", tones[tone], className)}>
      {children}
    </span>
  );
}

export function PageHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-col gap-3 rounded-card bg-surface p-4 shadow-card ring-1 ring-black/[0.03] sm:flex-row sm:items-center sm:justify-between sm:p-5">
      <div className="min-w-0">
        <h1 className="text-lg font-bold tracking-tight sm:text-2xl">{title}</h1>
        {description ? <p className="mt-0.5 text-[13px] text-muted">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2 max-sm:[&>*]:flex-1">{actions}</div> : null}
    </div>
  );
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-col gap-3 rounded-card border border-red-200 bg-red-50 p-4 text-sm text-red-800 sm:flex-row sm:items-center">
      <AlertTriangle aria-hidden className="size-5 shrink-0" />
      <p className="flex-1">{message}</p>
      {onRetry ? (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          Réessayer
        </Button>
      ) : null}
    </div>
  );
}

export function EmptyState({ title, text, action }: { title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-card border border-dashed border-brand-200 bg-surface px-4 py-10 text-center">
      <p className="font-semibold">{title}</p>
      {text ? <p className="max-w-md text-sm text-muted">{text}</p> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}

export function Loading({ label = "Chargement" }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted" aria-live="polite">
      <Loader2 aria-hidden className="size-5 animate-spin text-brand-600" />
      {label}…
    </div>
  );
}

export function SkeletonRows({ rows = 5 }: { rows?: number }) {
  return (
    <div className="flex flex-col gap-2" aria-busy="true" aria-label="Chargement">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="h-16 animate-pulse rounded-card bg-surface" />
      ))}
    </div>
  );
}

// Fenêtre modale : feuille du bas sur mobile, boîte centrée sur grand écran
export function Modal({
  open,
  onClose,
  title,
  children,
  footer,
  wide,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className={cx(
        "m-0 mt-auto max-h-[92dvh] w-full max-w-none rounded-t-[1.75rem] bg-surface p-0 text-ink shadow-xl backdrop:bg-brand-900/45 backdrop:backdrop-blur-[2px] sm:m-auto sm:rounded-[1.75rem]",
        wide ? "sm:max-w-3xl" : "sm:max-w-lg",
      )}
    >
      {open ? (
        <div className="flex max-h-[92dvh] flex-col">
          <div className="mx-auto mt-2 h-1 w-10 rounded-full bg-line sm:hidden" aria-hidden />
          <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3">
            <h2 className="text-lg font-bold tracking-tight">{title}</h2>
            <button type="button" onClick={onClose} className="grid size-9 place-items-center rounded-full border border-line hover:bg-canvas" aria-label="Fermer">
              <X aria-hidden className="size-5" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
          {footer ? (
            <div className="flex flex-col-reverse gap-2 border-t border-line px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:flex-row sm:justify-end">
              {footer}
            </div>
          ) : null}
        </div>
      ) : null}
    </dialog>
  );
}

export function Tabs<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T;
  onChange: (value: T) => void;
  options: { value: T; label: string; count?: number }[];
}) {
  return (
    <div role="tablist" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="tab"
          aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className={cx(
            "min-h-9 shrink-0 rounded-lg px-3 text-[13px] font-semibold ring-1 ring-inset transition-colors",
            value === o.value ? "bg-brand-50 text-brand-700 ring-brand-300" : "bg-surface text-muted ring-line hover:text-ink",
          )}
        >
          {o.label}
          {o.count !== undefined ? <span className="ml-1 opacity-80">({o.count})</span> : null}
        </button>
      ))}
    </div>
  );
}

export function Stat({
  label,
  value,
  hint,
  tone,
  icon,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  tone?: "red" | "amber" | "green";
  icon?: ReactNode;
}) {
  return (
    <Card className="flex flex-col gap-2 p-3.5 sm:p-4">
      <div className="flex items-start justify-between gap-2">
        <span className="text-[12px] font-medium leading-tight text-muted sm:text-[13px]">{label}</span>
        {icon ? <IconChip tone={tone === "red" ? "red" : tone === "amber" ? "amber" : "green"}>{icon}</IconChip> : null}
      </div>
      <span
        className={cx(
          "text-lg font-bold leading-none tracking-tight tabular-nums sm:text-[1.6rem]",
          tone === "red" && "text-red-600",
          tone === "amber" && "text-amber-700",
        )}
      >
        {value}
      </span>
      {hint ? <span className="text-[11px] font-medium text-muted sm:text-xs">{hint}</span> : null}
    </Card>
  );
}

// Tableau sur grand écran ; sur mobile, chaque ligne devient une carte via renderCard
export function ResponsiveList<T>({
  items,
  keyOf,
  columns,
  renderCard,
  onRowClick,
}: {
  items: T[];
  keyOf: (item: T) => string;
  columns: { header: string; cell: (item: T) => ReactNode; align?: "right" }[];
  renderCard: (item: T) => ReactNode;
  onRowClick?: (item: T) => void;
}) {
  return (
    <>
      <ul className="flex flex-col gap-2 md:hidden">
        {items.map((item) => (
          <li key={keyOf(item)}>
            {onRowClick ? (
              <button type="button" onClick={() => onRowClick(item)} className="w-full text-left">
                <Card className="transition-colors active:bg-brand-50/60">{renderCard(item)}</Card>
              </button>
            ) : (
              <Card>{renderCard(item)}</Card>
            )}
          </li>
        ))}
      </ul>
      <div className="hidden overflow-x-auto rounded-card bg-surface shadow-card ring-1 ring-black/[0.03] md:block">
        <table className="w-full text-sm">
          <thead className="border-b border-line text-left text-xs text-muted">
            <tr>
              {columns.map((c) => (
                <th key={c.header} className={cx("px-4 py-3.5 font-semibold", c.align === "right" && "text-right")}>
                  {c.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {items.map((item) => (
              <tr
                key={keyOf(item)}
                onClick={onRowClick ? () => onRowClick(item) : undefined}
                className={cx(onRowClick && "cursor-pointer hover:bg-brand-50/50")}
              >
                {columns.map((c) => (
                  <td key={c.header} className={cx("px-4 py-3 align-middle", c.align === "right" && "text-right tabular-nums")}>
                    {c.cell(item)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
