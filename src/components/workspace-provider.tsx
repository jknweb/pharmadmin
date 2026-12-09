"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { supabaseBrowser } from "@/lib/supabase/browser";
import type { Workspace } from "@/lib/workspace-types";

type WorkspaceApi = {
  ws: Workspace;
  pharmacyId: string;
  slug: string;
  currency: string;
  branchId: string;
  setBranchId: (id: string) => void;
  can: (permission: string) => boolean;
  canWrite: (permission: string) => boolean;
  reload: () => Promise<void>;
  href: (path?: string) => string;
};

const WorkspaceContext = createContext<WorkspaceApi | null>(null);

export function WorkspaceProvider({ initial, children }: { initial: Workspace; children: ReactNode }) {
  const [ws, setWs] = useState(initial);
  const storageKey = `pharmagest:branch:${initial.pharmacy.id}`;
  const [branchId, setBranchState] = useState(() => initial.branches[0]?.id ?? "");

  useEffect(() => {
    // Restaure la succursale choisie lors de la dernière visite
    const saved = window.localStorage.getItem(storageKey);
    if (saved && ws.branches.some((b) => b.id === saved)) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setBranchState(saved);
    }
  }, [storageKey, ws.branches]);

  const setBranchId = useCallback(
    (id: string) => {
      setBranchState(id);
      window.localStorage.setItem(storageKey, id);
    },
    [storageKey],
  );

  const reload = useCallback(async () => {
    const { data } = await supabaseBrowser().rpc("get_workspace", { p_slug: initial.pharmacy.slug });
    if (data) setWs(data as unknown as Workspace);
  }, [initial.pharmacy.slug]);

  const api = useMemo<WorkspaceApi>(() => {
    const perms = new Set(ws.permissions);
    return {
      ws,
      pharmacyId: ws.pharmacy.id,
      slug: ws.pharmacy.slug,
      currency: ws.pharmacy.base_currency,
      branchId,
      setBranchId,
      can: (p) => perms.has(p),
      canWrite: (p) => ws.writable && perms.has(p),
      reload,
      href: (path = "") => `/${ws.pharmacy.slug}${path}`,
    };
  }, [ws, branchId, setBranchId, reload]);

  return <WorkspaceContext.Provider value={api}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspace(): WorkspaceApi {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error("useWorkspace doit être utilisé dans WorkspaceProvider");
  return ctx;
}
