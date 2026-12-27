import { enabledModules } from "./modules";
import { settings } from "./settings";
import type { ModuleId } from "./types";

/** Is a feature on with the settings as they are now? */
export const moduleIsOn = (id: ModuleId): boolean => enabledModules(settings.experienceLevel, settings.moduleOverrides).has(id);
