import { useState } from "react";
import { Sparkles, Play, Check, X, ArrowRight, Trash2, CheckSquare, Square } from "lucide-react";
import api from "../../services/api.js";
import toast from "react-hot-toast";

const EXAMPLES = [
  "Set stock to 5 for all 150Ah batteries",
  "Reduce combo price by 5%",
  "Increase Exide battery price by 3%",
  "Set every product to psychological pricing",
  "Clean duplicate brand names",
];

const ProductAiCommandBar = ({ onApplied }) => {
  const [instruction, setInstruction] = useState("");
  const [loading, setLoading] = useState(false);
  const [applying, setApplying] = useState(false);
  const [preview, setPreview] = useState(null);

  const handlePreview = async (e) => {
    e?.preventDefault();
    if (!instruction.trim()) return;

    setLoading(true);
    try {
      const { data } = await api.post("/admin/products/ai-instruction/preview", {
        instruction,
      });
      setPreview(data);
      if (data.changeCount === 0) {
        toast("No matching products needed changes for that instruction.");
      }
    } catch (error) {
      toast.error(error.response?.data?.message || "Could not parse instruction");
    } finally {
      setLoading(false);
    }
  };

  const handleDiscardSingle = (id) => {
    setPreview((prev) => {
      if (!prev) return null;
      const remaining = prev.changes.filter((c) => c._id !== id);
      if (remaining.length === 0) return null;
      return {
        ...prev,
        changes: remaining,
        changeCount: remaining.length,
      };
    });
  };

  const handleApply = async () => {
    if (!preview?.changes?.length) return;
    setApplying(true);
    try {
      const { data } = await api.post("/admin/products/ai-instruction/apply", {
        changes: preview.changes,
      });
      toast.success(data?.message || "Changes applied!");
      setPreview(null);
      setInstruction("");
      onApplied?.();
    } catch (error) {
      toast.error(error.response?.data?.message || "Failed to apply changes");
    } finally {
      setApplying(false);
    }
  };

  return (
    <div className="bg-white border border-gray-200 rounded-2xl p-4 mb-5 shadow-2xs">
      <form onSubmit={handlePreview} className="flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1">
          <Sparkles
            size={16}
            className="text-blue-600 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
          />
          <input
            type="text"
            value={instruction}
            onChange={(e) => setInstruction(e.target.value)}
            placeholder='AI Product Command — e.g. "Set stock to 10 for all 24V combos" or "Set every product to psychological pricing"'
            className="w-full pl-10 pr-4 py-2.5 text-xs sm:text-sm text-gray-900 bg-gray-50 border border-gray-200 rounded-xl focus:bg-white focus:outline-none focus:border-blue-600"
          />
        </div>

        <button
          type="submit"
          disabled={loading || !instruction.trim()}
          style={{
            backgroundColor: loading || !instruction.trim() ? "#64748b" : "#0f172a",
            color: "#ffffff",
          }}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-xs font-extrabold cursor-pointer shrink-0"
        >
          <Play size={14} />
          <span>{loading ? "Analyzing..." : "Preview Change"}</span>
        </button>
      </form>

      <div className="flex flex-wrap items-center gap-1.5 mt-2.5 text-[11px] text-gray-500">
        <span className="font-semibold">Try:</span>
        {EXAMPLES.map((ex) => (
          <button
            key={ex}
            type="button"
            onClick={() => setInstruction(ex)}
            className="px-2.5 py-0.5 rounded-full bg-gray-100 hover:bg-blue-50 hover:text-blue-700 text-gray-700 font-medium cursor-pointer transition-colors"
          >
            {ex}
          </button>
        ))}
      </div>

      {preview && preview.changes?.length > 0 && (
        <div className="mt-4 pt-4 border-t border-gray-200">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
            <div>
              <p className="text-xs font-extrabold text-gray-900">
                Action: {preview.actionSummary} ({preview.changes.length} products selected to update)
              </p>
              <p className="text-[11px] text-gray-500">
                Click <strong>Discard</strong> on any individual row you want to skip, then apply the rest.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPreview(null)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-gray-300 bg-white text-xs font-bold text-gray-700 hover:bg-gray-50 cursor-pointer"
              >
                <X size={14} /> Discard All
              </button>
              <button
                type="button"
                onClick={handleApply}
                disabled={applying}
                style={{ backgroundColor: "#059669", color: "#ffffff" }}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-extrabold shadow-xs cursor-pointer"
              >
                <Check size={14} />
                <span>
                  {applying
                    ? "Applying..."
                    : `Apply to ${preview.changes.length} Products`}
                </span>
              </button>
            </div>
          </div>

          <div className="max-h-64 overflow-y-auto border border-gray-200 rounded-xl">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-gray-50 text-gray-500 uppercase font-bold border-b border-gray-200 sticky top-0">
                <tr>
                  <th className="py-2 px-3">Product</th>
                  <th className="py-2 px-3">Price (Before → After)</th>
                  <th className="py-2 px-3">Stock (Before → After)</th>
                  <th className="py-2 px-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {preview.changes.map((c) => (
                  <tr key={c._id} className="hover:bg-gray-50/80">
                    <td className="py-2 px-3 font-semibold text-gray-900">
                      {c.after.name}
                      <span className="block text-[10px] text-gray-400">{c.sku}</span>
                    </td>
                    <td className="py-2 px-3 whitespace-nowrap">
                      <span className="text-gray-500">₹{c.before.sellingPrice}</span>
                      <ArrowRight size={11} className="inline mx-1 text-gray-400" />
                      <span className="font-bold text-emerald-700">
                        ₹{c.after.sellingPrice}
                      </span>
                    </td>
                    <td className="py-2 px-3 whitespace-nowrap">
                      <span className="text-gray-500">{c.before.currentStock}</span>
                      <ArrowRight size={11} className="inline mx-1 text-gray-400" />
                      <span className="font-bold text-blue-700">
                        {c.after.currentStock}
                      </span>
                    </td>
                    <td className="py-2 px-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleDiscardSingle(c._id)}
                        title="Skip this product"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 text-[11px] font-bold cursor-pointer transition-colors"
                      >
                        <Trash2 size={12} />
                        <span>Discard</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

export default ProductAiCommandBar;
