import { Router } from "express";
import multer from "multer";
import Product from "../models/Product.js";

const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 20 * 1024 * 1024 } });

export const isOfferActiveNow = (product) => {
  if (!product?.isExclusiveOffer || !product?.offerPrice) return false;
  const now = Date.now();
  const start = product.offerStartTime ? new Date(product.offerStartTime).getTime() : 0;
  const end = product.offerEndTime ? new Date(product.offerEndTime).getTime() : Infinity;
  return now >= start && now <= end;
};

// ============================================================================
// EXCLUSIVE OFFERS ENDPOINTS
// ============================================================================

router.get("/exclusive-offers", async (req, res) => {
  try {
    const now = new Date();
    const offers = await Product.find({
      isExclusiveOffer: true,
      offerPrice: { $gt: 0 },
      $and: [
        { $or: [{ offerStartTime: null }, { offerStartTime: { $exists: false } }, { offerStartTime: { $lte: now } }] },
        { $or: [{ offerEndTime: null }, { offerEndTime: { $exists: false } }, { offerEndTime: { $gte: now } }] },
      ],
    })
      .sort({ offerEndTime: 1, updatedAt: -1 })
      .lean();
    return res.status(200).json({ success: true, offers });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

router.get("/admin/all-products", async (req, res) => {
  try {
    const products = await Product.find({}).sort({ createdAt: -1 }).lean();
    return res.status(200).json({ success: true, total: products.length, products });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

router.get("/admin/offers", async (req, res) => {
  try {
    const offers = await Product.find({ isExclusiveOffer: true }).sort({ updatedAt: -1 }).lean();
    return res.status(200).json({ success: true, offers });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

router.post("/admin/bulk-offers", async (req, res) => {
  try {
    const { items = [], offerStartTime, offerEndTime, offerBadgeText = "Flash Deal" } = req.body;
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ success: false, message: "Select at least one product." });
    }
    let updatedCount = 0;
    for (const entry of items) {
      if (!entry.productId || Number(entry.offerPrice) <= 0) continue;
      const result = await Product.updateOne(
        { _id: entry.productId },
        {
          $set: {
            isExclusiveOffer: true,
            offerPrice: Number(entry.offerPrice),
            offerStartTime: offerStartTime ? new Date(offerStartTime) : null,
            offerEndTime: offerEndTime ? new Date(offerEndTime) : null,
            offerBadgeText: String(offerBadgeText || "Flash Deal").trim(),
          },
        },
        { strict: false }
      );
      if (result.matchedCount > 0) updatedCount += 1;
    }
    return res.status(200).json({ success: true, updatedCount, message: `Activated ${updatedCount} flash deals!` });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

router.post("/admin/offers/:productId", async (req, res) => {
  try {
    const { isExclusiveOffer = true, offerPrice, offerStartTime, offerEndTime, offerBadgeText } = req.body;
    const updateDoc = isExclusiveOffer
      ? {
          $set: {
            isExclusiveOffer: true,
            offerPrice: Number(offerPrice || 0),
            offerStartTime: offerStartTime ? new Date(offerStartTime) : null,
            offerEndTime: offerEndTime ? new Date(offerEndTime) : null,
            offerBadgeText: String(offerBadgeText || "Exclusive Deal").trim(),
          },
        }
      : {
          $set: { isExclusiveOffer: false, offerPrice: null, offerStartTime: null, offerEndTime: null },
        };
    const result = await Product.updateOne({ _id: req.params.productId }, updateDoc, { strict: false });
    if (result.matchedCount === 0) return res.status(404).json({ success: false, message: "Product not found" });
    return res.status(200).json({ success: true });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

// ============================================================================
// HELPERS: INTERNET PHOTO LOOKUP + AI PRODUCT & BENEFIT GRAPHIC GENERATOR
// ============================================================================

const escapeXml = (str = "") =>
  String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");

// Finds matching product image from existing catalog or Bing/DuckDuckGo image search
const fetchInternetProductPhoto = async (queryText, brand) => {
  try {
    // 1. Check if a sibling model in our own catalog already has a verified photo
    const tokens = String(queryText || "")
      .split(/\s+/)
      .filter((t) => t.length >= 3)
      .slice(0, 3);
    if (tokens.length > 0) {
      const sibling = await Product.findOne({
        brand: new RegExp(brand || tokens[0], "i"),
        "images.0": { $exists: true, $ne: "" },
      }).lean();
      if (sibling?.images?.[0]) {
        return sibling.images[0];
      }
    }

    // 2. Query DuckDuckGo image search token + JSON API for real product photo URL
    const searchQ = encodeURIComponent(`${brand || ""} ${queryText} battery product white background`.trim());
    const tokenPage = await fetch(`https://duckduckgo.com/?q=${searchQ}&iax=images&ia=images`, {
      headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" },
    });
    const html = await tokenPage.text();
    const vqdMatch = html.match(/vqd=['"]([^'"]+)['"]/);
    if (vqdMatch?.[1]) {
      const imgResp = await fetch(
        `https://duckduckgo.com/i.js?l=us-en&o=json&q=${searchQ}&vqd=${encodeURIComponent(vqdMatch[1])}&f=,,,&p=1`,
        { headers: { "User-Agent": "Mozilla/5.0", Referer: "https://duckduckgo.com/" } }
      );
      if (imgResp.ok) {
        const imgData = await imgResp.json();
        const validImg = (imgData?.results || []).find(
          (r) => r.image && /^https:\/\//i.test(r.image) && !/shutterstock|alamy|getty/i.test(r.image)
        );
        if (validImg?.image) return validImg.image;
      }
    }
  } catch {
    // Ignore lookup failures and fall back to AI generated packshot
  }
  return "";
};

// Calls Gemini Image Generation API (Nano Banana / Gemini Flash Image) to generate a studio image
const generateGeminiImageBase64 = async (geminiKey, promptText, referenceImageBase64 = null, referenceMime = "image/jpeg") => {
  if (!geminiKey) return null;
  const modelsToTry = ["gemini-3.1-flash-lite-image", "gemini-2.5-flash-image"];

  for (const modelName of modelsToTry) {
    try {
      const parts = [];
      if (referenceImageBase64) {
        parts.push({ inlineData: { mimeType: referenceMime, data: referenceImageBase64 } });
      }
      parts.push({ text: promptText });

      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${geminiKey}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts }],
            generationConfig: { responseModalities: ["IMAGE"] },
          }),
        }
      );

      if (!resp.ok) continue;
      const json = await resp.json();
      const candidateParts = json?.candidates?.[0]?.content?.parts || [];
      const imgPart = candidateParts.find((p) => p.inlineData?.data);
      if (imgPart?.inlineData?.data) {
        const mime = imgPart.inlineData.mimeType || "image/png";
        return `data:${mime};base64,${imgPart.inlineData.data}`;
      }
    } catch {
      // Try next image model
    }
  }
  return null;
};

// Guaranteed crisp studio SVG data-URI fallback for Product Packshot & Benefits Infographic Card
const buildFallbackProductSvgDataUri = (item) => {
  const brand = escapeXml(item.brand || "AUTOHOME");
  const name = escapeXml((item.name || "Power Battery").slice(0, 38));
  const cap = escapeXml(item.capacity || `${item.ahCapacity || 150}Ah`);
  const war = escapeXml(item.warranty || "60 Months Warranty");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800" viewBox="0 0 800 800">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#f8fafc"/>
        <stop offset="100%" stop-color="#e2e8f0"/>
      </linearGradient>
      <linearGradient id="body" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#1e293b"/>
        <stop offset="100%" stop-color="#0f172a"/>
      </linearGradient>
    </defs>
    <rect width="800" height="800" fill="url(#bg)"/>
    <ellipse cx="400" cy="675" rx="230" ry="28" fill="#cbd5e1"/>
    <rect x="235" y="165" width="44" height="32" rx="6" fill="#dc2626"/>
    <rect x="521" y="165" width="44" height="32" rx="6" fill="#0f172a"/>
    <rect x="190" y="195" width="420" height="465" rx="28" fill="url(#body)" stroke="#334155" stroke-width="4"/>
    <rect x="190" y="195" width="420" height="64" rx="24" fill="#2563eb"/>
    <text x="400" y="236" text-anchor="middle" fill="#ffffff" font-family="Arial,sans-serif" font-size="26" font-weight="bold">${brand}</text>
    <rect x="230" y="295" width="340" height="220" rx="18" fill="#ffffff"/>
    <text x="400" y="348" text-anchor="middle" fill="#0f172a" font-family="Arial,sans-serif" font-size="22" font-weight="bold">${name}</text>
    <text x="400" y="415" text-anchor="middle" fill="#2563eb" font-family="Arial,sans-serif" font-size="54" font-weight="900">${cap}</text>
    <rect x="275" y="445" width="250" height="42" rx="21" fill="#fef3c7"/>
    <text x="400" y="472" text-anchor="middle" fill="#b45309" font-family="Arial,sans-serif" font-size="18" font-weight="bold">${war}</text>
    <text x="400" y="595" text-anchor="middle" fill="#94a3b8" font-family="Arial,sans-serif" font-size="18" font-weight="bold">100% GENUINE • HEAVY DUTY TUBULAR</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
};

const buildFallbackBenefitSvgDataUri = (item) => {
  const brand = escapeXml(item.brand || "AUTOHOME");
  const name = escapeXml((item.name || "Battery").slice(0, 42));
  const benefits = (Array.isArray(item.benefits) && item.benefits.length > 0
    ? item.benefits
    : [
        `${item.warranty || "60 Months"} Official Manufacturer Warranty`,
        `High-Backup ${item.capacity || "150Ah"} Deep-Cycle Performance`,
        `Ideal For: ${(item.suitableFor || ["Home, Office & Shops"]).join(", ")}`,
        "Free Doorstep Delivery & Professional Installation",
      ]
  ).slice(0, 4);

  const cardsSvg = benefits
    .map((b, idx) => {
      const y = 250 + idx * 115;
      return `<rect x="70" y="${y}" width="660" height="92" rx="18" fill="#1e293b" stroke="#334155" stroke-width="2"/>
        <circle cx="122" cy="${y + 46}" r="22" fill="#10b981"/>
        <text x="122" y="${y + 53}" text-anchor="middle" fill="#ffffff" font-family="Arial,sans-serif" font-size="22" font-weight="bold">✓</text>
        <text x="165" y="${y + 53}" fill="#f8fafc" font-family="Arial,sans-serif" font-size="21" font-weight="bold">${escapeXml(String(b).slice(0, 48))}</text>`;
    })
    .join("");

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800" viewBox="0 0 800 800">
    <rect width="800" height="800" fill="#0f172a"/>
    <rect x="70" y="55" width="230" height="38" rx="19" fill="#f59e0b"/>
    <text x="185" y="80" text-anchor="middle" fill="#0f172a" font-family="Arial,sans-serif" font-size="16" font-weight="900">WHY CHOOSE ${brand}</text>
    <text x="70" y="142" fill="#ffffff" font-family="Arial,sans-serif" font-size="32" font-weight="900">Key Features &amp; Benefits</text>
    <text x="70" y="182" fill="#94a3b8" font-family="Arial,sans-serif" font-size="20">${name}</text>
    ${cardsSvg}
    <text x="400" y="748" text-anchor="middle" fill="#64748b" font-family="Arial,sans-serif" font-size="17" font-weight="bold">AUTOHOME BATTERIES • VERIFIED PRODUCT SPECS</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
};

const parseNumber = (val) => {
  if (val === undefined || val === null || val === "") return 0;
  const cleaned = String(val).replace(/[^0-9.]/g, "");
  return cleaned ? Number(cleaned) : 0;
};

const normalizeExtractedItem = (raw, uploadedPhotoDataUri = "") => {
  const name = String(raw.name || "").trim();
  const brand = String(raw.brand || "Exide").trim();
  const ahNum = parseNumber(raw.ahCapacity || raw.capacity);
  const capacity = raw.capacity ? String(raw.capacity).trim() : ahNum > 0 ? `${ahNum}Ah` : "";
  const voltage = String(raw.voltage || "12V").trim();
  const warranty = String(raw.warranty || "60 Months").trim();
  const mrp = Number(raw.mrp || 0);
  const dealerPrice = Number(raw.dealerPrice || 0);
  const sellingPrice = Number(raw.sellingPrice || mrp || 0);
  const sku = String(raw.sku || `${brand.slice(0, 3).toUpperCase()}-${ahNum || 150}-${Date.now().toString().slice(-4)}`).trim();

  const suitableFor = Array.isArray(raw.suitableFor) && raw.suitableFor.length > 0
    ? raw.suitableFor.map(String)
    : ahNum >= 150
    ? ["2 BHK Home", "3 BHK Home", "Shops & Office"]
    : ["1 BHK Home", "Essential Backup"];

  const benefits = Array.isArray(raw.benefits) && raw.benefits.length > 0
    ? raw.benefits.map(String)
    : [
        `${warranty} Official Warranty`,
        `${capacity || "High Capacity"} Long Power Backup`,
        "Fast Recharge & Low Maintenance",
        "Free Doorstep Installation Included",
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
        `${brand} ${name} (${capacity}, ${voltage}) with ${warranty} official manufacturer warranty. Ideal for ${suitableFor.join(", ")}.`
    ).trim(),
    internetImageUrl: raw.internetImageUrl || uploadedPhotoDataUri || "",
    generatedProductImage: raw.generatedProductImage || "",
    generatedBenefitImage: raw.generatedBenefitImage || "",
    approved: true,
  };

  if (!base.generatedProductImage) {
    base.generatedProductImage = uploadedPhotoDataUri || buildFallbackProductSvgDataUri(base);
  }
  if (!base.generatedBenefitImage) {
    base.generatedBenefitImage = buildFallbackBenefitSvgDataUri(base);
  }
  return base;
};

// ============================================================================
// POST /api/features/admin/ai-smart-extract (Supports Excel/CSV, PDF & Photos!)
// ============================================================================
router.post("/admin/ai-smart-extract", upload.single("file"), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: "Please upload a PDF, Photo (JPG/PNG/WEBP), or Excel/CSV file." });
    }

    const mime = req.file.mimetype || "";
    const fileName = (req.file.originalname || "").toLowerCase();
    const isPdf = mime === "application/pdf" || fileName.endsWith(".pdf");
    const isImage = mime.startsWith("image/") || /\.(png|jpe?g|webp|heic)$/i.test(fileName);
    const geminiKey = process.env.GEMINI_API_KEY;

    let rawItems = [];
    let parserUsed = "Gemini Multimodal AI Vision & Document Analyzer";
    let uploadedPhotoDataUri = "";

    if (isImage) {
      uploadedPhotoDataUri = `data:${mime || "image/jpeg"};base64,${req.file.buffer.toString("base64")}`;
    }

    if (isPdf || isImage) {
      if (!geminiKey) {
        return res.status(400).json({
          success: false,
          message: "GEMINI_API_KEY is missing in Render environment variables. Add GEMINI_API_KEY to parse PDFs and Photos.",
        });
      }

      const base64Data = req.file.buffer.toString("base64");
      const prompt = `Analyze this ${isPdf ? "PDF brochure/price list" : "product photo/label"} for automotive or inverter batteries/inverters.
Extract EVERY product visible and define ALL catalog fields accurately.
Return ONLY a valid JSON array (no markdown fences). Each object MUST have:
- "name" (full readable product title)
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

      const aiResp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${geminiKey}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  { inlineData: { mimeType: isPdf ? "application/pdf" : mime || "image/jpeg", data: base64Data } },
                  { text: prompt },
                ],
              },
            ],
            generationConfig: { temperature: 0.1 },
          }),
        }
      );

      if (!aiResp.ok) {
        const errTxt = await aiResp.text();
        return res.status(502).json({ success: false, message: `Gemini Vision API error: ${errTxt}` });
      }

      const aiJson = await aiResp.json();
      const textOut = aiJson?.candidates?.[0]?.content?.parts?.[0]?.text || "[]";
      const parsed = JSON.parse(textOut.replace(/```json|```/g, "").trim());
      rawItems = Array.isArray(parsed) ? parsed : [parsed];
    } else {
      // Excel / CSV parsing
      const xlsxMod = await import("xlsx");
      const XLSX = xlsxMod.default || xlsxMod;
      const workbook = XLSX.read(req.file.buffer, { type: "buffer" });
      const worksheet = workbook.Sheets[workbook.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json(worksheet, { defval: "" }).slice(0, 60);

      if (geminiKey) {
        try {
          const prompt = `Extract a JSON array of battery/inverter products from these rows with exact keys: name, brand, sku, category, batteryType, ahCapacity, capacity, voltage, warranty, mrp, dealerPrice, sellingPrice, currentStock, suitableFor (array), benefits (array of 4 strings), description. Return ONLY JSON array.\nRows:\n${JSON.stringify(rows)}`;
          const aiResp = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${geminiKey}`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { temperature: 0.1 } }),
            }
          );
          if (aiResp.ok) {
            const aiJson = await aiResp.json();
            const textOut = aiJson?.candidates?.[0]?.content?.parts?.[0]?.text || "[]";
            rawItems = JSON.parse(textOut.replace(/```json|```/g, "").trim());
            parserUsed = "Gemini AI Excel & Spec Enricher";
          }
        } catch {
          // Fallback below
        }
      }

      if (!Array.isArray(rawItems) || rawItems.length === 0) {
        parserUsed = "Smart Spreadsheet Extractor";
        rawItems = rows.map((r) => {
          const vals = Object.values(r).filter((v) => v !== "");
          return { name: String(vals[0] || "Battery Model"), mrp: parseNumber(vals[1]), sellingPrice: parseNumber(vals[2] || vals[1]) };
        });
      }
    }

    // Enrich first 8 items with Internet Product Photo lookup + AI Studio Product & Benefit Graphics
    const enrichedItems = [];
    for (let i = 0; i < rawItems.length; i++) {
      const base = normalizeExtractedItem(rawItems[i], uploadedPhotoDataUri);
      if (i < 8) {
        if (!base.internetImageUrl) {
          base.internetImageUrl = await fetchInternetProductPhoto(base.name, base.brand);
        }
        // Instant packshot & benefit infographic already attached; user can click Regenerate Photos per item for Gemini Image AI
      }
      enrichedItems.push(base);
    }

    return res.status(200).json({
      success: true,
      parserUsed,
      items: enrichedItems,
    });
  } catch (error) {
    console.error("ai-smart-extract error:", error);
    return res.status(500).json({ success: false, message: error.message || "AI extraction failed" });
  }
});

