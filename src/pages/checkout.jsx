import { motion } from "framer-motion";
import { useMemo, useState } from "react";
import { CheckoutEmptyState } from "@/components/checkout/CheckoutEmptyState";
import { CheckoutForm } from "@/components/checkout/CheckoutForm";
import { CheckoutSuccess } from "@/components/checkout/CheckoutSuccess";
import { Seo } from "@/components/Seo";
import { useCustomer } from "@/context/CustomerContext";
import { useShop } from "@/context/ShopContext";
import { fadeUp, staggerContainer } from "@/lib/motion";

export default function CheckoutPage() {
  const { session, profile, addresses, refresh } = useCustomer();
  const { cart, subtotal, freeShippingThreshold, clearCart } = useShop();
  const [formOverrides, setFormOverrides] = useState({});
  const [payment, setPayment] = useState("card");
  const [delivery, setDelivery] = useState("standard");
  const [order, setOrder] = useState(null);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const defaultAddr = useMemo(
    () => addresses.find((a) => a.isDefault) || addresses[0],
    [addresses],
  );

  const form = useMemo(
    () => ({
      name: formOverrides.name ?? (session ? defaultAddr?.name || profile?.name || "" : ""),
      email: formOverrides.email ?? (session ? profile?.email || "" : ""),
      phone: formOverrides.phone ?? (session ? defaultAddr?.phone || profile?.phone || "" : ""),
      address: formOverrides.address ?? (session ? defaultAddr?.address || "" : ""),
      city: formOverrides.city ?? (session ? defaultAddr?.city || "Dhaka" : "Dhaka"),
      note: formOverrides.note ?? "",
    }),
    [formOverrides, session, defaultAddr, profile],
  );

  const shipping = useMemo(() => {
    if (subtotal >= freeShippingThreshold || subtotal === 0) return 0;
    return delivery === "express" ? 320 : 180;
  }, [delivery, freeShippingThreshold, subtotal]);

  const total = subtotal + shipping;

  const updateField = (field, value) => {
    setFormOverrides((current) => ({ ...current, [field]: value }));
  };

  const placeOrder = async (event) => {
    event.preventDefault();
    if (submitting) return;

    if (cart.length === 0) {
      setError("Your bag is empty");
      return;
    }

    const requiredFields = ["name", "email", "phone", "address", "city"];
    const missingField = requiredFields.find((field) => !form[field].trim());

    if (missingField) {
      setError("Please complete your delivery details");
      return;
    }

    setSubmitting(true);
    setError("");
    try {
      const response = await fetch("/api/orders", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contact: form,
          payment,
          delivery,
          lines: cart.map((line) => ({
            productId: line.productId,
            size: line.size,
            color: line.color,
            quantity: line.quantity,
          })),
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.message || "Could not place order. Please try again.");
      }

      setOrder(data);
      clearCart();
      if (session) {
        await refresh();
      }
    } catch (err) {
      setError(err?.message || "Could not place order. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  if (order) {
    return (
      <>
        <Seo
          title="Order Confirmed"
          description="Your Noska order confirmation."
          canonicalPath="/checkout"
          noindex
        />
        <CheckoutSuccess order={order} />
      </>
    );
  }

  return (
    <>
      <Seo
        title="Checkout"
        description="Securely place your Noska dress order with delivery and payment options."
        canonicalPath="/checkout"
        noindex
      />

      <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <motion.div initial="hidden" animate="show" variants={staggerContainer}>
          <motion.p className="text-sm font-semibold text-[#231f20]" variants={fadeUp}>
            Checkout
          </motion.p>
          <motion.h1 className="mt-2 text-4xl font-semibold" variants={fadeUp}>
            Secure your edit
          </motion.h1>
        </motion.div>

        {cart.length === 0 ? (
          <CheckoutEmptyState />
        ) : (
          <CheckoutForm
            cart={cart}
            delivery={delivery}
            error={error}
            form={form}
            freeShippingThreshold={freeShippingThreshold}
            payment={payment}
            placeOrder={placeOrder}
            setDelivery={setDelivery}
            setPayment={setPayment}
            shipping={shipping}
            submitting={submitting}
            subtotal={subtotal}
            total={total}
            updateField={updateField}
          />
        )}
      </section>
    </>
  );
}
