// Icon and colour chosen for a property name, for the whole vault; without one the type's icon shows.
import { vaultDoc } from "./persist";

export type PropLook = { icon?: string; color?: string };
export const propLooks = vaultDoc<Record<string, PropLook>>("prop-icons", () => ({}));
