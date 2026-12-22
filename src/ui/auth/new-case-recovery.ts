import { createContext, type MutableRefObject } from "react";
import type { NewCaseDraft } from "../cases/new-case-wizard";

// The mounted wizard is the only writer. This slot never leaves the tab.
export const NewCaseRecovery = createContext<{
  capture: MutableRefObject<NewCaseDraft | null>;
  restored: NewCaseDraft | null;
  consumed: () => void;
} | null>(null);
