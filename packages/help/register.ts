/**
 * Lightweight entry for plugins that only need registerHelpDir.
 * Avoids pulling the full help command surface into dependents.
 */
export { bustCache, registerHelpDir } from "./src/providers/file.ts";
