import { useState } from "react";
import { Sparkles, FileSpreadsheet, CheckCircle2, Upload, CheckSquare } from "lucide-react";
import api from "../../services/api.js";
import toast from "react-hot-toast";

const AdminAiExcelImport = () => {
  const [file, setFile] = useState(null);
  const [parsing, setParsing] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [parserUsed, setParserUsed] = useState("");
  const [extractedRows, setExtractedRows] = useState([]);

  const handleUploadAndExtract = async (e) => {
    e.preventDefault();
    if (!file) {
      toast.error("Please select an Excel (.xlsx, .xls) or CSV file first.");
      return;
    }

    const formData = new FormData();
    formData.append("file", file);

    setParsing(true);
    try {
      const { data } = await api.post("/features/admin/ai-parse-excel", formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      setExtractedRows(data?.items || []);
      setParserUsed(data?.parserUsed || "AI Sheet Extractor");
      toast.success(`Extracted ${data?.items?.length || 0} products for your approval!`);
    } catch (err) {
      toast.error(err?.response?.data?.message || "Could not extract products from spreadsheet");
    } finally {
      setParsing(false);
    }
  };

  const updateRowField = (index, field, value) => {
    setExtractedRows((prev) =>
      prev.map((row, idx) => (idx === index ? { ...row, [field]: value } : row))
    );
  };

  const handleApproveAndPublish = async () => {
    const approvedItems = extractedRows.filter((r) => r.approved);
    if (approvedItems.length === 0) {
      toast.error("Select at least one product row to approve and publish.");
      return;
    }

    setPublishing(true);
    try {
      const { data } = await api.post("/features/admin/ai-approve-publish", {
        items: approvedItems,
      });
      toast.success(data?.message || "Approved products published to store!");
      setExtractedRows([]);
      setFile(null);
    } catch (err) {
      toast.error(err?.response?.data?.message || "Failed to publish approved items");
    } finally {
      setPublishing(false);
    }
  };

  const approvedCount = extractedRows.filter((r) => r.approved).length;

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-black text-gray-900 flex items-center gap-2">
          <Sparkles className="text-blue-600" size={24} />
          <span>AI Excel Price-List Importer (With Admin Approval)</span>
        </h1>
        <p className="text-xs text-gray-500 mt-1">
          Upload any supplier Excel or CSV price sheet. AI automatically extracts MRP, Dealer Price, Selling Price, Ah, Voltage, and Warranty for your review before publishing.
        </p>
      </div>

      {/* Upload Box */}
      <form
        onSubmit={handleUploadAndExtract}
        className="bg-white rounded-2xl p-6 border border-gray-200 shadow-2xs flex flex-col sm:flex-row items-center justify-between gap-4"
      >
        <div className="flex items-center gap-3 w-full sm:w-auto">
          <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
            <FileSpreadsheet size={24} />
          </div>
          <div className="flex-1">
            <label className="block text-xs font-extrabold text-gray-900 mb-1">
              Choose Excel (.xlsx / .xls) or CSV File
            </label>
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              className="text-xs text-gray-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-bold file:bg-slate-900 file:text-white cursor-pointer"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={parsing || !file}
          style={{ backgroundColor: "#0f172a", color: "#ffffff" }}
          className="w-full sm:w-auto px-5 py-3 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer shrink-0"
        >
          <Upload size={15} />
          <span>{parsing ? "AI Extracting Specs & Prices..." : "Extract with AI"}</span>
        </button>
      </form>

      {/* Admin Review & Approval Table */}
      {extractedRows.length > 0 && (
        <div className="bg-white rounded-2xl border border-gray-200 shadow-xs overflow-hidden">
          <div className="px-6 py-4 bg-slate-50 border-b border-gray-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-blue-700">
                <CheckSquare size={15} /> {parserUsed} — Review &amp; Edit Before Approval
              </span>
              <p className="text-[11px] text-gray-500">
                Verify extracted MRP, Dealer Price, Selling Price, Ah, Voltage &amp; Warranty, then approve selected rows to list them live.
              </p>
            </div>

            <button
              type="button"
              onClick={handleApproveAndPublish}
              disabled={publishing || approvedCount === 0}
              style={{ backgroundColor: "#059669", color: "#ffffff" }}
              className="px-5 py-2.5 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
            >
              <CheckCircle2 size={15} />
              <span>
                {publishing ? "Publishing..." : `Approve & Publish (${approvedCount} Products)`}
              </span>
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-gray-100 text-gray-700 font-bold border-b border-gray-200">
                <tr>
                  <th className="py-2.5 px-3">Approve</th>
                  <th className="py-2.5 px-3">Product Name</th>
                  <th className="py-2.5 px-3">Brand</th>
                  <th className="py-2.5 px-3">Ah</th>
                  <th className="py-2.5 px-3">Volt</th>
                  <th className="py-2.5 px-3">Warranty</th>
                  <th className="py-2.5 px-3">MRP (₹)</th>
                  <th className="py-2.5 px-3">Dealer (₹)</th>
                  <th className="py-2.5 px-3">Selling (₹)</th>
                  <th className="py-2.5 px-3">Stock</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {extractedRows.map((row, idx) => (
                  <tr key={idx} className={row.approved ? "bg-white" : "bg-gray-50 opacity-50"}>
                    <td className="py-2 px-3 text-center">
                      <input
                        type="checkbox"
                        checked={Boolean(row.approved)}
                        onChange={(e) => updateRowField(idx, "approved", e.target.checked)}
                        className="w-4 h-4 accent-emerald-600 cursor-pointer"
                      />
                    </td>
                    <td className="py-2 px-3">
                      <input
                        type="text"
                        value={row.name}
                        onChange={(e) => updateRowField(idx, "name", e.target.value)}
                        className="w-48 px-2 py-1 border border-gray-200 rounded-md font-bold"
                      />
                    </td>
                    <td className="py-2 px-3">
                      <input
                        type="text"
                        value={row.brand}
                        onChange={(e) => updateRowField(idx, "brand", e.target.value)}
                        className="w-24 px-2 py-1 border border-gray-200 rounded-md"
                      />
                    </td>
                    <td className="py-2 px-3">
                      <input
                        type="text"
                        value={row.capacity}
                        onChange={(e) => updateRowField(idx, "capacity", e.target.value)}
                        className="w-16 px-2 py-1 border border-gray-200 rounded-md"
                      />
                    </td>
                    <td className="py-2 px-3">
                      <input
                        type="text"
                        value={row.voltage}
                        onChange={(e) => updateRowField(idx, "voltage", e.target.value)}
                        className="w-14 px-2 py-1 border border-gray-200 rounded-md"
                      />
                    </td>
                    <td className="py-2 px-3">
                      <input
                        type="text"
                        value={row.warranty}
                        onChange={(e) => updateRowField(idx, "warranty", e.target.value)}
                        className="w-24 px-2 py-1 border border-gray-200 rounded-md"
                      />
                    </td>
                    <td className="py-2 px-3">
                      <input
                        type="number"
                        value={row.mrp}
                        onChange={(e) => updateRowField(idx, "mrp", Number(e.target.value))}
                        className="w-20 px-2 py-1 border border-gray-200 rounded-md"
                      />
                    </td>
                    <td className="py-2 px-3">
                      <input
                        type="number"
                        value={row.dealerPrice}
                        onChange={(e) => updateRowField(idx, "dealerPrice", Number(e.target.value))}
                        className="w-20 px-2 py-1 border border-gray-200 rounded-md"
                      />
                    </td>
                    <td className="py-2 px-3">
                      <input
                        type="number"
                        value={row.sellingPrice}
                        onChange={(e) => updateRowField(idx, "sellingPrice", Number(e.target.value))}
                        className="w-20 px-2 py-1 border border-emerald-300 bg-emerald-50/40 rounded-md font-extrabold text-emerald-900"
                      />
                    </td>
                    <td className="py-2 px-3">
                      <input
                        type="number"
                        value={row.currentStock}
                        onChange={(e) => updateRowField(idx, "currentStock", Number(e.target.value))}
                        className="w-16 px-2 py-1 border border-gray-200 rounded-md"
                      />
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

export default AdminAiExcelImport;
