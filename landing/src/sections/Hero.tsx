'use client';
import ArrowIcon from '@/assets/arrow-right.svg';
import cogImage from '@/assets/cog.png';
import cylinderImage from '@/assets/cylinder.png';
import noodleImage from '@/assets/noodle.png';
import { motion, useScroll, useTransform } from 'framer-motion';
import { useRef } from 'react';
import { app } from '@/lib/site';

export const Hero = () => {
  const heroRef = useRef(null);

  const { scrollYProgress } = useScroll({
    target: heroRef,
    offset: ['start end', 'end start'],
  });

  const translateY = useTransform(scrollYProgress, [0, 1], [150, -150]);

  return (
    <section className="pt-8 pb-20 md:pt-5 md:pb-10 bg-[radial-gradient(ellipse_200%_100%_at_bottom_left,#183EC2,#EAEEFE)] overflow-x-clip bg-black" ref={heroRef}>
      <div className="container">
        <div className="md:flex items-center">
          <div className="md:w-[478px]">
            <h1 className="font-bold text-5xl md:text-7xl tracking-tighter pt-6 bg-gradient-to-b from-black to-[#001E7F] text-transparent bg-clip-text">Who took your money?</h1>
            <p className="text-xl tracking-tight mt-6 text-[#010D3E]">
              Paste the meme coin you lost on and your wallet. Autopsy reads every trade from CoinMarketCap&apos;s on-chain data and names who was on the other side, with the transactions to prove it.
            </p>

            <div className="flex gap-1 items-center mt-[30px]">
              <a href={app('autopsy')} className="btn btn-primary">
                Run an autopsy
              </a>
              <a href="#how" className="btn btn-text gap-1 items-center">
                <span>How it works</span> <ArrowIcon className="h-5 w-5" />
              </a>
            </div>
          </div>

          <div className="mt-20 md:mt-0 md:h-[648px] md:flex-1 md:relative">
            <motion.img
              src={cogImage.src}
              alt=""
              className="md:absolute md:h-full md:w-auto md:max-w-none md:-left-6 lg:left-0"
              animate={{
                translateY: [-30, 30],
              }}
              transition={{
                repeat: Infinity,
                repeatType: 'mirror',
                duration: 3,
                ease: 'easeInOut',
              }}
            />

            <motion.img
              src={cylinderImage.src}
              alt=""
              width={220}
              height={220}
              className="hidden md:block -top-8 -left-32 md:absolute"
              style={{
                translateY: translateY,
              }}
            />

            <motion.img
              src={noodleImage.src}
              alt=""
              width={220}
              height={220}
              className="hidden lg:block md:absolute top-[524px] left-[448px] rotate-[30deg]"
              style={{
                translateY: translateY,
                rotate: 30,
              }}
            />
          </div>
        </div>
      </div>
    </section>
  );
};
