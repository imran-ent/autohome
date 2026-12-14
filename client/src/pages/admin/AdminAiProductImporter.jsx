import { useState, useRef } from "react";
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
  FolderOpen,
  Globe,
  Upload,
} from "lucide-react";
import * as XLSX from "xlsx";
import * as pdfjsLib from "pdfjs-dist";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import api from "../../services/api.js";
import { formatCurrency } from "../../utils/helpers.js";
import toast from "react-hot-toast";

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

const escapeXml = (str = "") =>
  String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");

const buildBenefitSvgDataUri = (item) => {
  const brand = escapeXml(item.brand || "AUTOHOME");
  const name = escapeXml((item.name || "Battery").slice(0, 42));
  const benefits = (
    Array.isArray(item.benefits) && item.benefits.length > 0
      ? item.benefits
      : [
          `${item.warranty || "60 Months"} Official Manufacturer Warranty`,
          `High-Backup ${item.capacity || "150Ah"} Deep-Cycle Performance`,
          `Ideal For: ${(item.suitableFor || ["2 BHK Home, Shops & Office"]).join(", ")}`,
          "Free Doorstep Delivery & Professional Installation",
        ]
  ).slice(0, 4);

  const cardsSvg = benefits
    .map((b, idx) => {
      const y = 250 + idx * 115;
      return `<rect x="70" y="${y}" width="660" height="92" rx="18" fill="#1e293b" stroke="#334155" stroke-width="2"/>
        <circle cx="122" cy="${y + 46}" r="22" fill="#10b981"/>
        <text x="122" y="${y + 53}" text-anchor="middle" fill="#ffffff" font-family="Arial,sans-serif" font-size="22" font-weight="bold">✓</text>
        <text x="165" y="${y + 53}" fill="#f8fafc" font-family="Arial,sans-serif" font-size="21" font-weight="bold">${escapeXml(
        String(b).slice(0, 48)
      )}</text>`;
    })
    .join("");

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800" viewBox="0 0 800 800">
    <rect width="800" height="800" fill="#0f172a"/>
    <rect x="70" y="55" width="240" height="38" rx="19" fill="#f59e0b"/>
    <text x="190" y="80" text-anchor="middle" fill="#0f172a" font-family="Arial,sans-serif" font-size="16" font-weight="900">WHY CHOOSE ${brand}</text>
    <text x="70" y="142" fill="#ffffff" font-family="Arial,sans-serif" font-size="32" font-weight="900">Key Features &amp; Benefits</text>
    <text x="70" y="182" fill="#94a3b8" font-family="Arial,sans-serif" font-size="20">${name}</text>
    ${cardsSvg}
    <text x="400" y="748" text-anchor="middle" fill="#64748b" font-family="Arial,sans-serif" font-size="17" font-weight="bold">AUTOHOME BATTERIES • VERIFIED PRODUCT SPECS</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
};

const fileToDataUrl = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });

const pdfToPageImages = async (file) => {
  const buffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: buffer }).promise;
  const maxPages = Math.min(pdf.numPages, 2);
  const pageUrls = [];

  for (let p = 1; p <= maxPages; p++) {
    const page = await pdf.getPage(p);
    const viewport = page.getViewport({ scale: 1.6 });
    const canvas = document.createElement("canvas");
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    const ctx = canvas.getContext("2d");
    await page.render({ canvasContext: ctx, viewport }).promise;
    pageUrls.push(canvas.toDataURL("image/jpeg", 0.85));
  }
  return pageUrls;
};

const extractPuterText = (resp) => {
  if (!resp) return "";
  if (typeof resp === "string") return resp;
  if (resp?.message?.content) {
    if (typeof resp.message.content === "string") return resp.message.content;
    if (Array.isArray(resp.message.content)) {
      return resp.message.content.map((c) => c.text || "").join("\n");
    }
  }
  return String(resp);
};

const parseJsonArrayFromAi = (rawText) => {
  const cleaned = String(rawText || "")
    .replace(/```json/gi, "")
    .replace(/```/g, "")
    .trim();
  const startIdx = cleaned.indexOf("[");
  const endIdx = cleaned.lastIndexOf("]");
  if (startIdx !== -1 && endIdx !== -1) {
    return JSON.parse(cleaned.slice(startIdx, endIdx + 1));
  }
  const parsed = JSON.parse(cleaned);
  return Array.isArray(parsed) ? parsed : [parsed];
};

