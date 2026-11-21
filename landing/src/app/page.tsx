import { CallToAction } from "@/sections/CallToAction";
import { Footer } from "@/sections/Footer";
import { Header } from "@/sections/Header";
import { Hero } from "@/sections/Hero";
import { PullTicker } from "@/sections/PullTicker";
import { Tools } from "@/sections/Tools";
import { ProductShowcase } from "@/sections/ProductShowcase";
import { CensusWall } from "@/sections/CensusWall";

export default function Home() {
  return (
    <>
      <Header />
      <Hero />
      <PullTicker />
      <ProductShowcase />
      <Tools />
      <CensusWall />
      <CallToAction />
      <Footer />
    </>
  );
}
