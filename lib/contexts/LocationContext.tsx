"use client";

import React, { createContext, useContext, useState, useEffect } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "@/lib/db";
import { createClient } from "@/lib/supabase/client";
import { getOfflineSession } from "@/lib/offline";

interface LocationContextType {
  activeLocationId: string | null;
  setActiveLocationId: (id: string) => void;
  isLoading: boolean;
}

const LocationContext = createContext<LocationContextType | undefined>(undefined);

export function LocationProvider({ children }: { children: React.ReactNode }) {
  const [activeLocationId, setActiveLocationId] = useState<string | null>(() => {
    if (typeof window !== "undefined") {
      return localStorage.getItem("sokoo_active_location");
    }
    return null;
  });

  const defaultLocation = useLiveQuery(async () => {
    const allLocs = await db.locations.toArray();
    if (allLocs.length === 0) return null;

    // 1. Check cached offline session first (zero network call, works 100% offline!)
    const cached = getOfflineSession();
    if (cached?.locationId) {
      const assigned = allLocs.find((l) => l.id === cached.locationId);
      if (assigned) return assigned;
    }

    // 2. If online and no cached location yet, check Supabase session
    if (typeof navigator !== "undefined" && navigator.onLine) {
      try {
        const supabase = createClient();
        const { data } = await supabase.auth.getSession();
        if (data.session) {
          const userId = data.session.user.id;
          const member = await db.teamMembers.get(userId);
          if (member?.location) {
            const assignedLoc = allLocs.find((l) => l.id === member.location);
            if (assignedLoc) return assignedLoc;
          }
        }
      } catch {}
    }

    const mainLoc = allLocs.find((l) => l.isMain === true || (l.isMain as any) === 1);
    if (mainLoc) return mainLoc;

    return allLocs[0];
  });

  const allLocations = useLiveQuery(() => db.locations.toArray()) || [];
  const isLoading = defaultLocation === undefined;

  useEffect(() => {
    if (!defaultLocation) return;

    // Ensure saved location still exists in local DB; otherwise switch to defaultLocation
    if (activeLocationId) {
      const exists = allLocations.some((l) => l.id === activeLocationId);
      if (!exists && allLocations.length > 0) {
        setActiveLocationId(defaultLocation.id);
        localStorage.setItem("sokoo_active_location", defaultLocation.id);
      }
    } else {
      setActiveLocationId(defaultLocation.id);
      localStorage.setItem("sokoo_active_location", defaultLocation.id);
    }
  }, [defaultLocation, activeLocationId, allLocations]);

  const handleSetActiveLocation = (id: string) => {
    setActiveLocationId(id);
    localStorage.setItem("sokoo_active_location", id);
  };

  return (
    <LocationContext.Provider
      value={{ activeLocationId, setActiveLocationId: handleSetActiveLocation, isLoading }}
    >
      {children}
    </LocationContext.Provider>
  );
}

export function useLocation() {
  const context = useContext(LocationContext);
  if (context === undefined) {
    throw new Error("useLocation must be used within a LocationProvider");
  }
  return context;
}
