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
  ShieldCheck,
  AlertTriangle,
  XCircle,
  ArrowRight,
  Lock,
  CheckCircle2,
} from "lucide-react";
import api from "../../services/api.js";
import toast from "react-hot-toast";
import { generateMergedComboPng } from "../../utils/comboImageGenerator.js";

const ComboGeneratorModal = ({ open, onClose, onPublished }) => {
  const [discountPercent, setDiscountPercent] = useState(5);
  const [loading, setLoading] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [progressText, setProgressText] = useState("");

  // Workflow stages: 1 = Generated, 2 = AI Verified, 3 = Listing List, 4 = Manual Permission
  const [stage, setStage] = useState(1);
  const [combos, setCombos] = useState([]);
  const [diagnostics, setDiagnostics] = useState(null);
  const [verificationMap, setVerificationMap] = useState({});
  const [verifySummary, setVerifySummary] = useState(null);
  const [statusFilter, setStatusFilter] = useState("all");
  const [selectedSkus, setSelectedSkus] = useState(new Set());
  const [mergedImages, setMergedImages] = useState({});
  const [manualPermissionGranted, setManualPermissionGranted] = useState(false);

  const fetchPreview = async (disc = discountPercent) => {
    setLoading(true);
    setStage(1);
    setVerificationMap({});
    setVerifySummary(null);
    setManualPermissionGranted(false);
    setStatusFilter("all");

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

  // Step 2: Cross-verify all generated combos with AI & Electrical Rules Engine
  const handleRunAiVerification = async () => {
    if (combos.length === 0) return;
    setVerifying(true);
    setManualPermissionGranted(false);

    try {
      const { data } = await api.post("/admin/combos/verify", {
        combos: combos.map((c) => ({
          sku: c.sku,
          name: c.name,
          voltage: c.voltage,
          ahCapacity: c.ahCapacity,
          inverter: c.inverter,
          battery: c.battery,
        })),
      });

      const map = {};
      const autoApproved = new Set();

      for (const item of data?.data || []) {
        map[item.sku] = item.verification;
        if (item.verification.status === "verified") {
          autoApproved.add(item.sku);
        }
      }

      setVerificationMap(map);
      setVerifySummary(data?.summary || null);
      setSelectedSkus(autoApproved);
      setStage(3); // Move into Listing List review after verification
      toast.success(
        `AI Verification complete: ${data?.summary?.verified ?? 0} verified, ${data?.summary?.warnings ?? 0} warnings`
      );
    } catch (error) {
      toast.error(error.response?.data?.message || "AI verification failed");
    } finally {
      setVerifying(false);
    }
  };

  const toggleSelect = (sku) => {
    const v = verificationMap[sku];
    if (v?.status === "incompatible") {
      toast.error("Incompatible combos are blocked by AI verification");
      return;
    }
    setSelectedSkus((prev) => {
      const next = new Set(prev);
      if (next.has(sku)) next.delete(sku);
      else next.add(sku);
      return next;
    });
  };

  const visibleCombos = combos.filter((c) => {
    if (statusFilter === "all") return true;
    const status = verificationMap[c.sku]?.status;
    return status === statusFilter;
  });

  const toggleSelectAll = () => {
    const selectable = visibleCombos.filter(
      (c) => verificationMap[c.sku]?.status !== "incompatible"
    );
    const allPicked =
      selectable.length > 0 && selectable.every((c) => selectedSkus.has(c.sku));

    setSelectedSkus((prev) => {
      const next = new Set(prev);
      if (allPicked) {
        selectable.forEach((c) => next.delete(c.sku));
      } else {
        selectable.forEach((c) => next.add(c.sku));
      }
      return next;
    });
  };

  const updateComboField = (sku, field, value) => {
    setCombos((prev) =>
      prev.map((c) => (c.sku === sku ? { ...c, [field]: value } : c))
    );
  };

  // Step 4: Publish after Manual Permission
  const handleBulkPublish = async () => {
    if (!verifySummary) {
      toast.error("Please run AI Cross-Verification first");
      return;
    }
    if (!manualPermissionGranted) {
      toast.error("Please tick Manual Admin Permission before publishing");
      return;
    }

    const chosen = combos.filter(
      (c) =>
        selectedSkus.has(c.sku) &&
        verificationMap[c.sku]?.status !== "incompatible"
    );
    if (chosen.length === 0) {
      toast.error("Select at least one verified combo to publish");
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

      const BATCH_SIZE = 10;
      let publishedCount = 0;
      for (let i = 0; i < payloadCombos.length; i += BATCH_SIZE) {
        const batch = payloadCombos.slice(i, i + BATCH_SIZE);
        setProgressText(
          `Publishing combos ${i + 1}–${Math.min(i + BATCH_SIZE, payloadCombos.length)} of ${payloadCombos.length}...`
        );
        await api.post("/admin/combos/bulk-publish", { combos: batch });
        publishedCount += batch.length;
      }

      toast.success(`Published ${publishedCount} verified combo products!`);
      onPublished?.();
      onClose();
    } catch (error) {
      toast.error(
        error.response?.data?.message || error.message || "Bulk publish failed"
      );
    } finally {
      setPublishing(false);
      setProgressText("");
    }
  };

  const isVerifiedDone = Boolean(verifySummary);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6">
      <div
        className="fixed inset-0 bg-black/60 backdrop-blur-xs"
        onClick={onClose}
      />
      <div className="relative bg-white w-full max-w-6xl rounded-2xl shadow-2xl border border-gray-100 z-10 flex flex-col max-h-[92vh]">
        {/* Header + 4-Stage Stepper */}
        <div className="p-5 border-b border-gray-100 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <Sparkles size={20} className="text-blue-600" />
                <h2 className="text-xl font-extrabold text-gray-900">
                  Auto Combo Generator &amp; AI Verification
                </h2>
              </div>
              <p className="text-xs text-gray-500 mt-0.5">
                Pipeline: Generate Combos → AI Compatibility Cross-Check → Review Listing List → Manual Permission &amp; Publish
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

          {/* 4-Step Pipeline Visual Indicator */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <div
              className="flex items-center gap-2 px-3 py-2 rounded-xl border font-bold"
              style={{
                backgroundColor: combos.length > 0 ? "#eff6ff" : "#f8fafc",
                borderColor: combos.length > 0 ? "#93c5fd" : "#e2e8f0",
                color: "#1e3a8a",
              }}
            >
              <CheckCircle2 size={15} className="text-blue-600 shrink-0" />
              <span>1. Combo Generated ({combos.length})</span>
            </div>

            <div
              className="flex items-center gap-2 px-3 py-2 rounded-xl border font-bold"
              style={{
                backgroundColor: isVerifiedDone ? "#ecfdf5" : "#fefce8",
                borderColor: isVerifiedDone ? "#6ee7b7" : "#fde047",
                color: isVerifiedDone ? "#065f46" : "#854d0e",
              }}
            >
              <ShieldCheck size={15} className="shrink-0" />
              <span>
                2. AI Verified {isVerifiedDone ? `(${verifySummary.verified} OK)` : "(Pending)"}
              </span>
            </div>

            <div
              className="flex items-center gap-2 px-3 py-2 rounded-xl border font-bold"
              style={{
                backgroundColor: stage >= 3 ? "#eff6ff" : "#f8fafc",
                borderColor: stage >= 3 ? "#93c5fd" : "#e2e8f0",
                color: stage >= 3 ? "#1e3a8a" : "#64748b",
              }}
            >
              <CheckSquare size={15} className="shrink-0" />
              <span>3. Listing List ({selectedSkus.size} Picked)</span>
            </div>

            <div
              className="flex items-center gap-2 px-3 py-2 rounded-xl border font-bold"
              style={{
                backgroundColor: manualPermissionGranted ? "#ecfdf5" : "#f8fafc",
                borderColor: manualPermissionGranted ? "#6ee7b7" : "#e2e8f0",
                color: manualPermissionGranted ? "#065f46" : "#64748b",
              }}
            >
              <Lock size={15} className="shrink-0" />
              <span>4. Manual Permission</span>
            </div>
          </div>
        </div>

        {/* Body */}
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
              {/* Step 2 Action Banner if AI Verification hasn't run yet */}
              {!isVerifiedDone && (
                <div className="mb-4 p-4 rounded-xl border border-amber-200 bg-amber-50/80 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-xs sm:text-sm font-extrabold text-amber-900">
                      Step 2 Required: Cross-Verify Combos with AI &amp; Electrical Rules
                    </p>
                    <p className="text-xs text-amber-800 mt-0.5">
                      Validates DC voltage matching, inverter VA vs. battery Ah C-rate, and backup hours before unlocking the listing list.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleRunAiVerification}
                    disabled={verifying}
                    style={{ backgroundColor: "#1d4ed8", color: "#ffffff" }}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-extrabold shadow-sm cursor-pointer"
                  >
                    <ShieldCheck size={16} />
                    <span>
                      {verifying
                        ? "Verifying Combos..."
                        : `Cross-Verify All ${combos.length} Combos with AI`}
                    </span>
                    <ArrowRight size={14} />
                  </button>
                </div>
              )}

              {/* Filter Tabs & Select All Controls */}
              <div className="flex flex-wrap items-center justify-between gap-3 mb-3 text-xs">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={toggleSelectAll}
                    className="inline-flex items-center gap-1.5 font-bold text-gray-700 hover:text-blue-600 cursor-pointer"
                  >
                    <CheckSquare size={16} className="text-blue-600" />
                    <span>
                      Toggle Visible ({selectedSkus.size} of {combos.length} selected)
                    </span>
                  </button>

                  {isVerifiedDone && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setStatusFilter("all")}
                        className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer ${
                          statusFilter === "all"
                            ? "bg-gray-900 text-white"
                            : "bg-gray-100 text-gray-600"
                        }`}
                      >
                        All ({verifySummary.total})
                      </button>
                      <button
                        type="button"
                        onClick={() => setStatusFilter("verified")}
                        className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer ${
                          statusFilter === "verified"
                            ? "bg-emerald-600 text-white"
                            : "bg-emerald-50 text-emerald-700"
                        }`}
                      >
                        Verified ({verifySummary.verified})
                      </button>
                      <button
                        type="button"
                        onClick={() => setStatusFilter("warning")}
                        className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer ${
                          statusFilter === "warning"
                            ? "bg-amber-600 text-white"
                            : "bg-amber-50 text-amber-700"
                        }`}
                      >
                        Warnings ({verifySummary.warnings})
                      </button>
                    </div>
                  )}
                </div>

                <span className="text-gray-400">
                  Purchase cost &amp; profit margins stay hidden from customer listings
                </span>
              </div>

              {/* Listing List Table */}
              <div className="overflow-x-auto border border-gray-200 rounded-xl">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-gray-50 border-b border-gray-200 text-gray-500 uppercase font-bold">
                      <th className="py-3 px-3 w-10">Pick</th>
                      <th className="py-3 px-3">Combo Image</th>
                      <th className="py-3 px-3">Combo Listing Title &amp; AI Cross-Check</th>
                      <th className="py-3 px-3">Specs</th>
                      <th className="py-3 px-3">Combo Price (₹)</th>
                      <th className="py-3 px-3 text-center">Stock</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {visibleCombos.map((c) => {
                      const checked = selectedSkus.has(c.sku);
                      const pngUrl = mergedImages[c.sku];
                      const ver = verificationMap[c.sku];

                      return (
                        <tr
                          key={c.sku}
                          className={
                            ver?.status === "incompatible"
                              ? "bg-rose-50/40 opacity-60"
                              : checked
                              ? "bg-blue-50/30"
                              : "hover:bg-gray-50"
                          }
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

                          <td className="py-3 px-3 min-w-[290px]">
                            <input
                              type="text"
                              value={c.name}
                              onChange={(e) =>
                                updateComboField(c.sku, "name", e.target.value)
                              }
                              className="w-full font-bold text-gray-900 border border-gray-200 rounded-lg px-2.5 py-1.5 focus:outline-none focus:border-blue-600"
                            />
                            <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                              <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 font-semibold">
                                {c.subCategory}
                              </span>

                              {!ver && (
                                <span className="px-2 py-0.5 rounded bg-gray-100 text-gray-600 font-semibold">
                                  Awaiting AI Verification
                                </span>
                              )}

                              {ver?.status === "verified" && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold">
                                  <ShieldCheck size={12} /> AI Verified ({ver.score}%)
                                </span>
                              )}

                              {ver?.status === "warning" && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 font-bold">
                                  <AlertTriangle size={12} /> Review Load Ratio
                                </span>
                              )}

                              {ver?.status === "incompatible" && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 font-bold">
                                  <XCircle size={12} /> Incompatible
                                </span>
                              )}

                              {c.alreadyExists && (
                                <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold">
                                  Already Listed (Will Update)
                                </span>
                              )}
                            </div>

                            {ver?.summary && (
                              <p className="text-[11px] text-gray-600 mt-1 leading-snug">
                                {ver.summary}
                              </p>
                            )}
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

        {/* Footer: Step 4 Manual Permission & High-Contrast Publish Button */}
        <div className="p-4 border-t border-gray-200 flex flex-wrap items-center justify-between gap-3 bg-gray-100 rounded-b-2xl">
          <div className="flex flex-col gap-1">
            {isVerifiedDone ? (
              <label className="inline-flex items-center gap-2 text-xs font-bold text-gray-900 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={manualPermissionGranted}
                  onChange={(e) => {
                    setManualPermissionGranted(e.target.checked);
                    if (e.target.checked) setStage(4);
                  }}
                  className="w-4 h-4 rounded border-gray-400 text-emerald-600"
                />
                <span>
                  Step 4 Manual Permission: I reviewed the AI-verified listing list and authorize publishing {selectedSkus.size} combos.
                </span>
              </label>
            ) : (
              <span className="text-xs font-semibold text-gray-600">
                Complete Step 2 (AI Cross-Verification) to unlock Step 4 Manual Permission &amp; Publish.
              </span>
            )}
            {progressText && (
              <span className="text-xs font-bold text-blue-700">{progressText}</span>
            )}
          </div>

          <div className="flex items-center gap-3 ml-auto">
            <button
              type="button"
              onClick={onClose}
              disabled={publishing || verifying}
              style={{ backgroundColor: "#ffffff", color: "#1f2937" }}
              className="px-4 py-2.5 rounded-xl border border-gray-300 text-xs font-bold hover:bg-gray-50 cursor-pointer"
            >
              Cancel
            </button>

            {!isVerifiedDone ? (
              <button
                type="button"
                onClick={handleRunAiVerification}
                disabled={verifying || combos.length === 0}
                style={{ backgroundColor: "#1d4ed8", color: "#ffffff" }}
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold shadow-md cursor-pointer"
              >
                <ShieldCheck size={17} />
                <span>
                  {verifying ? "Verifying..." : "Step 2: Cross-Verify with AI"}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleBulkPublish}
                disabled={
                  publishing ||
                  selectedSkus.size === 0 ||
                  !manualPermissionGranted
                }
                style={{
                  backgroundColor:
                    publishing ||
                    selectedSkus.size === 0 ||
                    !manualPermissionGranted
                      ? "#64748b"
                      : "#059669",
                  color: "#ffffff",
                }}
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold shadow-md transition-all cursor-pointer disabled:cursor-not-allowed"
              >
                <UploadCloud size={17} />
                <span>
                  {publishing
                    ? "Publishing..."
                    : `Publish ${selectedSkus.size} Approved Combos`}
                </span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default ComboGeneratorModal;
