"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { MagnifyingGlass, X } from "@phosphor-icons/react/dist/ssr";
import { useModalA11y } from "@/lib/useModalA11y";
import { SearchSuggestionRow } from "@/components/search/SearchSuggestionRow";
import type { SearchResponse } from "@/lib/search/searchCatalogue";

const DEBOUNCE_MS = 250;

/**
 * Site-wide search dialog, opened from the header's search button (desktop icon row and the
 * mobile menu both trigger the same instance -- see Header.tsx). A real HTTP round-trip to
 * /api/search rather than calling searchCatalogue() directly, because this is a genuine client
 * component (needs live keystroke-driven state) -- unlike /search/page.tsx, which is a Server
 * Component and can call the engine in-process.
 *
 * Combines product suggestions and category suggestions into ONE flat, arrow-key-navigable list
 * (plus a trailing "view all results" row) rather than two separately-navigable lists -- simpler
 * mental model for a customer than deciding which list their arrow keys are currently inside.
 *
 * Mounted/unmounted by its caller (Header.tsx renders `{searchOpen && <SearchOverlay .../>}`)
 * rather than taking an `open` prop and rendering `null` internally -- the same pattern
 * SizeGuidePanel/SurpriseMePanel already use. A fresh mount gives every piece of state (query,
 * results, selection) a clean slate for free on every open, with no separate reset effect needed.
 */
