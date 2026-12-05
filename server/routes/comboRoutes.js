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

const inferVoltage = (product, isInverter = false) => {
  const stored = Number(product.voltage);
  if ([12, 24, 36, 48, 72, 96].includes(stored)) return stored;

  const text = `${product.name || ""} ${product.subCategory || ""} ${product.description || ""}`;
  const match = text.match(/\b(12|24|36|48|72|96)\s*v(?:olt)?\b/i);
  if (match) return Number(match[1]);

  if (isInverter) {
    const vaMatch = text.match(/\b(\d{3,4})\s*(?:va|kva)\b/i);
    if (vaMatch) {
      const val = Number(vaMatch[1]);
      if (val >= 3000) return 48;
      if (val >= 1300) return 24;
    }
  }

  return 12;
};

const inferVa = (product, voltage = 12) => {
  const text = `${product.name || ""} ${product.subCategory || ""} ${product.description || ""}`;
  const kvaMatch = text.match(/\b(\d+(?:\.\d+)?)\s*kva\b/i);
  if (kvaMatch) return Math.round(Number(kvaMatch[1]) * 1000);

  const vaMatch = text.match(/\b(\d{3,4})\s*va\b/i);
  if (vaMatch) return Number(vaMatch[1]);

  // Fallback estimate from model number (e.g. "SUPER POWER 700" -> 700VA, "1100" -> 1100VA)
  const numMatch = String(product.name || "").match(/\b(600|650|700|750|800|850|900|950|1000|1050|1100|1200|1400|1450|1500|1600|1700|1800|2000|2200|2500|3000|3500|5000)\b/);
  if (numMatch) return Number(numMatch[1]);

  if (voltage >= 48) return 3500;
  if (voltage >= 24) return 1600;
  return 900;
};

const inferAh = (product) => {
  const stored = Number(product.ahCapacity);
  if (stored > 0) return stored;

  const text = `${product.name || ""} ${product.sku || ""} ${product.description || ""}`;
  const match = text.match(/\b(\d{2,3})\s*ah\b/i);
  return match ? Number(match[1]) : 150;
};

const inferApplication = (voltage, ahCapacity) => {
  const totalEnergy = (voltage || 12) * (ahCapacity || 150);
  if (totalEnergy <= 1500) {
    return {
      label: "1 BHK Home / Small Shop",
      tags: ["1 BHK", "Home Backup", "Lights & Fans"],
    };
  }
  if (totalEnergy <= 2600) {
    return {
      label: "2–3 BHK Home / Clinic",
      tags: ["2 BHK", "3 BHK", "Home & Wi-Fi", "TV & Fans"],
    };
  }
  return {
    label: "3–5 BHK Villa / Commercial Office",
    tags: ["3-5 BHK", "Villa", "Office", "Heavy Load Backup"],
  };
};

// Electrical & AI Cross-Verification Engine
const verifyComboCompatibility = (combo) => {
  const invV = Number(combo.voltage) || 12;
  const batV = Number(combo.battery?.voltage) || 12;
  const qty = Number(combo.battery?.qty) || 1;
  const ah = Number(combo.ahCapacity) || 150;
  const va = Number(combo.inverter?.va) || 900;

  const bankVoltage = batV * qty;
  const checks = [];

  // 1. DC Bus Voltage check
  if (bankVoltage !== invV) {
    return {
      status: "incompatible",
      score: 0,
      summary: `Voltage mismatch: ${invV}V inverter cannot run on ${bankVoltage}V battery bank.`,
      checks: ["DC Bus Voltage Mismatch"],
    };
  }
  checks.push(`DC Bus Matched (${invV}V = ${qty} × ${batV}V)`);

  // 2. Charging current & C10/C20 surge check
  const maxDischargeAmps = Math.round((va * 0.8) / invV);
  const recommendedMinAh = Math.round(maxDischargeAmps * 1.4);
  const estimatedBackupHrs = Number(((bankVoltage * ah * 0.8) / Math.max(250, va * 0.45)).toFixed(1));

  if (ah < 80) {
    return {
      status: "incompatible",
      score: 25,
      summary: `${ah}Ah capacity is too small for home inverter deep-cycle discharge.`,
      checks: [...checks, "Capacity Below 80Ah Minimum"],
    };
  }

  if (ah < recommendedMinAh * 0.75) {
    checks.push(`High Load Ratio (${va}VA on ${ah}Ah)`);
    return {
      status: "warning",
      score: 68,
      summary: `Works, but ${va}VA draws ~${maxDischargeAmps}A peak; ${recommendedMinAh}Ah+ recommended for longer battery life (~${estimatedBackupHrs}h backup).`,
      checks,
    };
  }

  checks.push(`Safe C-Rate (~${maxDischargeAmps}A peak draw)`);
  checks.push(`Est. ~${estimatedBackupHrs} hrs typical backup`);

  return {
    status: "verified",
    score: 96,
    summary: `Verified optimal match: ${va}VA (${invV}V) pairs safely with ${qty > 1 ? `${qty} × ` : ""}${ah}Ah (~${estimatedBackupHrs} hrs backup at 45% load).`,
    checks,
  };
};

