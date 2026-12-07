import { Router } from "express";
import Product from "../models/Product.js";
import protect from "../middleware/authMiddleware.js";

const router = Router();

const requireAdmin = (req, res, next) => {
  if (req.user?.role !== "admin") {
    return res.status(403).json({
      success: false,
      message: "Access denied. Admin privileges required.",
    });
  }
  next();
};

const toPsychologicalPrice = (price, mode = "99") => {
  const num = Math.round(Number(price) || 0);
  if (num <= 0) return 0;

  const baseHundred = Math.floor(num / 100) * 100;
  const remainder = num % 100;

  if (mode === "49_99") {
    if (remainder === 0) return Math.max(49, num - 1);
    if (remainder <= 49) return baseHundred + 49;
    return baseHundred + 99;
  }

  // Default "99" charm pricing (e.g., 1456 -> 1499, 1500 -> 1499, 1501 -> 1599)
  if (remainder === 0) return Math.max(99, num - 1);
  return baseHundred + 99;
};

const parseInstruction = (rawInstruction) => {
  const text = String(rawInstruction || "").trim();
  const lower = text.toLowerCase();

  // 1. Determine target filter
  const filter = {};
  const keywords = [];

  if (lower.includes("combo")) {
    filter.category = /combo/i;
  } else if (lower.includes("home inverter") || (lower.includes("inverter") && !lower.includes("batter"))) {
    filter.category = /inverter/i;
  } else if (lower.includes("batter")) {
    filter.category = /batter/i;
  }

  // Brand detection
  const brands = ["microtek", "luminous", "exide", "amaron", "livguard", "v-guard", "vguard", "sf sonic", "okaya", "sukam"];
  for (const b of brands) {
    if (lower.includes(b)) {
      filter.brand = new RegExp(b.replace("-", "[- ]?"), "i");
      break;
    }
  }

  // Voltage / Ah detection
  const voltMatch = lower.match(/\b(12|24|36|48)\s*v\b/);
  if (voltMatch) filter.voltage = Number(voltMatch[1]);

  const ahMatch = lower.match(/\b(\d{2,3})\s*ah\b/);
  if (ahMatch) filter.ahCapacity = Number(ahMatch[1]);

  // Quoted keyword filter
  const quoteMatch = text.match(/["']([^"']+)["']/);
  if (quoteMatch) {
    keywords.push(quoteMatch[1]);
  }

  // 2. Determine requested action
  let action = null;

  const pctMatch = lower.match(/(\d+(?:\.\d+)?)\s*%/);
  const flatAmtMatch = lower.match(/(?:by|to|rs\.?|₹)\s*(\d+(?:\.\d+)?)/);

  // Psychological / charm pricing (e.g., 1456 -> 1499)
  if (
    lower.includes("psychological") ||
    lower.includes("phycological") ||
    lower.includes("psychol") ||
    lower.includes("charm") ||
    lower.includes("end in 99") ||
    lower.includes("ending in 99") ||
    lower.includes("99 pricing") ||
    /like\s+\d+\s+will\s+be\s+(?:like\s+)?\d*99/.test(lower)
  ) {
    const mode = lower.includes("49") ? "49_99" : "99";
    action = {
      type: "psychological_price",
      mode,
      summary:
        mode === "49_99"
          ? "Apply psychological pricing (end in .49 or .99)"
          : "Apply psychological pricing (end in .99, e.g. 1456 → 1499)",
    };
  } else if (pctMatch && (lower.includes("increase") || lower.includes("raise") || lower.includes("hike") || lower.includes("add"))) {
    action = { type: "price_percent", value: Number(pctMatch[1]), summary: `Increase selling price by ${pctMatch[1]}%` };
  } else if (pctMatch && (lower.includes("decrease") || lower.includes("reduce") || lower.includes("discount") || lower.includes("lower") || lower.includes("off"))) {
    action = { type: "price_percent", value: -Number(pctMatch[1]), summary: `Reduce selling price by ${pctMatch[1]}%` };
  } else if (lower.includes("stock")) {
    const numMatch = lower.match(/\b(\d+)\b/);
    if (numMatch) {
      const val = Number(numMatch[1]);
      if (lower.includes("increase") || lower.includes("add")) {
        action = { type: "stock_delta", value: val, summary: `Increase stock by +${val}` };
      } else if (lower.includes("decrease") || lower.includes("reduce") || lower.includes("subtract")) {
        action = { type: "stock_delta", value: -val, summary: `Reduce stock by -${val}` };
      } else {
        action = { type: "stock_set", value: val, summary: `Set stock to ${val}` };
      }
    }
  } else if (lower.includes("price") && flatAmtMatch) {
    const val = Number(flatAmtMatch[1]);
    if (lower.includes("increase") || lower.includes("add")) {
      action = { type: "price_delta", value: val, summary: `Increase price by ₹${val}` };
    } else if (lower.includes("decrease") || lower.includes("reduce") || lower.includes("discount")) {
      action = { type: "price_delta", value: -val, summary: `Reduce price by ₹${val}` };
    } else if (lower.includes("set") || lower.includes("to")) {
      action = { type: "price_set", value: val, summary: `Set selling price to ₹${val}` };
    }
  } else if (lower.includes("deactivate") || lower.includes("hide") || lower.includes("disable")) {
    action = { type: "active_set", value: false, summary: "Hide / deactivate matched products" };
  } else if (lower.includes("activate") || lower.includes("show") || lower.includes("enable") || lower.includes("publish")) {
    action = { type: "active_set", value: true, summary: "Activate / show matched products" };
  } else if (lower.includes("warranty")) {
    const wMatch = text.match(/(\d+\s*(?:months?|years?))/i);
    if (wMatch) {
      action = { type: "warranty_set", value: wMatch[1], summary: `Set warranty to "${wMatch[1]}"` };
    }
  } else if (lower.includes("duplicate brand") || lower.includes("clean name")) {
    action = { type: "clean_duplicate_brand", summary: "Remove duplicate brand prefix from product titles" };
  }

  return { filter, keywords, action };
};

