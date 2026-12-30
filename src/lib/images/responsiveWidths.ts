// Shared between scripts/generateResponsiveHomepageImages.mjs (which actually creates the files,
// via sharp) and src/components/ui/ResponsiveImage.tsx (which renders <img srcset> entries
// pointing at them) -- deliberately a tiny, side-effect-free, dependency-free data module so it's
// safe to import from absolutely any context: a Server Component, a "use client" component, or a
// plain Node script. Never import the generator script itself from component code -- it pulls in
// `sharp`, a native addon that cannot be bundled into a browser build.
export const CANDIDATE_WIDTHS = [480, 768, 1080, 1600] as const;