export function SearchOverlay({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const panelRef = useModalA11y(onClose);

  const [query, setQuery] = useState("");
  const [response, setResponse] = useState<SearchResponse | null>(null);
  const [status, setStatus] = useState<"idle" | "loading" | "success" | "error">("idle");
  const [activeIndex, setActiveIndex] = useState(-1);

  const debounceRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const abortRef = useRef<AbortController | undefined>(undefined);

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
      abortRef.current?.abort();
    };
  }, []);

  function runSearch(q: string) {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    abortRef.current?.abort();

    const trimmed = q.trim();
    if (!trimmed) {
      setResponse(null);
      setStatus("idle");
      return;
    }

    debounceRef.current = setTimeout(async () => {
      const controller = new AbortController();
      abortRef.current = controller;
      setStatus("loading");
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(trimmed)}`, { signal: controller.signal });
        if (!res.ok) throw new Error(`search failed: ${res.status}`);
        const data: SearchResponse = await res.json();
        setResponse(data);
        setStatus("success");
        setActiveIndex(-1);
      } catch (error) {
        if ((error as Error).name === "AbortError") return;
        console.error("[SearchOverlay] search request failed:", error);
        setStatus("error");
      }
    }, DEBOUNCE_MS);
  }

  function handleChange(next: string) {
    setQuery(next);
    runSearch(next);
  }

  function handleClear() {
    setQuery("");
    setResponse(null);
    setStatus("idle");
    setActiveIndex(-1);
    inputRef.current?.focus();
  }

  function goTo(href: string) {
    onClose();
    router.push(href);
  }

  const products = response?.products.slice(0, 6) ?? [];
  const categories = response?.categories ?? [];
  // One flat list for keyboard navigation: products, then categories, then the trailing
  // "view all" row -- index-for-index with what's actually rendered below.
  const itemCount = products.length + categories.length + (query.trim() ? 1 : 0);

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (itemCount === 0) {
      if (e.key === "Enter" && query.trim()) goTo(`/search?q=${encodeURIComponent(query.trim())}`);
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((i) => Math.min(i + 1, itemCount - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((i) => Math.max(i - 1, -1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (activeIndex === -1) {
        if (query.trim()) goTo(`/search?q=${encodeURIComponent(query.trim())}`);
        return;
      }
      if (activeIndex < products.length) {
        goTo(products[activeIndex].href);
      } else if (activeIndex < products.length + categories.length) {
        goTo(categories[activeIndex - products.length].href);
      } else {
        goTo(`/search?q=${encodeURIComponent(query.trim())}`);
      }
    }
  }

  const activeOptionId = activeIndex >= 0 ? `search-option-${activeIndex}` : undefined;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-ink-950/50 px-4 pt-20 sm:pt-28" onClick={onClose}>
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="Search products"
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl overflow-hidden rounded-2xl bg-white shadow-2xl outline-none"
      >
        <div className="flex items-center gap-2 border-b border-sand px-4 py-3">
          <MagnifyingGlass className="size-5 shrink-0 text-muted" />
          <input
            ref={inputRef}
            type="search"
            role="combobox"
            aria-expanded={itemCount > 0}
            aria-controls="search-overlay-listbox"
            aria-activedescendant={activeOptionId}
            aria-autocomplete="list"
            autoComplete="off"
            value={query}
            onChange={(e) => handleChange(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Search for mugs, hoodies, business cards..."
            className="w-full border-none bg-transparent text-base text-ink-900 outline-none placeholder:text-muted"
          />
          {query && (
            <button type="button" onClick={handleClear} aria-label="Clear search" className="shrink-0 rounded-full p-1 text-muted hover:bg-sand">
              <X className="size-4" />
            </button>
          )}
        </div>

        <div className="max-h-[60vh] overflow-y-auto p-2">
          {status === "loading" && (
            <p role="status" className="px-3 py-6 text-center text-sm text-muted">
              Searching…
            </p>
          )}
          {status === "error" && (
            <p role="alert" className="px-3 py-6 text-center text-sm text-muted">
              Search isn&apos;t working right now. Try again in a moment.
            </p>
          )}
          {status === "success" && itemCount === 0 && (
            <div className="px-3 py-6 text-center">
              <p className="text-sm font-medium text-ink-900">No results for &ldquo;{query}&rdquo;</p>
              <p className="mt-1 text-xs text-muted">Check the spelling, or try a more general term.</p>
            </div>
          )}
          {status === "success" && itemCount > 0 && (
            <ul id="search-overlay-listbox" role="listbox" aria-label="Search suggestions" className="flex flex-col gap-0.5">
              {products.map((product, i) => (
                <SearchSuggestionRow
                  key={product.id}
                  id={`search-option-${i}`}
                  product={product}
                  active={activeIndex === i}
                  onSelect={() => goTo(product.href)}
                />
              ))}
              {categories.map((category, i) => {
                const index = products.length + i;
                return (
                  <li
                    key={category.href}
                    id={`search-option-${index}`}
                    role="option"
                    aria-selected={activeIndex === index}
                    className={`rounded-xl px-3 py-2 text-sm ${activeIndex === index ? "bg-sand" : "hover:bg-sand/60"}`}
                  >
                    <a
                      href={category.href}
                      onClick={(e) => {
                        e.preventDefault();
                        goTo(category.href);
                      }}
                      className="flex items-center gap-2"
                    >
                      <span className="text-xs font-semibold uppercase tracking-wide text-muted">Category</span>
                      <span className="font-medium text-ink-900">{category.subcategoryName ?? category.categoryName}</span>
                    </a>
                  </li>
                );
              })}
              {query.trim() && (
                <li
                  id={`search-option-${products.length + categories.length}`}
                  role="option"
                  aria-selected={activeIndex === products.length + categories.length}
                >
                  <a
                    href={`/search?q=${encodeURIComponent(query.trim())}`}
                    onClick={(e) => {
                      e.preventDefault();
                      goTo(`/search?q=${encodeURIComponent(query.trim())}`);
                    }}
                    className={`block rounded-xl px-3 py-2 text-sm font-semibold text-ink-900 underline-offset-2 hover:underline ${
                      activeIndex === products.length + categories.length ? "bg-sand" : ""
                    }`}
                  >
                    View all {response?.totalMatches ?? ""} results for &ldquo;{query}&rdquo;
                  </a>
                </li>
              )}
            </ul>
          )}
          {status === "idle" && (
            <p className="px-3 py-6 text-center text-sm text-muted">
              Search by product name, brand, category, or keyword.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
