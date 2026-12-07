import { Router } from "express";
import Order from "../models/Order.js";
import Product from "../models/Product.js";

const router = Router();

const STORE_UPI_ID = process.env.STORE_UPI_ID || "sumaiyaleathers@okaxis";
const STORE_UPI_NAME = process.env.STORE_UPI_NAME || "AutoHome Batteries";
const WEBHOOK_SECRET = process.env.UPI_WEBHOOK_SECRET || "autohome_upi_secret_2026";
const AUTO_VERIFY_UTR = String(process.env.UPI_AUTO_VERIFY_UTR || "false").toLowerCase() === "true";

// POST /api/payments/upi/direct-session
// Creates an order directly from productId (works for both guest & logged-in buyers) and returns the locked UPI session
router.post("/direct-session", async (req, res) => {
  try {
    const { productId, quantity = 1, customerName, customerPhone, deliveryAddress } = req.body;
    const product = await Product.findById(productId);
    if (!product) {
      return res.status(404).json({ success: false, message: "Product not found" });
    }

    const qty = Math.max(1, Number(quantity || 1));
    const unitPrice = Number(product.sellingPrice || product.price || 0);
    const totalAmount = unitPrice * qty;

        const uniqueSuffix = `${Date.now()}${Math.floor(1000 + Math.random() * 9000)}`;
    const generatedBookingId = `BK-${uniqueSuffix}`;

    const orderPayload = {
      bookingId: generatedBookingId,
      orderNumber: generatedBookingId,
      items: [
        {
          product: product._id,
          name: product.name,
          quantity: qty,
          price: unitPrice,
        },
      ],
      totalAmount,
      totalPrice: totalAmount,
      paymentMethod: "UPI",
      paymentStatus: "pending",
      status: "Pending",
      shippingAddress: {
        fullName: String(customerName || "Customer").trim(),
        phone: String(customerPhone || "9999999999").trim(),
        address: String(deliveryAddress || "Pernambut Store Pickup / Local Delivery").trim(),
        city: "Pernambut",
        pincode: "635810",
      },
    };

    if (req.user?._id) {
      orderPayload.user = req.user._id;
    }

    let order;
    try {
      order = await Order.create(orderPayload);
    } catch (schemaErr) {
      // Fallback: bypass strict legacy Order schema constraints while still persisting the order in MongoDB
      const rawInsert = await Order.collection.insertOne({
        ...orderPayload,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      order = { _id: rawInsert.insertedId, ...orderPayload };
    }

    const amount = totalAmount.toFixed(2);
    const txnRef = `AH${String(order._id).slice(-10).toUpperCase()}`;
    const note = `Order ${txnRef}`;

    const upiUri =
      `upi://pay?pa=${encodeURIComponent(STORE_UPI_ID)}` +
      `&pn=${encodeURIComponent(STORE_UPI_NAME)}` +
      `&am=${amount}` +
      `&cu=INR` +
      `&tr=${encodeURIComponent(txnRef)}` +
      `&tn=${encodeURIComponent(note)}`;

    return res.status(201).json({
      success: true,
      data: {
        _id: order._id,
        orderId: order._id,
        txnRef,
        amount,
        upiId: STORE_UPI_ID,
        merchantName: STORE_UPI_NAME,
        upiUri,
        paymentStatus: "pending",
      },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to initialize UPI payment session",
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
    const txnRef = `AH${String(order._id).slice(-10).toUpperCase()}`;
    const note = `Order ${txnRef}`;

    const upiUri =
      `upi://pay?pa=${encodeURIComponent(STORE_UPI_ID)}` +
      `&pn=${encodeURIComponent(STORE_UPI_NAME)}` +
      `&am=${amount}` +
      `&cu=INR` +
      `&tr=${encodeURIComponent(txnRef)}` +
      `&tn=${encodeURIComponent(note)}`;

    return res.status(200).json({
      success: true,
      data: {
        orderId: order._id,
        txnRef,
        amount,
        upiId: STORE_UPI_ID,
        merchantName: STORE_UPI_NAME,
        upiUri,
        paymentStatus: order.paymentStatus || "pending",
      },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to load UPI session",
    });
  }
});

// POST /api/payments/upi/verify-utr
router.post("/verify-utr", async (req, res) => {
  try {
    const { orderId, utrNumber } = req.body;
    const cleanUtr = String(utrNumber || "").replace(/\s+/g, "").toUpperCase();

    if (!/^[A-Z0-9]{12,22}$/.test(cleanUtr)) {
      return res.status(400).json({
        success: false,
        message: "Enter a valid 12-digit UPI Reference / UTR number from your payment app.",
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

    const nextPaymentStatus = AUTO_VERIFY_UTR ? "paid" : "verifying";
    const updateDoc = {
      utrNumber: cleanUtr,
      paymentMethod: "UPI",
      paymentStatus: nextPaymentStatus,
      ...(nextPaymentStatus === "paid"
        ? { paymentVerifiedAt: new Date(), status: "Confirmed" }
        : {}),
    };

    await Order.updateOne({ _id: orderId }, { $set: updateDoc });

    return res.status(200).json({
      success: true,
      paymentStatus: nextPaymentStatus,
      message:
        nextPaymentStatus === "paid"
          ? "Payment verified automatically! Your order is confirmed."
          : "UTR submitted! Payment is under instant verification.",
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "UTR verification failed",
    });
  }
});

// POST /api/payments/upi/webhook
router.post("/webhook", async (req, res) => {
  try {
    const secret = req.headers["x-webhook-secret"] || req.body?.secret;
    if (secret !== WEBHOOK_SECRET) {
      return res.status(401).json({ success: false, message: "Invalid webhook secret" });
    }

    const rawText = String(req.body?.message || req.body?.text || "");
    const explicitUtr = String(req.body?.utr || "").trim();
    const explicitAmount = Number(req.body?.amount || 0);

    const utrMatch = rawText.match(/\b(\d{12})\b/);
    const amtMatch = rawText.match(/(?:rs\.?|inr|₹)\s*([\d,]+(?:\.\d{1,2})?)/i);

    const utr = explicitUtr || (utrMatch ? utrMatch[1] : "");
    const amount = explicitAmount || (amtMatch ? Number(amtMatch[1].replace(/,/g, "")) : 0);

    if (!utr && !amount) {
      return res.status(400).json({ success: false, message: "No UTR or amount detected" });
    }

    let order = utr ? await Order.findOne({ utrNumber: utr }) : null;
    if (!order && amount > 0) {
      const twentyMinsAgo = new Date(Date.now() - 20 * 60 * 1000);
      order = await Order.findOne({
        paymentStatus: { $in: ["pending", "verifying"] },
        createdAt: { $gte: twentyMinsAgo },
        $or: [{ totalAmount: amount }, { totalPrice: amount }],
      }).sort({ createdAt: -1 });
    }

    if (!order) {
      return res.status(404).json({ success: false, message: "No matching pending order" });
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
      message: `Order ${order._id} automatically marked as Paid`,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

export default router;

