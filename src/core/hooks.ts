/* Hooks let the core tell other parts of the app what happened without importing them
   (which would make import cycles): the activity log listens to evidence, for one. */
import type { Evidence, Path } from "./types";

export const Hooks = {
  evidence: null as null | ((p: Path, e: Evidence) => void),
};
