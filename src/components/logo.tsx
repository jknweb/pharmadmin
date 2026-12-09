// Marque PharmaGest : croix de pharmacie dans un cercle vert sapin
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden className={`size-8 shrink-0 ${className ?? ""}`}>
      <circle cx="16" cy="16" r="16" fill="#1b4d42" />
      <path d="M13 8.5h6v4.5h4.5v6H19v4.5h-6V19H8.5v-6H13z" fill="#fff" />
      <circle cx="24.5" cy="7.5" r="3" fill="#f2c335" />
    </svg>
  );
}

export function Logo({ name = "PharmaGest", className }: { name?: string; className?: string }) {
  return (
    <span className={`flex min-w-0 items-center gap-2 ${className ?? ""}`}>
      <LogoMark />
      <span className="truncate text-[17px] font-extrabold tracking-tight text-ink">{name}</span>
    </span>
  );
}