const normalizeItem = (raw, fallbackPhoto = "") => {
  const name = String(raw.name || "Battery Product").trim();
  const brand = String(raw.brand || "Exide").trim();
  const ahNum = Number(String(raw.ahCapacity || raw.capacity || "").replace(/[^0-9.]/g, "")) || 0;
  const capacity = raw.capacity ? String(raw.capacity).trim() : ahNum > 0 ? `${ahNum}Ah` : "";
  const voltage = String(raw.voltage || "12V").trim();
  const warranty = String(raw.warranty || "60 Months").trim();
  const mrp = Number(String(raw.mrp || 0).replace(/[^0-9.]/g, "")) || 0;
  const dealerPrice = Number(String(raw.dealerPrice || 0).replace(/[^0-9.]/g, "")) || Math.round(mrp * 0.78);
  const sellingPrice = Number(String(raw.sellingPrice || 0).replace(/[^0-9.]/g, "")) || Math.round(mrp * 0.88) || mrp;
  const sku = String(raw.sku || `${brand.slice(0, 3).toUpperCase()}-${ahNum || 150}-${Math.floor(1000 + Math.random() * 9000)}`).trim();

  const suitableFor =
    Array.isArray(raw.suitableFor) && raw.suitableFor.length > 0
      ? raw.suitableFor.map(String)
      : ahNum >= 150
      ? ["2 BHK Home", "3 BHK Home", "Shops & Office"]
      : ["1 BHK Home", "Essential Backup"];

  const benefits =
    Array.isArray(raw.benefits) && raw.benefits.length > 0
      ? raw.benefits.map(String)
      : [
          `${warranty} Official Manufacturer Warranty`,
          `${capacity || "High Capacity"} Extended Power Backup`,
          "Fast Recharge & Low Maintenance Design",
          "Free Doorstep Delivery & Installation",
        ];

  const base = {
    name,
    brand,
    sku,
    category: String(raw.category || "Inverter Batteries").trim(),
    batteryType: String(raw.batteryType || "Tall Tubular").trim(),
    ahCapacity: ahNum,
    capacity,
    voltage,
    warranty,
    mrp: mrp || sellingPrice,
    dealerPrice: dealerPrice || Math.round((sellingPrice || mrp) * 0.78),
    sellingPrice: sellingPrice || mrp,
    currentStock: Number(raw.currentStock || 10),
    suitableFor,
    benefits,
    description: String(
      raw.description ||
        `${brand} ${name} (${capacity}, ${voltage}) backed by ${warranty} official warranty. Ideal for ${suitableFor.join(", ")}.`
    ).trim(),
    internetImageUrl: fallbackPhoto,
    referenceCandidates: fallbackPhoto ? [fallbackPhoto] : [],
    generatedProductImage: fallbackPhoto,
    generatedBenefitImage: "",
    approved: true,
  };

  base.generatedBenefitImage = buildBenefitSvgDataUri(base);
  return base;
};

const isSupportedCatalogFile = (f) =>
  /\.(pdf|png|jpe?g|webp|heic|xlsx|xls|csv)$/i.test(f?.name || "");

