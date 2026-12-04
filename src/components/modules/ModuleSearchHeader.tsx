import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { ChevronDown, Search, X, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
      <div className={cn("module-header shrink-0", className)}>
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
        <div id={searchId} className="history-search-bar shrink-0" onKeyDown={handleSearchKeyDown}>
          <Search className="history-search-icon" aria-hidden="true" />
          <Input
            type="text"
            placeholder={searchLabel}
            aria-label={searchLabel}
            autoFocus
            autoComplete="off"
            spellCheck={false}
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            className="history-search-input"
          />
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            className="h-5 w-5 shrink-0 text-muted-foreground hover:text-foreground"
            aria-label={closeLabel}
            onClick={closeSearch}
          >
            <X className="h-3 w-3" />
          </Button>
        </div>
      )}
    </>
  );
}
