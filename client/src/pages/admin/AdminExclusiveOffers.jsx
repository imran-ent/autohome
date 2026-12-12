import { useState, useEffect } from "react";
import {
  Flame,
  Clock,
  Trash2,
  PlusCircle,
  CheckCircle2,
  Search,
  Check,
  X,
  Package,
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

  const [selectedProductId, setSelectedProductId] = useState("");
  const [offerPrice, setOfferPrice] = useState("");
  const [offerStartTime, setOfferStartTime] = useState("");
  const [offerEndTime, setOfferEndTime] = useState("");
  const [offerBadgeText, setOfferBadgeText] = useState("Flash Deal");
  const [saving, setSaving] = useState(false);

  const extractProductArray = (payload) => {
    if (Array.isArray(payload)) return payload;
    if (Array.isArray(payload?.products)) return payload.products;
    if (Array.isArray(payload?.data?.products)) return payload.data.products;
    if (Array.isArray(payload?.data)) return payload.data;
    if (Array.isArray(payload?.items)) return payload.items;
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

      // Fallback: paginate through /products?page=1,2,3... if backend hasn't restarted yet
      if (list.length === 0) {
        let page = 1;
        let hasMore = true;
        const collected = [];
        while (hasMore && page <= 10) {
          const res = await api.get(`/products?page=${page}&limit=50`);
          const batch = extractProductArray(res.data);
          if (batch.length === 0) {
            hasMore = false;
          } else {
            collected.push(...batch);
            if (batch.length < 50) hasMore = false;
            page += 1;
          }
        }
        list = collected;
      }

      setProducts(list);
      setOffers(offRes.data?.offers || []);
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

  const selectedProduct = products.find((p) => p._id === selectedProductId) || null;

  const handleCreateOffer = async (e) => {
    e.preventDefault();
    if (!selectedProductId || !offerPrice) {
      toast.error("Click a product from the list and enter an exclusive offer price.");
      return;
    }

    setSaving(true);
    try {
      await api.post(`/features/admin/offers/${selectedProductId}`, {
        isExclusiveOffer: true,
        offerPrice: Number(offerPrice),
        offerStartTime: offerStartTime || null,
        offerEndTime: offerEndTime || null,
        offerBadgeText,
      });
      toast.success("Exclusive Offer published!");
      setSelectedProductId("");
      setOfferPrice("");
      setOfferStartTime("");
      setOfferEndTime("");
      loadData();
    } catch (err) {
      toast.error(err?.response?.data?.message || "Could not save offer");
    } finally {
      setSaving(false);
    }
  };

  const handleRemoveOffer = async (productId) => {
    try {
      await api.post(`/features/admin/offers/${productId}`, { isExclusiveOffer: false });
      toast.success("Offer removed");
      loadData();
    } catch {
      toast.error("Failed to remove offer");
    }
  };

  return (
    <div className="p-4 sm:p-6 max-w-6xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-black text-gray-900 flex items-center gap-2">
          <Flame className="text-amber-500" size={24} />
          <span>Time-Limited Exclusive Offers</span>
        </h1>
        <p className="text-xs text-gray-500 mt-1">
          Step 1: Click any product below. Step 2: Set the special offer price and time window.
        </p>
      </div>

      {/* Create / Schedule Exclusive Offer Form */}
      <form
        onSubmit={handleCreateOffer}
        className="bg-white rounded-2xl p-5 sm:p-6 border border-gray-200 shadow-2xs space-y-5"
      >
        {/* STEP 1: READABLE VISUAL PRODUCT PICKER */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-extrabold text-gray-900 flex items-center gap-1.5">
              <PlusCircle size={16} className="text-blue-600" />
              <span>1. Choose a Product ({filteredProducts.length} of {products.length})</span>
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

          {/* Selected Product Banner */}
          {selectedProduct && (
            <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                {(selectedProduct.images?.[0] || selectedProduct.image) ? (
                  <img
                    src={selectedProduct.images?.[0] || selectedProduct.image}
                    alt={selectedProduct.name}
                    className="w-12 h-12 object-contain rounded-lg bg-white p-1 border border-blue-100 shrink-0"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-lg bg-white flex items-center justify-center text-blue-600 shrink-0">
                    <Package size={20} />
                  </div>
                )}
                <div className="min-w-0">
                  <span className="text-[10px] font-black uppercase tracking-wider text-blue-700">
                    Selected Product • {selectedProduct.brand}
                  </span>
                  <p className="text-xs sm:text-sm font-extrabold text-gray-900 leading-snug">
                    {selectedProduct.name}
                  </p>
                  <p className="text-xs font-bold text-gray-600 mt-0.5">
                    Regular Selling Price:{" "}
                    <span className="text-gray-900">
                      {formatCurrency(selectedProduct.sellingPrice || selectedProduct.price)}
                    </span>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedProductId("")}
                className="p-1.5 rounded-lg text-gray-500 hover:bg-blue-100 hover:text-gray-900 cursor-pointer shrink-0"
                title="Clear selection"
              >
                <X size={16} />
              </button>
            </div>
          )}

          {/* Scrollable Readable Product List */}
          <div className="max-h-72 overflow-y-auto border border-gray-200 rounded-2xl divide-y divide-gray-100 bg-gray-50/40">
            {loading ? (
              <div className="p-6 text-center text-xs text-gray-400">Loading catalog products...</div>
            ) : filteredProducts.length === 0 ? (
              <div className="p-6 text-center text-xs text-gray-500">
                No products match "{productSearch}". Try clearing the search filter.
              </div>
            ) : (
              filteredProducts.map((p) => {
                const isSelected = p._id === selectedProductId;
                const img = p.images?.[0] || p.image || "";
                const regPrice = Number(p.sellingPrice || p.price || 0);

                return (
                  <button
                    key={p._id}
                    type="button"
                    onClick={() => {
                      setSelectedProductId(p._id);
                      if (!offerPrice) setOfferPrice(String(Math.max(1, Math.round(regPrice * 0.9))));
                    }}
                    className={`w-full text-left p-3.5 flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                      isSelected ? "bg-blue-50/90" : "bg-white hover:bg-gray-50"
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      {img ? (
                        <img
                          src={img}
                          alt={p.name}
                          className="w-12 h-12 object-contain rounded-lg border border-gray-200 bg-white p-1 shrink-0"
                        />
                      ) : (
                        <div className="w-12 h-12 rounded-lg border border-gray-200 bg-gray-50 flex items-center justify-center text-gray-400 shrink-0">
                          <Package size={18} />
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
                          {p.capacity && (
                            <span className="text-[11px] font-semibold text-gray-500">
                              • {p.capacity}
                            </span>
                          )}
                        </div>
                        <p className="text-xs sm:text-sm font-bold text-gray-900 leading-snug whitespace-normal break-words">
                          {p.name}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <div className="text-right">
                        <p className="text-xs sm:text-sm font-black text-gray-900">
                          {formatCurrency(regPrice)}
                        </p>
                        <p className="text-[10px] text-gray-400">Regular Price</p>
                      </div>
                      <div
                        className={`w-6 h-6 rounded-full flex items-center justify-center border ${
                          isSelected
                            ? "bg-blue-600 border-blue-600 text-white"
                            : "border-gray-300 bg-white text-transparent"
                        }`}
                      >
                        <Check size={13} />
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* STEP 2: OFFER PRICE & TIME WINDOW */}
        <div className="pt-4 border-t border-gray-100 space-y-3">
          <h3 className="text-sm font-extrabold text-gray-900">
            2. Set Exclusive Price &amp; Duration
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-[11px] font-bold text-gray-600 mb-1">
                Exclusive Offer Price (₹) *
              </label>
              <input
                type="number"
                required
                min="1"
                step="0.01"
                value={offerPrice}
                onChange={(e) => setOfferPrice(e.target.value)}
                placeholder="e.g. 12999"
                className="w-full px-3 py-2.5 text-xs font-bold border border-gray-300 rounded-xl"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-gray-600 mb-1">
                Badge Label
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

          <div className="pt-2 flex justify-end">
            <button
              type="submit"
              disabled={saving || !selectedProductId}
              style={{ backgroundColor: "#0f172a", color: "#ffffff" }}
              className="w-full sm:w-auto py-3 px-6 rounded-xl text-xs font-extrabold cursor-pointer hover:opacity-95 disabled:opacity-50"
            >
              {saving ? "Publishing..." : "Activate Exclusive Offer →"}
            </button>
          </div>
        </div>
      </form>

      {/* Active & Scheduled Offers List */}
      <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden">
        <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
          <h3 className="text-sm font-extrabold text-gray-900">
            Configured Exclusive Offers ({offers.length})
          </h3>
        </div>

        {loading ? (
          <div className="p-6 text-xs text-gray-400">Loading offers...</div>
        ) : offers.length === 0 ? (
          <div className="p-8 text-center text-xs text-gray-500">
            No exclusive offers configured yet. Click any product above to feature a timed deal on your Home page.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-gray-50 text-gray-600 font-bold border-b border-gray-200">
                <tr>
                  <th className="py-3 px-4">Product</th>
                  <th className="py-3 px-4">Regular Price</th>
                  <th className="py-3 px-4">Offer Price</th>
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


