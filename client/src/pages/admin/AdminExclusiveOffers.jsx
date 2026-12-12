import { useState, useEffect } from "react";
import {
  Flame,
  Clock,
  Trash2,
  PlusCircle,
  CheckCircle2,
  Search,
  Check,
  Package,
  Percent,
} from "lucide-react";
import api from "../../services/api.js";
import { formatCurrency } from "../../utils/helpers.js";
import toast from "react-hot-toast";

const AdminExclusiveOffers = () => {
  const [products, setProducts] = useState([]);
  const [offers, setOffers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [productSearch, setProductSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("ALL");

  // Map of { [productId]: offerPriceString } for multi-select deals
  const [selectedDeals, setSelectedDeals] = useState({});
  const [bulkDiscountPct, setBulkDiscountPct] = useState("10");
  const [offerStartTime, setOfferStartTime] = useState("");
  const [offerEndTime, setOfferEndTime] = useState("");
  const [offerBadgeText, setOfferBadgeText] = useState("Flash Deal");
  const [saving, setSaving] = useState(false);

  const extractProductArray = (payload) => {
    if (Array.isArray(payload)) return payload;
    if (Array.isArray(payload?.products)) return payload.products;
    if (Array.isArray(payload?.data?.products)) return payload.data.products;
    if (Array.isArray(payload?.data)) return payload.data;
    return [];
  };

  const loadData = async () => {
    setLoading(true);
    try {
      const [allProdRes, offRes] = await Promise.all([
        api.get("/features/admin/all-products").catch(() => null),
        api.get("/features/admin/offers").catch(() => ({ data: { offers: [] } })),
      ]);

      let list = extractProductArray(allProdRes?.data);
      if (list.length === 0) {
        let page = 1;
        let hasMore = true;
        const collected = [];
        while (hasMore && page <= 10) {
          const res = await api.get(`/products?page=${page}&limit=50`);
          const batch = extractProductArray(res.data);
          if (batch.length === 0) hasMore = false;
          else {
            collected.push(...batch);
            if (batch.length < 50) hasMore = false;
            page += 1;
          }
        }
        list = collected;
      }

      setProducts(list);
      const apiOffers = offRes.data?.offers || [];
      setOffers(apiOffers.length > 0 ? apiOffers : list.filter((p) => p.isExclusiveOffer && Number(p.offerPrice) > 0));
    } catch {
      toast.error("Failed to load listed products");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const categories = ["ALL", ...new Set(products.map((p) => p.category).filter(Boolean))];

  const filteredProducts = products.filter((p) => {
    if (categoryFilter !== "ALL" && p.category !== categoryFilter) return false;
    const q = productSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      String(p.name || "").toLowerCase().includes(q) ||
      String(p.brand || "").toLowerCase().includes(q) ||
      String(p.category || "").toLowerCase().includes(q) ||
      String(p.capacity || "").toLowerCase().includes(q)
    );
  });

  const toggleProductSelection = (product) => {
    const regPrice = Number(product.sellingPrice || product.price || 0);
    const pct = Math.min(90, Math.max(0, Number(bulkDiscountPct || 10)));
    const suggested = Math.max(1, Math.round(regPrice * (1 - pct / 100)));

    setSelectedDeals((prev) => {
      const copy = { ...prev };
      if (copy[product._id] !== undefined) {
        delete copy[product._id];
      } else {
        copy[product._id] = String(suggested);
      }
      return copy;
    });
  };

  const applyDiscountToAllSelected = () => {
    const pct = Math.min(90, Math.max(1, Number(bulkDiscountPct || 10)));
    setSelectedDeals((prev) => {
      const updated = {};
      for (const prodId of Object.keys(prev)) {
        const prod = products.find((p) => p._id === prodId);
        const regPrice = Number(prod?.sellingPrice || prod?.price || 0);
        updated[prodId] = String(Math.max(1, Math.round(regPrice * (1 - pct / 100))));
      }
      return updated;
    });
    toast.success(`Applied ${pct}% discount to all selected products`);
  };

  const selectedIds = Object.keys(selectedDeals);

  const handlePublishMultipleDeals = async (e) => {
    e.preventDefault();
    if (selectedIds.length === 0) {
      toast.error("Select one or more products from the list first.");
      return;
    }

    const items = selectedIds.map((id) => ({
      productId: id,
      offerPrice: Number(selectedDeals[id] || 0),
    }));

    if (items.some((i) => i.offerPrice <= 0)) {
      toast.error("Every selected product must have a valid offer price greater than ₹0.");
      return;
    }

    setSaving(true);
    try {
      let publishedMsg = "";
      try {
        const { data } = await api.post("/features/admin/bulk-offers", {
          items,
          offerStartTime: offerStartTime || null,
          offerEndTime: offerEndTime || null,
          offerBadgeText,
        });
        publishedMsg = data?.message || `Activated ${items.length} flash deals!`;
      } catch {
        // Fallback: update each product directly via existing /api/products/:id endpoint
        for (const entry of items) {
          await api.put(`/products/${entry.productId}`, {
            isExclusiveOffer: true,
            offerPrice: entry.offerPrice,
            offerStartTime: offerStartTime ? new Date(offerStartTime).toISOString() : null,
            offerEndTime: offerEndTime ? new Date(offerEndTime).toISOString() : null,
            offerBadgeText,
          });
        }
        publishedMsg = `Activated ${items.length} flash deals!`;
      }
      toast.success(publishedMsg);
      setSelectedDeals({});
      setOfferStartTime("");
      setOfferEndTime("");
      loadData();
      toast.success(data?.message || `Activated ${items.length} flash deals!`);
      setSelectedDeals({});
      setOfferStartTime("");
      setOfferEndTime("");
      loadData();
    } catch (err) {
      toast.error(err?.response?.data?.message || "Could not publish flash deals");
    } finally {
      setSaving(false);
    }
  };

  const handleRemoveOffer = async (productId) => {
    try {
      try {
        await api.post(`/features/admin/offers/${productId}`, { isExclusiveOffer: false });
      } catch {
        await api.put(`/products/${productId}`, { isExclusiveOffer: false, offerPrice: null, offerStartTime: null, offerEndTime: null });
      }
      toast.success("Flash deal removed");
      loadData();
    } catch {
      toast.error("Failed to remove flash deal");
    }
  };

  return (
    <div className="p-4 sm:p-6 max-w-6xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-black text-gray-900 flex items-center gap-2">
          <Flame className="text-amber-500" size={24} />
          <span>Multi-Product Flash Deals &amp; Exclusive Offers</span>
        </h1>
        <p className="text-xs text-gray-500 mt-1">
          Check multiple products below, set individual or bulk discount prices, and publish all flash deals simultaneously.
        </p>
      </div>

      <form
        onSubmit={handlePublishMultipleDeals}
        className="bg-white rounded-2xl p-5 sm:p-6 border border-gray-200 shadow-2xs space-y-5"
      >
        {/* STEP 1: MULTI-SELECT PRODUCT PICKER */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-extrabold text-gray-900 flex items-center gap-1.5">
              <PlusCircle size={16} className="text-blue-600" />
              <span>
                1. Select Products for Flash Deals ({selectedIds.length} Selected / {products.length} Total)
              </span>
            </h2>

            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="px-3 py-2 text-xs font-semibold border border-gray-300 rounded-xl bg-white"
              >
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat === "ALL" ? "All Categories" : cat}
                  </option>
                ))}
              </select>

              <div className="relative flex-1 sm:w-64">
                <Search size={14} className="text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={productSearch}
                  onChange={(e) => setProductSearch(e.target.value)}
                  placeholder="Search brand, model, Ah..."
                  className="w-full pl-8 pr-3 py-2 text-xs border border-gray-300 rounded-xl focus:outline-none focus:border-blue-600"
                />
              </div>
            </div>
          </div>

          <div className="max-h-80 overflow-y-auto border border-gray-200 rounded-2xl divide-y divide-gray-100 bg-gray-50/40">
            {loading ? (
              <div className="p-6 text-center text-xs text-gray-400">Loading catalog products...</div>
            ) : filteredProducts.length === 0 ? (
              <div className="p-6 text-center text-xs text-gray-500">
                No products match "{productSearch}".
              </div>
            ) : (
              filteredProducts.map((p) => {
                const isSelected = selectedDeals[p._id] !== undefined;
                const img = p.images?.[0] || p.image || "";
                const regPrice = Number(p.sellingPrice || p.price || 0);

                return (
                  <div
                    key={p._id}
                    onClick={() => toggleProductSelection(p)}
                    className={`p-3.5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 transition-colors cursor-pointer ${
                      isSelected ? "bg-blue-50/90" : "bg-white hover:bg-gray-50"
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div
                        className={`w-6 h-6 rounded-lg flex items-center justify-center border shrink-0 ${
                          isSelected
                            ? "bg-blue-600 border-blue-600 text-white"
                            : "border-gray-300 bg-white text-transparent"
                        }`}
                      >
                        <Check size={14} />
                      </div>

                      {img ? (
                        <img
                          src={img}
                          alt={p.name}
                          className="w-11 h-11 object-contain rounded-lg border border-gray-200 bg-white p-1 shrink-0"
                        />
                      ) : (
                        <div className="w-11 h-11 rounded-lg border border-gray-200 bg-gray-50 flex items-center justify-center text-gray-400 shrink-0">
                          <Package size={16} />
                        </div>
                      )}

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5 mb-0.5">
                          <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-extrabold uppercase">
                            {p.brand || "Brand"}
                          </span>
                          {p.category && (
                            <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-800 text-[10px] font-bold">
                              {p.category}
                            </span>
                          )}
                        </div>
                        <p className="text-xs sm:text-sm font-bold text-gray-900 leading-snug whitespace-normal break-words">
                          {p.name}
                        </p>
                      </div>
                    </div>

                    <div
                      className="flex items-center gap-3 shrink-0 ml-9 sm:ml-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="text-right">
                        <p className="text-xs font-bold text-gray-500">
                          Reg: <span className="text-gray-900">{formatCurrency(regPrice)}</span>
                        </p>
                      </div>

                      {isSelected && (
                        <div className="w-32">
                          <label className="block text-[10px] font-extrabold text-blue-700">
                            Deal Price (₹)
                          </label>
                          <input
                            type="number"
                            min="1"
                            step="0.01"
                            value={selectedDeals[p._id]}
                            onChange={(e) =>
                              setSelectedDeals((prev) => ({ ...prev, [p._id]: e.target.value }))
                            }
                            className="w-full px-2.5 py-1.5 text-xs font-black text-emerald-900 bg-white border border-blue-400 rounded-lg"
                          />
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* STEP 2: BULK DISCOUNT HELPER & SHARED TIMER */}
        <div className="pt-4 border-t border-gray-100 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
              <Percent size={15} className="text-blue-600" />
              <span>Quick Bulk Discount on Selected ({selectedIds.length}):</span>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min="1"
                max="90"
                value={bulkDiscountPct}
                onChange={(e) => setBulkDiscountPct(e.target.value)}
                className="w-20 px-2.5 py-1.5 text-xs font-bold border border-gray-300 rounded-lg bg-white"
              />
              <span className="text-xs font-bold text-gray-600">% OFF</span>
              <button
                type="button"
                disabled={selectedIds.length === 0}
                onClick={applyDiscountToAllSelected}
                style={{ backgroundColor: "#2563eb", color: "#ffffff" }} className="px-3 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer disabled:opacity-50"
              >
                Apply to All Selected
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-[11px] font-bold text-gray-600 mb-1">
                Flash Deal Badge Label
              </label>
              <input
                type="text"
                value={offerBadgeText}
                onChange={(e) => setOfferBadgeText(e.target.value)}
                placeholder="Flash Deal"
                className="w-full px-3 py-2.5 text-xs border border-gray-300 rounded-xl"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-gray-600 mb-1">
                Start Time (Optional)
              </label>
              <input
                type="datetime-local"
                value={offerStartTime}
                onChange={(e) => setOfferStartTime(e.target.value)}
                className="w-full px-3 py-2.5 text-xs border border-gray-300 rounded-xl"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-gray-600 mb-1">
                End Time *
              </label>
              <input
                type="datetime-local"
                required
                value={offerEndTime}
                onChange={(e) => setOfferEndTime(e.target.value)}
                className="w-full px-3 py-2.5 text-xs border border-gray-300 rounded-xl"
              />
            </div>
          </div>

          <div className="pt-1 flex justify-end">
            <button
              type="submit"
              disabled={saving || selectedIds.length === 0}
              style={{ backgroundColor: "#0f172a", color: "#ffffff" }}
              className="w-full sm:w-auto py-3 px-6 rounded-xl text-xs font-extrabold cursor-pointer hover:opacity-95 disabled:opacity-50"
            >
              {saving
                ? "Publishing Flash Deals..."
                : `Publish ${selectedIds.length} Flash Deal${selectedIds.length === 1 ? "" : "s"} →`}
            </button>
          </div>
        </div>
      </form>

      {/* Active & Scheduled Flash Deals Table */}
      <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden">
        <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
          <h3 className="text-sm font-extrabold text-gray-900">
            Active &amp; Scheduled Flash Deals ({offers.length})
          </h3>
        </div>

        {loading ? (
          <div className="p-6 text-xs text-gray-400">Loading deals...</div>
        ) : offers.length === 0 ? (
          <div className="p-8 text-center text-xs text-gray-500">
            No flash deals active yet. Select multiple products above to launch your flash deals section.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-gray-50 text-gray-600 font-bold border-b border-gray-200">
                <tr>
                  <th className="py-3 px-4">Product</th>
                  <th className="py-3 px-4">Regular Price</th>
                  <th className="py-3 px-4">Flash Deal Price</th>
                  <th className="py-3 px-4">Time Window</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {offers.map((item) => {
                  const now = Date.now();
                  const start = item.offerStartTime ? new Date(item.offerStartTime).getTime() : 0;
                  const end = item.offerEndTime ? new Date(item.offerEndTime).getTime() : Infinity;
                  const statusLabel = now < start ? "Scheduled" : now > end ? "Expired" : "Live Now";

                  return (
                    <tr key={item._id}>
                      <td className="py-3 px-4 font-bold text-gray-900 max-w-xs">{item.name}</td>
                      <td className="py-3 px-4 text-gray-500 line-through">
                        {formatCurrency(item.sellingPrice || item.price)}
                      </td>
                      <td className="py-3 px-4 font-black text-emerald-700">
                        {formatCurrency(item.offerPrice)}
                      </td>
                      <td className="py-3 px-4 text-[11px] text-gray-600">
                        <div>Start: {item.offerStartTime ? new Date(item.offerStartTime).toLocaleString("en-IN") : "Immediate"}</div>
                        <div>End: {item.offerEndTime ? new Date(item.offerEndTime).toLocaleString("en-IN") : "No Expiry"}</div>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold ${
                            statusLabel === "Live Now"
                              ? "bg-emerald-50 text-emerald-700"
                              : statusLabel === "Scheduled"
                              ? "bg-blue-50 text-blue-700"
                              : "bg-gray-100 text-gray-500"
                          }`}
                        >
                          {statusLabel === "Live Now" ? <CheckCircle2 size={11} /> : <Clock size={11} />}
                          {statusLabel}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => handleRemoveOffer(item._id)}
                          className="inline-flex items-center gap-1 text-rose-600 hover:underline font-bold cursor-pointer"
                        >
                          <Trash2 size={14} /> Remove
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

export default AdminExclusiveOffers;


