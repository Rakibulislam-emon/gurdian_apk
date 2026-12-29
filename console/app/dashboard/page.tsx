"use client";

import { DashboardView } from "@/components/dashboard/DashboardView";
import { useDashboard } from "@/components/dashboard/useDashboard";

export default function DashboardPage() {
  const model = useDashboard();
  return <DashboardView {...model} />;
}
