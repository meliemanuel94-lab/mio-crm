import { useEffect } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { useAuth } from "@clerk/react";
import { Toaster } from "@/components/ui/sonner";
import ClerkAuthProvider from "@/components/auth/ClerkAuthProvider";
import AppShell from "@/components/AppShell";
import AuthPage from "@/pages/AuthPage";
import Clients from "@/pages/Clients";
import ClientDetail from "@/pages/ClientDetail";
import Expiring from "@/pages/Expiring";
import Team from "@/pages/Team";
import Stats from "@/pages/Stats";
import { setTokenGetter } from "@/lib/api";
import { queryClient } from "@/lib/queryClient";

function Protected() {
  const { isLoaded, isSignedIn, getToken } = useAuth();
  // Set during render so children's first queries already carry the Bearer token.
  setTokenGetter(isSignedIn ? () => getToken() : null);
  useEffect(() => {
    if (isLoaded && !isSignedIn) queryClient.clear(); // never leak a previous account's cache
  }, [isLoaded, isSignedIn]);
  if (!isLoaded)
    return (
      <div className="flex min-h-svh items-center justify-center" data-testid="app-loading">
        <div className="size-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      </div>
    );
  if (!isSignedIn) return <Navigate to="/sign-in" replace />;
  return <AppShell />;
}

export default function App() {
  return (
    <ClerkAuthProvider>
      <Routes>
        <Route path="/sign-in/*" element={<AuthPage mode="sign-in" />} />
        <Route path="/sign-up/*" element={<AuthPage mode="sign-up" />} />
        <Route element={<Protected />}>
          <Route path="/" element={<Clients />} />
          <Route path="/clienti/:id" element={<ClientDetail />} />
          <Route path="/scadenze" element={<Expiring />} />
          <Route path="/andamento" element={<Stats />} />
          <Route path="/team" element={<Team />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <Toaster richColors position="bottom-right" offset={{ bottom: 96 }} />
    </ClerkAuthProvider>
  );
}
