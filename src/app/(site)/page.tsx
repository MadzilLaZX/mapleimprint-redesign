import type { Metadata } from "next";
import { Hero } from "@/components/home/Hero";
import { ShopPreview } from "@/components/home/ShopPreview";
import { getHomepageFeaturedProducts } from "@/lib/homepageFeatured";
import { TrustStrip } from "@/components/home/TrustStrip";
import { ShopByNeed } from "@/components/home/ShopByNeed";
import { TwoPaths } from "@/components/home/TwoPaths";
import { HowItWorks } from "@/components/home/HowItWorks";
import { PopularCategories } from "@/components/home/PopularCategories";
import { BusinessSolutions } from "@/components/home/BusinessSolutions";
import { OurWorkPreview } from "@/components/home/OurWorkPreview";
import { PrintMethodsPreview } from "@/components/home/PrintMethodsPreview";
import { FAQPreview } from "@/components/home/FAQPreview";
import { FinalCTA } from "@/components/home/FinalCTA";

export const metadata: Metadata = {
  alternates: { canonical: "/" },
};

export default function Home() {
  return (
    <>
      <Hero />
      <ShopPreview items={getHomepageFeaturedProducts()} />
      <TrustStrip />
      <ShopByNeed />
      <TwoPaths />
      <HowItWorks />
      <PopularCategories />
      <BusinessSolutions />
      <OurWorkPreview />
      <PrintMethodsPreview />
      <FAQPreview />
      <FinalCTA />
    </>
  );
}
