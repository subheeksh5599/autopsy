import ArrowRight from "@/assets/arrow-right.svg";
import { app, data, pct } from "@/lib/site";

export const Header = () => {
  return (
    <header className="sticky top-0 backdrop-blur-sm z-20">
      <a href="#census" className="flex justify-center items-center text-white bg-black text-sm py-3 gap-3">
        <p className="text-white/60 hidden md:block">
          {pct(data.pulledShare)} of {data.counted} new coins had their pool emptied by the wallet that created them
        </p>
        <div className="inline-flex gap-1 items-center">
          <p>See the census</p>
          <ArrowRight className="h-4 w-4 inline-flex justify-center items-stretch" />
        </div>
      </a>

      {/* Navbar */}
      <div className="py-5">
        <div className="container">
          <div className="flex items-center justify-between">
            <a href="/" className="text-2xl font-bold tracking-tighter text-black">
              Autopsy
            </a>
            <nav className="flex gap-6 text-black/60 items-center">
              <a href="#how" className="hidden md:inline">
                How it works
              </a>
              <a href="#tools" className="hidden md:inline">
                Tools
              </a>
              <a href="#census" className="hidden md:inline">
                Census
              </a>
              <a href={app()} className="bg-black text-white py-2 px-4 rounded-lg font-medium inline-flex tracking-tight">
                Open dashboard
              </a>
            </nav>
          </div>
        </div>
      </div>
    </header>
  );
};
