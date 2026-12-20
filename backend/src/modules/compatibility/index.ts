export * from './domain/compatibility-engine.js';
export { createCompatibilityRouter, type CompatibilityRouterDeps } from './presentation/compatibility.routes.js';
export type {
  BuildAddonInput,
  BuildSlotsInput,
  CompatibilityCheckOutput,
  CompatibilityIssue,
  CompatibilityWarning,
  RuleId,
  VerificationStatus,
} from './contracts/index.js';
