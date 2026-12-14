import type { ComponentCategory } from '../../catalog/contracts/index.js';

export type ToolName =
  | 'getBuildSnapshot'
  | 'getBuildEvaluation'
  | 'revalidateBuild'
  | 'checkComponentReplacement'
  | 'findCompatibleReplacements'
  | 'reoptimizeBuild'
  | 'compareBuilds';

export type ToolTier = 'READ' | 'PROPOSE';

export type QuickActionType =
  | 'REVALIDATE_BUILD'
  | 'GET_EVALUATION'
  | 'FIND_REPLACEMENTS'
  | 'REOPTIMIZE_MIN_NOISE'
  | 'REOPTIMIZE_MAX_UPGRADE'
  | 'COMPARE_BUILDS';

export interface ProposedChangeCard {
  type: 'REPLACEMENT' | 'REOPTIMIZE';
  title: string;
  summary: string;
  targetSlot?: ComponentCategory;
  replacementComponentId?: string;
  replacementComponentName?: string;
  priceDeltaVnd: number;
  newTotalPriceVnd: number;
  newPerfScore?: number;
  newOverallScore?: number;
  confirmationToken: string;
}

export interface ActionableChatResponse {
  conversationId: string;
  routeUsed: 'INTENT_ROUTER_ACTION' | 'INTENT_ROUTER_FAST_PATH' | 'AGENT_ORCHESTRATOR';
  llmCallsCount: number;
  stepsExecuted: number;
  loopAborted: boolean;
  replyText: string;
  proposals: ProposedChangeCard[];
  warnings: string[];
}
