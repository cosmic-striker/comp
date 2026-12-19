"use client";

import React from "react";
import { MaintenanceMode } from "./MaintenanceMode";
import { useFeaturesState } from "@/shared/lib/useFeatures";

interface Props {
  featureName: string;
}

export function FeatureDisabled({ featureName }: Props) {
  const { maintenanceConfig } = useFeaturesState();

  return (
    <MaintenanceMode
      pageName={featureName}
      title={maintenanceConfig?.customTitle || `${featureName} is Under Construction`}
      message={maintenanceConfig?.customMessage || "Our engineering team is carrying out scheduled upgrades to platform infrastructure. Access will be restored shortly."}
      template={maintenanceConfig?.template || "tactical"}
      estimatedEndTime={maintenanceConfig?.estimatedEndTime}
    />
  );
}
