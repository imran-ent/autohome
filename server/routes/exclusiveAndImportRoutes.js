import { Router } from "express";
import multer from "multer";
import Product from "../models/Product.js";

const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

export const isOfferActiveNow = (product) => {
  if (!product?.isExclusiveOffer || !product?.offerPrice) return false;
  const now = Date.now();
  const start = product.offerStartTime ? new Date(product.offerStartTime).getTime() : 0;
  const end = product.offerEndTime ? new Date(product.offerEndTime).getTime() : Infinity;
  return now >= start && now <= end;
};

// GET /api/features/exclusive-offers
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
    console.error("exclusive-offers error:", error);
    return res.status(500).json({ success: false, message: error.message, stack: error.stack });
  }
});

// GET /api/features/admin/all-products
router.get("/admin/all-products", async (req, res) => {
  try {
    const products = await Product.find({}).sort({ createdAt: -1 }).lean();
    return res.status(200).json({ success: true, total: products.length, products });
  } catch (error) {
    console.error("admin/all-products error:", error);
    return res.status(500).json({ success: false, message: error.message, stack: error.stack });
  }
});

// GET /api/features/admin/offers
router.get("/admin/offers", async (req, res) => {
  try {
    const offers = await Product.find({ isExclusiveOffer: true }).sort({ updatedAt: -1 }).lean();
    return res.status(200).json({ success: true, offers });
  } catch (error) {
    console.error("admin/offers error:", error);
    return res.status(500).json({ success: false, message: error.message, stack: error.stack });
  }
});

// POST /api/features/admin/bulk-offers
router.post("/admin/bulk-offers", async (req, res) => {
  try {
    const { items = [], offerStartTime, offerEndTime, offerBadgeText = "Flash Deal" } = req.body;
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ success: false, message: "Select at least one product." });
    }

    let updatedCount = 0;
    for (const entry of items) {
      const productId = entry.productId;
      const price = Number(entry.offerPrice || 0);
      if (!productId || price <= 0) continue;

      const result = await Product.updateOne(
        { _id: productId },
        {
          $set: {
            isExclusiveOffer: true,
            offerPrice: price,
            offerStartTime: offerStartTime ? new Date(offerStartTime) : null,
            offerEndTime: offerEndTime ? new Date(offerEndTime) : null,
            offerBadgeText: String(offerBadgeText || "Flash Deal").trim(),
          },
        },
        { strict: false }
      );
      if (result.matchedCount > 0) updatedCount += 1;
    }

    return res.status(200).json({
      success: true,
      updatedCount,
      message: `Activated ${updatedCount} flash deals!`,
    });
  } catch (error) {
    console.error("admin/bulk-offers error:", error);
    return res.status(500).json({ success: false, message: error.message, stack: error.stack });
  }
});

// POST /api/features/admin/offers/:productId
router.post("/admin/offers/:productId", async (req, res) => {
  try {
    const { isExclusiveOffer = true, offerPrice, offerStartTime, offerEndTime, offerBadgeText } = req.body;
    const productId = req.params.productId;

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
          $set: {
            isExclusiveOffer: false,
            offerPrice: null,
            offerStartTime: null,
            offerEndTime: null,
          },
        };

    const result = await Product.updateOne({ _id: productId }, updateDoc, { strict: false });
    if (result.matchedCount === 0) {
      return res.status(404).json({ success: false, message: "Product not found" });
    }

    const updated = await Product.findById(productId).lean();
    return res.status(200).json({ success: true, product: updated });
  } catch (error) {
    console.error("admin/offers/:productId error:", error);
    return res.status(500).json({ success: false, message: error.message, stack: error.stack });
  }
});

// ============================================================================
// AI EXCEL PRICE-LIST PARSER + ADMIN APPROVAL BULK PUBLISHER
// ============================================================================

const parseNumber = (val) => {
  if (val === undefined || val === null || val === "") return 0;
  const cleaned = String(val).replace(/[^0-9.]/g, "");
  return cleaned ? Number(cleaned) : 0;
};

