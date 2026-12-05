import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useState, type ReactNode } from "react";

import {
  ApiError,
  refreshAccessToken,
  setAccessToken,
  setSessionExpiredHandler,
} from "../services/api";
import {
  getMe,
  login,
  logout,
  type LoginInput,
  type User,
} from "../services/auth.api";
import { disconnectRealtimeSocket } from "../services/socket";
import { AuthContext, type AuthContextValue } from "./auth";

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<User | null>(null);
  const [status, setStatus] = useState<AuthContextValue["status"]>("loading");

  const clearSession = useCallback(() => {
    disconnectRealtimeSocket();
    setAccessToken(null);
    setUser(null);
    // The next person to sign in must not see cached tickets.
    queryClient.clear();
  }, [queryClient]);

  const restoreSession = useCallback(
    () =>
      refreshAccessToken()
        .then(getMe)
        .then((currentUser) => {
          setUser(currentUser);
          setStatus("ready");
        })
        .catch((error: unknown) => {
          // 401 means nobody is signed in. Anything else is a connection problem.
          const signedOut = error instanceof ApiError && error.status === 401;

          if (signedOut) setAccessToken(null);
          setStatus(signedOut ? "ready" : "error");
        }),
    [],
  );

  useEffect(() => {
    setSessionExpiredHandler(clearSession);
    void restoreSession();
  }, [clearSession, restoreSession]);

  function retry() {
    setStatus("loading");
    void restoreSession();
  }

  async function signIn(input: LoginInput) {
    const session = await login(input);

    disconnectRealtimeSocket();
    queryClient.clear();
    setAccessToken(session.accessToken);
    setUser(session.user);
  }

  async function signOut() {
    await logout();
    clearSession();
  }

  return (
    <AuthContext.Provider value={{ user, status, signIn, signOut, retry }}>
      {children}
    </AuthContext.Provider>
  );
}
