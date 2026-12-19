"use client";

import { useEffect, useState } from "react";
import apiClient from "@/shared/lib/apiClient";
import { getSocket } from "@/shared/lib/socket";

export interface FeatureToggles {
  site_wide?: boolean;
  competitions?: boolean;
  challenges?: boolean;
  learning_paths?: boolean;
  writeups?: boolean;
  dashboard?: boolean;
  teams?: boolean;
  secure_coding?: boolean;
  skill_gap?: boolean;
  challenge_instances?: boolean;
  challenge_solves?: boolean;
  team_invites?: boolean;
  team_management?: boolean;
  team_scoreboard?: boolean;
  notepad?: boolean;
  profile_heatmap?: boolean;
}

export interface MaintenanceConfig {
  enabled: boolean;
  template: string;
  customTitle: string;
  customMessage: string;
  estimatedEndTime: string;
  disabledPages?: Record<string, boolean>;
}

export interface FeatureStatePayload {
  features: FeatureToggles;
  maintenanceConfig: MaintenanceConfig;
}

const DEFAULT_FEATURES: FeatureToggles = {
  site_wide: true,
  competitions: true,
  challenges: true,
  learning_paths: true,
  writeups: true,
  dashboard: true,
  teams: true,
  secure_coding: true,
  skill_gap: true,
  challenge_instances: false,
  challenge_solves: false,
  team_invites: false,
  team_management: false,
  team_scoreboard: false,
  notepad: false,
  profile_heatmap: false,
};

const DEFAULT_MAINTENANCE_CONFIG: MaintenanceConfig = {
  enabled: false,
  template: "tactical",
  customTitle: "The Site/Page is Under Construction",
  customMessage: "Our engineering team is carrying out scheduled upgrades to platform infrastructure. Access will be restored shortly.",
  estimatedEndTime: "",
};

let cachedState: FeatureStatePayload = {
  features: DEFAULT_FEATURES,
  maintenanceConfig: DEFAULT_MAINTENANCE_CONFIG,
};

let listeners: Array<(s: FeatureStatePayload) => void> = [];
let initialFetchDone = false;

function notifyListeners(state: FeatureStatePayload) {
  cachedState = state;
  listeners.forEach((fn) => fn(state));
}

if (typeof window !== "undefined") {
  apiClient
    .get("/api/features")
    .then(({ data }) => {
      const payload: FeatureStatePayload = {
        features: { ...DEFAULT_FEATURES, ...(data.features || data) },
        maintenanceConfig: { ...DEFAULT_MAINTENANCE_CONFIG, ...(data.maintenanceConfig || {}) },
      };
      initialFetchDone = true;
      notifyListeners(payload);
    })
    .catch(() => {
      initialFetchDone = true;
    });

  try {
    const socket = getSocket();
    if (socket) {
      socket.on("features:updated", (data: any) => {
        const updatedFeatures = data.features ? { ...cachedState.features, ...data.features } : cachedState.features;
        const updatedMaintenance = data.maintenanceConfig ? { ...cachedState.maintenanceConfig, ...data.maintenanceConfig } : cachedState.maintenanceConfig;
        
        notifyListeners({
          features: updatedFeatures,
          maintenanceConfig: updatedMaintenance,
        });
      });
    }
  } catch (err) {
    console.error("Failed to connect socket in useFeatures:", err);
  }
}

export function useFeatures(): FeatureToggles {
  const { features } = useFeaturesState();
  return features;
}

export function useFeaturesState(): { features: FeatureToggles; maintenanceConfig: MaintenanceConfig; loading: boolean } {
  const [state, setState] = useState<FeatureStatePayload>(cachedState);
  const [loading, setLoading] = useState(!initialFetchDone);

  useEffect(() => {
    const handleUpdate = (s: FeatureStatePayload) => {
      setState(s);
      setLoading(false);
    };
    listeners.push(handleUpdate);

    if (initialFetchDone) {
      setTimeout(() => {
        setState(cachedState);
        setLoading(false);
      }, 0);
    } else {
      apiClient
        .get("/api/features")
        .then(({ data }) => {
          const payload: FeatureStatePayload = {
            features: { ...DEFAULT_FEATURES, ...(data.features || data) },
            maintenanceConfig: { ...DEFAULT_MAINTENANCE_CONFIG, ...(data.maintenanceConfig || {}) },
          };
          notifyListeners(payload);
          setLoading(false);
        })
        .catch(() => {
          setLoading(false);
        });
    }

    return () => {
      listeners = listeners.filter((fn) => fn !== handleUpdate);
    };
  }, []);

  return { features: state.features, maintenanceConfig: state.maintenanceConfig, loading };
}

export function isFeatureEnabled(featureName: keyof FeatureToggles): boolean {
  return cachedState.features ? cachedState.features[featureName] !== false : true;
}