const smartFallbackExtract = (rows) => {
  return rows
    .map((row) => {
      const entries = Object.entries(row || {});
      if (entries.length === 0) return null;

      const findCol = (patterns) => {
        for (const [k, v] of entries) {
          const lk = k.toLowerCase().trim();
          if (patterns.some((p) => lk.includes(p)) && v !== "" && v !== null && v !== undefined) {
            return v;
          }
        }
        return "";
      };

      const rawText = entries.map(([, v]) => String(v)).join(" ");

      const name = String(
        findCol(["product", "model", "item", "name", "description", "particular"]) || entries[0]?.[1] || ""
      ).trim();
      if (!name || name.length < 2) return null;

      const brand =
        String(findCol(["brand", "make", "company"]) || "").trim() ||
        rawText.match(/\b(Exide|Amaron|Luminous|Livguard|Microtek|SF Sonic|Okaya|Tata Green)\b/i)?.[1] ||
        "AutoHome";

      const category =
        String(findCol(["category", "type", "segment"]) || "").trim() ||
        (/inverter|ups|sine/i.test(rawText)
          ? "Inverter"
          : /car|four|4w|suv/i.test(rawText)
          ? "Car Battery"
          : /bike|two|2w|scooter/i.test(rawText)
          ? "Bike Battery"
          : "Inverter Battery");

      const mrp = parseNumber(findCol(["mrp", "list price", "retail", "max"]));
      const dealerPrice = parseNumber(findCol(["dealer", "dp", "purchase", "cost", "nlc", "landing"]));
      let sellingPrice = parseNumber(findCol(["selling", "offer", "sp", "customer", "sale", "rate", "price"]));
      if (!sellingPrice && mrp > 0) {
        sellingPrice = dealerPrice > 0 ? Math.round((mrp + dealerPrice) / 2) : Math.round(mrp * 0.88);
      }

      const ahCol = String(findCol(["ah", "capacity", "amp"]) || "");
      const ahMatch = (ahCol || rawText).match(/(\d+(?:\.\d+)?)\s*ah\b/i) || ahCol.match(/(\d+(?:\.\d+)?)/);
      const capacity = ahMatch ? `${ahMatch[1]}Ah` : "";

      const voltCol = String(findCol(["volt", "voltage"]) || "");
      const voltMatch = (voltCol || rawText).match(/(\d+)\s*v\b/i) || voltCol.match(/(\d+)/);
      const voltage = voltMatch ? `${voltMatch[1]}V` : "12V";

      const warCol = String(findCol(["warrant", "guarant"]) || "");
      const warMatch = (warCol || rawText).match(/(\d+\s*(?:\+\s*\d+)?\s*(?:months?|mos?|yrs?|years?))/i);
      const warranty = warCol ? String(warCol).trim() : warMatch ? warMatch[1] : "36 Months";

      const stock = parseNumber(findCol(["stock", "qty", "quantity", "available"])) || 10;

      return {
        name,
        brand,
        category,
        capacity,
        voltage,
        warranty,
        mrp: mrp || sellingPrice,
        dealerPrice: dealerPrice || Math.round((sellingPrice || mrp) * 0.78),
        sellingPrice: sellingPrice || mrp,
        currentStock: stock,
        approved: true,
      };
    })
    .filter(Boolean);
};

router.post("/admin/ai-parse-excel", upload.single("file"), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: "Please upload an Excel (.xlsx/.xls) or CSV file." });
    }

    const xlsxMod = await import("xlsx");
    const XLSX = xlsxMod.default || xlsxMod;
    const workbook = XLSX.read(req.file.buffer, { type: "buffer" });
    const firstSheetName = workbook.SheetNames[0];
    const worksheet = workbook.Sheets[firstSheetName];
    const rawRows = XLSX.utils.sheet_to_json(worksheet, { defval: "" });

    if (!rawRows || rawRows.length === 0) {
      return res.status(400).json({ success: false, message: "The uploaded spreadsheet has no data rows." });
    }

    const limitedRows = rawRows.slice(0, 100);
    let extractedItems = null;
    let parserUsed = "Smart Spec & Price Extractor";

    const geminiKey = process.env.GEMINI_API_KEY;
    if (geminiKey) {
      try {
        const prompt = `Extract a JSON array of battery/inverter products from these rows with keys: name, brand, category, capacity, voltage, warranty, mrp, dealerPrice, sellingPrice, currentStock. Return ONLY JSON array.\nRows:\n${JSON.stringify(limitedRows)}`;
        const aiResp = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${geminiKey}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              contents: [{ parts: [{ text: prompt }] }],
              generationConfig: { temperature: 0.1 },
            }),
          }
        );

        if (aiResp.ok) {
          const aiJson = await aiResp.json();
          const textOut = aiJson?.candidates?.[0]?.content?.parts?.[0]?.text || "";
          const parsed = JSON.parse(textOut.replace(/```json|```/g, "").trim());
          if (Array.isArray(parsed) && parsed.length > 0) {
            extractedItems = parsed.map((item) => ({
              name: String(item.name || "").trim(),
              brand: String(item.brand || "AutoHome").trim(),
              category: String(item.category || "Inverter Battery").trim(),
              capacity: String(item.capacity || "").trim(),
              voltage: String(item.voltage || "12V").trim(),
              warranty: String(item.warranty || "36 Months").trim(),
              mrp: Number(item.mrp || 0),
              dealerPrice: Number(item.dealerPrice || 0),
              sellingPrice: Number(item.sellingPrice || item.mrp || 0),
              currentStock: Number(item.currentStock || 10),
              approved: true,
            }));
            parserUsed = "Gemini AI Sheet Analyzer";
          }
        }
      } catch {
        // Fallback below
      }
    }

    if (!extractedItems) {
      extractedItems = smartFallbackExtract(limitedRows);
    }

    return res.status(200).json({
      success: true,
      parserUsed,
      totalRows: rawRows.length,
      items: extractedItems,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message || "Failed to parse Excel sheet" });
  }
});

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
      const docFields = {
        name: cleanName,
        brand: String(item.brand || "AutoHome").trim(),
        category: String(item.category || "Inverter Battery").trim(),
        capacity: String(item.capacity || "").trim(),
        voltage: String(item.voltage || "12V").trim(),
        warranty: String(item.warranty || "36 Months").trim(),
        mrp: Number(item.mrp || 0),
        dealerPrice: Number(item.dealerPrice || 0),
        purchasePrice: Number(item.dealerPrice || 0),
        sellingPrice: Number(item.sellingPrice || item.mrp || 0),
        price: Number(item.sellingPrice || item.mrp || 0),
        currentStock: Number(item.currentStock || 10),
        stock: Number(item.currentStock || 10),
        trayStock: Number(item.currentStock || 10),
        reservedStock: 0,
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
      message: `Approved & published ${createdCount} new products and updated ${updatedCount} existing products.`,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message || "Failed to publish approved products" });
  }
});

export default router;
