// The app loads its language before it draws anything; tests start in English.
import { loadLocale } from "./i18n";

await loadLocale("en");
