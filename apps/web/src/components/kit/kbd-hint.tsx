import { Kbd, KbdGroup } from "@/components/ui/kbd";
import { cn } from "@/lib/utils";

/** A footer hint such as `J K move`: the keys, then what they do. */
export function KbdHint({ keys, label, className }: { keys: readonly string[]; label: string; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-muted-foreground text-xs", className)}>
      <KbdGroup>
        {keys.map((key) => (
          <Kbd key={key}>{key}</Kbd>
        ))}
      </KbdGroup>
      {label}
    </span>
  );
}