// Regenerate Studio Product Photo + Benefit Graphic on-demand for a single row
router.post("/admin/ai-generate-media", async (req, res) => {
  try {
    const { item } = req.body;
    if (!item?.name) return res.status(400).json({ success: false, message: "Product details required" });
    const geminiKey = process.env.GEMINI_API_KEY;

    const internetImageUrl = await fetchInternetProductPhoto(item.name, item.brand);
    const studioImg =
      (await generateGeminiImageBase64(
        geminiKey,
        `Create a clean e-commerce studio product photograph on a pure white background for ${item.brand} ${item.name} (${item.capacity || ""} ${item.voltage || "12V"}), sharp commercial lighting.`
      )) || buildFallbackProductSvgDataUri(item);

    const benefitImg =
      (await generateGeminiImageBase64(
        geminiKey,
        `Create a clean e-commerce benefit infographic card for ${item.brand} ${item.name} highlighting: ${(item.benefits || []).join("; ")}. Modern navy & gold design.`
      )) || buildFallbackBenefitSvgDataUri(item);

    return res.status(200).json({
      success: true,
      internetImageUrl,
      generatedProductImage: studioImg,
      generatedBenefitImage: benefitImg,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

// Publish approved items WITH their retrieved/generated Product Photo + Benefit Photo into Product.images[]
router.post("/admin/ai-approve-publish", async (req, res) => {
  try {
    const { items } = req.body;
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ success: false, message: "No approved items provided." });
    }

    let createdCount = 0;
    let updatedCount = 0;

    for (const item of items) {
      if (!item?.name) continue;
      const cleanName = String(item.name).trim();

      // Build ordered gallery: 1) Internet/Uploaded Product Photo, 2) AI Studio Product Photo, 3) AI Benefit Infographic
      const gallery = [item.internetImageUrl, item.generatedProductImage, item.generatedBenefitImage]
        .filter((u) => typeof u === "string" && u.trim().length > 0)
        .filter((u, idx, arr) => arr.indexOf(u) === idx);

      const docFields = {
        name: cleanName,
        brand: String(item.brand || "Exide").trim(),
        sku: String(item.sku || `SKU-${Date.now().toString().slice(-5)}`).trim(),
        category: String(item.category || "Inverter Batteries").trim(),
        batteryType: String(item.batteryType || "Tall Tubular").trim(),
        ahCapacity: Number(item.ahCapacity || parseNumber(item.capacity) || 0),
        capacity: String(item.capacity || "").trim(),
        voltage: String(item.voltage || "12V").trim(),
        warranty: String(item.warranty || "60 Months").trim(),
        mrp: Number(item.mrp || 0),
        dealerPrice: Number(item.dealerPrice || 0),
        purchasePrice: Number(item.dealerPrice || 0),
        sellingPrice: Number(item.sellingPrice || item.mrp || 0),
        price: Number(item.sellingPrice || item.mrp || 0),
        currentStock: Number(item.currentStock || 10),
        stock: Number(item.currentStock || 10),
        trayStock: Number(item.currentStock || 10),
        reservedStock: 0,
        suitableFor: Array.isArray(item.suitableFor) ? item.suitableFor : [],
        description: String(item.description || "").trim(),
        images: gallery,
        isActive: true,
      };

      const existing = await Product.findOne({
        name: { $regex: new RegExp(`^${cleanName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i") },
      });

      if (existing) {
        await Product.updateOne({ _id: existing._id }, { $set: docFields }, { strict: false });
        updatedCount += 1;
      } else {
        await Product.collection.insertOne({
          ...docFields,
          createdAt: new Date(),
          updatedAt: new Date(),
        });
        createdCount += 1;
      }
    }

    return res.status(200).json({
      success: true,
      createdCount,
      updatedCount,
      message: `Published ${createdCount} new & updated ${updatedCount} products with photos & benefit cards!`,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message || "Failed to publish products" });
  }
});

// Fetch up to 4 real internet product reference photos for a given brand + model/SKU
router.post("/admin/ai-fetch-reference", async (req, res) => {
  try {
    const { name = "", brand = "", sku = "" } = req.body || {};
    const query = `${brand} ${name} ${sku} battery product`.trim();
    const candidates = [];

    // 1. Check sibling products in our own database first
    if (brand) {
      const siblings = await Product.find({
        brand: new RegExp(String(brand).replace(/[.*+?^${}()|[\]\\]/g, "\\export default router;"), "i"),
        "images.0": { $exists: true, $ne: "" },
      })
        .limit(2)
        .lean();
      for (const s of siblings) {
        if (s.images?.[0] && /^https?:\/\//i.test(s.images[0])) {
          candidates.push(s.images[0]);
        }
      }
    }

    // 2. Query DuckDuckGo Image Search for matching battery model reference photos
    const searchQ = encodeURIComponent(query);
    const tokenPage = await fetch(`https://duckduckgo.com/?q=${searchQ}&iax=images&ia=images`, {
      headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" },
    });
    const html = await tokenPage.text();
    const vqdMatch = html.match(/vqd=['"]([^'"]+)['"]/);
    if (vqdMatch?.[1]) {
      const imgResp = await fetch(
        `https://duckduckgo.com/i.js?l=us-en&o=json&q=${searchQ}&vqd=${encodeURIComponent(vqdMatch[1])}&f=,,,&p=1`,
        { headers: { "User-Agent": "Mozilla/5.0", Referer: "https://duckduckgo.com/" } }
      );
      if (imgResp.ok) {
        const imgData = await imgResp.json();
        for (const r of imgData?.results || []) {
          if (
            r.image &&
            /^https:\/\//i.test(r.image) &&
            !/shutterstock|alamy|getty|istockphoto/i.test(r.image) &&
            !candidates.includes(r.image)
          ) {
            candidates.push(r.image);
          }
          if (candidates.length >= 4) break;
        }
      }
    }

    return res.status(200).json({
      success: true,
      referenceImages: candidates.slice(0, 4),
      primaryUrl: candidates[0] || "",
    });
  } catch (error) {
    return res.status(200).json({ success: true, referenceImages: [], primaryUrl: "" });
  }
});

export default router;
