import { cn } from "@/lib/utils";

interface TextActionProps {
  onClick: () => void;
  children: React.ReactNode;
  className?: string;
}

export function TextAction({ onClick, children, className }: TextActionProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "relative text-xs font-medium text-accent cursor-pointer",
        "after:absolute after:bottom-0 after:left-0 after:h-px after:w-full after:bg-accent",
        "after:opacity-0 hover:after:opacity-100",
        "after:transition-opacity after:duration-200 after:ease-in-out",
        className,
      )}
    >
      {children}
    </button>
  );
}
