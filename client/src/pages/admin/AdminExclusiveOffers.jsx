import { useState, useEffect } from "react";
import { Flame, Clock, Trash2, PlusCircle, CheckCircle2 } from "lucide-react";
import api from "../../services/api.js";
import { productService } from "../../services/productService.js";
import { formatCurrency } from "../../utils/helpers.js";
import toast from "react-hot-toast";

const AdminExclusiveOffers = () => {
  const [products, setProducts] = useState([]);
  const [offers, setOffers] = useState([]);
  const [loading, setLoading] = useState(true);

  const [selectedProductId, setSelectedProductId] = useState("");
  const [offerPrice, setOfferPrice] = useState("");
  const [offerStartTime, setOfferStartTime] = useState("");
  const [offerEndTime, setOfferEndTime] = useState("");
  const [offerBadgeText, setOfferBadgeText] = useState("Flash Deal");
  const [saving, setSaving] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const [prodRes, offRes] = await Promise.all([
        productService.getAll({ limit: 200 }),
        api.get("/features/admin/offers"),
      ]);
      const pList = prodRes.data?.data?.products || prodRes.data?.products || prodRes.data?.data || [];
      setProducts(Array.isArray(pList) ? pList : []);
      setOffers(offRes.data?.offers || []);
    } catch {
      toast.error("Failed to load products or offers");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleCreateOffer = async (e) => {
    e.preventDefault();
    if (!selectedProductId || !offerPrice) {
      toast.error("Select a product and enter an exclusive offer price.");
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
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-black text-gray-900 flex items-center gap-2">
          <Flame className="text-amber-500" size={24} />
          <span>Time-Limited Exclusive Offers</span>
        </h1>
        <p className="text-xs text-gray-500 mt-1">
          Highlight selected products with special discounted prices during your chosen time window.
        </p>
      </div>

      {/* Create / Schedule Exclusive Offer Form */}
      <form
        onSubmit={handleCreateOffer}
        className="bg-white rounded-2xl p-6 border border-gray-200 shadow-2xs space-y-4"
      >
        <h2 className="text-sm font-extrabold text-gray-900 flex items-center gap-1.5">
          <PlusCircle size={16} className="text-blue-600" />
          <span>Schedule New Exclusive Offer</span>
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <div>
            <label className="block text-[11px] font-bold text-gray-600 mb-1">Select Product *</label>
            <select
              required
              value={selectedProductId}
              onChange={(e) => setSelectedProductId(e.target.value)}
              className="w-full px-3 py-2.5 text-xs border border-gray-300 rounded-xl bg-white"
            >
              <option value="">-- Choose a Product --</option>
              {products.map((p) => (
                <option key={p._id} value={p._id}>
                  {p.name} (Regular: ₹{p.sellingPrice || p.price})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-gray-600 mb-1">Exclusive Offer Price (₹) *</label>
            <input
              type="number"
              required
              min="1"
              step="0.01"
              value={offerPrice}
              onChange={(e) => setOfferPrice(e.target.value)}
              placeholder="e.g. 12999"
              className="w-full px-3 py-2.5 text-xs border border-gray-300 rounded-xl"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-gray-600 mb-1">Offer Badge Label</label>
            <input
              type="text"
              value={offerBadgeText}
              onChange={(e) => setOfferBadgeText(e.target.value)}
              placeholder="e.g. Flash Deal / Weekend Special"
              className="w-full px-3 py-2.5 text-xs border border-gray-300 rounded-xl"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-gray-600 mb-1">Start Date &amp; Time (Optional)</label>
            <input
              type="datetime-local"
              value={offerStartTime}
              onChange={(e) => setOfferStartTime(e.target.value)}
              className="w-full px-3 py-2.5 text-xs border border-gray-300 rounded-xl"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-gray-600 mb-1">End Date &amp; Time *</label>
            <input
              type="datetime-local"
              required
              value={offerEndTime}
              onChange={(e) => setOfferEndTime(e.target.value)}
              className="w-full px-3 py-2.5 text-xs border border-gray-300 rounded-xl"
            />
          </div>

          <div className="flex items-end">
            <button
              type="submit"
              disabled={saving}
              style={{ backgroundColor: "#0f172a", color: "#ffffff" }}
              className="w-full py-2.5 px-4 rounded-xl text-xs font-extrabold cursor-pointer hover:opacity-95"
            >
              {saving ? "Publishing..." : "Activate Exclusive Offer"}
            </button>
          </div>
        </div>
      </form>

      {/* Active & Scheduled Offers List */}
      <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden">
        <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
          <h3 className="text-sm font-extrabold text-gray-900">Configured Exclusive Offers ({offers.length})</h3>
        </div>

        {loading ? (
          <div className="p-6 text-xs text-gray-400">Loading offers...</div>
        ) : offers.length === 0 ? (
          <div className="p-8 text-center text-xs text-gray-500">
            No exclusive offers configured yet. Use the form above to feature a time-limited deal on your Home page.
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
                      <td className="py-3 px-4 font-bold text-gray-900">{item.name}</td>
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
