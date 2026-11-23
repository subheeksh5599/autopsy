'use client'
import CheckIcon from "@/assets/check.svg"
import {twMerge} from "tailwind-merge";
import {motion} from "framer-motion";
import { app, data } from "@/lib/site";

// Every line is something the product does today.
const tools = [
  {
    title: "Autopsy",
    lead: "After the loss",
    buttonText: "Run an autopsy",
    href: app("autopsy"),
    popular: false,
    inverse: false,
    features: [
      "Paste a coin and the wallet that bought it",
      "A verdict in one sentence",
      "Who emptied the pool, and how soon after you bought",
      "Wallets funded by the same person, with the evidence",
      "What you paid against what they paid",
      "Whether the creator has done it before",
      "Every transaction linked to the explorer",
      "Works with no API key, and as a tool for AI agents",
    ],
  },
  {
    title: "Live watch",
    lead: "While you still hold",
    buttonText: "Watch a coin",
    href: app("watch"),
    popular: true,
    inverse: true,
    features: [
      "CoinMarketCap's on-chain stream, live",
      "Follows every wallet tied to the creator",
      "Alert when they start selling",
      "Alert the moment liquidity is pulled",
      "Alert when the launch bundle leaves",
      "Warns up front if the creator has emptied pools before",
      "Alerts to Telegram or any webhook",
      "Catches up from the swap list if the stream goes quiet",
      "Browser notifications",
    ],
  },
  {
    title: "Census",
    lead: "The bigger picture",
    buttonText: "See every coin",
    href: app("census"),
    popular: false,
    inverse: false,
    features: [
      `${data.counted} new coins, read trade by trade`,
      `Their first ${data.windowHours} hours`,
      "What the creator put in and took out",
      "Minutes from launch to the pull",
      "Checked that none of it was put back",
      `${data.confirmed} of ${data.checked} pulls confirmed on the chain itself`,
    ],
  },
];

export const Tools = () => {
  return (
    <section id="tools" className="py-24 bg-white scroll-mt-28">

      <div className="container">

        <div className="section-heading">
          <h2 className="section-title">Three ways to use it</h2>
          <p className="section-description pt-5">Find out what happened, get warned before it happens again, and see how often it happens to everyone.</p>
        </div>

        <div className="flex flex-col gap-6 items-center pt-10 lg:flex-row lg:items-end lg:justify-center">

          {
            tools.map(({title,lead,buttonText,href,popular,inverse,features})=>(

                <div key={title} className={twMerge("card", inverse === true && 'border-black text-white bg-black')}>

                  <div className="flex justify-between">
                    <h3 className={twMerge("text-lg font-bold tracking-tighter text-[#000]/50",inverse == true && 'text-white/60')}>{lead}</h3>
                    {
                      popular && (
                      <div className="inline-flex text-sm rounded-xl py-[6px] px-4 border border-white/20">
                        <motion.span 
                        animate={{
                          backgroundPositionX: "-100%"
                        }}
                        transition={{
                          duration:3,
                          repeat:Infinity,
                          repeatType:"loop",
                          ease:"linear"
                        }}
                        className="bg-[linear-gradient(to_right,#DD7DFF_0%,#E1CD86_20%,#8BCB92_40%,#71C2EF_60%,#3BFFFF_80%,#DD7DFF_100%,#E1CD86_20%,#8BCB92_40%,#71C2EF_60%,#3BFFFF_80%,#DD7DFF_100%)] [background-size:200%] text-transparent bg-clip-text font-medium">Live
                        </motion.span>
                      </div>
                      )
                    }
                  </div>

                   <div className="mt-[30px] flex items-baseline gap-1">
                    <span className="text-4xl font-bold tracking-tighter leading-none">{title}</span>
                   </div>

                   <a href={href} className={twMerge("btn btn-primary w-full flex justify-center mt-[30px]",inverse === true && 'bg-white text-black')}>
                    {buttonText}
                   </a>

                   <ul className="flex flex-col gap-5 pt-8">
                    {
                      features.map((feature)=>(
                        <li key={feature} className="flex gap-4 text-sm items-center">
                          <CheckIcon className="w-6 h-6 inline-block flex-none"/>
                          <span>{feature}</span>
                        </li>
                      ))
                    }
                   </ul>

                </div>
            ))
          }

        </div>
      </div>

    </section>
  );
};
