import { useState, useEffect } from "react";
import QRCode from "qrcode";
import { ShieldCheck, Copy, Check, Smartphone, Clock, X } from "lucide-react";
import api from "../services/api.js";
import toast from "react-hot-toast";

const UpiPaymentModal = ({ orderId, open, onClose, onPaid }) => {
  const [session, setSession] = useState(null);
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [utr, setUtr] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [copied, setCopied] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(300);

  useEffect(() => {
    if (!open || !orderId) return;
    let active = true;

    const loadSession = async () => {
      try {
        const { data } = await api.get(`/payments/upi/session/${orderId}`);
        if (!active) return;
        setSession(data.data);

        if (data.data.paymentStatus === "paid") {
          toast.success("Payment verified!");
          onPaid?.();
          return;
        }

        const url = await QRCode.toDataURL(data.data.upiUri, {
          width: 240,
          margin: 2,
          color: { dark: "#0f172a", light: "#ffffff" },
        });
        if (active) setQrDataUrl(url);
      } catch (err) {
        toast.error(err.response?.data?.message || "Failed to load UPI QR");
      }
    };

    loadSession();

    const pollInterval = setInterval(async () => {
      try {
        const { data } = await api.get(`/payments/upi/session/${orderId}`);
        if (data?.data?.paymentStatus === "paid") {
          clearInterval(pollInterval);
          toast.success("Payment received and verified automatically!");
          onPaid?.();
        }
      } catch {
        // ignore transient poll errors
      }
    }, 5000);

    const timer = setInterval(() => {
      setSecondsLeft((s) => (s > 0 ? s - 1 : 0));
    }, 1000);

    return () => {
      active = false;
      clearInterval(pollInterval);
      clearInterval(timer);
    };
  }, [open, orderId]);

  if (!open || !session) return null;

  const handleCopyUpi = () => {
    navigator.clipboard.writeText(session.upiId);
    setCopied(true);
    toast.success("UPI ID copied!");
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSubmitUtr = async (e) => {
    e.preventDefault();
    if (!utr.trim()) return;
    setSubmitting(true);
    try {
      const { data } = await api.post("/payments/upi/verify-utr", {
        orderId,
        utrNumber: utr,
      });
      toast.success(data.message);
      onPaid?.();
    } catch (err) {
      toast.error(err.response?.data?.message || "UTR verification failed");
    } finally {
      setSubmitting(false);
    }
  };

  const mins = Math.floor(secondsLeft / 60);
  const secs = String(secondsLeft % 60).padStart(2, "0");

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-black/60 backdrop-blur-xs" onClick={onClose} />
      <div className="relative bg-white w-full max-w-md rounded-2xl shadow-2xl border border-gray-100 p-6 z-10">
        <div className="flex items-center justify-between pb-3 border-b border-gray-100">
          <div className="flex items-center gap-2">
            <ShieldCheck size={20} className="text-emerald-600" />
            <h3 className="text-base font-extrabold text-gray-900">
              Instant Zero-Fee UPI Payment
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-gray-400 hover:text-gray-700 rounded-lg cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <div className="mt-4 text-center">
          <p className="text-xs text-gray-500">Amount Locked for Order {session.txnRef}</p>
          <p className="text-2xl font-black text-gray-900 mt-0.5">
            ₹{Number(session.amount).toLocaleString("en-IN")}
          </p>

          <div className="mt-3 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 text-amber-800 text-xs font-bold">
            <Clock size={13} />
            <span>QR valid for {mins}:{secs}</span>
          </div>

          {qrDataUrl && (
            <div className="mt-4 flex justify-center">
              <div className="p-3 bg-white border-2 border-gray-200 rounded-2xl shadow-xs">
                <img src={qrDataUrl} alt="Scan UPI QR" className="w-48 h-48" />
              </div>
            </div>
          )}

          <div className="mt-3 flex items-center justify-center gap-2">
            <span className="text-xs font-mono font-bold text-gray-700 bg-gray-100 px-3 py-1.5 rounded-lg">
              {session.upiId}
            </span>
            <button
              type="button"
              onClick={handleCopyUpi}
              className="p-1.5 rounded-lg border border-gray-200 hover:bg-gray-50 text-gray-700 cursor-pointer"
              title="Copy UPI ID"
            >
              {copied ? <Check size={15} className="text-emerald-600" /> : <Copy size={15} />}
            </button>
          </div>

          <a
            href={session.upiUri}
            className="mt-3 w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold shadow-xs"
          >
            <Smartphone size={15} />
            <span>Pay Directly in GPay / PhonePe / Paytm App</span>
          </a>
        </div>

        <form onSubmit={handleSubmitUtr} className="mt-5 pt-4 border-t border-gray-100">
          <label className="block text-xs font-bold text-gray-700 mb-1.5">
            Already paid? Enter 12-Digit UPI Reference / UTR Number:
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              value={utr}
              onChange={(e) => setUtr(e.target.value)}
              placeholder="e.g. 434219882104"
              maxLength={22}
              className="flex-1 px-3 py-2 text-xs font-mono font-bold border border-gray-300 rounded-xl focus:outline-none focus:border-emerald-600"
            />
            <button
              type="submit"
              disabled={submitting || !utr.trim()}
              style={{ backgroundColor: "#059669", color: "#ffffff" }}
              className="px-4 py-2 rounded-xl text-xs font-extrabold cursor-pointer shrink-0"
            >
              {submitting ? "Verifying..." : "Confirm Paid"}
            </button>
          </div>
          <p className="text-[11px] text-gray-400 mt-1.5">
            Auto-detects bank confirmation automatically or verifies via unique UTR.
          </p>
        </form>
      </div>
    </div>
  );
};

export default UpiPaymentModal;
