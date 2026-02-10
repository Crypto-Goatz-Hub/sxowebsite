"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { getSupabase } from "@/lib/supabase";

interface PriceCacheEntry {
  symbol: string;
  price: number;
  change_24h: number;
  volume_24h: number;
  high_24h: number;
  low_24h: number;
  source: string;
  updated_at: string;
}

interface Prediction {
  id: string;
  symbol: string;
  prediction: string;
  confidence: number;
  price_at_prediction: number;
  price_at_resolution: number | null;
  outcome: string | null;
  created_at: string;
}

const COIN_META: Record<string, { name: string; logo: string }> = {
  BTC: { name: "Bitcoin", logo: "https://assets.coingecko.com/coins/images/1/small/bitcoin.png" },
  ETH: { name: "Ethereum", logo: "https://assets.coingecko.com/coins/images/279/small/ethereum.png" },
  SOL: { name: "Solana", logo: "https://assets.coingecko.com/coins/images/4128/small/solana.png" },
  XRP: { name: "XRP", logo: "https://assets.coingecko.com/coins/images/44/small/xrp-symbol-white-128.png" },
  XLM: { name: "Stellar", logo: "https://assets.coingecko.com/coins/images/100/small/Stellar_symbol_black_RGB.png" },
  ADA: { name: "Cardano", logo: "https://assets.coingecko.com/coins/images/975/small/cardano.png" },
  DOGE: { name: "Dogecoin", logo: "https://assets.coingecko.com/coins/images/5/small/dogecoin.png" },
  SHIB: { name: "Shiba Inu", logo: "https://assets.coingecko.com/coins/images/11939/small/shiba.png" },
  BNB: { name: "BNB", logo: "https://assets.coingecko.com/coins/images/825/small/bnb-icon2_2x.png" },
  USDT: { name: "Tether", logo: "https://assets.coingecko.com/coins/images/325/small/Tether.png" },
};

