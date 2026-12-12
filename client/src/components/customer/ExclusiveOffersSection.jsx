import { useState, useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import { Flame, Clock, ArrowRight, Sparkles, ShieldCheck, ChevronLeft, ChevronRight } from "lucide-react";
import api from "../../services/api.js";
import { formatCurrency } from "../../utils/helpers.js";

const CountdownBadge = ({ endTime }) => {
  const [timeLeft, setTimeLeft] = useState("");

  useEffect(() => {
    if (!endTime) {
      setTimeLeft("Limited Time");
      return;
    }
    const update = () => {
      const diff = new Date(endTime).getTime() - Date.now();
      if (diff <= 0) {
        setTimeLeft("Ending Soon");
        return;
      }
      const hrs = Math.floor(diff / (1000 * 60 * 60));
      const mins = Math.floor((diff / (1000 * 60)) % 60);
      const secs = Math.floor((diff / 1000) % 60);
      setTimeLeft(
        `${String(hrs).padStart(2, "0")}h : ${String(mins).padStart(2, "0")}m : ${String(secs).padStart(2, "0")}s`
      );
    };
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [endTime]);

  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-200 text-[11px] font-mono font-extrabold">
      <Clock size={12} />
      <span>{timeLeft}</span>
    </span>
  );
};

const ExclusiveOffersSection = () => {
  const [offers, setOffers] = useState([]);
  const [loading, setLoading] = useState(true);
  const scrollRef = useRef(null);

  useEffect(() => {
    const fetchOffers = async () => {
      try {
        let activeList = [];
        try {
          const { data } = await api.get("/features/exclusive-offers");
          activeList = data?.offers || [];
        } catch {
          const [p1, p2, p3] = await Promise.all([
            api.get("/products?page=1&limit=50").catch(() => null),
            api.get("/products?page=2&limit=50").catch(() => null),
            api.get("/products?page=3&limit=50").catch(() => null),
          ]);
          const all = [p1, p2, p3]
            .flatMap((r) => r?.data?.data?.products || r?.data?.products || [])
            .filter(Boolean);
          const now = Date.now();
          activeList = all.filter((p) => {
            if (!p.isExclusiveOffer || Number(p.offerPrice) <= 0) return false;
            const s = p.offerStartTime ? new Date(p.offerStartTime).getTime() : 0;
            const e = p.offerEndTime ? new Date(p.offerEndTime).getTime() : Infinity;
            return now >= s && now <= e;
          });
        }
        setOffers(activeList);
      } catch {
        setOffers([]);
      } finally {
        setLoading(false);
      }
    };
    fetchOffers();
  }, []);

  if (loading || offers.length === 0) return null;

  const scrollByAmount = (dir) => {
    if (!scrollRef.current) return;
    scrollRef.current.scrollBy({ left: dir * 360, behavior: "smooth" });
  };

  return (
    <section className="py-12 sm:py-16 bg-white border-b border-gray-100">
      <div className="container-premium px-3 sm:px-6">
      <div
        style={{ background: "linear-gradient(135deg, #0f172a 0%, #1e293b 55%, #0f172a 100%)" }}
        className="rounded-3xl p-6 sm:p-8 text-white shadow-xl border border-slate-800 relative overflow-hidden"
      >
        <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400 text-slate-950 text-[11px] font-black uppercase tracking-wider">
                <Flame size={13} /> Limited-Time Exclusive Offers
              </span>
              <span className="px-2.5 py-1 rounded-full bg-white/10 text-amber-300 text-[11px] font-extrabold">
                {offers.length} Active Deal{offers.length === 1 ? "" : "s"}
              </span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-white">
              Flash Deals &amp; Special Timed Pricing
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 mt-1">
              Grab genuine batteries &amp; inverters at special dealer-direct prices before the timer runs out.
            </p>
          </div>

          {offers.length > 3 && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => scrollByAmount(-1)}
                className="w-9 h-9 rounded-full bg-slate-800 hover:bg-slate-700 border border-slate-700 flex items-center justify-center text-white cursor-pointer"
                aria-label="Previous deals"
              >
                <ChevronLeft size={18} />
              </button>
              <button
                type="button"
                onClick={() => scrollByAmount(1)}
                className="w-9 h-9 rounded-full bg-slate-800 hover:bg-slate-700 border border-slate-700 flex items-center justify-center text-white cursor-pointer"
                aria-label="Next deals"
              >
                <ChevronRight size={18} />
              </button>
            </div>
          )}
        </div>

        {/* Responsive Grid for <=3 deals, smooth horizontal carousel for 4+ deals */}
        <div
          ref={scrollRef}
          className={
            offers.length > 3
              ? "flex gap-5 overflow-x-auto pb-2 snap-x snap-mandatory scroll-smooth"
              : "grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5"
          }
        >
          {offers.map((item) => {
            const mrpPrice = Number(item.mrp || 0);
            const regularPrice = Number(item.sellingPrice || item.price || mrpPrice || 0);
            const offerPrice = Number(item.offerPrice || regularPrice);
            const compareBase = mrpPrice > regularPrice ? mrpPrice : regularPrice;
            const discountPct =
              compareBase > offerPrice ? Math.round(((compareBase - offerPrice) / compareBase) * 100) : 0;
            const img = item.images?.[0] || item.image || "";

            return (
              <div
                key={item._id}
                className={`bg-slate-900/90 border border-slate-700/80 rounded-2xl p-5 flex flex-col justify-between hover:border-amber-400/60 transition-all ${
                  offers.length > 3 ? "min-w-[290px] sm:min-w-[340px] max-w-[360px] snap-start shrink-0" : ""
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[11px] font-extrabold">
                      <Sparkles size={11} /> {item.offerBadgeText || "Flash Deal"}
                    </span>
                    <CountdownBadge endTime={item.offerEndTime} />
                  </div>

                  <div className="flex items-center gap-3.5 mb-4">
                    {img && (
                      <img
                        src={img}
                        alt={item.name}
                        className="w-20 h-20 object-contain rounded-xl bg-white p-2 shrink-0"
                      />
                    )}
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold text-amber-400 uppercase">{item.brand}</p>
                      <Link
                        to={`/products/${item._id}`}
                        className="text-sm font-extrabold text-white hover:text-amber-300 line-clamp-2"
                      >
                        {item.name}
                      </Link>
                      <p className="text-[11px] text-slate-400 mt-1">
                        {[item.capacity, item.voltage, item.warranty].filter(Boolean).join(" • ")}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-800 space-y-3">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                      {mrpPrice > offerPrice && (
                        <span className="text-slate-400">
                          MRP:{" "}
                          <span className="line-through text-slate-500 font-semibold">
                            {formatCurrency(mrpPrice)}
                          </span>
                        </span>
                      )}
                      {regularPrice > offerPrice && regularPrice !== mrpPrice && (
                        <span className="text-slate-300">
                          Regular:{" "}
                          <span className="line-through text-slate-400 font-bold">
                            {formatCurrency(regularPrice)}
                          </span>
                        </span>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <span className="block text-[10px] font-extrabold uppercase tracking-wider text-emerald-400">
                          Exclusive Offer Price
                        </span>
                        <span className="text-2xl sm:text-3xl font-black text-amber-400 leading-none">
                          {formatCurrency(offerPrice)}
                        </span>
                      </div>
                      {discountPct > 0 && (
                        <span className="px-2.5 py-1 rounded-lg bg-rose-500 text-white text-[11px] font-black shrink-0">
                          SAVE {discountPct}%
                        </span>
                      )}
                    </div>
                  </div>

                  <Link
                    to={`/checkout?productId=${item._id}&qty=1`}
                    style={{ backgroundColor: "#f59e0b", color: "#0f172a" }}
                    className="w-full py-2.5 px-4 rounded-xl text-xs font-black inline-flex items-center justify-center gap-1.5 hover:opacity-95"
                  >
                    <span>Grab Exclusive Offer</span>
                    <ArrowRight size={14} />
                  </Link>
                </div>
              </div>
            );
          })}
        </div>

        <div className="mt-5 pt-3 border-t border-slate-800/80 flex items-center justify-between text-[11px] text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck size={14} className="text-emerald-400" />
            100% Genuine Manufacturer Warranty &amp; Free Doorstep Installation Included
          </span>
        </div>
      </div>
      </div>
    </section>
  );
};

export default ExclusiveOffersSection;

