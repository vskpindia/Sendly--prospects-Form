"use client";

import { useEffect, useRef, useCallback } from "react";
import type { FraudChallengeProvider } from "@sendly/shared";

export interface FraudChallengeFieldProps {
  provider?: FraudChallengeProvider;
}

export default function FraudChallengeField({
  provider = "turnstile"
}: FraudChallengeFieldProps) {
  const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim();
  const containerRef = useRef<HTMLDivElement>(null);
  const widgetIdRef = useRef<string | null>(null);

  const renderWidget = useCallback(() => {
    const win = window as unknown as {
      turnstile?: {
        render: (el: HTMLElement, opts: Record<string, unknown>) => string;
        remove: (id: string) => void;
      };
    };

    if (!win.turnstile || !containerRef.current || !siteKey) return;
    if (widgetIdRef.current !== null) return;

    widgetIdRef.current = win.turnstile.render(containerRef.current, {
      sitekey: siteKey,
      "response-field-name": "challengeToken",
      "response-field": true,
    });
  }, [siteKey]);

  useEffect(() => {
    if (provider !== "turnstile" || !siteKey) return;

    const SCRIPT_ID = "cf-turnstile-script";

    if (document.getElementById(SCRIPT_ID)) {
      renderWidget();
      return;
    }

    const script = document.createElement("script");
    script.id = SCRIPT_ID;
    script.src =
      "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.async = true;
    script.defer = true;
    script.onload = () => renderWidget();
    document.head.appendChild(script);

    return () => {
      const win = window as unknown as {
        turnstile?: { remove: (id: string) => void };
      };
      if (widgetIdRef.current && win.turnstile) {
        win.turnstile.remove(widgetIdRef.current);
        widgetIdRef.current = null;
      }
    };
  }, [provider, siteKey, renderWidget]);

  if (provider !== "turnstile" || !siteKey) {
    return (
      <div className="challenge-field" data-testid="fraud-challenge-field">
        <label htmlFor="challengeToken">Verification</label>
        <input
          id="challengeToken"
          name="challengeToken"
          type="text"
          placeholder={`${provider} challenge token`}
          autoComplete="off"
          required
        />
        <p className="challenge-copy">Fraud protection is enabled for this form.</p>
      </div>
    );
  }

  return (
    <div className="challenge-field" data-testid="fraud-challenge-field">
      <label htmlFor="challengeToken">Verification</label>
      <div ref={containerRef} style={{ minHeight: 65 }} />
      <p className="challenge-copy">Fraud protection is enabled for this form.</p>
    </div>
  );
}