const AdminAiProductImporter = () => {
  const [files, setFiles] = useState([]);
  const [parsing, setParsing] = useState(false);
  const [statusText, setStatusText] = useState("");
  const [parserUsed, setParserUsed] = useState("");
  const [items, setItems] = useState([]);
  const [publishing, setPublishing] = useState(false);
  const [busyCardIdx, setBusyCardIdx] = useState(null);

  const folderInputRef = useRef(null);
  const fileInputRef = useRef(null);

  const handleFilesSelected = (fileList) => {
    const valid = Array.from(fileList || []).filter(isSupportedCatalogFile);
    if (valid.length === 0) {
      toast.error("No supported PDF, Photo, or Excel/CSV files found in selection.");
      return;
    }
    setFiles(valid);
    toast.success(`Selected ${valid.length} file${valid.length === 1 ? "" : "s"} for AI extraction`);
  };

  // Fetches real internet product photos of the exact battery model for visual reference
  const fetchInternetReferencesForItem = async (item) => {
    try {
      const { data } = await api.post("/features/admin/ai-fetch-reference", {
        name: item.name,
        brand: item.brand,
        sku: item.sku,
      });
      return {
        referenceImages: data?.referenceImages || [],
        primaryUrl: data?.primaryUrl || "",
      };
    } catch {
      return { referenceImages: [], primaryUrl: "" };
    }
  };

  // Uses Puter AI (Vision description of internet reference + txt2img) to generate a studio packshot matching the reference model
  const generateStudioImageFromReference = async (item, referenceUrl) => {
    if (!window.puter?.ai?.txt2img) return null;
    try {
      let visualDetails = "";
      if (referenceUrl && window.puter?.ai?.chat) {
        try {
          const descResp = await window.puter.ai.chat(
            `Describe the physical appearance, casing colors, terminal positions, and label layout of this ${item.brand} ${item.name} battery in 1 short sentence so an illustrator can recreate a clean studio product photo of it.`,
            referenceUrl,
            { model: "gpt-4o-mini" }
          );
          visualDetails = extractPuterText(descResp).trim();
        } catch {
          // Proceed with model specs if external CORS prevents vision fetch
        }
      }

      const prompt = `Clean e-commerce studio product photograph on a pure white seamless background of ${item.brand} ${item.name} (${item.capacity} ${item.voltage} ${item.batteryType} battery). ${visualDetails} Commercial product lighting, sharp focus, centered front-three-quarter angle, no watermarks.`;
      const imgEl = await window.puter.ai.txt2img(prompt);
      if (imgEl?.src) return imgEl.src;
    } catch {
      // Ignore if user dismisses Puter auth or quota pauses
    }
    return null;
  };

  const handleUploadAndExtract = async (e) => {
    e.preventDefault();
    if (files.length === 0) {
      toast.error("Choose a file or an entire folder first.");
      return;
    }
    if (!window.puter?.ai?.chat) {
      toast.error("Puter.js AI is still loading. Refresh the page and try again.");
      return;
    }

    setParsing(true);
    setItems([]);

    const schemaInstruction = `Extract EVERY battery or inverter product visible and define ALL catalog fields accurately.
Return ONLY a valid JSON array (no markdown fences, no commentary). Each object MUST have:
- "name" (full product title)
- "brand" (e.g. Exide, Amaron, Microtek, Luminous, SF Sonic, Livguard)
- "sku" (model code / part number)
- "category" (choose one: "Inverter Batteries", "Home Inverter", "Combo Home Inverter & Batteries", "Lithium Batteries", "Car", "Two Wheeler", "Three Wheeler")
- "batteryType" (e.g. "Tall Tubular", "Flat Plate", "Lithium LiFePO4", "SMF VRLA", "Pure Sine Wave")
- "ahCapacity" (number, e.g. 150)
- "capacity" (string, e.g. "150Ah" or "900VA")
- "voltage" (string, e.g. "12V")
- "warranty" (string, e.g. "60 Months")
- "mrp" (number)
- "dealerPrice" (number, estimate 78% of sellingPrice if not shown)
- "sellingPrice" (number, estimate 88% of mrp if only MRP is shown)
- "currentStock" (number, default 10)
- "suitableFor" (array of 2-3 strings like ["2 BHK Home", "3 BHK Home", "Shops"])
- "benefits" (array of 4 short customer benefit bullet points)
- "description" (2-sentence persuasive product description)`;

    try {
      const allNormalized = [];

      for (let fIdx = 0; fIdx < files.length; fIdx++) {
        const currentFile = files[fIdx];
        const fileName = currentFile.name.toLowerCase();
        const isPdf = currentFile.type === "application/pdf" || fileName.endsWith(".pdf");
        const isImage = currentFile.type.startsWith("image/") || /\.(png|jpe?g|webp|heic)$/i.test(fileName);

        let extractedRaw = [];
        let uploadedPreview = "";

        if (isImage) {
          setStatusText(`[${fIdx + 1}/${files.length}] Reading photo "${currentFile.name}" with Puter Vision...`);
          uploadedPreview = await fileToDataUrl(currentFile);
          const aiResp = await window.puter.ai.chat(schemaInstruction, uploadedPreview, {
            model: "gpt-4o",
          });
          extractedRaw = parseJsonArrayFromAi(extractPuterText(aiResp));
        } else if (isPdf) {
          setStatusText(`[${fIdx + 1}/${files.length}] Rendering PDF "${currentFile.name}"...`);
          const pageImages = await pdfToPageImages(currentFile);
          for (let p = 0; p < pageImages.length; p++) {
            setStatusText(`[${fIdx + 1}/${files.length}] Extracting PDF page ${p + 1}/${pageImages.length}...`);
            const aiResp = await window.puter.ai.chat(schemaInstruction, pageImages[p], {
              model: "gpt-4o",
            });
            const pageItems = parseJsonArrayFromAi(extractPuterText(aiResp));
            extractedRaw.push(...pageItems);
          }
        } else {
          setStatusText(`[${fIdx + 1}/${files.length}] Parsing sheet "${currentFile.name}"...`);
          const buf = await currentFile.arrayBuffer();
          const wb = XLSX.read(buf, { type: "array" });
          const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: "" }).slice(0, 60);
          if (rows.length > 0) {
            const aiResp = await window.puter.ai.chat(
              `${schemaInstruction}\n\nSpreadsheet rows:\n${JSON.stringify(rows)}`,
              { model: "gpt-4o-mini" }
            );
            extractedRaw = parseJsonArrayFromAi(extractPuterText(aiResp));
          }
        }

        const normalizedBatch = extractedRaw.map((r) => normalizeItem(r, uploadedPreview));
        allNormalized.push(...normalizedBatch);
      }

      // Fetch real internet reference photos for up to the first 6 extracted battery models
      for (let i = 0; i < Math.min(allNormalized.length, 6); i++) {
        setStatusText(`Fetching internet reference photo for "${allNormalized[i].name}" (${i + 1}/${Math.min(allNormalized.length, 6)})...`);
        const refData = await fetchInternetReferencesForItem(allNormalized[i]);
        if (refData.referenceImages.length > 0) {
          allNormalized[i].referenceCandidates = [
            ...new Set([...allNormalized[i].referenceCandidates, ...refData.referenceImages]),
          ];
          if (!allNormalized[i].internetImageUrl) {
            allNormalized[i].internetImageUrl = refData.primaryUrl;
          }
        }
      }

      setParserUsed(`Puter.js Multimodal AI (${files.length} file${files.length === 1 ? "" : "s"} processed)`);
      setItems(allNormalized);
      toast.success(`Extracted ${allNormalized.length} products with internet reference photos & benefit cards!`);
    } catch (err) {
      console.error("Puter AI extract error:", err);
      toast.error(err?.message || "Failed to analyze files with Puter AI");
    } finally {
      setParsing(false);
      setStatusText("");
    }
  };

  const updateItemField = (index, field, value) => {
    setItems((prev) => prev.map((row, i) => (i === index ? { ...row, [field]: value } : row)));
  };

  const toggleApprove = (index) => {
    setItems((prev) => prev.map((row, i) => (i === index ? { ...row, approved: !row.approved } : row)));
  };

  const removeRow = (index) => {
    setItems((prev) => prev.filter((_, i) => i !== index));
  };

  // Manual single-product image upload from local computer/phone
  const handleManualCardPhotoUpload = async (index, fileObj) => {
    if (!fileObj) return;
    const dataUrl = await fileToDataUrl(fileObj);
    setItems((prev) =>
      prev.map((row, i) =>
        i === index
          ? {
              ...row,
              internetImageUrl: dataUrl,
              generatedProductImage: dataUrl,
              referenceCandidates: [dataUrl, ...(row.referenceCandidates || [])],
            }
          : row
      )
    );
    toast.success("Attached manual product photo!");
  };

  // Fetch internet reference photo for this model & generate studio packshot guided by it
  const handleFetchRefAndGenerate = async (index) => {
    setBusyCardIdx(index);
    try {
      const target = items[index];
      const refData = await fetchInternetReferencesForItem(target);
      const refUrl = refData.primaryUrl || target.internetImageUrl || "";
      const aiStudioImg = await generateStudioImageFromReference(target, refUrl);
      const updatedBenefit = buildBenefitSvgDataUri(target);

      setItems((prev) =>
        prev.map((row, i) =>
          i === index
            ? {
                ...row,
                referenceCandidates: [
                  ...new Set([...(row.referenceCandidates || []), ...refData.referenceImages]),
                ],
                internetImageUrl: refUrl || row.internetImageUrl,
                generatedProductImage: aiStudioImg || refUrl || row.generatedProductImage,
                generatedBenefitImage: updatedBenefit,
              }
            : row
        )
      );
      toast.success(
        aiStudioImg
          ? "Generated studio product photo from internet model reference!"
          : "Fetched internet reference photo & updated benefit card!"
      );
    } catch {
      toast.error("Could not fetch reference or generate image");
    } finally {
      setBusyCardIdx(null);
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
      setFiles([]);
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
          <span>AI Multimodal Product &amp; Catalog Studio (Puter.js AI)</span>
        </h1>
        <p className="text-xs text-gray-500 mt-1">
          Upload individual files or an <strong>entire folder</strong> of <strong>Battery Photos</strong>, <strong>PDF Brochures</strong>, and <strong>Excel/CSV Sheets</strong>. AI defines every field, fetches internet reference photos of that exact model, generates studio packshots &amp; benefit cards, and supports manual photo overrides.
        </p>
      </div>

      <form
        onSubmit={handleUploadAndExtract}
        className="bg-white rounded-2xl p-6 border border-gray-200 shadow-2xs space-y-4"
      >
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
          <div className="p-3 rounded-xl bg-blue-50/70 border border-blue-100 flex items-center gap-2.5">
            <ImageIcon className="text-blue-600 shrink-0" size={18} />
            <div>
              <p className="font-extrabold text-gray-900">Product Photos</p>
              <p className="text-[11px] text-gray-500">Reads model, Ah &amp; warranty</p>
            </div>
          </div>
          <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-100 flex items-center gap-2.5">
            <FileText className="text-amber-600 shrink-0" size={18} />
            <div>
              <p className="font-extrabold text-gray-900">PDF Brochures</p>
              <p className="text-[11px] text-gray-500">Multi-page spec extraction</p>
            </div>
          </div>
          <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-100 flex items-center gap-2.5">
            <FileSpreadsheet className="text-emerald-600 shrink-0" size={18} />
            <div>
              <p className="font-extrabold text-gray-900">Excel / CSV Sheets</p>
              <p className="text-[11px] text-gray-500">Bulk parses &amp; enriches rows</p>
            </div>
          </div>
          <div className="p-3 rounded-xl bg-purple-50/70 border border-purple-100 flex items-center gap-2.5">
            <FolderOpen className="text-purple-600 shrink-0" size={18} />
            <div>
              <p className="font-extrabold text-gray-900">Manual Folder Upload</p>
              <p className="text-[11px] text-gray-500">Batch import an entire folder</p>
            </div>
          </div>
        </div>

        <div className="border-2 border-dashed border-gray-300 rounded-2xl p-6 text-center hover:border-blue-500 transition-colors">
          <UploadCloud size={32} className="mx-auto text-blue-600 mb-2" />
          <p className="text-sm font-extrabold text-gray-900">
            {files.length > 0
              ? `${files.length} file${files.length === 1 ? "" : "s"} ready (${files
                  .slice(0, 3)
                  .map((f) => f.name)
                  .join(", ")}${files.length > 3 ? "..." : ""})`
              : "Upload Files or Select an Entire Folder (PDF, Photos, Excel/CSV)"}
          </p>
          <p className="text-xs text-gray-400 mt-1 mb-4">
            Supports .pdf, .jpg, .jpeg, .png, .webp, .xlsx, .xls, .csv — Powered by Puter.js Free AI
          </p>

          <div className="flex flex-wrap items-center justify-center gap-3">
            {/* Standard Multi-File Input */}
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".pdf,.png,.jpg,.jpeg,.webp,.xlsx,.xls,.csv"
              onChange={(e) => handleFilesSelected(e.target.files)}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-extrabold inline-flex items-center gap-2 hover:opacity-90 cursor-pointer"
            >
              <Upload size={14} />
              <span>Choose Files (PDF / Photo / Excel)</span>
            </button>

            {/* Manual Folder Upload Input */}
            <input
              ref={folderInputRef}
              type="file"
              webkitdirectory=""
              directory=""
              multiple
              onChange={(e) => handleFilesSelected(e.target.files)}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => folderInputRef.current?.click()}
              className="px-4 py-2.5 rounded-xl bg-purple-700 text-white text-xs font-extrabold inline-flex items-center gap-2 hover:opacity-90 cursor-pointer"
            >
              <FolderOpen size={14} />
              <span>Select Entire Folder</span>
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between gap-3">
          <span className="text-xs font-bold text-blue-700">{statusText}</span>
          <button
            type="submit"
            disabled={parsing || files.length === 0}
            style={{ backgroundColor: "#0f172a", color: "#ffffff" }}
            className="px-6 py-3 rounded-xl text-xs font-extrabold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <Wand2 size={15} />
            <span>{parsing ? "Puter AI Processing..." : "Extract Fields & Fetch Reference Photos →"}</span>
          </button>
        </div>
      </form>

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

                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      disabled={busyCardIdx === idx}
                      onClick={() => handleFetchRefAndGenerate(idx)}
                      className="inline-flex items-center gap-1 text-xs font-bold text-blue-600 hover:underline cursor-pointer"
                    >
                      <Globe size={13} className={busyCardIdx === idx ? "animate-spin" : ""} />
                      <span>
                        {busyCardIdx === idx
                          ? "Fetching Ref & Generating..."
                          : "Fetch Internet Ref & Generate Studio Photo"}
                      </span>
                    </button>

                    <label className="inline-flex items-center gap-1 text-xs font-bold text-purple-700 hover:underline cursor-pointer">
                      <Upload size={13} />
                      <span>Manual Photo</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => handleManualCardPhotoUpload(idx, e.target.files?.[0])}
                      />
                    </label>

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
                  <div className="lg:col-span-5 grid grid-cols-2 gap-3">
                    {/* 1. Internet Reference / Studio Product Photo */}
                    <div className="border border-gray-200 rounded-xl p-2 bg-gray-50 flex flex-col">
                      <span className="text-[10px] font-extrabold text-gray-500 uppercase mb-1">
                        1. Product Photo (Ref / Studio)
                      </span>
                      {item.generatedProductImage || item.internetImageUrl ? (
                        <img
                          src={item.generatedProductImage || item.internetImageUrl}
                          alt={item.name}
                          className="w-full h-36 object-contain rounded-lg bg-white p-1"
                        />
                      ) : (
                        <div className="w-full h-36 rounded-lg bg-white border border-dashed border-gray-300 flex items-center justify-center text-[11px] text-gray-400 text-center p-2">
                          Click &quot;Fetch Internet Ref &amp; Generate&quot; or upload manually
                        </div>
                      )}

                      {/* Thumbnail picker if multiple internet reference photos were found */}
                      {Array.isArray(item.referenceCandidates) && item.referenceCandidates.length > 1 && (
                        <div className="flex items-center gap-1.5 mt-2 overflow-x-auto pb-1">
                          {item.referenceCandidates.map((refUrl, rIdx) => (
                            <button
                              key={rIdx}
                              type="button"
                              onClick={() => {
                                updateItemField(idx, "internetImageUrl", refUrl);
                                updateItemField(idx, "generatedProductImage", refUrl);
                              }}
                              className={`w-9 h-9 rounded border p-0.5 bg-white shrink-0 cursor-pointer ${
                                (item.generatedProductImage || item.internetImageUrl) === refUrl
                                  ? "border-blue-600 ring-1 ring-blue-600"
                                  : "border-gray-200"
                              }`}
                              title="Use this internet reference photo"
                            >
                              <img src={refUrl} alt="ref" className="w-full h-full object-contain" />
                            </button>
                          ))}
                        </div>
                      )}

                      <input
                        type="text"
                        value={item.internetImageUrl || ""}
                        onChange={(e) => {
                          updateItemField(idx, "internetImageUrl", e.target.value);
                          updateItemField(idx, "generatedProductImage", e.target.value);
                        }}
                        placeholder="Paste image URL or upload..."
                        className="mt-2 w-full px-2 py-1 text-[10px] border border-gray-300 rounded bg-white"
                      />
                    </div>

                    {/* 2. Key Benefits Infographic Card */}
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
                        Auto-attached to product gallery
                      </span>
                    </div>
                  </div>

                  <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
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