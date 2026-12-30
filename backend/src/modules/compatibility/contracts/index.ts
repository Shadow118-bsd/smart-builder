import type { ComponentRecord } from '../../catalog/contracts/index.js';

export type RuleId = 'R1' | 'R2' | 'R3' | 'R4' | 'R5' | 'R6' | 'R7' | 'R8' | 'R9' | 'R10';
export type VerificationStatus = 'VERIFIED' | 'PARTIAL';

export interface BuildAddonInput {
  component: ComponentRecord;
  quantity: number;
}

export interface BuildSlotsInput {
  cpu?: ComponentRecord | null;
  mainboard?: ComponentRecord | null;
  ram?: ComponentRecord | null;
  gpu?: ComponentRecord | null;
  psu?: ComponentRecord | null;
  casePart?: ComponentRecord | null;
  cooler?: ComponentRecord | null;
  ssd?: ComponentRecord | null;
  useIgpu?: boolean;
  addons?: BuildAddonInput[];
  peripherals?: ComponentRecord[];
}

export interface CompatibilityIssue {
  ruleId: RuleId;
  severity: 'ERROR';
  message: string;
}

export interface CompatibilityWarning {
  code:
    | 'WARN_UNKNOWN_TDP'
    | 'WARN_ESTIMATED_BENCHMARK'
    | 'WARN_INCOMPLETE_SLOTS'
    | 'WARN_MONITOR_RES_GPU_MISMATCH'
    | 'WARN_REDUNDANT_WIFI'
    | 'WARN_PSU_HEADROOM_LOW'
    | 'WARN_VRM_CPU_MISMATCH'
    | 'WARN_COOLER_TDP_MISMATCH';
  message: string;
}

export interface CompatibilityCheckOutput {
  isCompatible: boolean;
  verificationStatus: VerificationStatus;
  checkedRules: RuleId[];
  issues: CompatibilityIssue[];
  warnings: CompatibilityWarning[];
}
