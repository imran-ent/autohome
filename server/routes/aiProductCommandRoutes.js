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

  // Quoted keyword filter e.g. 'products containing "jumbo"'
  const quoteMatch = text.match(/["']([^"']+)["']/);
  if (quoteMatch) {
    keywords.push(quoteMatch[1]);
  }

  // 2. Determine requested action
  let action = null;

  // Percentage price increase/decrease/discount
  const pctMatch = lower.match(/(\d+(?:\.\d+)?)\s*%/);
  const flatAmtMatch = lower.match(/(?:by|to|rs\.?|₹)\s*(\d+(?:\.\d+)?)/);

  if (pctMatch && (lower.includes("increase") || lower.includes("raise") || lower.includes("hike") || lower.includes("add"))) {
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
        message: "Enter an instruction first (e.g., 'Increase stock of all 150Ah batteries to 10')",
      });
    }

    const { filter, keywords, action } = parseInstruction(instruction);
    if (!action) {
      return res.status(400).json({
        success: false,
        message:
          "Could not understand the action. Try specifying an action like 'increase price by 5%', 'set stock to 12', 'reduce combo price by 500', or 'clean duplicate brand names'.",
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
