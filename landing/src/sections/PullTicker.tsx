"use client";

import { motion } from "framer-motion";
import { after, chainName, data, usdK } from "@/lib/site";

// Real pulls from the census, the fastest first.
const pulls = [...data.pulled].sort((a, b) => a.minutes - b.minutes).slice(0, 14);

const Item = ({ p }: { p: (typeof pulls)[number] }) => (
  <span className="flex-none inline-flex items-baseline gap-2 text-black/70 whitespace-nowrap">
    <span className="font-bold tracking-tight text-black">{p.symbol}</span>
    <span className="text-sm">
      {chainName(p.chain)} · creator took {usdK(p.tookUsd)} {after(p.minutes)} after launch
    </span>
  </span>
);

export const PullTicker = () => {
  return (
    <div className="py-8 bg-white md:py-12 ">
      <div className="container ">
        <div className="flex overflow-hidden [mask-image:linear-gradient(to_right,transparent,black,transparent)] ">
          <motion.div
            className="flex gap-14 flex-none pr-14"
            animate={{ translateX: "-50% " }}
            transition={{
              duration: 60,
              repeat: Infinity,
              repeatType: "loop",
              ease: "linear",
            }}
          >
            {pulls.map((p) => (
              <Item key={p.token} p={p} />
            ))}
            {/* Repeated */}
            {pulls.map((p) => (
              <Item key={`${p.token}-2`} p={p} />
            ))}
          </motion.div>
        </div>
      </div>
    </div>
  );
};
