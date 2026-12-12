import { isOfferActiveNow } from "./exclusiveAndImportRoutes.js";
import { Router } from "express";
import Order from "../models/Order.js";
import Product from "../models/Product.js";

const router = Router();

const STORE_UPI_ID = process.env.STORE_UPI_ID || "sumaiyaleathers@okaxis";
const STORE_UPI_NAME = process.env.STORE_UPI_NAME || "AutoHome Batteries";
const WEBHOOK_SECRET = process.env.UPI_WEBHOOK_SECRET || "autohome_upi_secret_2026";

const buildUpiLinks = (amountStr, txnRef) => {
  const note = `Order ${txnRef}`;
  const query =
    `pa=${encodeURIComponent(STORE_UPI_ID)}` +
    `&pn=${encodeURIComponent(STORE_UPI_NAME)}` +
    `&am=${amountStr}` +
    `&cu=INR` +
    `&tn=${encodeURIComponent(note)}`;

  return {
    upiUri: `upi://pay?${query}`,
    gpayUri: `tez://upi/pay?${query}`,
    phonepeUri: `phonepe://pay?${query}`,
    paytmUri: `paytmmp://pay?${query}`,
  };
};

// POST /api/payments/upi/direct-session
router.post("/direct-session", async (req, res) => {
  try {
    const { productId, quantity = 1, customerName, customerPhone, deliveryAddress, city, pincode } = req.body;
    const product = await Product.findById(productId);
    if (!product) {
      return res.status(404).json({ success: false, message: "Product not found" });
    }

    const qty = Math.max(1, Number(quantity || 1));
    const baseTotal = (isOfferActiveNow(product) ? Number(product.offerPrice) : Number(product.sellingPrice || product.price || 0)) * qty;

    // Add a 1-to-89 paise suffix so concurrent orders of the same product have distinct amounts
    const paiseOffset = (Math.floor(Math.random() * 89) + 1) / 100;
    const totalAmount = Number((baseTotal + paiseOffset).toFixed(2));

    const uniqueSuffix = `${Date.now()}${Math.floor(1000 + Math.random() * 9000)}`;
    const generatedBookingId = `BK-${uniqueSuffix}`;

    const orderPayload = {
      bookingId: generatedBookingId,
      orderNumber: generatedBookingId,
      items: [
        {
          product: product._id,
          name: product.name,
          image: product.images?.[0] || product.image || "",
          quantity: qty,
          price: (isOfferActiveNow(product) ? Number(product.offerPrice) : Number(product.sellingPrice || product.price || 0)),
        },
      ],
      totalAmount,
      totalPrice: totalAmount,
      paymentMethod: "UPI",
      paymentStatus: "pending",
      status: "Pending",
      shippingAddress: {
        fullName: String(customerName || "").trim(),
        phone: String(customerPhone || "").trim(),
        address: String(deliveryAddress || "").trim(),
        city: String(city || "Pernambut").trim(),
        pincode: String(pincode || "635810").trim(),
      },
    };

    if (req.user?._id) {
      orderPayload.user = req.user._id;
    }

    let order;
    try {
      order = await Order.create(orderPayload);
    } catch {
      const rawInsert = await Order.collection.insertOne({
        ...orderPayload,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      order = { _id: rawInsert.insertedId, ...orderPayload };
    }

    const amount = totalAmount.toFixed(2);
    const links = buildUpiLinks(amount, generatedBookingId);

    return res.status(201).json({
      success: true,
      data: {
        _id: order._id,
        orderId: order._id,
        bookingId: generatedBookingId,
        txnRef: generatedBookingId,
        amount,
        upiId: STORE_UPI_ID,
        merchantName: STORE_UPI_NAME,
        ...links,
        paymentStatus: "pending",
      },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to initialize payment session",
    });
  }
});

// GET /api/payments/upi/session/:orderId
router.get("/session/:orderId", async (req, res) => {
  try {
    const order = await Order.findById(req.params.orderId).lean();
    if (!order) {
      return res.status(404).json({ success: false, message: "Order not found" });
    }

    const amount = Number(order.totalAmount || order.totalPrice || 0).toFixed(2);
    const txnRef = order.bookingId || `AH${String(order._id).slice(-10).toUpperCase()}`;
    const links = buildUpiLinks(amount, txnRef);

    return res.status(200).json({
      success: true,
      data: {
        orderId: order._id,
        bookingId: txnRef,
        txnRef,
        amount,
        upiId: STORE_UPI_ID,
        merchantName: STORE_UPI_NAME,
        ...links,
        paymentStatus: order.paymentStatus || "pending",
        utrNumber: order.utrNumber || "",
        order,
      },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to load UPI session",
    });
  }
});

// POST /api/payments/upi/verify-utr (Fallback manual/1-tap confirmation)
router.post("/verify-utr", async (req, res) => {
  try {
    const { orderId, utrNumber } = req.body;
    const cleanUtr = String(utrNumber || "").replace(/\s+/g, "").toUpperCase();

    if (!/^[A-Z0-9]{10,22}$/.test(cleanUtr)) {
      return res.status(400).json({
        success: false,
        message: "Invalid reference format.",
      });
    }

    const duplicate = await Order.findOne({
      utrNumber: cleanUtr,
      _id: { $ne: orderId },
    }).lean();
    if (duplicate) {
      return res.status(409).json({
        success: false,
        message: "This UTR number has already been used for another order.",
      });
    }

    await Order.updateOne(
      { _id: orderId },
      {
        $set: {
          utrNumber: cleanUtr,
          paymentMethod: "UPI",
          paymentStatus: "verifying",
          status: "Confirmed",
        },
      }
    );
    const updatedOrder = await Order.findById(orderId).lean();

    return res.status(200).json({
      success: true,
      paymentStatus: "verifying",
      order: updatedOrder,
      message: "Order placed! Payment confirmation recorded.",
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Verification failed",
    });
  }
});

// GET /api/payments/upi/orders-list
router.get("/orders-list", async (req, res) => {
  try {
    const { phone, ids } = req.query;
    const orFilters = [];

    if (phone && String(phone).trim().length >= 8) {
      orFilters.push({ "shippingAddress.phone": String(phone).trim() });
    }
    if (ids) {
      const idList = String(ids)
        .split(",")
        .map((id) => id.trim())
        .filter((id) => /^[0-9a-fA-F]{24}$/.test(id));
      if (idList.length > 0) {
        orFilters.push({ _id: { $in: idList } });
      }
    }

    if (orFilters.length === 0) {
      return res.status(200).json({ success: true, orders: [] });
    }

    const orders = await Order.find({ $or: orFilters })
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();

    return res.status(200).json({ success: true, orders });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

// POST /api/payments/upi/webhook
// Receives automated bank SMS / notification forwarder credit alerts
router.post("/webhook", async (req, res) => {
  try {
    const secret = req.headers["x-webhook-secret"] || req.body?.secret;
    if (secret !== WEBHOOK_SECRET) {
      return res.status(401).json({ success: false, message: "Invalid webhook secret" });
    }

    const rawText = String(req.body?.message || req.body?.text || "");
    const lowerText = rawText.toLowerCase();

    // Security guard: ignore outgoing debit notifications
    if (/\b(debited|sent to|paid to|withdrawn|spent)\b/.test(lowerText) && !/\b(credited|received)\b/.test(lowerText)) {
      return res.status(200).json({ success: true, ignored: true, message: "Ignored debit notification" });
    }

    const explicitUtr = String(req.body?.utr || "").trim();
    const explicitAmount = Number(req.body?.amount || 0);

    // Extract 12-digit UTR (e.g. "UPI Ref 434219882104" or "UTR 434219882104")
    const utrMatch = rawText.match(/\b(\d{12})\b/);
    // Extract rupee amount (e.g. "Rs.15299.14", "INR 1,499.00", "₹1.00")
    const amtMatch = rawText.match(/(?:rs\.?|inr|₹)\s*([\d,]+(?:\.\d{1,2})?)/i);

    const utr = explicitUtr || (utrMatch ? utrMatch[1] : "");
    const amount = explicitAmount || (amtMatch ? Number(amtMatch[1].replace(/,/g, "")) : 0);

    if (!utr && !amount) {
      return res.status(400).json({ success: false, message: "No UTR or amount detected" });
    }

    // Prevent replay of an already-used UTR
    if (utr) {
      const alreadyUsed = await Order.findOne({ utrNumber: utr, paymentStatus: "paid" }).lean();
      if (alreadyUsed) {
        return res.status(200).json({ success: true, message: "UTR already processed" });
      }
    }

    // Match by Booking ID in note, or by exact amount within the last 30 minutes
    const bookingMatch = rawText.match(/\b(BK-\d+)\b/i);
    let order = bookingMatch
      ? await Order.findOne({ bookingId: bookingMatch[1].toUpperCase(), paymentStatus: { $in: ["pending", "verifying"] } })
      : null;

    if (!order && amount > 0) {
      const thirtyMinsAgo = new Date(Date.now() - 30 * 60 * 1000);
      order = await Order.findOne({
        paymentStatus: { $in: ["pending", "verifying"] },
        createdAt: { $gte: thirtyMinsAgo },
        $or: [{ totalAmount: amount }, { totalPrice: amount }],
      }).sort({ createdAt: -1 });
    }

    if (!order) {
      return res.status(404).json({ success: false, message: "No matching pending order found" });
    }

    await Order.updateOne(
      { _id: order._id },
      {
        $set: {
          ...(utr ? { utrNumber: utr } : {}),
          paymentStatus: "paid",
          paymentVerifiedAt: new Date(),
          status: "Confirmed",
        },
      }
    );

    return res.status(200).json({
      success: true,
      orderId: order._id,
      bookingId: order.bookingId,
      utr,
      amount,
      message: `Order ${order.bookingId || order._id} automatically verified as Paid`,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

export default router;

