import type { ReactNode } from "react";
import { FinanceWorkspaceView } from "./FinanceWorkspaceView";
import {
  useFinanceWorkspace,
  type WorkspaceControllerOptions,
} from "../hooks/useFinanceWorkspace";

export function FinanceWorkspace({
  fallbackBanner,
  ...options
}: WorkspaceControllerOptions & { fallbackBanner?: ReactNode }) {
  const controller = useFinanceWorkspace(options);
  return (
    <FinanceWorkspaceView
      controller={controller}
      fallbackBanner={fallbackBanner}
    />
  );
}
