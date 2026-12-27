export const SITE_URL = "https://mapleimprint.ca";

export const BUSINESS = {
  name: "Maple Imprint Ltd.",
  tagline: "Let's print your story.",
  addressLine1: "Suite 125",
  addressLine2: "2487 Kaladar Ave",
  city: "Ottawa",
  region: "ON",
  regionFull: "Ontario",
  postalCode: "K1V 8B9",
  country: "Canada",
  phoneDisplay: "+1 613-261-9152",
  phoneHref: "tel:+16132619152",
  email: "info@mapleimprint.ca",
  hours: [
    { days: "Monday, Wednesday, Thursday", time: "11am to 7pm" },
    { days: "Tuesday, Friday, Saturday", time: "By appointment only" },
    { days: "Sunday", time: "Closed" },
  ],
} as const;

export const BUSINESS_ADDRESS_ONE_LINE = `${BUSINESS.addressLine2}, ${BUSINESS.city}, ${BUSINESS.region} ${BUSINESS.postalCode}`;
export const BUSINESS_ADDRESS_FULL = `${BUSINESS.addressLine1}, ${BUSINESS.addressLine2}, ${BUSINESS.city}, ${BUSINESS.region} ${BUSINESS.postalCode}`;

/** Single source of truth for every real social profile link shown anywhere on the site (today:
 *  the footer). `url: null` means no authentic, owner-confirmed account exists yet for that
 *  platform -- the footer hides that entry entirely rather than linking to the platform's generic
 *  homepage (found live, 2026-12-19: the Instagram entry pointed at instagram.com itself, not any
 *  real Maple Imprint profile -- no such URL exists anywhere else in this codebase or its docs, so
 *  it was never a real link, just an unfilled placeholder). To add a real account once one exists,
 *  set its `url` here -- no other file needs to change. */
export const SOCIAL_LINKS = [
  { id: "instagram", label: "Instagram", url: null as string | null },
] as const;

export const NAV_LINKS = [
  { label: "Products", href: "/products" },
  { label: "Solutions", href: "/solutions" },
  { label: "How It Works", href: "/how-it-works" },
  { label: "Our Work", href: "/our-work" },
  { label: "Resources", href: "/resources" },
  { label: "About", href: "/about" },
  { label: "Contact", href: "/contact" },
] as const;

export const PRIMARY_CTA = { label: "Start Designing", href: "/products" };
export const SECONDARY_CTA = { label: "Get a Quote", href: "/contact?type=quote" };

