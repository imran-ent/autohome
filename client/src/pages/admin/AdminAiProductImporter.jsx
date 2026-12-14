import { useState } from "react";
import {
  Sparkles,
  UploadCloud,
  CheckCircle2,
  Trash2,
  FileText,
  Image as ImageIcon,
  FileSpreadsheet,
  RefreshCw,
  Check,
  Wand2,
} from "lucide-react";
import api from "../../services/api.js";
import { formatCurrency } from "../../utils/helpers.js";
import toast from "react-hot-toast";

const AdminAiProductImporter = () => {
  const [file, setFile] = useState(null);
  const [parsing, setParsing] = useState(false);
  const [parserUsed, setParserUsed] = useState("");
  const [items, setItems] = useState([]);
  const [publishing, setPublishing] = useState(false);
  const [regeneratingIdx, setRegeneratingIdx] = useState(null);

  const handleUploadAndExtract = async (e) => {
    e.preventDefault();
    if (!file) {
      toast.error("Choose a PDF brochure, Product Photo, or Excel/CSV file first.");
      return;
    }

    setParsing(true);
    setItems([]);
    try {
      const formData = new FormData();
      formData.append("file", file);

      const { data } = await api.post("/features/admin/ai-smart-extract", formData, {
        headers: { "Content-Type": "multipart/form-data" }, timeout: 60000,
      });

      setParserUsed(data?.parserUsed || "Gemini Multimodal AI");
      setItems(data?.items || []);
      toast.success(`Extracted ${data?.items?.length || 0} products with auto-generated photos & benefit cards!`);
    } catch (err) {
      toast.error(err?.response?.data?.message || "Failed to analyze file");
    } finally {
      setParsing(false);
    }
  };

  const updateItemField = (index, field, value) => {
    setItems((prev) =>
      prev.map((row, i) => (i === index ? { ...row, [field]: value } : row))
    );
  };

  const toggleApprove = (index) => {
    setItems((prev) =>
      prev.map((row, i) => (i === index ? { ...row, approved: !row.approved } : row))
    );
  };

  const removeRow = (index) => {
    setItems((prev) => prev.filter((_, i) => i !== index));
  };

  const handleRegenerateMedia = async (index) => {
    setRegeneratingIdx(index);
    try {
      const { data } = await api.post("/features/admin/ai-generate-media", { item: items[index] });
      setItems((prev) =>
        prev.map((row, i) =>
          i === index
            ? {
                ...row,
                internetImageUrl: data.internetImageUrl || row.internetImageUrl,
                generatedProductImage: data.generatedProductImage || row.generatedProductImage,
                generatedBenefitImage: data.generatedBenefitImage || row.generatedBenefitImage,
              }
            : row
        )
      );
      toast.success("Refreshed product & benefit visuals!");
    } catch {
      toast.error("Could not regenerate visuals");
    } finally {
      setRegeneratingIdx(null);
    }
  };

  const approvedItems = items.filter((i) => i.approved);

  const handlePublishApproved = async () => {
    if (approvedItems.length === 0) {
      toast.error("Approve at least one product before publishing.");
      return;
    }

    setPublishing(true);
    try {
      const { data } = await api.post("/features/admin/ai-approve-publish", { items: approvedItems });
      toast.success(data?.message || "Products published to store!");
      setItems([]);
      setFile(null);
    } catch (err) {
      toast.error(err?.response?.data?.message || "Failed to publish products");
    } finally {
      setPublishing(false);
    }
  };

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-black text-gray-900 flex items-center gap-2">
          <Sparkles className="text-amber-500" size={24} />
          <span>AI Multimodal Product &amp; Catalog Studio</span>
        </h1>
        <p className="text-xs text-gray-500 mt-1">
          Upload a <strong>Product Photo</strong>, a <strong>Distributor PDF</strong>, or an <strong>Excel/CSV Price List</strong>. AI defines every field, retrieves matching product photos, and creates studio product &amp; benefit graphics automatically.
        </p>
      </div>

      {/* Upload Dropzone Card */}
      <form
        onSubmit={handleUploadAndExtract}
        className="bg-white rounded-2xl p-6 border border-gray-200 shadow-2xs space-y-4"
      >
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="p-3 rounded-xl bg-blue-50/70 border border-blue-100 flex items-center gap-2.5">
            <ImageIcon className="text-blue-600 shrink-0" size={18} />
            <div>
              <p className="font-extrabold text-gray-900">Product Photo / Box Label</p>
              <p className="text-[11px] text-gray-500">Reads model, Ah, warranty &amp; creates studio photo</p>
            </div>
          </div>
          <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-100 flex items-center gap-2.5">
            <FileText className="text-amber-600 shrink-0" size={18} />
            <div>
              <p className="font-extrabold text-gray-900">PDF Brochure / Rate Card</p>
              <p className="text-[11px] text-gray-500">Extracts every model, MRP, specs &amp; benefits</p>
            </div>
          </div>
          <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-100 flex items-center gap-2.5">
            <FileSpreadsheet className="text-emerald-600 shrink-0" size={18} />
            <div>
              <p className="font-extrabold text-gray-900">Excel / CSV Sheet</p>
              <p className="text-[11px] text-gray-500">Bulk parses rows &amp; enriches missing specs</p>
            </div>
          </div>
        </div>

        <div className="border-2 border-dashed border-gray-300 rounded-2xl p-6 text-center hover:border-blue-500 transition-colors">
          <UploadCloud size={32} className="mx-auto text-blue-600 mb-2" />
          <p className="text-sm font-extrabold text-gray-900">
            {file ? file.name : "Select a Photo (JPG/PNG), PDF Brochure, or Excel/CSV File"}
          </p>
          <p className="text-xs text-gray-400 mt-1 mb-4">
            Supports .pdf, .jpg, .jpeg, .png, .webp, .xlsx, .xls, .csv (up to 20MB)
          </p>
          <input
            type="file"
            accept=".pdf,.png,.jpg,.jpeg,.webp,.xlsx,.xls,.csv"
            onChange={(e) => setFile(e.target.files?.[0] || null)}
            className="text-xs text-gray-600 file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-extrabold file:bg-slate-900 file:text-white hover:file:opacity-90 cursor-pointer"
          />
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={parsing || !file}
            style={{ backgroundColor: "#0f172a", color: "#ffffff" }}
            className="px-6 py-3 rounded-xl text-xs font-extrabold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <Wand2 size={15} />
            <span>{parsing ? "AI Extracting Specs & Generating Photos..." : "Extract Fields & Generate Visuals →"}</span>
          </button>
        </div>
      </form>

      {/* Staged AI Review Cards (Editable Fields + Product & Benefit Visuals) */}
      {items.length > 0 && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl p-4 border border-gray-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-black text-gray-900">
                Review AI-Generated Listings ({approvedItems.length} of {items.length} Approved)
              </h2>
              <p className="text-[11px] text-gray-500">Engine: {parserUsed}</p>
            </div>

            <button
              type="button"
              disabled={publishing || approvedItems.length === 0}
              onClick={handlePublishApproved}
              style={{ backgroundColor: "#059669", color: "#ffffff" }}
              className="px-5 py-2.5 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <CheckCircle2 size={15} />
              <span>
                {publishing
                  ? "Publishing to Store..."
                  : `Approve & Publish ${approvedItems.length} Product${approvedItems.length === 1 ? "" : "s"}`}
              </span>
            </button>
          </div>

          <div className="space-y-4">
            {items.map((item, idx) => (
              <div
                key={idx}
                className={`bg-white rounded-2xl p-5 border transition-all ${
                  item.approved ? "border-emerald-300 shadow-2xs" : "border-gray-200 opacity-65"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-4 border-b border-gray-100">
                  <button
                    type="button"
                    onClick={() => toggleApprove(idx)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-extrabold cursor-pointer ${
                      item.approved ? "bg-emerald-50 text-emerald-700" : "bg-gray-100 text-gray-600"
                    }`}
                  >
                    <Check size={14} />
                    <span>{item.approved ? "Approved for Storefront" : "Click to Approve"}</span>
                  </button>

                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      disabled={regeneratingIdx === idx}
                      onClick={() => handleRegenerateMedia(idx)}
                      className="inline-flex items-center gap-1 text-xs font-bold text-blue-600 hover:underline cursor-pointer"
                    >
                      <RefreshCw size={13} className={regeneratingIdx === idx ? "animate-spin" : ""} />
                      <span>{regeneratingIdx === idx ? "Generating..." : "Regenerate Photos"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => removeRow(idx)}
                      className="inline-flex items-center gap-1 text-xs font-bold text-rose-600 hover:underline cursor-pointer"
                    >
                      <Trash2 size={13} /> Remove
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                  {/* Left: Visual Gallery Preview (Internet/Studio Photo + Benefit Infographic) */}
                  <div className="lg:col-span-4 grid grid-cols-2 gap-3">
                    <div className="border border-gray-200 rounded-xl p-2 bg-gray-50 flex flex-col">
                      <span className="text-[10px] font-extrabold text-gray-500 uppercase mb-1">
                        1. Product Photo
                      </span>
                      <img
                        src={item.internetImageUrl || item.generatedProductImage}
                        alt={item.name}
                        className="w-full h-36 object-contain rounded-lg bg-white p-1"
                      />
                      <input
                        type="text"
                        value={item.internetImageUrl || ""}
                        onChange={(e) => updateItemField(idx, "internetImageUrl", e.target.value)}
                        placeholder="Or paste custom image URL..."
                        className="mt-2 w-full px-2 py-1 text-[10px] border border-gray-300 rounded bg-white"
                      />
                    </div>

                    <div className="border border-gray-200 rounded-xl p-2 bg-slate-900 flex flex-col">
                      <span className="text-[10px] font-extrabold text-amber-400 uppercase mb-1">
                        2. Benefit Card
                      </span>
                      <img
                        src={item.generatedBenefitImage}
                        alt="Product Benefits"
                        className="w-full h-36 object-contain rounded-lg"
                      />
                      <span className="mt-2 text-[10px] text-slate-400 text-center">
                        Auto-attached to gallery
                      </span>
                    </div>
                  </div>

                  {/* Right: All Auto-Defined Catalog Fields */}
                  <div className="lg:col-span-8 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                    <div className="col-span-2 sm:col-span-3">
                      <label className="block text-[10px] font-bold text-gray-500 mb-0.5">Product Title</label>
                      <input
                        type="text"
                        value={item.name}
                        onChange={(e) => updateItemField(idx, "name", e.target.value)}
                        className="w-full px-2.5 py-1.5 font-bold border border-gray-300 rounded-lg"
                      />
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold text-gray-500 mb-0.5">Brand</label>
                      <input
                        type="text"
                        value={item.brand}
                        onChange={(e) => updateItemField(idx, "brand", e.target.value)}
                        className="w-full px-2.5 py-1.5 font-bold border border-gray-300 rounded-lg"
                      />
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold text-gray-500 mb-0.5">Category</label>
                      <input
                        type="text"
                        value={item.category}
                        onChange={(e) => updateItemField(idx, "category", e.target.value)}
                        className="w-full px-2.5 py-1.5 border border-gray-300 rounded-lg"
                      />
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold text-gray-500 mb-0.5">Capacity / Rating</label>
                      <input
                        type="text"
                        value={item.capacity}
                        onChange={(e) => updateItemField(idx, "capacity", e.target.value)}
                        className="w-full px-2.5 py-1.5 border border-gray-300 rounded-lg"
                      />
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold text-gray-500 mb-0.5">Battery Type</label>
                      <input
                        type="text"
                        value={item.batteryType}
                        onChange={(e) => updateItemField(idx, "batteryType", e.target.value)}
                        className="w-full px-2.5 py-1.5 border border-gray-300 rounded-lg"
                      />
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold text-gray-500 mb-0.5">Warranty</label>
                      <input
                        type="text"
                        value={item.warranty}
                        onChange={(e) => updateItemField(idx, "warranty", e.target.value)}
                        className="w-full px-2.5 py-1.5 border border-gray-300 rounded-lg"
                      />
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold text-gray-500 mb-0.5">MRP (₹)</label>
                      <input
                        type="number"
                        value={item.mrp}
                        onChange={(e) => updateItemField(idx, "mrp", Number(e.target.value))}
                        className="w-full px-2.5 py-1.5 border border-gray-300 rounded-lg"
                      />
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold text-gray-500 mb-0.5">Dealer Cost (₹)</label>
                      <input
                        type="number"
                        value={item.dealerPrice}
                        onChange={(e) => updateItemField(idx, "dealerPrice", Number(e.target.value))}
                        className="w-full px-2.5 py-1.5 border border-gray-300 rounded-lg"
                      />
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold text-emerald-700 mb-0.5">Selling Price (₹)</label>
                      <input
                        type="number"
                        value={item.sellingPrice}
                        onChange={(e) => updateItemField(idx, "sellingPrice", Number(e.target.value))}
                        className="w-full px-2.5 py-1.5 font-black text-emerald-800 border border-emerald-400 rounded-lg"
                      />
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold text-gray-500 mb-0.5">Stock Qty</label>
                      <input
                        type="number"
                        value={item.currentStock}
                        onChange={(e) => updateItemField(idx, "currentStock", Number(e.target.value))}
                        className="w-full px-2.5 py-1.5 border border-gray-300 rounded-lg"
                      />
                    </div>

                    <div className="col-span-2 sm:col-span-4">
                      <label className="block text-[10px] font-bold text-gray-500 mb-0.5">
                        Auto-Generated Description &amp; Benefits ({formatCurrency(item.sellingPrice)})
                      </label>
                      <textarea
                        rows={2}
                        value={item.description}
                        onChange={(e) => updateItemField(idx, "description", e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs border border-gray-300 rounded-lg"
                      />
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminAiProductImporter;
