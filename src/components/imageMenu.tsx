// The menu of an image in a note (right-click or long-press), shared by the
// reading view and the live preview: alignment and size. Every choice is
// written into the note as `![[pic.png|center|300]]`, so the file holds it.
import { AlignCenter, AlignLeft, AlignRight, Maximize2, ZoomIn } from "lucide-solid";
import { t } from "../i18n";
import type { ImgAlign, ImgSpec } from "../lib/images";
import { askText } from "../state/ui";
import type { MenuItem } from "./ContextMenu";

type Change = (fn: (s: ImgSpec) => ImgSpec) => void;

const ALIGN_ICON = { left: <AlignLeft />, center: <AlignCenter />, right: <AlignRight /> };

export function imageMenuItems(spec: ImgSpec, change: Change, zoom?: () => void): MenuItem[] {
  const align = (a: ImgAlign | undefined): MenuItem => ({
    label: a ? t(`img-align-${a}` as "img-align-left") : t("img-align-none"),
    icon: a ? ALIGN_ICON[a] : undefined,
    mark: spec.align === a,
    run: () => change((s) => ({ ...s, align: a })),
  });
  const size = (w: string | undefined, label: string, sep = false): MenuItem => ({
    label, sep, mark: spec.width === w && !(w && spec.height),
    run: () => change((s) => ({ ...s, width: w, height: undefined })),
  });
  return [
    ...(zoom ? [{ label: t("img-zoom"), icon: <ZoomIn />, run: zoom }] : []),
    { ...align("left"), sep: !!zoom }, align("center"), align("right"), align(undefined),
    size("25%", t("img-size-pct", { pct: 25 }), true), size("50%", t("img-size-pct", { pct: 50 })), size("75%", t("img-size-pct", { pct: 75 })), size("100%", t("img-size-full")),
    size(undefined, t("img-size-original")),
    {
      label: t("img-size-custom"), icon: <Maximize2 />,
      run: async () => {
        const v = await askText(t("img-size-custom-hint"), spec.width ? (spec.height ? `${spec.width}x${spec.height}` : spec.width) : "", t("action-save"));
        const m = v && /^\s*(\d{1,5})\s*(%|px)?\s*(?:x\s*(\d{1,5}))?\s*$/i.exec(v);
        if (!m) return;
        change((s) => ({ ...s, width: m[2] === "%" ? `${Math.min(100, Number(m[1]))}%` : m[1], height: m[2] === "%" ? undefined : m[3] }));
      },
    },
  ];
}
