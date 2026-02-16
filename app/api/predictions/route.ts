import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

/**
 * GET /api/predictions
 * Server-side API that reads prediction data from Supabase.
 * Provides a REST endpoint for external consumers.
 *
 * Query params:
 *   symbol - filter by symbol (e.g., BTC)
 *   limit - max results (default 50)
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const symbol = url.searchParams.get("symbol");
  const limit = parseInt(url.searchParams.get("limit") || "50", 10);

  // Use the service-role key on the server so we bypass RLS when needed
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );

  try {
    // Fetch prices
    const { data: priceData } = await supabase
      .from("live_price_cache")
      .select("*");

    // Fetch predictions
    let query = supabase
      .from("crypto_predictions")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(Math.min(limit, 200));

    if (symbol) {
      query = query.eq("symbol", symbol.toUpperCase());
    }

    const { data: predictions } = await query;

    // Calculate stats
    const resolved = (predictions || []).filter((p) => p.outcome !== null);
    const wins = resolved.filter((p) => p.outcome === "win").length;

    return NextResponse.json({
      prices: priceData || [],
      predictions: predictions || [],
      stats: {
        total: predictions?.length || 0,
        wins,
        losses: resolved.length - wins,
        winRate: resolved.length > 0 ? ((wins / resolved.length) * 100).toFixed(1) : "0.0",
      },
      timestamp: Date.now(),
    });
  } catch (error) {
    return NextResponse.json(
      { error: "Failed to fetch data" },
      { status: 500 }
    );
  }
}
