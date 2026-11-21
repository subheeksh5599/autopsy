import SocialX from "@/assets/social-x.svg";
import { app, data } from "@/lib/site";

export const Footer = () => {
  return (
    <footer className="bg-black py-10 text-[#BCBCBC] text-sm ">
      <div className="container flex flex-col justify-center items-center gap-6">
        <div className="text-2xl font-bold tracking-tighter text-white">Autopsy</div>

        <nav className="flex flex-col items-center gap-6 md:flex-row">
          <a href={app()}>Dashboard</a>
          <a href={app("autopsy")}>Run an autopsy</a>
          <a href={app("watch")}>Live watch</a>
          <a href={app("census")}>Census</a>
          <a href={app("cases")}>Real cases</a>
        </nav>

        <div className="flex gap-4">
          <a href="https://x.com/KomariS18774" target="_blank" rel="noreferrer" aria-label="Autopsy on X">
            <SocialX />
          </a>
        </div>

        <p>
          Built on CoinMarketCap&apos;s on-chain data. Census run {new Date(data.ranAt).toISOString().slice(0, 10)}, {data.calls.toLocaleString("en-US")} API calls.
        </p>
      </div>
    </footer>
  );
};
