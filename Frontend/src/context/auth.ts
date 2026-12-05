import { createContext, useContext } from "react";

import type { LoginInput, User } from "../services/auth.api";

export type AuthContextValue = {
  user: User | null;
  status: "loading" | "ready" | "error";
  signIn: (input: LoginInput) => Promise<void>;
  signOut: () => Promise<void>;
  retry: () => void;
};

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth() {
  const value = useContext(AuthContext);

  if (!value) throw new Error("useAuth must be used inside AuthProvider.");

  return value;
}