// POST /api/admin/products/ai-instruction/preview
router.post("/preview", protect, requireAdmin, async (req, res, next) => {
  try {
    const { instruction } = req.body;
    if (!instruction || !String(instruction).trim()) {
      return res.status(400).json({
        success: false,
        message: "Enter an instruction first (e.g., 'Set every product to psychological pricing')",
      });
    }

    const { filter, keywords, action } = parseInstruction(instruction);
    if (!action) {
      return res.status(400).json({
        success: false,
        message:
          "Could not understand the action. Try commands like 'set every product to psychological pricing', 'increase price by 5%', or 'set stock to 10'.",
      });
    }

    let matched = await Product.find(filter).lean();

    if (keywords.length > 0) {
      matched = matched.filter((p) =>
        keywords.every((kw) =>
          `${p.name} ${p.sku} ${p.subCategory}`.toLowerCase().includes(kw.toLowerCase())
        )
      );
    }

    const changes = matched
      .map((p) => {
        const before = {
          sellingPrice: p.sellingPrice,
          currentStock: p.currentStock,
          isActive: p.isActive !== false,
          warranty: p.warranty,
          name: p.name,
        };
        const after = { ...before };

        switch (action.type) {
          case "psychological_price":
            after.sellingPrice = toPsychologicalPrice(before.sellingPrice, action.mode);
            break;
          case "price_percent":
            after.sellingPrice = Math.max(
              0,
              Math.round(before.sellingPrice * (1 + action.value / 100))
            );
            break;
          case "price_delta":
            after.sellingPrice = Math.max(0, before.sellingPrice + action.value);
            break;
          case "price_set":
            after.sellingPrice = Math.max(0, action.value);
            break;
          case "stock_set":
            after.currentStock = Math.max(0, action.value);
            break;
          case "stock_delta":
            after.currentStock = Math.max(0, (before.currentStock || 0) + action.value);
            break;
          case "active_set":
            after.isActive = action.value;
            break;
          case "warranty_set":
            after.warranty = action.value;
            break;
          case "clean_duplicate_brand": {
            const brand = String(p.brand || "").trim();
            if (brand) {
              const dupRegex = new RegExp(`^(${brand})\\s+\\1\\b`, "i");
              after.name = String(p.name || "").replace(dupRegex, "$1");
            }
            break;
          }
          default:
            break;
        }

        const changed =
          before.sellingPrice !== after.sellingPrice ||
          before.currentStock !== after.currentStock ||
          before.isActive !== after.isActive ||
          before.warranty !== after.warranty ||
          before.name !== after.name;

        if (!changed) return null;

        return {
          _id: p._id,
          sku: p.sku,
          category: p.category,
          before,
          after,
        };
      })
      .filter(Boolean);

    res.status(200).json({
      success: true,
      actionSummary: action.summary,
      matchedCount: matched.length,
      changeCount: changes.length,
      changes,
    });
  } catch (error) {
    next(error);
  }
});

// POST /api/admin/products/ai-instruction/apply
router.post("/apply", protect, requireAdmin, async (req, res, next) => {
  try {
    const { changes } = req.body;
    if (!Array.isArray(changes) || changes.length === 0) {
      return res.status(400).json({
        success: false,
        message: "No product changes to apply",
      });
    }

    const operations = changes.map((item) => ({
      updateOne: {
        filter: { _id: item._id },
        update: {
          $set: {
            sellingPrice: Number(item.after.sellingPrice),
            currentStock: Number(item.after.currentStock),
            reservedStock: 0,
            isActive: Boolean(item.after.isActive),
            warranty: String(item.after.warranty || ""),
            name: String(item.after.name || "").slice(0, 500),
          },
        },
      },
    }));

    const result = await Product.bulkWrite(operations);

    res.status(200).json({
      success: true,
      message: `Updated ${result.modifiedCount || changes.length} products successfully!`,
    });
  } catch (error) {
    next(error);
  }
});

export default router;

