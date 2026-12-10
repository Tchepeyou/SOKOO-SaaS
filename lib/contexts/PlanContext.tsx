"use client";

import React, { createContext, useContext, useEffect, useState } from "react";
import { getOfflineSession } from "@/lib/offline";
import {
  PLAN_ENTITLEMENTS_MAP,
  resolvePlanFromOfflineSession,
  type PlanEntitlements,
} from "@/lib/plans";

interface PlanContextValue {
  entitlements: PlanEntitlements;
  refreshPlan: () => void;
}

const PlanContext = createContext<PlanContextValue>({
  entitlements: PLAN_ENTITLEMENTS_MAP.trial,
  refreshPlan: () => {},
});

export function PlanProvider({ children }: { children: React.ReactNode }) {
  const [entitlements, setEntitlements] = useState<PlanEntitlements>(PLAN_ENTITLEMENTS_MAP.trial);

  const refreshPlan = () => {
    const cached = getOfflineSession();
    setEntitlements(resolvePlanFromOfflineSession(cached));
  };

  useEffect(() => {
    refreshPlan();

    const handleSessionUpdated = () => refreshPlan();
    const handleStorage = (e: StorageEvent) => {
      if (!e.key || e.key === "sokoo_offline_session_v1") {
        refreshPlan();
      }
    };

    window.addEventListener("sokoo:session-updated", handleSessionUpdated);
    window.addEventListener("sokoo:synced", handleSessionUpdated);
    window.addEventListener("storage", handleStorage);

    return () => {
      window.removeEventListener("sokoo:session-updated", handleSessionUpdated);
      window.removeEventListener("sokoo:synced", handleSessionUpdated);
      window.removeEventListener("storage", handleStorage);
    };
  }, []);

  return (
    <PlanContext.Provider value={{ entitlements, refreshPlan }}>
      {children}
    </PlanContext.Provider>
  );
}

export function usePlan() {
  return useContext(PlanContext);
}
