import * as React from "react";

import { cn } from "@/lib/utils";

const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.ComponentProps<"textarea">
>(({ className, ...props }, ref) => {
  return (
    <textarea
      className={cn(
          "flex min-h-24 w-full rounded-md border border-input bg-background/65 px-3 py-3 text-base shadow-none transition-colors duration-150 placeholder:text-muted-foreground hover:enabled:border-border focus-visible:border-focus-edge focus-visible:outline-none focus-visible:ring-focus focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-disabled md:text-sm",
          className
        )}
      ref={ref}
      {...props}
    />
  );
});
Textarea.displayName = "Textarea";

export { Textarea };
