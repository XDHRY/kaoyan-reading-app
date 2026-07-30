import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { trpc } from "@/providers/trpc";

export interface SessionUser {
  id: number;
  name: string;
}

interface UserCtx {
  user: SessionUser | null;
  users: SessionUser[];
  ready: boolean;
  select: (u: SessionUser) => void;
  createAndSelect: (name: string) => Promise<SessionUser>;
  logout: () => void;
}

const Ctx = createContext<UserCtx | null>(null);
const STORAGE_KEY = "ky_reading_user";

export function UserProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [users, setUsers] = useState<SessionUser[]>([]);
  const [ready, setReady] = useState(false);
  const utils = trpc.useUtils();
  const { data } = trpc.user.list.useQuery();

  useEffect(() => {
    if (!data) return;
    const list = data.map((u) => ({ id: u.id, name: u.name }));
    setUsers(list);
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      try {
        const saved = JSON.parse(raw) as SessionUser;
        const found = list.find((u) => u.id === saved.id);
        setUser(found ?? null);
      } catch {
        setUser(null);
      }
    }
    setReady(true);
  }, [data]);

  const select = (u: SessionUser) => {
    setUser(u);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(u));
  };

  const createAndSelect = async (name: string) => {
    const created = await utils.client.user.create.mutate({ name });
    const u = { id: created!.id, name: created!.name };
    setUsers((prev) => (prev.some((x) => x.id === u.id) ? prev : [...prev, u]));
    select(u);
    return u;
  };

  const logout = () => {
    setUser(null);
    localStorage.removeItem(STORAGE_KEY);
  };

  return (
    <Ctx.Provider value={{ user, users, ready, select, createAndSelect, logout }}>
      {children}
    </Ctx.Provider>
  );
}

export function useUser(): UserCtx {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useUser must be used within UserProvider");
  return ctx;
}
