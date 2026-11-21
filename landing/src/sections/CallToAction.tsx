'use client'
import ArrowIcon from "@/assets/arrow-right.svg"
import starImage from "@/assets/star.png"
import springImage from "@/assets/spring.png"
import { motion, useScroll, useTransform } from "framer-motion";
import { useRef } from "react";
import { app } from "@/lib/site";

export const CallToAction = () => {

  const sectionRef = useRef(null)

  const {scrollYProgress} = useScroll({
    target: sectionRef,
    offset:["start end","end start"]
  })

  const yValues = useTransform(scrollYProgress, [0,1], [150, -150])

  return (
    <section className="py-24 bg-gradient-to-b from-white to-[#D2DCFF] overflow-x-clip" ref={sectionRef} >

      <div className="container">

        <div className="section-heading relative">
          <h2 className="section-title">
            Find out who took it
          </h2>

          <p className="section-description mt-5">
          Paste the coin you lost on and your wallet. If nobody hidden was on the other side, Autopsy says that too.
          </p>

          <motion.img 
          style={{translateY:yValues}}
          src={starImage.src} alt="" className="absolute -left-[350px] -top-[137px] hidden md:block " height={360} width={360}/>

          <motion.img
          style={{translateY:yValues}}
          src={springImage.src} alt="" className="absolute -right-[331px] -top-[19px] hidden md:block" height={360} width={360}/>

        </div>

          <div className="mt-10 gap-2 flex justify-center">
            <a href={app("autopsy")} className="btn btn-primary">Run an autopsy</a>
            <a href={app("cases")} className="btn btn-text gap-1 items-center"><span>See real cases</span> <ArrowIcon className="h-5 w-5" /></a>
          </div>

      </div>

    </section>
  );
};
