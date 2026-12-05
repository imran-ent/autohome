import { useState, useEffect } from "react";
import {
  Sparkles,
  X,
  CheckSquare,
  Square,
  RefreshCw,
  Image as ImageIcon,
  Download,
  UploadCloud,
} from "lucide-react";
import api from "../../services/api.js";
import toast from "react-hot-toast";
import { generateMergedComboPng } from "../../utils/comboImageGenerator.js";

const ComboGeneratorModal = ({ open, onClose, onPublished }) => {
  const [discountPercent, setDiscountPercent] = useState(5);
  const [loading, setLoading] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [progressText, setProgressText] = useState("");
  const [combos, setCombos] = useState([]);
  const [diagnostics, setDiagnostics] = useState(null);
  const [selectedSkus, setSelectedSkus] = useState(new Set());
  const [mergedImages, setMergedImages] = useState({});

  const fetchPreview = async (disc = discountPercent) => {
    setLoading(true);
    try {
      const { data } = await api.post("/admin/combos/preview", {
        discountPercent: Number(disc) || 0,
      });
      const list = data?.data || [];
      setCombos(list);
      setDiagnostics(data?.diagnostics || null);

      const initialSelected = new Set(
        list.filter((c) => !c.alreadyExists).map((c) => c.sku)
      );
      setSelectedSkus(initialSelected);

      const pngMap = {};
      for (const item of list) {
        pngMap[item.sku] = await generateMergedComboPng({
          inverterImage: item.inverter?.image,
          batteryImage: item.battery?.image,
          batteryQty: item.battery?.qty || 1,
          discountPercent: item.discountPercent,
          voltage: item.voltage,
          ahCapacity: item.ahCapacity,
        });
      }
      setMergedImages(pngMap);
    } catch (error) {
      toast.error(error.response?.data?.message || "Failed to generate combo previews");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) {
      fetchPreview(discountPercent);
    }
  }, [open]);

  if (!open) return null;

  const toggleSelect = (sku) => {
    setSelectedSkus((prev) => {
      const next = new Set(prev);
      if (next.has(sku)) next.delete(sku);
      else next.add(sku);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedSkus.size === combos.length) {
      setSelectedSkus(new Set());
    } else {
      setSelectedSkus(new Set(combos.map((c) => c.sku)));
    }
  };

  const updateComboField = (sku, field, value) => {
    setCombos((prev) =>
      prev.map((c) => (c.sku === sku ? { ...c, [field]: value } : c))
    );
  };

  const handleBulkPublish = async () => {
    const chosen = combos.filter((c) => selectedSkus.has(c.sku));
    if (chosen.length === 0) {
      toast.error("Select at least one combo to publish");
      return;
    }

    setPublishing(true);
    try {
      const payloadCombos = [];
      for (let i = 0; i < chosen.length; i++) {
        const c = chosen[i];
        setProgressText(`Preparing image (${i + 1}/${chosen.length})...`);

        const mergedUrl =
          mergedImages[c.sku] ||
          (await generateMergedComboPng({
            inverterImage: c.inverter?.image,
            batteryImage: c.battery?.image,
            batteryQty: c.battery?.qty || 1,
            discountPercent: c.discountPercent,
            voltage: c.voltage,
            ahCapacity: c.ahCapacity,
          }));

        const images = [
          mergedUrl,
          c.inverter?.image,
          c.battery?.image,
        ].filter(Boolean);

        payloadCombos.push({
          ...c,
          images,
        });
      }

      // Publish in batches of 10 so request payload never exceeds server limit
      const BATCH_SIZE = 10;
      let publishedCount = 0;
      for (let i = 0; i < payloadCombos.length; i += BATCH_SIZE) {
        const batch = payloadCombos.slice(i, i + BATCH_SIZE);
        setProgressText(
          `Saving combos ${i + 1}–${Math.min(i + BATCH_SIZE, payloadCombos.length)} of ${payloadCombos.length}...`
        );
        await api.post("/admin/combos/bulk-publish", { combos: batch });
        publishedCount += batch.length;
      }

      toast.success(`Published ${publishedCount} combo products to store!`);
      onPublished?.();
      onClose();
    } catch (error) {
      toast.error(
        error.response?.data?.message ||
          error.message ||
          "Bulk publish failed"
      );
    } finally {
      setPublishing(false);
      setProgressText("");
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6">
      <div
        className="fixed inset-0 bg-black/60 backdrop-blur-xs"
        onClick={onClose}
      />
      <div className="relative bg-white w-full max-w-6xl rounded-2xl shadow-2xl border border-gray-100 z-10 flex flex-col max-h-[92vh]">
        <div className="p-5 border-b border-gray-100 flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <Sparkles size={20} className="text-blue-600" />
              <h2 className="text-xl font-extrabold text-gray-900">
                Auto Combo Product Generator
              </h2>
            </div>
            <p className="text-xs text-gray-500 mt-0.5">
              Matches active inverters &amp; batteries by voltage, merges combo images, and applies discount.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 bg-gray-50 border border-gray-200 rounded-xl px-3 py-1.5">
              <label className="text-xs font-semibold text-gray-600">
                Combo Discount %:
              </label>
              <input
                type="number"
                min="0"
                max="50"
                value={discountPercent}
                onChange={(e) => setDiscountPercent(e.target.value)}
                className="w-14 text-xs font-bold text-gray-900 bg-white border border-gray-200 rounded-lg px-2 py-1"
              />
              <button
                type="button"
                onClick={() => fetchPreview(discountPercent)}
                disabled={loading}
                className="inline-flex items-center gap-1 text-xs font-bold text-blue-600 hover:text-blue-700 cursor-pointer"
              >
                <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
                Recalculate
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-gray-400 hover:text-gray-700 rounded-lg hover:bg-gray-100 cursor-pointer"
            >
              <X size={20} />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {loading ? (
            <div className="py-20 text-center">
              <div className="animate-spin h-8 w-8 border-4 border-blue-600 border-t-transparent rounded-full mx-auto mb-3" />
              <p className="text-sm font-semibold text-gray-700">
                Matching inverters &amp; batteries and generating combo images...
              </p>
            </div>
          ) : combos.length === 0 ? (
            <div className="py-16 text-center text-sm text-gray-500">
              No compatible inverter &amp; battery pairs found. (MongoDB scanned:{" "}
              {diagnostics?.totalProducts ?? 0} total products,{" "}
              {diagnostics?.invertersFound ?? 0} inverters,{" "}
              {diagnostics?.batteriesFound ?? 0} inverter batteries).
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between mb-3 text-xs">
                <button
                  type="button"
                  onClick={toggleSelectAll}
                  className="inline-flex items-center gap-1.5 font-bold text-gray-700 hover:text-blue-600 cursor-pointer"
                >
                  {selectedSkus.size === combos.length ? (
                    <CheckSquare size={16} className="text-blue-600" />
                  ) : (
                    <Square size={16} />
                  )}
                  <span>
                    Select All ({selectedSkus.size} of {combos.length} selected)
                  </span>
                </button>
                <span className="text-gray-400">
                  Purchase cost &amp; profit margins stay hidden from customer listings
                </span>
              </div>

              <div className="overflow-x-auto border border-gray-200 rounded-xl">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-gray-50 border-b border-gray-200 text-gray-500 uppercase font-bold">
                      <th className="py-3 px-3 w-10">Pick</th>
                      <th className="py-3 px-3">Merged Combo Image</th>
                      <th className="py-3 px-3">Combo Listing Title &amp; Application</th>
                      <th className="py-3 px-3">Specs</th>
                      <th className="py-3 px-3">Combo Price (₹)</th>
                      <th className="py-3 px-3 text-center">Stock</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {combos.map((c) => {
                      const checked = selectedSkus.has(c.sku);
                      const pngUrl = mergedImages[c.sku];

                      return (
                        <tr
                          key={c.sku}
                          className={checked ? "bg-blue-50/30" : "hover:bg-gray-50"}
                        >
                          <td className="py-3 px-3">
                            <button
                              type="button"
                              onClick={() => toggleSelect(c.sku)}
                              className="cursor-pointer"
                            >
                              {checked ? (
                                <CheckSquare size={18} className="text-blue-600" />
                              ) : (
                                <Square size={18} className="text-gray-400" />
                              )}
                            </button>
                          </td>

                          <td className="py-3 px-3">
                            {pngUrl ? (
                              <div className="relative group w-32">
                                <img
                                  src={pngUrl}
                                  alt={c.name}
                                  className="w-32 h-20 object-contain rounded-lg border border-gray-200 bg-white"
                                />
                                <a
                                  href={pngUrl}
                                  download={`${c.sku}.jpg`}
                                  title="Download combo image"
                                  className="absolute bottom-1 right-1 p-1 rounded bg-gray-900/80 text-white opacity-0 group-hover:opacity-100 transition-opacity"
                                >
                                  <Download size={12} />
                                </a>
                              </div>
                            ) : (
                              <div className="w-32 h-20 rounded-lg border border-dashed border-gray-200 flex items-center justify-center text-gray-400">
                                <ImageIcon size={18} />
                              </div>
                            )}
                          </td>

                          <td className="py-3 px-3 min-w-[260px]">
                            <input
                              type="text"
                              value={c.name}
                              onChange={(e) =>
                                updateComboField(c.sku, "name", e.target.value)
                              }
                              className="w-full font-bold text-gray-900 border border-gray-200 rounded-lg px-2.5 py-1.5 focus:outline-none focus:border-blue-600"
                            />
                            <div className="flex flex-wrap items-center gap-2 mt-1.5">
                              <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 font-semibold">
                                {c.subCategory}
                              </span>
                              {c.alreadyExists && (
                                <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-700 font-semibold">
                                  Already Listed (Will Update)
                                </span>
                              )}
                            </div>
                          </td>

                          <td className="py-3 px-3 text-gray-600 whitespace-nowrap">
                            <div className="font-semibold text-gray-800">
                              {c.voltage}V • {c.ahCapacity}Ah
                            </div>
                            <div>
                              {c.battery?.qty > 1
                                ? `${c.battery.qty} × Batteries`
                                : "1 × Battery"}
                            </div>
                          </td>

                          <td className="py-3 px-3 whitespace-nowrap">
                            <input
                              type="number"
                              value={c.sellingPrice}
                              onChange={(e) =>
                                updateComboField(
                                  c.sku,
                                  "sellingPrice",
                                  Number(e.target.value)
                                )
                              }
                              className="w-28 font-extrabold text-gray-900 border border-gray-200 rounded-lg px-2.5 py-1.5 focus:outline-none focus:border-blue-600"
                            />
                            <div className="text-[11px] text-emerald-600 font-semibold mt-1">
                              Save ₹{Number(c.discountAmount).toLocaleString("en-IN")} ({c.discountPercent}%)
                            </div>
                          </td>

                          <td className="py-3 px-3 text-center font-bold text-gray-800">
                            {c.currentStock}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>

        <div className="p-4 border-t border-gray-200 flex flex-wrap items-center justify-between gap-3 bg-gray-100 rounded-b-2xl">
          <span className="text-xs font-bold text-blue-700">
            {progressText}
          </span>

          <div className="flex items-center gap-3 ml-auto">
            <button
              type="button"
              onClick={onClose}
              disabled={publishing}
              style={{ backgroundColor: "#ffffff", color: "#1f2937" }}
              className="px-4 py-2.5 rounded-xl border border-gray-300 text-xs font-bold hover:bg-gray-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleBulkPublish}
              disabled={publishing || selectedSkus.size === 0}
              style={{
                backgroundColor:
                  publishing || selectedSkus.size === 0 ? "#64748b" : "#0f172a",
                color: "#ffffff",
              }}
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold shadow-md transition-all cursor-pointer disabled:cursor-not-allowed"
            >
              <UploadCloud size={17} />
              <span>
                {publishing
                  ? "Publishing..."
                  : `Publish ${selectedSkus.size} Selected Combos`}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ComboGeneratorModal;
