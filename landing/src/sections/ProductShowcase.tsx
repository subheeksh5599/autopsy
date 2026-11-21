'use client'
import pyramidImage from '@/assets/pyramid.png'
import tubeImage from "@/assets/tube.png"
import {motion, useScroll, useTransform} from "framer-motion";
import { useRef } from "react";
import { app } from "@/lib/site";

export const ProductShowcase = () => {

  const sectionRef = useRef(null)

  const {scrollYProgress} = useScroll({
    target: sectionRef,
    offset:["start end","end start"]
  });

  const scrollYValue = useTransform(scrollYProgress, [0, 1], [150, -150]);

  return (
    <section id="how" className="bg-gradient-to-b from-[#FFFFFF] to-[#D2DCFF] py-24 overflow-x-clip scroll-mt-28" ref={sectionRef}>

      <div className="container">

        <div className="section-heading">
          <div className="flex justify-center items-center">
            <div className="tag">One coin, one wallet, one answer</div>
          </div>

          <h2 className="pt-5 section-title">Every trade, read back to the wallet behind it</h2>

          <p className="pt-5 section-description">Autopsy pulls the coin&apos;s swaps, pool changes and every holder&apos;s funding record from CoinMarketCap, works out which wallets are really one person, and gives you a verdict with the transactions behind it.</p>
        </div>

        <div className="relative">
          {/* A real capture of the dashboard, run on a recorded case. */}
          <a href={app("cases/elon")}>
            <img src="/dashboard-autopsy.webp" width={2040} height={1290} alt="The Autopsy dashboard showing a real ELON case on BNB Chain: the creator emptied the pool seven minutes after the buyer got in" className="mt-10 w-full h-auto rounded-2xl border border-black/10 shadow-[0_30px_60px_-20px_rgba(1,13,62,0.35)]" />
          </a>
          <motion.img 
            src={pyramidImage.src} 
            alt="" 
            className="hidden md:block absolute -right-56 -top-32"  
            width={262} 
            height={262}
            style={{
              translateY: scrollYValue
            }}
            />
          
          <motion.img 
          src={tubeImage.src} 
          alt="" 
          className="hidden md:block absolute bottom-24 -left-36"  
          width={262} 
          height={262}
          style={{
            translateY: scrollYValue
          }}
          />
        </div>  
      </div>

    </section>
  );
};
