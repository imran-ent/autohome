import { useState, useEffect } from "react";
import { useSearchParams, useNavigate, Link } from "react-router-dom";
import QRCode from "qrcode";
import {
  MapPin,
  ShieldCheck,
  Smartphone,
  Copy,
  Check,
  CheckCircle2,
  ArrowLeft,
  ShoppingBag,
  Sparkles,
  Package,
  Clock,
} from "lucide-react";
import { productService } from "../../services/productService.js";
import api from "../../services/api.js";
import { formatCurrency } from "../../utils/helpers.js";
import toast from "react-hot-toast";

const ADDRESS_STORAGE_KEY = "autohome_saved_address";
const ORDERS_STORAGE_KEY = "autohome_recent_order_ids";

const CheckoutPage = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const productId = searchParams.get("productId");
  const initialQty = Math.max(1, Number(searchParams.get("qty") || 1));

  const [product, setProduct] = useState(null);
  const [quantity, setQuantity] = useState(initialQty);
  const [loadingProduct, setLoadingProduct] = useState(true);

  // Step: "address" -> "payment" -> "success"
  const [step, setStep] = useState("address");
  const [hasSavedAddress, setHasSavedAddress] = useState(false);
  const [editingAddress, setEditingAddress] = useState(false);

  const [address, setAddress] = useState({
    fullName: "",
    phone: "",
    street: "",
    city: "Pernambut",
    pincode: "635810",
  });

  const [creatingOrder, setCreatingOrder] = useState(false);
  const [paymentSession, setPaymentSession] = useState(null);
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [utr, setUtr] = useState("");
  const [verifyingUtr, setVerifyingUtr] = useState(false);
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [confirmedOrder, setConfirmedOrder] = useState(null);

  // 60-second anti-fraud lock before showing manual fallback
  const [secondsElapsed, setSecondsElapsed] = useState(0);
  const fallbackUnlocked = secondsElapsed >= 60;

  // 1. Load saved address from localStorage or logged-in user profile
  useEffect(() => {
    try {
      const savedRaw = localStorage.getItem(ADDRESS_STORAGE_KEY);
      if (savedRaw) {
        const parsed = JSON.parse(savedRaw);
        if (parsed?.fullName && parsed?.phone && parsed?.street) {
          setAddress(parsed);
          setHasSavedAddress(true);
          return;
        }
      }

      const userRaw = localStorage.getItem("user") || localStorage.getItem("autohome_user");
      if (userRaw) {
        const u = JSON.parse(userRaw);
        if (u?.name || u?.phone) {
          setAddress((prev) => ({
            ...prev,
            fullName: u.name || prev.fullName,
            phone: u.phone || prev.phone,
            street: u.address || prev.street,
          }));
          if (u?.name && u?.phone && u?.address) {
            setHasSavedAddress(true);
          }
        }
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  // 2. Fetch product details
  useEffect(() => {
    if (!productId) {
      setLoadingProduct(false);
      return;
    }
    const load = async () => {
      setLoadingProduct(true);
      try {
        const res = await productService.getById(productId);
        const data = res.data?.data?.product || res.data?.data || res.data;
        setProduct(data);
      } catch {
        toast.error("Could not load product for checkout");
      } finally {
        setLoadingProduct(false);
      }
    };
    load();
  }, [productId]);

  // 3. 60-second countdown timer on payment screen
  useEffect(() => {
    if (step !== "payment") {
      setSecondsElapsed(0);
      return;
    }
    const secTimer = setInterval(() => {
      setSecondsElapsed((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(secTimer);
  }, [step]);

  // 4. Poll every 3 seconds for automatic SMS Forwarder webhook confirmation
  useEffect(() => {
    if (step !== "payment" || !paymentSession?.orderId) return;

    const interval = setInterval(async () => {
      try {
        const { data } = await api.get(`/payments/upi/session/${paymentSession.orderId}`);
        if (data?.data?.paymentStatus === "paid") {
          clearInterval(interval);
          setConfirmedOrder(
            data.data.order || {
              _id: paymentSession.orderId,
              bookingId: paymentSession.bookingId,
              totalAmount: paymentSession.amount,
              paymentStatus: "paid",
              utrNumber: data.data.utrNumber || "",
            }
          );
          setStep("success");
          window.scrollTo({ top: 0, behavior: "smooth" });
          toast.success("Payment received and verified automatically!");
        }
      } catch {
        // ignore transient network errors
      }
    }, 3000);

    return () => clearInterval(interval);
  }, [step, paymentSession]);

  const handleConfirmOrder = async (e) => {
    e?.preventDefault();
    if (!address.fullName.trim() || !address.phone.trim() || !address.street.trim()) {
      toast.error("Please fill in your name, phone number, and delivery address.");
      setEditingAddress(true);
      return;
    }

    localStorage.setItem(ADDRESS_STORAGE_KEY, JSON.stringify(address));
    setHasSavedAddress(true);
    setEditingAddress(false);

    setCreatingOrder(true);
    try {
      const { data } = await api.post("/payments/upi/direct-session", {
        productId: product._id,
        quantity,
        customerName: address.fullName,
        customerPhone: address.phone,
        deliveryAddress: address.street,
        city: address.city,
        pincode: address.pincode,
      });

      const session = data?.data;
      if (!session?.orderId) {
        toast.error("Failed to create order. Please try again.");
        return;
      }

      try {
        const existingIds = JSON.parse(localStorage.getItem(ORDERS_STORAGE_KEY) || "[]");
        const updatedIds = [session.orderId, ...existingIds.filter((id) => id !== session.orderId)].slice(0, 30);
        localStorage.setItem(ORDERS_STORAGE_KEY, JSON.stringify(updatedIds));
      } catch {
        // ignore
      }

      const qrUrl = await QRCode.toDataURL(session.upiUri, {
        width: 220,
        margin: 2,
        color: { dark: "#0f172a", light: "#ffffff" },
      });

      setPaymentSession(session);
      setQrDataUrl(qrUrl);
      setStep("payment");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      toast.error(err?.response?.data?.message || "Could not confirm order");
    } finally {
      setCreatingOrder(false);
    }
  };

  // Fallback manual check submission (only unlocked after 60s; marks order "verifying", never "paid")
  const handleManualCheckSubmit = async (e) => {
    e?.preventDefault();
    if (!paymentSession?.orderId) return;

    setVerifyingUtr(true);
    try {
      const refValue = utr.trim()
        ? utr.trim().toUpperCase()
        : `MANUAL${Date.now().toString().slice(-8)}`;

      const { data } = await api.post("/payments/upi/verify-utr", {
        orderId: paymentSession.orderId,
        utrNumber: refValue,
      });

      setConfirmedOrder(
        data?.order || {
          _id: paymentSession.orderId,
          bookingId: paymentSession.bookingId,
          totalAmount: paymentSession.amount,
          paymentStatus: "verifying",
          utrNumber: utr.trim().toUpperCase(),
        }
      );
      setStep("success");
      window.scrollTo({ top: 0, behavior: "smooth" });
      toast.success("Submitted for manual bank verification!");
    } catch (err) {
      toast.error(err?.response?.data?.message || "Could not submit verification");
    } finally {
      setVerifyingUtr(false);
    }
  };

  const handleCopyUpi = () => {
    if (!paymentSession?.upiId) return;
    navigator.clipboard.writeText(paymentSession.upiId);
    setCopiedUpi(true);
    toast.success("UPI ID copied!");
    setTimeout(() => setCopiedUpi(false), 2000);
  };

  if (loadingProduct) {
    return (
      <div className="min-h-screen bg-gray-50 pt-32 pb-20 px-4">
        <div className="max-w-3xl mx-auto bg-white rounded-3xl p-8 border border-gray-100 animate-pulse space-y-4">
          <div className="h-6 bg-gray-200 rounded w-1/3" />
          <div className="h-24 bg-gray-200 rounded w-full" />
          <div className="h-12 bg-gray-200 rounded w-1/2" />
        </div>
      </div>
    );
  }

  if (!product) {
    return (
      <div className="min-h-screen bg-gray-50 pt-32 pb-20 px-4 text-center">
        <div className="max-w-md mx-auto bg-white rounded-3xl p-8 border border-gray-100 shadow-xs">
          <h2 className="text-xl font-extrabold text-gray-900 mb-2">No Product Selected</h2>
          <p className="text-xs text-gray-500 mb-5">
            Select a battery or inverter from our catalog to proceed with checkout.
          </p>
          <Link
            to="/batteries"
            style={{ backgroundColor: "#0f172a", color: "#ffffff" }}
            className="inline-flex items-center gap-2 px-5 py-3 rounded-xl text-xs font-extrabold"
          >
            Browse Catalog
          </Link>
        </div>
      </div>
    );
  }

  const isOfferActive = (() => {
    if (!product?.isExclusiveOffer || Number(product?.offerPrice) <= 0) return false;
    const now = Date.now();
    const start = product.offerStartTime ? new Date(product.offerStartTime).getTime() : 0;
    const end = product.offerEndTime ? new Date(product.offerEndTime).getTime() : Infinity;
    return now >= start && now <= end;
  })();
  const regularUnitPrice = Number(product.sellingPrice || product.price || 0);
  const unitPrice = isOfferActive ? Number(product.offerPrice) : regularUnitPrice;
  const totalAmount = unitPrice * quantity;
  const productImg = product.images?.[0] || product.image || "";
  const isVerifiedPaid = confirmedOrder?.paymentStatus === "paid";

  return (
    <div className="min-h-screen bg-gray-50/70 pt-28 sm:pt-32 pb-20 px-4 sm:px-6">
      <div className="max-w-4xl mx-auto">
        {/* Progress Stepper */}
        <div className="flex items-center justify-between mb-6 bg-white px-4 py-3 rounded-2xl border border-gray-100 shadow-2xs text-xs font-bold">
          <div className={`flex items-center gap-1.5 ${step === "address" ? "text-blue-700" : "text-emerald-600"}`}>
            <span className="w-5 h-5 rounded-full bg-current/10 flex items-center justify-center text-[11px]">1</span>
            <span>Address &amp; Confirm</span>
          </div>
          <div className="h-px flex-1 bg-gray-200 mx-3" />
          <div className={`flex items-center gap-1.5 ${step === "payment" ? "text-blue-700" : step === "success" ? "text-emerald-600" : "text-gray-400"}`}>
            <span className="w-5 h-5 rounded-full bg-current/10 flex items-center justify-center text-[11px]">2</span>
            <span>UPI Payment</span>
          </div>
          <div className="h-px flex-1 bg-gray-200 mx-3" />
          <div className={`flex items-center gap-1.5 ${step === "success" ? "text-emerald-600" : "text-gray-400"}`}>
            <span className="w-5 h-5 rounded-full bg-current/10 flex items-center justify-center text-[11px]">3</span>
            <span>Order Placed</span>
          </div>
        </div>

        {/* STEP 1: ADDRESS & CONFIRM ORDER */}
        {step === "address" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 space-y-5">
              <button
                type="button"
                onClick={() => navigate(-1)}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-gray-500 hover:text-gray-900 cursor-pointer"
              >
                <ArrowLeft size={15} /> Back to Product
              </button>

              <div className="bg-white rounded-3xl p-6 border border-gray-100 shadow-xs">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-base font-extrabold text-gray-900 flex items-center gap-2">
                    <MapPin size={18} className="text-blue-600" />
                    <span>Delivery Address</span>
                  </h2>
                  {hasSavedAddress && !editingAddress && (
                    <button
                      type="button"
                      onClick={() => setEditingAddress(true)}
                      className="text-xs font-bold text-blue-600 hover:underline cursor-pointer"
                    >
                      Change Address
                    </button>
                  )}
                </div>

                {hasSavedAddress && !editingAddress ? (
                  <div className="p-4 rounded-2xl bg-blue-50/60 border border-blue-100 space-y-1">
                    <p className="text-sm font-extrabold text-gray-900">{address.fullName}</p>
                    <p className="text-xs font-semibold text-gray-700">Phone: {address.phone}</p>
                    <p className="text-xs text-gray-600">
                      {address.street}, {address.city} - {address.pincode}
                    </p>
                  </div>
                ) : (
                  <form id="checkout-address-form" onSubmit={handleConfirmOrder} className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-bold text-gray-600 mb-1">Full Name *</label>
                        <input
                          type="text"
                          required
                          value={address.fullName}
                          onChange={(e) => setAddress({ ...address, fullName: e.target.value })}
                          placeholder="Enter your name"
                          className="w-full px-3.5 py-2.5 text-xs border border-gray-300 rounded-xl focus:outline-none focus:border-blue-600"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-gray-600 mb-1">Mobile Number *</label>
                        <input
                          type="tel"
                          required
                          value={address.phone}
                          onChange={(e) => setAddress({ ...address, phone: e.target.value })}
                          placeholder="10-digit mobile number"
                          className="w-full px-3.5 py-2.5 text-xs border border-gray-300 rounded-xl focus:outline-none focus:border-blue-600"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-gray-600 mb-1">
                        House No., Street, Landmark *
                      </label>
                      <textarea
                        rows={2}
                        required
                        value={address.street}
                        onChange={(e) => setAddress({ ...address, street: e.target.value })}
                        placeholder="Door number, street name, area"
                        className="w-full px-3.5 py-2.5 text-xs border border-gray-300 rounded-xl focus:outline-none focus:border-blue-600"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-bold text-gray-600 mb-1">City / Town *</label>
                        <input
                          type="text"
                          required
                          value={address.city}
                          onChange={(e) => setAddress({ ...address, city: e.target.value })}
                          className="w-full px-3.5 py-2.5 text-xs border border-gray-300 rounded-xl focus:outline-none focus:border-blue-600"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-gray-600 mb-1">Pincode *</label>
                        <input
                          type="text"
                          required
                          value={address.pincode}
                          onChange={(e) => setAddress({ ...address, pincode: e.target.value })}
                          className="w-full px-3.5 py-2.5 text-xs border border-gray-300 rounded-xl focus:outline-none focus:border-blue-600"
                        />
                      </div>
                    </div>
                  </form>
                )}
              </div>
            </div>

            {/* Order Summary & Confirm Button */}
            <div className="lg:col-span-5">
              <div className="bg-white rounded-3xl p-6 border border-gray-100 shadow-xs space-y-4">
                <h3 className="text-sm font-extrabold text-gray-900 flex items-center gap-2">
                  <ShoppingBag size={16} className="text-blue-600" />
                  <span>Order Summary</span>
                </h3>

                <div className="flex items-center gap-3 pb-4 border-b border-gray-100">
                  {productImg && (
                    <img
                      src={productImg}
                      alt={product.name}
                      className="w-16 h-16 object-contain rounded-xl border border-gray-100 p-1 bg-gray-50"
                    />
                  )}
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-extrabold text-gray-900 line-clamp-2">{product.name}</p>
                    <p className="text-[11px] text-gray-500 mt-0.5">{product.brand}</p>
                    <div className="flex items-center gap-2 mt-2">
                      <span className="text-[11px] text-gray-500">Qty:</span>
                      <button
                        type="button"
                        onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                        className="w-6 h-6 rounded-md border border-gray-300 text-xs font-bold cursor-pointer"
                      >
                        -
                      </button>
                      <span className="text-xs font-extrabold">{quantity}</span>
                      <button
                        type="button"
                        onClick={() => setQuantity((q) => q + 1)}
                        className="w-6 h-6 rounded-md border border-gray-300 text-xs font-bold cursor-pointer"
                      >
                        +
                      </button>
                    </div>
                  </div>
                </div>

                <div className="space-y-2 text-xs">
                  <div className="flex justify-between text-gray-600">
                    <span>Item Total</span>
                    <span>{formatCurrency(totalAmount)}</span>
                  </div>
                  {isOfferActive && regularUnitPrice > unitPrice && (
                    <div className="flex justify-between text-amber-700 font-bold bg-amber-50 px-2.5 py-1.5 rounded-lg">
                      <span>{product.offerBadgeText || "Flash Deal"} Discount</span>
                      <span>-{formatCurrency((regularUnitPrice - unitPrice) * quantity)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-emerald-700 font-semibold">
                    <span>Installation &amp; Delivery</span>
                    <span>FREE</span>
                  </div>
                  <div className="flex justify-between text-emerald-700 font-semibold">
                    <span>UPI Convenience Fee</span>
                    <span>₹0 (Zero Fee)</span>
                  </div>
                  <div className="pt-2 border-t border-gray-100 flex justify-between text-base font-black text-gray-900">
                    <span>Total Payable</span>
                    <span>{formatCurrency(totalAmount)}</span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleConfirmOrder}
                  disabled={creatingOrder}
                  style={{ backgroundColor: "#0f172a", color: "#ffffff" }}
                  className="w-full py-3.5 px-5 rounded-xl text-xs sm:text-sm font-extrabold shadow-xs hover:opacity-95 cursor-pointer"
                >
                  {creatingOrder ? "Confirming Order..." : "Confirm Order & Pay via UPI →"}
                </button>

                <p className="text-[11px] text-gray-400 text-center flex items-center justify-center gap-1">
                  <ShieldCheck size={14} className="text-emerald-600" />
                  100% Secure Direct UPI Payment
                </p>
              </div>
            </div>
          </div>
        )}

        {/* STEP 2: PAYMENT (ONE-TAP MOBILE UPI APPS + QR + LIVE SMS WEBHOOK LISTENER) */}
        {step === "payment" && paymentSession && (
          <div className="max-w-xl mx-auto bg-white rounded-3xl p-6 sm:p-8 border border-gray-100 shadow-sm space-y-6">
            <div className="text-center border-b border-gray-100 pb-5">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-extrabold">
                <Sparkles size={13} /> Order {paymentSession.bookingId} Confirmed
              </span>
              <p className="text-xs text-gray-500 mt-3">Amount Locked to Pay</p>
              <p className="text-3xl font-black text-gray-900 mt-0.5">
                ₹{Number(paymentSession.amount).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </p>
            </div>

            {/* Single-Mobile Direct App Launch Buttons */}
            <div className="space-y-2.5">
              <p className="text-xs font-extrabold text-gray-800 flex items-center gap-1.5">
                <Smartphone size={15} className="text-blue-600" />
                <span>Paying on this phone? Tap your UPI App directly:</span>
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <a
                  href={paymentSession.gpayUri}
                  style={{ backgroundColor: "#1a73e8", color: "#ffffff" }}
                  className="py-3 px-4 rounded-xl text-xs font-extrabold text-center shadow-2xs hover:opacity-95"
                >
                  Pay with GPay
                </a>
                <a
                  href={paymentSession.phonepeUri}
                  style={{ backgroundColor: "#5f259f", color: "#ffffff" }}
                  className="py-3 px-4 rounded-xl text-xs font-extrabold text-center shadow-2xs hover:opacity-95"
                >
                  Pay with PhonePe
                </a>
                <a
                  href={paymentSession.paytmUri}
                  style={{ backgroundColor: "#00baf2", color: "#ffffff" }}
                  className="py-3 px-4 rounded-xl text-xs font-extrabold text-center shadow-2xs hover:opacity-95"
                >
                  Pay with Paytm
                </a>
              </div>

              <a
                href={paymentSession.upiUri}
                style={{ backgroundColor: "#0f172a", color: "#ffffff" }}
                className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl text-xs font-extrabold shadow-2xs hover:opacity-95"
              >
                <Smartphone size={15} />
                <span>Open Any Installed UPI App (BHIM / Cred / Amazon Pay)</span>
              </a>
            </div>

            {/* QR Code for Desktop / Second Device */}
            <div className="pt-4 border-t border-gray-100 text-center">
              <p className="text-[11px] font-bold text-gray-500 uppercase tracking-wider mb-3">
                Or Scan QR from Another Device
              </p>
              {qrDataUrl && (
                <div className="inline-block p-3 bg-white border-2 border-gray-200 rounded-2xl">
                  <img src={qrDataUrl} alt="Scan UPI QR" className="w-44 h-44 mx-auto" />
                  <a
                    href={qrDataUrl}
                    download={`AutoHome-UPI-${paymentSession.bookingId}.png`}
                    className="mt-2 block text-[11px] font-extrabold text-blue-600 hover:underline"
                  >
                    Save QR Image (Upload in GPay / PhonePe Gallery)
                  </a>
                </div>
              )}

              <div className="mt-3 flex items-center justify-center gap-2">
                <span className="text-xs font-mono font-bold text-gray-800 bg-gray-100 px-3 py-1.5 rounded-lg">
                  {paymentSession.upiId}
                </span>
                <button
                  type="button"
                  onClick={handleCopyUpi}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-gray-200 text-xs font-bold text-gray-700 hover:bg-gray-50 cursor-pointer"
                >
                  {copiedUpi ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
                  <span>{copiedUpi ? "Copied" : "Copy UPI ID"}</span>
                </button>
              </div>
            </div>

            {/* Anti-Fraud Automatic Webhook Verification Status (No exposed instant button) */}
            <div className="pt-5 border-t border-gray-100 space-y-3">
              <div className="p-4 rounded-2xl bg-emerald-50/80 border border-emerald-200 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="w-3 h-3 rounded-full bg-emerald-600 animate-ping shrink-0" />
                  <div>
                    <p className="text-xs font-extrabold text-emerald-950">
                      Waiting for automatic bank confirmation...
                    </p>
                    <p className="text-[11px] text-emerald-800 mt-0.5">
                      Complete the UPI payment in your app. No need to copy-paste UTR — this screen automatically confirms your order within seconds of payment.
                    </p>
                  </div>
                </div>
                <span className="text-xs font-mono font-bold text-emerald-800 shrink-0">
                  {secondsElapsed}s
                </span>
              </div>

              {!fallbackUnlocked ? (
                <p className="text-[11px] text-gray-400 text-center">
                  Keep this page open. Manual verification option unlocks in {Math.max(0, 60 - secondsElapsed)}s if bank SMS is delayed.
                </p>
              ) : (
                <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200 space-y-3">
                  <p className="text-[11px] font-bold text-amber-900">
                    Already paid, but bank SMS is delayed? Submit below for manual verification (order dispatches after bank credit is verified):
                  </p>
                  <form onSubmit={handleManualCheckSubmit} className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={utr}
                      onChange={(e) => setUtr(e.target.value)}
                      placeholder="12-digit UPI Ref / UTR (Optional)"
                      maxLength={22}
                      className="flex-1 px-3 py-2 text-xs font-mono font-bold bg-white border border-amber-300 rounded-xl focus:outline-none focus:border-amber-600"
                    />
                    <button
                      type="submit"
                      disabled={verifyingUtr}
                      style={{ backgroundColor: "#0f172a", color: "#ffffff" }}
                      className="px-4 py-2 rounded-xl text-xs font-extrabold cursor-pointer shrink-0"
                    >
                      {verifyingUtr ? "Submitting..." : "Submit for Bank Check →"}
                    </button>
                  </form>
                </div>
              )}
            </div>
          </div>
        )}

        {/* STEP 3: ORDER PLACED SUCCESSFULLY */}
        {step === "success" && (
          <div className="max-w-lg mx-auto bg-white rounded-3xl p-8 border border-gray-100 shadow-sm text-center space-y-5">
            <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
              <CheckCircle2 size={36} />
            </div>

            <div>
              <h2 className="text-2xl font-black text-gray-900">
                {isVerifiedPaid ? "Order Placed Successfully!" : "Order Placed — Verifying Payment"}
              </h2>
              <p className="text-xs text-gray-500 mt-1">
                {isVerifiedPaid
                  ? `Thank you, ${address.fullName}. Your UPI payment has been automatically verified and your order is confirmed.`
                  : `Thank you, ${address.fullName}. Your order is recorded and will be dispatched as soon as our team confirms the bank credit.`}
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-gray-50 border border-gray-100 text-left space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-gray-500">Order Reference:</span>
                <span className="font-mono font-extrabold text-gray-900">
                  {confirmedOrder?.bookingId || paymentSession?.bookingId}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500">Product:</span>
                <span className="font-bold text-gray-900 text-right max-w-[220px] truncate">
                  {product.name} × {quantity}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500">Amount:</span>
                <span className="font-extrabold text-emerald-700">
                  ₹{Number(paymentSession?.amount || totalAmount).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
              </div>
              {(confirmedOrder?.utrNumber || utr) && (
                <div className="flex justify-between">
                  <span className="text-gray-500">UPI UTR / Ref:</span>
                  <span className="font-mono font-bold text-gray-800">
                    {confirmedOrder?.utrNumber || utr.toUpperCase()}
                  </span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-gray-500">Delivery To:</span>
                <span className="font-semibold text-gray-800 text-right max-w-[220px]">
                  {address.street}, {address.city} - {address.pincode}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
              <Link
                to="/my-orders"
                style={{ backgroundColor: "#0f172a", color: "#ffffff" }}
                className="py-3 px-4 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-2 shadow-xs"
              >
                <Package size={15} />
                <span>View My Orders</span>
              </Link>
              <Link
                to="/batteries"
                className="py-3 px-4 rounded-xl text-xs font-extrabold border border-gray-300 text-gray-800 hover:bg-gray-50 inline-flex items-center justify-center gap-2"
              >
                <span>Continue Shopping →</span>
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default CheckoutPage;
