import { Match, Switch, createSignal } from "solid-js";
import { Shell } from "./shell/Shell";
import { Preview } from "./preview/Preview";
import { WorkspaceView } from "./features/workspace/WorkspaceView";
import { FontManagerView } from "./features/fonts/FontManagerView";
import { ModelsChatView } from "./features/models/ModelsChatView";
import { AgentModeView } from "./features/agent/AgentModeView";
import { PrivacySecurityView } from "./features/privacy/PrivacySecurityView";
import type { StudioView } from "./state/types";

export function App() {
  const [activeView, setActiveView] = createSignal<StudioView>("workspace");

  return (
    <Shell activeView={activeView()} onSelectView={setActiveView}>
      <Switch fallback={<WorkspaceView />}>
        <Match when={activeView() === "workspace"}>
          <WorkspaceView />
        </Match>
        <Match when={activeView() === "fonts"}>
          <FontManagerView />
        </Match>
        <Match when={activeView() === "models"}>
          <ModelsChatView />
        </Match>
        <Match when={activeView() === "agent"}>
          <AgentModeView />
        </Match>
        <Match when={activeView() === "privacy"}>
          <PrivacySecurityView />
        </Match>
        <Match when={activeView() === "settings"}>
          <Preview />
        </Match>
      </Switch>
    </Shell>
  );
}