export const PRODUCT_CATEGORIES = [
  {
    slug: "custom-apparel",
    name: "Custom Apparel",
    blurb: "T-shirts, hoodies, polos and premium blanks, decorated to spec.",
    subcategories: ["T-shirts", "Polos", "Hoodies & sweatshirts", "Jackets & outerwear", "Youth & performance", "Button-ups & wovens", "Sweaters & layering", "Joggers & bottoms"],
    cover: "/images/products/custom-apparel.jpg",
  },
  {
    slug: "workwear-uniforms",
    name: "Workwear & Uniforms",
    blurb: "Consistent staff apparel for business, trade and hospitality teams.",
    subcategories: ["Business uniforms", "Construction", "Hospitality", "Healthcare", "Safety apparel"],
    cover: "/images/products/workwear-uniforms.jpg",
  },
  {
    slug: "hats-accessories",
    name: "Hats & Accessories",
    blurb: "Caps, toques, bags and aprons for everyday branding.",
    subcategories: ["Caps", "Beanies & toques", "Bags", "Aprons", "Accessories"],
    cover: "/images/products/hats-accessories.jpg",
  },
  {
    slug: "business-printing",
    name: "Business Printing",
    blurb: "Cards, brochures and presentation materials that hold up in hand.",
    subcategories: [
      "Business cards",
      "Postcards",
      "Brochures & flyers",
      "Posters",
      "Stationery",
      "Marketing cards & handouts",
      "Restaurant & menus",
    ],
    cover: "/images/products/business-printing.jpg",
  },
  {
    slug: "signs-banners",
    name: "Signs & Banners",
    blurb: "Indoor and outdoor signage built for events and storefronts.",
    subcategories: ["Vinyl banners", "Indoor signs", "Outdoor signs", "Decals"],
    cover: "/images/products/signs-banners.jpg",
  },
  {
    slug: "stickers-labels",
    name: "Stickers & Labels",
    blurb: "Die-cut, kiss-cut and product labels in any shape.",
    subcategories: ["Die-cut", "Kiss-cut", "Clear", "Sheets", "Roll labels", "Seal labels"],
    cover: "/images/products/stickers-labels.jpg",
  },
  {
    slug: "drinkware",
    name: "Drinkware",
    blurb: "Mugs, tumblers, bottles and glassware for gifts and daily use.",
    // "Engraved & personalized" added for the xTool M1 laser-engraving draft line (coating-removal
    // tumbler/water-bottle variants) — kept distinct from "Tumblers"/"Bottles" since those are a
    // different product (different supplier, different decoration process), not the same item.
    subcategories: ["Mugs", "Tumblers", "Bottles", "Glassware", "Engraved & personalized"],
    cover: "/images/products/drinkware.jpg",
  },
  {
    slug: "gifts-promo",
    name: "Gifts & Promotional Products",
    blurb: "Bags, pens, notebooks and keepsakes for events and giveaways.",
    subcategories: ["Coasters", "Magnets", "Photo panels", "Stationery", "Bags", "Keychains", "Tech accessories", "Calendars"],
    cover: "/images/products/gifts-promo.jpg",
  },
  {
    slug: "packaging",
    name: "Packaging",
    blurb: "Product boxes, mailers, tissue paper and tape for shipping and gifting.",
    subcategories: ["Product boxes", "Mailer & shipping boxes", "Tissue paper", "Packaging tape", "Inserts & tags"],
    cover: "/images/products/packaging.jpg",
  },
  {
    slug: "events-invitations",
    name: "Events & Invitations",
    blurb: "Invitations, wedding stationery, tickets and certificates for events worth marking.",
    subcategories: ["Invitations", "Greeting cards", "Wedding stationery", "Tickets", "Certificates & awards"],
    cover: "/images/products/events-invitations.jpg",
  },
  {
    slug: "personalized-engraving",
    name: "Personalized Engraving",
    blurb: "Laser-engraved keepsakes, signs and gifts, personalized to order.",
    // New business line (xTool M1 laser engraving), same precedent as "Events & Invitations"
    // above — a whole new top-level category since the sheet's own category names (Ornaments,
    // Signs, Memorial gifts, Wedding favours, Business signage, Patches, Office/Bar/Kitchen/
    // Business gifts, Teacher gifts) don't fit any existing category well. "Keychains" and
    // "Drinkware" items from the same sheet are NOT here — those map onto existing categories
    // instead (gifts-promo > Keychains, drinkware > Engraved & personalized) since a real fit
    // already existed. See the task report's full mapping table for every product's placement.
    subcategories: [
      "Home gifts",
      "Ornaments",
      "Office gifts",
      "Bar gifts",
      "Kitchen gifts",
      "Signs",
      "Wedding favours",
      "Business gifts",
      "Memorial gifts",
      "Business signage",
      "Patches",
      "Teacher gifts",
    ],
    cover: "/images/products/personalized-engraving.jpg",
  },
  {
    slug: "wall-arts",
    name: "Wall Arts",
    blurb: "Personalized canvas prints and photo wall décor, designed from your own photos.",
    // Round 4: only "Canvas Prints" ships as a real product this round -- framed canvas, photo
    // posters, acrylic/metal wall art, multi-panel canvas and photo plaques were all investigated
    // (see docs/round4-progress.md, Phase 2) but have no confirmed Maple-producible specs yet, so
    // they are deliberately NOT listed here. Never list a subcategory with zero real products in
    // it (the "never create empty storefront categories" rule) -- add to this array only once a
    // real product exists for it.
    subcategories: ["Canvas Prints"],
    // Round 4B Phase 4, Priority 2: original AI-generated illustrative scene (owner-approved, see
    // docs/wall-arts-image-generation-brief.md) -- a generic landscape canvas print in a neutral
    // living room, never presented as a real completed customer order.
    cover: "/images/products/wall-arts.webp",
  },
] as const;

export const SOLUTIONS = [
  {
    slug: "businesses",
    name: "For Businesses",
    blurb: "Recurring staff apparel, signage and print with one point of contact.",
    cover: "/images/solutions/businesses.jpg",
  },
  {
    slug: "teams-schools",
    name: "Teams & Schools",
    blurb: "Spirit wear and fundraising merchandise with simple size collection.",
    cover: "/images/solutions/teams-schools.jpg",
  },
  {
    slug: "events-fundraisers",
    name: "Events & Fundraisers",
    blurb: "Coordinated apparel, signage and cards for a firm event date.",
    cover: "/images/solutions/events-fundraisers.jpg",
  },
  {
    slug: "creators-clothing-brands",
    name: "Creators & Clothing Brands",
    blurb: "Small runs, samples and repeat drops on premium blanks.",
    cover: "/images/solutions/creators-clothing-brands.jpg",
  },
  {
    slug: "corporate-merchandise",
    name: "Corporate Merchandise",
    blurb: "Branded gifts and kits for staff, clients and conferences.",
    cover: "/images/solutions/corporate-merchandise.jpg",
  },
  {
    slug: "bulk-orders",
    name: "Bulk Orders",
    blurb: "Volume pricing and one proof approval across the full run.",
    cover: "/images/solutions/bulk-orders.jpg",
  },
] as const;

export const PRINT_METHODS = [
  {
    slug: "dtf-dtg",
    name: "DTF & DTG Printing",
    blurb: "Full-colour detail with no minimums, ideal for smaller runs.",
  },
  {
    slug: "sublimation",
    name: "Sublimation",
    blurb: "All-over, fade-resistant colour for drinkware and performance wear.",
  },
  {
    slug: "large-format",
    name: "Paper & Large Format",
    blurb: "Business printing, signage and banners at any size.",
  },
  {
    slug: "laser-engraving",
    name: "Laser Engraving",
    blurb: "Permanent, precise marking into wood, metal and other hard surfaces.",
  },
] as const;