function formatPrice(price: number) {
  if (price < 0.01) return `$${price.toFixed(8)}`;
  if (price < 1) return `$${price.toFixed(6)}`;
  return `$${price.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
}

function formatVolume(vol: number) {
  if (vol >= 1e9) return `$${(vol / 1e9).toFixed(1)}B`;
  if (vol >= 1e6) return `$${(vol / 1e6).toFixed(1)}M`;
  return `$${vol.toFixed(0)}`;
}

function timeAgo(dateStr: string) {
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  return `${hours}h ago`;
}

/**
 * LiveDashboard - Self-contained live predictions dashboard.
 *
 * Connects directly to the same Supabase instance as the prediction bot.
 * Uses Realtime subscription on live_price_cache for instant price updates.
 * Fetches predictions from crypto_predictions table.
 */
export function LiveDashboard() {
  const [prices, setPrices] = useState<Record<string, PriceCacheEntry>>({});
  const [predictions, setPredictions] = useState<Prediction[]>([]);
  const [stats, setStats] = useState({ total: 0, wins: 0, losses: 0, winRate: 0 });
  const [connected, setConnected] = useState(false);
  const [flashMap, setFlashMap] = useState<Record<string, "up" | "down">>({});
  const prevPrices = useRef<Record<string, number>>({});
  const supabase = getSupabase();

  // Load initial data
  useEffect(() => {
    async function loadData() {
      // Fetch cached prices
      const { data: priceData } = await supabase
        .from("live_price_cache")
        .select("*");

      if (priceData) {
        const map: Record<string, PriceCacheEntry> = {};
        for (const row of priceData) {
          map[row.symbol] = row;
          prevPrices.current[row.symbol] = row.price;
        }
        setPrices(map);
      }

      // Fetch recent predictions
      const { data: predData } = await supabase
        .from("crypto_predictions")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(100);

      if (predData) {
        setPredictions(predData);
        const resolved = predData.filter((p) => p.outcome !== null);
        const wins = resolved.filter((p) => p.outcome === "win").length;
        const losses = resolved.filter((p) => p.outcome === "loss").length;
        setStats({
          total: predData.length,
          wins,
          losses,
          winRate: resolved.length > 0 ? (wins / resolved.length) * 100 : 0,
        });
      }
    }

    loadData();
  }, [supabase]);

  // Realtime price subscription
  useEffect(() => {
    const channel = supabase
      .channel("sxo-live-prices")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "live_price_cache" },
        (payload) => {
          if (payload.new && typeof payload.new === "object" && "symbol" in payload.new) {
            const updated = payload.new as PriceCacheEntry;
            setPrices((prev) => {
              const prevPrice = prev[updated.symbol]?.price;
              if (prevPrice !== undefined && prevPrice !== updated.price) {
                const dir = updated.price > prevPrice ? "up" : "down";
                setFlashMap((f) => ({ ...f, [updated.symbol]: dir }));
                setTimeout(() => {
                  setFlashMap((f) => {
                    const c = { ...f };
                    delete c[updated.symbol];
                    return c;
                  });
                }, 1200);
              }
              prevPrices.current[updated.symbol] = updated.price;
              return { ...prev, [updated.symbol]: updated };
            });
          }
        }
      )
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "crypto_predictions" },
        (payload) => {
          if (payload.new) {
            setPredictions((prev) => [payload.new as Prediction, ...prev].slice(0, 100));
          }
        }
      )
      .subscribe((status) => {
        setConnected(status === "SUBSCRIBED");
      });

    return () => {
      supabase.removeChannel(channel);
    };
  }, [supabase]);

  // Get latest prediction per symbol
  const latestPredictions: Record<string, Prediction> = {};
  for (const pred of predictions) {
    if (!latestPredictions[pred.symbol]) {
      latestPredictions[pred.symbol] = pred;
    }
  }

  const symbols = Object.keys(prices).sort((a, b) => {
    const order = ["BTC", "ETH", "SOL", "XRP", "XLM", "ADA", "DOGE", "SHIB", "BNB", "USDT"];
    return order.indexOf(a) - order.indexOf(b);
  });

  return (
    <div className="max-w-7xl mx-auto px-4 py-6 space-y-8">
      {/* Connection status + Stats bar */}
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div className="flex items-center gap-3">
          <div
            className={`w-3 h-3 rounded-full ${
              connected ? "bg-[var(--color-accent-green)] animate-pulse" : "bg-[var(--color-accent-yellow)]"
            }`}
          />
          <span className="text-sm font-medium text-[var(--color-foreground)]">
            {connected ? "Live Streaming" : "Connecting..."}
          </span>
        </div>

        <div className="flex items-center gap-6 text-sm">
          <div>
            <span className="text-[var(--color-muted-foreground)]">Predictions: </span>
            <span className="font-bold text-[var(--color-foreground)]">{stats.total}</span>
          </div>
          <div>
            <span className="text-[var(--color-muted-foreground)]">Win Rate: </span>
            <span className="font-bold text-[var(--color-primary)]">{stats.winRate.toFixed(1)}%</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[var(--color-accent-green)]">{stats.wins}W</span>
            <span className="text-[var(--color-muted-foreground)]">/</span>
            <span className="text-[var(--color-accent-red)]">{stats.losses}L</span>
          </div>
        </div>
      </div>

      {/* Live Price + Prediction Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-4">
        {symbols.map((sym) => {
          const p = prices[sym];
          const pred = latestPredictions[sym];
          const meta = COIN_META[sym];
          const isUp = p.change_24h >= 0;
          const flash = flashMap[sym];

          return (
            <div
              key={sym}
              className={`rounded-xl border p-4 transition-all duration-300 ${
                flash === "up"
                  ? "bg-[var(--color-accent-green)]/10 border-[var(--color-accent-green)]/50 shadow-[0_0_15px_rgba(34,197,94,0.15)]"
                  : flash === "down"
                  ? "bg-[var(--color-accent-red)]/10 border-[var(--color-accent-red)]/50 shadow-[0_0_15px_rgba(239,68,68,0.15)]"
                  : "bg-[var(--color-card)] border-[var(--color-border)]"
              }`}
            >
              {/* Header */}
              <div className="flex items-center gap-2 mb-3">
                {meta?.logo && (
                  <img
                    src={meta.logo}
                    alt={sym}
                    className="w-7 h-7 rounded-full"
                    crossOrigin="anonymous"
                  />
                )}
                <div>
                  <div className="font-bold text-sm text-[var(--color-foreground)]">{sym}</div>
                  <div className="text-xs text-[var(--color-muted-foreground)]">
                    {meta?.name || sym}
                  </div>
                </div>
              </div>

              {/* Price */}
              <div className="font-mono text-lg font-bold text-[var(--color-foreground)] mb-1">
                {formatPrice(p.price)}
              </div>
              <div
                className={`text-xs font-medium ${
                  isUp ? "text-[var(--color-accent-green)]" : "text-[var(--color-accent-red)]"
                }`}
              >
                {isUp ? "+" : ""}
                {p.change_24h.toFixed(2)}%
              </div>

              {/* Prediction */}
              {pred && (
                <div
                  className={`mt-3 p-2 rounded-lg border text-center ${
                    pred.prediction === "UP"
                      ? "bg-[var(--color-accent-green)]/10 border-[var(--color-accent-green)]/30"
                      : "bg-[var(--color-accent-red)]/10 border-[var(--color-accent-red)]/30"
                  }`}
                >
                  <div
                    className={`text-sm font-black ${
                      pred.prediction === "UP"
                        ? "text-[var(--color-accent-green)]"
                        : "text-[var(--color-accent-red)]"
                    }`}
                  >
                    {pred.prediction === "UP" ? "\u2191" : "\u2193"} {pred.prediction}
                  </div>
                  <div className="text-xs text-[var(--color-muted-foreground)]">
                    {pred.confidence}% conf
                  </div>
                  {pred.outcome && (
                    <div
                      className={`text-xs font-bold mt-1 ${
                        pred.outcome === "win"
                          ? "text-[var(--color-accent-green)]"
                          : "text-[var(--color-accent-red)]"
                      }`}
                    >
                      {pred.outcome === "win" ? "WIN" : "LOSS"}
                    </div>
                  )}
                </div>
              )}

              {/* Volume */}
              {p.volume_24h > 0 && (
                <div className="text-xs text-[var(--color-muted-foreground)] mt-2">
                  Vol: {formatVolume(p.volume_24h)}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Chart Monitor */}
      <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-card)] overflow-hidden">
        <div className="flex items-center gap-3 px-4 py-3 border-b border-[var(--color-border)]">
          <div className="w-3 h-3 rounded-full bg-[var(--color-accent-green)] animate-pulse" />
          <h2 className="font-bold text-sm text-[var(--color-foreground)]">Live Chart Monitor</h2>
          <span className="text-xs text-[var(--color-muted-foreground)]">
            Crypto Terminal &middot; WebSocket streaming
          </span>
        </div>
        <iframe
          src="https://youfiles.herokuapp.com/cryptocurrency/?state=%7B%22folderId%22:%221xO96nC5e_wLTvpALRCb16Xgh1PcwaI2V%22,%22action%22:%22create%22,%22userId%22:%22107606883490672331922%22,%22folderResourceKey%22:%22%22%7D"
          className="w-full h-[400px] border-0"
          sandbox="allow-scripts allow-same-origin allow-popups"
          referrerPolicy="no-referrer"
          loading="lazy"
          title="Live Crypto Terminal"
        />
      </div>

      {/* Prediction History Table */}
      <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-card)] overflow-hidden">
        <div className="px-4 py-3 border-b border-[var(--color-border)]">
          <h2 className="font-bold text-sm text-[var(--color-foreground)]">Recent Predictions</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-[var(--color-muted-foreground)] border-b border-[var(--color-border)]">
                <th className="text-left py-2 px-4">Time</th>
                <th className="text-left py-2 px-4">Asset</th>
                <th className="text-left py-2 px-4">Prediction</th>
                <th className="text-left py-2 px-4">Confidence</th>
                <th className="text-left py-2 px-4">Entry Price</th>
                <th className="text-left py-2 px-4">Exit Price</th>
                <th className="text-left py-2 px-4">Result</th>
              </tr>
            </thead>
            <tbody>
              {predictions.slice(0, 30).map((pred) => (
                <tr
                  key={pred.id}
                  className="border-b border-[var(--color-border)]/30 hover:bg-[var(--color-muted)]/20"
                >
                  <td className="py-2 px-4 text-xs text-[var(--color-muted-foreground)]">
                    {timeAgo(pred.created_at)}
                  </td>
                  <td className="py-2 px-4 font-mono font-bold text-[var(--color-foreground)]">
                    {pred.symbol}
                  </td>
                  <td className="py-2 px-4">
                    <span
                      className={
                        pred.prediction === "UP"
                          ? "text-[var(--color-accent-green)]"
                          : "text-[var(--color-accent-red)]"
                      }
                    >
                      {pred.prediction === "UP" ? "\u2191" : "\u2193"} {pred.prediction}
                    </span>
                  </td>
                  <td className="py-2 px-4 text-[var(--color-foreground)]">{pred.confidence}%</td>
                  <td className="py-2 px-4 font-mono text-[var(--color-foreground)]">
                    {formatPrice(pred.price_at_prediction)}
                  </td>
                  <td className="py-2 px-4 font-mono text-[var(--color-foreground)]">
                    {pred.price_at_resolution
                      ? formatPrice(pred.price_at_resolution)
                      : "-"}
                  </td>
                  <td className="py-2 px-4">
                    {pred.outcome === "win" ? (
                      <span className="px-2 py-0.5 rounded-full bg-[var(--color-accent-green)]/20 text-[var(--color-accent-green)] text-xs font-bold">
                        WIN
                      </span>
                    ) : pred.outcome === "loss" ? (
                      <span className="px-2 py-0.5 rounded-full bg-[var(--color-accent-red)]/20 text-[var(--color-accent-red)] text-xs font-bold">
                        LOSS
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full bg-[var(--color-accent-yellow)]/20 text-[var(--color-accent-yellow)] text-xs font-bold animate-pulse">
                        PENDING
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
