// A settings card that folds: the icon and title stay visible, the fields
// open on demand. The main cards start open, the rest closed, and each
// card remembers whether it was open while the app runs.
import { createSignal, type JSX } from "solid-js";

const [opened, setOpened] = createSignal<Record<string, boolean>>({});

export function Fold(props: { id: string; icon: JSX.Element; title: string; open?: boolean; children: JSX.Element }) {
  const isOpen = () => opened()[props.id] ?? !!props.open;
  return (
    <details class="card glass site-card site-fold" open={isOpen()} onToggle={(e) => { const v = e.currentTarget.open; if (v !== isOpen()) setOpened((o) => ({ ...o, [props.id]: v })); }}>
      <summary>
        <span class="site-fold-icon" aria-hidden="true">{props.icon}</span>
        <h2 class="site-fold-title">{props.title}</h2>
      </summary>
      <div class="site-fold-body">{props.children}</div>
    </details>
  );
}
