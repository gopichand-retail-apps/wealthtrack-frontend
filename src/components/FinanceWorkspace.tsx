import { FinanceWorkspaceView } from "./FinanceWorkspaceView";
import {
  useFinanceWorkspace,
  type WorkspaceControllerOptions,
} from "../hooks/useFinanceWorkspace";

export function FinanceWorkspace(options: WorkspaceControllerOptions) {
  const controller = useFinanceWorkspace(options);
  return <FinanceWorkspaceView controller={controller} />;
}
