"use client";

import { useEffect, useState, useCallback } from "react";
import { getSupabase } from "@/lib/supabase";
import { LiveDashboard } from "@/components/live-dashboard";

export default function HomePage() {
  return (
    <main className="min-h-screen bg-[var(--color-background)]">
      {/* Header */}
      <header className="border-b border-[var(--color-border)] bg-[var(--color-card)]/80 backdrop-blur-sm sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[var(--color-primary)] flex items-center justify-center font-black text-white text-lg">
              J
            </div>
            <div>
              <h1 className="text-xl font-black text-[var(--color-foreground)]">
                JAX Live Predictions
              </h1>
              <p className="text-xs text-[var(--color-muted-foreground)]">
                AI-Powered Crypto Forecasting
              </p>
            </div>
          </div>
          <a
            href="https://cryptogoatz.com/dashboard"
            target="_blank"
            rel="noopener noreferrer"
            className="px-4 py-2 rounded-lg bg-[var(--color-primary)] text-white text-sm font-medium hover:opacity-90 transition-opacity"
          >
            Full Dashboard
          </a>
        </div>
      </header>

      {/* Live Dashboard */}
      <LiveDashboard />

      {/* Footer */}
      <footer className="border-t border-[var(--color-border)] py-8 mt-12">
        <div className="max-w-7xl mx-auto px-4 text-center">
          <p className="text-sm text-[var(--color-muted-foreground)]">
            JAX is an autonomous AI prediction system. All predictions are recorded with
            timestamps and verified against actual market movements. Not financial advice.
          </p>
          <p className="text-xs text-[var(--color-muted-foreground)] mt-2">
            Powered by Crypto Goatz | Data from CoinCap, DefiLlama, OKX
          </p>
        </div>
      </footer>
    </main>
  );
}
