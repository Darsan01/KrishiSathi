import { useFocusEffect } from "expo-router";
import React, { useCallback, useMemo, useState } from "react";
import type { Product } from "@chiya/shared-types";
import { Body, Card, Chip, ChipRow, Empty, ErrorBox, Loading, Notice, PrimaryButton, Screen, SectionTitle, SoftButton } from "../src/components";
import { useApp } from "../src/context";

interface Order {
  id: string;
  status?: string;
  total?: number | string;
  total_amount?: number | string;
  created_at?: string;
  items?: Array<{ product_id?: string; name?: string; quantity?: number; price?: number | string }>;
}

function asArray<T>(data: unknown, keys: string[]): T[] {
  if (Array.isArray(data)) return data as T[];
  if (data && typeof data === "object") {
    const obj = data as Record<string, unknown>;
    for (const key of keys) if (Array.isArray(obj[key])) return obj[key] as T[];
  }
  return [];
}

export default function MarketplaceScreen() {
  const { t, api } = useApp();
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [cart, setCart] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const [productRows, orderRows] = await Promise.all([
        api.raw<unknown>("/products"),
        api.raw<unknown>("/orders").catch(() => []),
      ]);
      setProducts(asArray<Product>(productRows, ["products", "items"]));
      setOrders(asArray<Order>(orderRows, ["orders", "items"]));
    } catch {
      setError(t("common.api_unreachable"));
    } finally { setLoading(false); }
  }, [api, t]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const cartItems = useMemo(
    () => products.filter((p) => (cart[p.id] ?? 0) > 0)
      .map((p) => ({ product: p, quantity: cart[p.id] })),
    [products, cart],
  );
  const total = cartItems.reduce(
    (sum, { product, quantity }) => sum + Number(product.price ?? 0) * quantity, 0);

  function setQty(id: string, qty: number) {
    setCart((prev) => {
      const next = { ...prev };
      if (qty <= 0) delete next[id]; else next[id] = qty;
      return next;
    });
  }

  async function placeOrder() {
    if (cartItems.length === 0) return;
    setBusy(true); setError(null); setMessage(null);
    try {
      await api.raw("/orders", {
        method: "POST",
        body: JSON.stringify({
          items: cartItems.map(({ product, quantity }) => ({ product_id: product.id, quantity })),
        }),
      });
      setCart({});
      setMessage(t("common.success_saved"));
      await load();
    } catch { setError(t("common.error")); } finally { setBusy(false); }
  }

  return (
    <Screen title={t("marketplace.title")} refreshing={loading} onRefresh={load}>
      <Notice message={t("marketplace.payment_note")} />
      {message ? <Notice message={message} /> : null}
      {loading && products.length === 0 ? <Loading /> : null}
      {error ? <ErrorBox message={error} onRetry={load} /> : null}
      {!loading && products.length === 0 ? <Empty message={t("marketplace.empty")} /> : null}
      {products.map((product) => (
        <Card key={product.id}>
          <SectionTitle>{product.name}</SectionTitle>
          {product.category ? <Body muted>{product.category}</Body> : null}
          {product.description ? <Body>{product.description}</Body> : null}
          <ChipRow>
            {product.price != null ? <Chip label={`${t("marketplace.price")}: ${product.price}`} /> : null}
            <Chip label={`${t("common.add")} +`} onPress={() => setQty(product.id, (cart[product.id] ?? 0) + 1)} />
          </ChipRow>
        </Card>
      ))}

      <SectionTitle>{t("marketplace.title")}</SectionTitle>
      <Card>
        {cartItems.length === 0 ? <Body muted>{t("common.empty")}</Body> : (
          <>
            {cartItems.map(({ product, quantity }) => (
              <ChipRow key={product.id}>
                <Chip label={`${product.name} × ${quantity}`} />
                <Chip label="−" onPress={() => setQty(product.id, quantity - 1)} />
                <Chip label="+" onPress={() => setQty(product.id, quantity + 1)} />
              </ChipRow>
            ))}
            <Body>{t("marketplace.price")}: {total}</Body>
            <PrimaryButton label={t("common.submit")} onPress={placeOrder} busy={busy} />
          </>
        )}
      </Card>

      <SectionTitle>{t("expert.my_requests")}</SectionTitle>
      {orders.length === 0 ? <Empty message={t("common.empty")} /> : orders.map((order) => (
        <Card key={order.id}>
          <Body>{order.id}</Body>
          <ChipRow>
            {order.status ? <Chip label={`${t("common.status")}: ${order.status}`} /> : null}
            {(order.total ?? order.total_amount) != null ? (
              <Chip label={`${t("marketplace.price")}: ${order.total ?? order.total_amount}`} />
            ) : null}
          </ChipRow>
          {order.items?.map((item, i) => (
            <Body key={i} muted>{item.name ?? item.product_id} × {item.quantity ?? 1}</Body>
          ))}
          {order.created_at ? <Body muted>{new Date(order.created_at).toLocaleString()}</Body> : null}
        </Card>
      ))}
      <SoftButton label={t("common.refresh")} onPress={load} />
    </Screen>
  );
}