// POST /api/admin/combos/preview
router.post("/preview", protect, requireAdmin, async (req, res, next) => {
  try {
    const discountPercent = Math.min(
      50,
      Math.max(0, Number(req.body?.discountPercent ?? 5))
    );

    const allProducts = await Product.find({
      isActive: { $ne: false },
    }).lean();

    const inverters = [];
    const batteries = [];
    const existingSkus = new Set();

    for (const p of allProducts) {
      const cat = String(p.category || "").trim().toLowerCase();
      const name = String(p.name || "").trim().toLowerCase();

      if (cat.includes("combo") || name.includes("combo")) {
        if (p.sku) existingSkus.add(String(p.sku).toUpperCase());
        continue;
      }

      if (
        cat.includes("car") ||
        cat.includes("bike") ||
        cat.includes("two wheeler") ||
        cat.includes("three wheeler") ||
        cat.includes("truck") ||
        cat.includes("commercial") ||
        cat.includes("accessor")
      ) {
        continue;
      }

      if (
        cat === "home inverter" ||
        cat === "inverters" ||
        cat === "inverter" ||
        (cat.includes("inverter") && !cat.includes("batter"))
      ) {
        inverters.push(p);
      } else if (
        cat.includes("inverter batter") ||
        cat.includes("home inverter batter") ||
        cat.includes("lithium") ||
        cat === "batteries"
      ) {
        batteries.push(p);
      }
    }

    const previews = [];

    for (const inv of inverters) {
      const invVoltage = inferVoltage(inv, true);
      const invVa = inferVa(inv, invVoltage);

      for (const bat of batteries) {
        const batVoltage = inferVoltage(bat, false);

        if (invVoltage < batVoltage || invVoltage % batVoltage !== 0) {
          continue;
        }

        const batteryQty = invVoltage / batVoltage;
        if (![1, 2, 4].includes(batteryQty)) continue;

        const ahCapacity = inferAh(bat);
        const sku = `CMB-${inv.sku}-${bat.sku}${batteryQty > 1 ? `-X${batteryQty}` : ""}`
          .replace(/[^A-Z0-9-]/gi, "")
          .slice(0, 50)
          .toUpperCase();

        const qtyLabel = batteryQty > 1 ? `${batteryQty} × ` : "";
        const comboName = `${inv.brand} ${inv.name} + ${qtyLabel}${bat.brand} ${bat.name} (${ahCapacity}Ah) Combo`;

        const baseMrp =
          (Number(inv.mrp) || Number(inv.sellingPrice) || 0) +
          (Number(bat.mrp) || Number(bat.sellingPrice) || 0) * batteryQty;

        const combinedSelling =
          (Number(inv.sellingPrice) || 0) +
          (Number(bat.sellingPrice) || 0) * batteryQty;

        const discountAmount = Math.round((combinedSelling * discountPercent) / 100);
        const sellingPrice = Math.max(0, combinedSelling - discountAmount);

        const purchasePrice =
          (Number(inv.purchasePrice) || 0) +
          (Number(bat.purchasePrice) || 0) * batteryQty;

        const availableStock = Math.min(
          Number(inv.currentStock) || 0,
          Math.floor((Number(bat.currentStock) || 0) / batteryQty)
        );

        const app = inferApplication(invVoltage, ahCapacity);
        const combinedWarranty = `Inverter: ${inv.warranty || "24 Months"} | Battery: ${bat.warranty || "36 Months"}`;

        const description = [
          `Complete ${invVoltage}V Power Backup Combo pairing ${inv.brand} ${inv.name} with ${qtyLabel}${bat.brand} ${bat.name} (${ahCapacity}Ah ${bat.batteryType || "Tubular"} Battery).`,
          `Ideal for: ${app.label}.`,
          `Warranty: ${combinedWarranty}.`,
          `Includes ${discountPercent}% exclusive combo savings (Save ₹${discountAmount.toLocaleString("en-IN")}) with doorstep delivery and installation support.`,
        ].join("\n\n");

        previews.push({
          sku,
          alreadyExists: existingSkus.has(sku),
          name: comboName,
          brand:
            String(inv.brand || "").toLowerCase() === String(bat.brand || "").toLowerCase()
              ? inv.brand
              : `${inv.brand} & ${bat.brand}`,
          category: "Combo Home Inverter & Batteries",
          subCategory: app.label,
          voltage: invVoltage,
          ahCapacity,
          batteryType: bat.batteryType || "Tubular",
          warranty: combinedWarranty,
          mrp: Math.max(baseMrp, combinedSelling),
          purchasePrice,
          sellingPrice,
          discountPercent,
          discountAmount,
          gstRate: Number(inv.gstRate) || 18,
          currentStock: availableStock,
          minStockLevel: 2,
          supplierAvailable: Boolean(inv.supplierAvailable && bat.supplierAvailable),
          description,
          suitableFor: app.tags,
          pros: [
            `Save ${discountPercent}% (₹${discountAmount.toLocaleString("en-IN")}) compared to buying separately`,
            `100% Voltage-matched ${invVoltage}V system (${batteryQty} × ${batVoltage}V ${ahCapacity}Ah)`,
            `Recommended for ${app.label}`,
          ],
          inverter: {
            _id: inv._id,
            name: inv.name,
            brand: inv.brand,
            voltage: invVoltage,
            va: invVa,
            image: inv.images?.[0] || "",
          },
          battery: {
            _id: bat._id,
            name: bat.name,
            brand: bat.brand,
            ahCapacity,
            voltage: batVoltage,
            qty: batteryQty,
            image: bat.images?.[0] || "",
          },
        });
      }
    }

    res.status(200).json({
      success: true,
      diagnostics: {
        totalProducts: allProducts.length,
        invertersFound: inverters.length,
        batteriesFound: batteries.length,
      },
      count: previews.length,
      data: previews,
    });
  } catch (error) {
    next(error);
  }
});

