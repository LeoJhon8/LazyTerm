import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { ChevronDown, Search, X, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { HoverTooltip } from "@/components/ui/tooltip";
import { useI18n } from "@/i18n";
import { cn } from "@/lib/utils";

interface ModuleSearchHeaderProps {
  title: string;
  icon: LucideIcon;
  searchLabel: string;
  query: string;
  onQueryChange: (query: string) => void;
  className?: string;
  children: ReactNode;
}

export function ModuleSearchHeader({
  title,
  icon: Icon,
  searchLabel,
  query,
  onQueryChange,
  className,
  children,
}: ModuleSearchHeaderProps) {
  const { t } = useI18n();
  const [searchOpen, setSearchOpen] = useState(false);
  const searchId = useId();
  const titleButton = useRef<HTMLButtonElement>(null);
  const closeLabel = t("关闭搜索");

  const closeSearch = () => {
    setSearchOpen(false);
    onQueryChange("");
    titleButton.current?.focus();
  };

  const handleSearchKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (!searchOpen || event.key !== "Escape" || event.nativeEvent.isComposing) return;
    event.preventDefault();
    event.stopPropagation();
    closeSearch();
  };

  return (
    <>
      <div className={cn("module-header shrink-0", searchOpen && "border-b-transparent bg-transparent", className)}>
        <HoverTooltip content={searchOpen ? closeLabel : searchLabel}>
          <button
            type="button"
            ref={titleButton}
            className="module-title min-h-7 max-w-full cursor-pointer rounded-sm text-left justify-self-start focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            aria-label={searchLabel}
            aria-expanded={searchOpen}
            aria-controls={searchOpen ? searchId : undefined}
            onClick={() => searchOpen ? closeSearch() : setSearchOpen(true)}
            onKeyDown={handleSearchKeyDown}
          >
            <Icon className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            <span className="module-title-text overflow-hidden">
              <span className="module-heading truncate">{title}</span>
            </span>
            <ChevronDown
              className={cn("h-3 w-3 shrink-0 text-muted-foreground", searchOpen && "rotate-180")}
              aria-hidden="true"
            />
          </button>
        </HoverTooltip>
        {children}
      </div>

      {searchOpen && (
        <div
          id={searchId}
          role="search"
          aria-label={searchLabel}
          className="mx-3 mt-0.5 mb-1 flex min-w-0 shrink-0 items-center gap-1"
          onKeyDown={handleSearchKeyDown}
        >
          <div className="flex h-8 min-w-0 flex-1 items-center gap-2 rounded-md border border-input/70 bg-card/65 px-2.5 text-muted-foreground transition-colors focus-within:border-primary/70 focus-within:ring-1 focus-within:ring-ring pointer-coarse:h-11">
            <Search className="size-3.5 shrink-0" aria-hidden="true" />
            <input
              type="text"
              placeholder={searchLabel}
              aria-label={searchLabel}
              autoFocus
              autoComplete="off"
              spellCheck={false}
              value={query}
              onChange={(event) => onQueryChange(event.target.value)}
              className="h-full min-w-0 flex-1 bg-transparent text-[13px] text-foreground outline-none placeholder:text-muted-foreground pointer-coarse:text-base"
            />
          </div>
          <HoverTooltip content={closeLabel}>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="size-8 text-muted-foreground hover:bg-accent/55 hover:text-foreground pointer-coarse:size-11"
              aria-label={closeLabel}
              onClick={closeSearch}
            >
              <X aria-hidden="true" />
            </Button>
          </HoverTooltip>
        </div>
      )}
    </>
  );
}
