'use client'
import { twMerge } from "tailwind-merge";
import { motion } from "framer-motion";
import { after, chainName, data, pct, short, txUrl, usd, usdK } from "@/lib/site";

// What the census found, one coin per card, each pull confirmed on-chain.
type Pull = (typeof data.pulled)[number];
const cards = data.pulled.filter((p) => p.addedUsd > 0).slice(0, 18);
const firstColumn = cards.slice(0, 6);
const secondColumn = cards.slice(6, 12);
const thirdColumn = cards.slice(12, 18);

const hue = (s: string) => s.split("").reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);

export const CensusWall = () => {
  return (
    <section id="census" className="bg-white scroll-mt-28">
        <div className="container">

        <div className="section-heading">
          <div className="flex justify-center">
           <div className="tag">The census</div>
          </div>

          <h2 className="section-title mt-5">
              {pct(data.pulledShare)} of new coins were emptied by their creator
          </h2>

          <p className="section-description mt-5 ">
              {data.counted} coins listed as new on Solana and BNB Chain, read over their first {data.windowHours} hours. Median {Math.round(data.medianMinutes)} minutes from launch to the pull, {usdK(data.takenUsd)} taken out beyond what was put in.
          </p>
        </div>

          <div className="flex justify-center gap-6 mt-10  [mask-image:linear-gradient(to_bottom,transparent,black_25%,black_75%,transparent)] max-h-[738px] overflow-hidden">
            <Column items={firstColumn} duration={30} />
            <Column items={secondColumn} className="hidden md:block" duration={38} />
            <Column items={thirdColumn}  className="hidden lg:block " duration={34} />
          </div>

          <div className="grid gap-4 pt-10 pb-24 md:grid-cols-3 max-w-[960px] mx-auto">
            <div className="card !max-w-none !p-6">
              <div className="text-3xl font-bold tracking-tighter">{data.confirmed} of {data.checked}</div>
              <p className="mt-2 text-sm text-black/60">pulls read back from the chain&apos;s own public node: signed by the creator&apos;s wallet, and they really removed the liquidity.</p>
            </div>
            <div className="card !max-w-none !p-6">
              <div className="text-3xl font-bold tracking-tighter">{data.putBackNone === data.putBackChecked ? "None" : `${data.putBackChecked - data.putBackNone} of ${data.putBackChecked}`}</div>
              <p className="mt-2 text-sm text-black/60">of the {data.putBackChecked} wallets put the liquidity back into any pool of the coin afterwards. Moved money is not taken money, so this was checked.</p>
            </div>
            <div className="card !max-w-none !p-6">
              <div className="text-3xl font-bold tracking-tighter">{data.repeatCreators} of {data.creators}</div>
              <p className="mt-2 text-sm text-black/60">creators emptied two coins within a day. Autopsy remembers them and warns you before you buy their next one.</p>
            </div>
          </div>
        </div>
    </section>
  );
};

const Card = ({ p }: { p: Pull }) => (
  <div className="card">
    <div>
      The creator put {usd(p.addedUsd)} into the pool and took {usd(p.tookUsd)} out {after(p.minutes)} after launch.
    </div>
    <div className="flex items-center justify-start gap-2 mt-5">
      <div className="h-10 w-10 rounded flex items-center justify-center text-white font-bold text-sm" style={{ background: `hsl(${hue(p.token)} 55% 42%)` }}>
        {p.symbol.slice(0, 2)}
      </div>
      <div className="flex flex-col">
        <div className="font-medium tracking-tight leading-5">{p.symbol}</div>
        <a className="tracking-tight leading-5 text-black/60 hover:text-black" href={txUrl(p.chain, p.tx)} target="_blank" rel="noreferrer">
          {chainName(p.chain)} · {short(p.tx)}
        </a>
      </div>
    </div>
  </div>
);

const Column = (props: { items: Pull[]; className?: string; duration?: number }) => (
  <div className={props.className}>
    <motion.div
      animate={{
        translateY: "-50%",
      }}
      transition={{
        duration: props.duration || 10,
        repeat: Infinity,
        repeatType: "loop",
        ease: "linear",
      }}
      className={twMerge("gap-6 flex flex-col pb-6 ")}
    >
      {props.items.map((p) => (
        <Card key={p.tx} p={p} />
      ))}
      {props.items.map((p) => (
        <Card key={`${p.tx}-2`} p={p} />
      ))}
    </motion.div>
  </div>
);
