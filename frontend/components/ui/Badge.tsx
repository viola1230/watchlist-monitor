type Variant = "green" | "red" | "yellow" | "blue" | "gray";

const styles: Record<Variant, string> = {
  green: "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20",
  red:   "bg-red-500/10 text-red-400 border border-red-500/20",
  yellow:"bg-amber-500/10 text-amber-400 border border-amber-500/20",
  blue:  "bg-blue-500/10 text-blue-400 border border-blue-500/20",
  gray:  "bg-slate-500/10 text-slate-400 border border-slate-500/20",
};

export function Badge({ children, variant = "gray" }: { children: React.ReactNode; variant?: Variant }) {
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${styles[variant]}`}>
      {children}
    </span>
  );
}
