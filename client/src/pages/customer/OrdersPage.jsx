import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { Package, CheckCircle2, Clock, ShoppingBag, Phone } from "lucide-react";
import api from "../../services/api.js";
import { formatCurrency } from "../../utils/helpers.js";

const ADDRESS_STORAGE_KEY = "autohome_saved_address";
const ORDERS_STORAGE_KEY = "autohome_recent_order_ids";

const OrdersPage = () => {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const loadOrders = async () => {
      setLoading(true);
      try {
        let phone = "";
        let ids = [];
        try {
          const savedAddr = JSON.parse(localStorage.getItem(ADDRESS_STORAGE_KEY) || "{}");
          phone = savedAddr?.phone || "";
          ids = JSON.parse(localStorage.getItem(ORDERS_STORAGE_KEY) || "[]");
        } catch {
          // ignore
        }

        const params = new URLSearchParams();
        if (phone) params.set("phone", phone);
        if (ids.length > 0) params.set("ids", ids.join(","));

        const { data } = await api.get(`/payments/upi/orders-list?${params.toString()}`);
        setOrders(data?.orders || []);
      } catch {
        setOrders([]);
      } finally {
        setLoading(false);
      }
    };

    loadOrders();
  }, []);

  return (
    <div className="min-h-screen bg-gray-50/70 pt-28 sm:pt-32 pb-20 px-4 sm:px-6">
      <div className="max-w-4xl mx-auto">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
          <div>
            <h1 className="text-2xl font-black text-gray-900 flex items-center gap-2">
              <Package size={24} className="text-blue-600" />
              <span>My Orders</span>
            </h1>
            <p className="text-xs text-gray-500 mt-0.5">
              Track your battery &amp; inverter orders and payment verification status
            </p>
          </div>

          <Link
            to="/batteries"
            style={{ backgroundColor: "#0f172a", color: "#ffffff" }}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-extrabold shadow-xs"
          >
            <ShoppingBag size={15} />
            <span>Continue Shopping</span>
          </Link>
        </div>

        {loading ? (
          <div className="space-y-4">
            {[1, 2].map((n) => (
              <div key={n} className="h-32 bg-white rounded-2xl border border-gray-100 animate-pulse" />
            ))}
          </div>
        ) : orders.length === 0 ? (
          <div className="bg-white rounded-3xl p-10 border border-gray-100 text-center space-y-4">
            <Package size={42} className="text-gray-300 mx-auto" />
            <h2 className="text-lg font-extrabold text-gray-900">No Orders Yet</h2>
            <p className="text-xs text-gray-500 max-w-sm mx-auto">
              Browse our genuine inverter batteries, combos, and automotive batteries to place your first order.
            </p>
            <Link
              to="/batteries"
              style={{ backgroundColor: "#0f172a", color: "#ffffff" }}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl text-xs font-extrabold"
            >
              Continue Shopping →
            </Link>
          </div>
        ) : (
          <div className="space-y-4">
            {orders.map((ord) => {
              const isPaid = ord.paymentStatus === "paid";
              return (
                <div
                  key={ord._id}
                  className="bg-white rounded-2xl p-5 border border-gray-100 shadow-2xs space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-gray-100">
                    <div>
                      <span className="text-xs font-mono font-extrabold text-gray-900">
                        Order #{ord.bookingId || String(ord._id).slice(-8).toUpperCase()}
                      </span>
                      <span className="block text-[11px] text-gray-400">
                        {ord.createdAt ? new Date(ord.createdAt).toLocaleString("en-IN") : ""}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-extrabold ${
                          isPaid
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            : "bg-amber-50 text-amber-800 border border-amber-200"
                        }`}
                      >
                        {isPaid ? <CheckCircle2 size={12} /> : <Clock size={12} />}
                        <span>
                          {isPaid
                            ? "Payment Verified"
                            : ord.paymentStatus === "verifying"
                            ? "UTR Submitted (Verifying)"
                            : "Payment Pending"}
                        </span>
                      </span>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    {(ord.items || []).map((item, idx) => (
                      <div key={idx} className="flex items-center justify-between text-xs">
                        <span className="font-bold text-gray-800">
                          {item.name} <span className="text-gray-400">× {item.quantity}</span>
                        </span>
                        <span className="font-extrabold text-gray-900">
                          {formatCurrency(Number(item.price || 0) * Number(item.quantity || 1))}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="pt-2 border-t border-gray-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-gray-500">
                    <div>
                      {ord.utrNumber && (
                        <span>
                          UTR: <strong className="font-mono text-gray-700">{ord.utrNumber}</strong> •{" "}
                        </span>
                      )}
                      <span>
                        Deliver to: {ord.shippingAddress?.fullName} ({ord.shippingAddress?.city})
                      </span>
                    </div>

                    <a
                      href="tel:+919789688756"
                      className="inline-flex items-center gap-1 text-blue-600 font-bold hover:underline"
                    >
                      <Phone size={12} /> Support
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export default OrdersPage;
