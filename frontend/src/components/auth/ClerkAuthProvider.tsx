import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ClerkProvider } from "@clerk/react";
import { itIT } from "@clerk/localizations";

// Italian UI + our own app name (the Clerk instance was created as "CRM Clienti").
const localization = {
  ...itIT,
  signIn: { ...itIT.signIn, start: { ...itIT.signIn?.start, title: "Accedi a FollowMe", subtitle: "Bentornato! Inserisci i tuoi dati per continuare", titleCombined: "Accedi a FollowMe", subtitleCombined: "Inserisci la tua email per continuare" } },
  signUp: { ...itIT.signUp, start: { ...itIT.signUp?.start, title: "Crea il tuo account FollowMe", subtitle: "Registrati per accedere al team", titleCombined: "Accedi a FollowMe", subtitleCombined: "Inserisci i tuoi dati per continuare" } },
};

const appearance = {
  variables: {
    colorPrimary: "#0284C7",
    colorForeground: "#0F172A",
    fontFamily: "'Plus Jakarta Sans Variable', sans-serif",
    borderRadius: "0.75rem",
  },
};

const BACKEND_URL = "";

interface ClerkConfig {
  enabled: boolean;
  publishable_key: string;
  proxy_url: string;
}

// Starts Clerk from the backend's runtime config, so deploy's live keys need no rebuild.
export default function ClerkAuthProvider({ children }: { children: React.ReactNode }) {
  const navigate = useNavigate();
  const [config, setConfig] = useState<ClerkConfig | null>(null);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const load = async (attempt = 0) => {
      try {
        const cfg = (await (await fetch(`${BACKEND_URL}/api/clerk/config`)).json()) as ClerkConfig;
        if (cfg.enabled) {
          if (!cancelled) setConfig(cfg);
          return;
        }
      } catch (err) {
        console.warn(`[auth] config fetch failed (attempt ${attempt + 1}), retrying`, err);
      }
      if (cancelled) return;
      if (attempt >= 20) {
        setUnavailable(true);
        return;
      }
      setTimeout(() => load(attempt + 1), 1500);
    };
    load();
    return () => {
      cancelled = true;
    };
  }, []);

  if (unavailable)
    return (
      <p data-testid="auth-unavailable" style={{ padding: 24 }}>
        L'accesso non è disponibile in questo momento. Ricarica la pagina per riprovare.
      </p>
    );
  if (!config)
    return (
      <div className="flex min-h-svh items-center justify-center" data-testid="auth-loading">
        <div className="size-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      </div>
    );
  return (
    <ClerkProvider
      publishableKey={config.publishable_key}
      proxyUrl={config.proxy_url || undefined}
      appearance={appearance}
      localization={localization}
      routerPush={(to: string) => navigate(to)}
      routerReplace={(to: string) => navigate(to, { replace: true })}
      signInUrl="/sign-in"
      signUpUrl="/sign-up"
      signInFallbackRedirectUrl="/"
      signUpFallbackRedirectUrl="/"
      afterSignOutUrl="/"
    >
      {children}
    </ClerkProvider>
  );
}
