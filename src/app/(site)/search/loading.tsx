import { Section } from "@/components/ui/Section";

export default function SearchLoading() {
  return (
    <>
      <div className="bg-ink-950 pt-16 pb-14 lg:pt-20 lg:pb-16">
        <div className="mx-auto w-full max-w-7xl animate-pulse px-6 lg:px-8">
          <div className="h-3 w-16 rounded bg-white/10" />
          <div className="mt-4 h-10 w-80 rounded bg-white/10" />
        </div>
      </div>
      <Section tone="canvas">
        <span role="status" className="sr-only">
          Loading search results…
        </span>
        <div aria-hidden className="h-11 w-full max-w-xl animate-pulse rounded-full bg-sand" />
        <div className="mt-8 grid animate-pulse grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4" aria-hidden>
          {Array.from({ length: 12 }).map((_, i) => (
            <div key={i} className="overflow-hidden rounded-2xl bg-white">
              <div className="aspect-[4/5] w-full bg-sand" />
              <div className="space-y-2 p-4">
                <div className="h-2.5 w-16 rounded bg-sand" />
                <div className="h-4 w-full rounded bg-sand" />
                <div className="h-4 w-2/3 rounded bg-sand" />
              </div>
            </div>
          ))}
        </div>
      </Section>
    </>
  );
}