// POST /api/admin/combos/verify
// Step 2: AI & Electrical Cross-Verification before Listing Review & Manual Permission
router.post("/verify", protect, requireAdmin, async (req, res, next) => {
  try {
    const { combos } = req.body;
    if (!Array.isArray(combos) || combos.length === 0) {
      return res.status(400).json({
        success: false,
        message: "No generated combos provided for verification",
      });
    }

    const verifiedList = combos.map((combo) => ({
      sku: combo.sku,
      verification: verifyComboCompatibility(combo),
    }));

    const summary = {
      total: verifiedList.length,
      verified: verifiedList.filter((v) => v.verification.status === "verified").length,
      warnings: verifiedList.filter((v) => v.verification.status === "warning").length,
      incompatible: verifiedList.filter((v) => v.verification.status === "incompatible").length,
    };

    res.status(200).json({
      success: true,
      summary,
      data: verifiedList,
    });
  } catch (error) {
    next(error);
  }
});

// POST /api/admin/combos/bulk-publish
router.post("/bulk-publish", protect, requireAdmin, async (req, res, next) => {
  try {
    const { combos } = req.body;
    if (!Array.isArray(combos) || combos.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Select at least one combo to publish",
      });
    }

    const operations = combos.map((item) => ({
      updateOne: {
        filter: { sku: String(item.sku).trim().toUpperCase() },
        update: {
          $set: {
            name: String(item.name).trim(),
            brand: String(item.brand).trim(),
            sku: String(item.sku).trim().toUpperCase(),
            category: "Combo Home Inverter & Batteries",
            subCategory: item.subCategory || "Home Power Backup",
            ahCapacity: Number(item.ahCapacity) || 0,
            voltage: Number(item.voltage) || 12,
            batteryType: item.batteryType || "Tubular",
            warranty: String(item.warranty || "36 Months").trim(),
            mrp: Number(item.mrp) || Number(item.sellingPrice) || 0,
            purchasePrice: Number(item.purchasePrice) || 0,
            sellingPrice: Number(item.sellingPrice) || 0,
            gstRate: Number(item.gstRate) || 18,
            currentStock: Number(item.currentStock) || 0,
            minStockLevel: Number(item.minStockLevel) || 2,
            supplierAvailable: Boolean(item.supplierAvailable),
            description: String(item.description || "").trim(),
            suitableFor: Array.isArray(item.suitableFor) ? item.suitableFor : [],
            pros: Array.isArray(item.pros) ? item.pros : [],
            images: Array.isArray(item.images) ? item.images.filter(Boolean) : [],
            isActive: true,
          },
        },
        upsert: true,
      },
    }));

    const result = await Product.bulkWrite(operations);

    res.status(201).json({
      success: true,
      message: `Published ${combos.length} approved combo products to MongoDB`,
      inserted: result.upsertedCount || 0,
      updated: result.modifiedCount || 0,
    });
  } catch (error) {
    next(error);
  }
});

export default router;
