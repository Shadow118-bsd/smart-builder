import crypto from 'node:crypto';
import { env } from '../../../shared/infrastructure/env.js';
import type { Quantities } from '../../../shared/utils/core-quantity.js';
import {
  getCategorySlotGroup,
  type ComponentRecord,
  type CoreComponentCategory,
} from '../../catalog/contracts/index.js';
import type { BuildAddonInput, CompatibilityCheckOutput } from '../../compatibility/index.js';
import type { ObjectivePolicy, ScoreBreakdown } from '../../scoring/index.js';
import type { BuildSlotSnapshot, BuildSnapshotDto } from '../contracts/index.js';

export function formatSpecSummary(part: ComponentRecord): string {
  switch (part.category) {
    case 'CPU':
      return [
        part.socket,
        part.tdpWatts ? `${part.tdpWatts}W TDP` : null,
        part.hasIntegratedGpu ? 'Tích hợp iGPU' : null,
      ]
        .filter(Boolean)
        .join(' · ');
    case 'MAINBOARD':
      return [
        part.socket,
        part.ramType,
        part.formFactor,
        part.hasIntegratedWifi ? 'Wi-Fi tích hợp' : null,
      ]
        .filter(Boolean)
        .join(' · ');
    case 'RAM':
      return [
        part.ramCapacityGb ? `${part.ramCapacityGb}GB` : null,
        part.ramType,
        part.ramSticks ? `${part.ramSticks} thanh` : null,
      ]
        .filter(Boolean)
        .join(' · ');
    case 'GPU':
      return [
        part.vramGb ? `${part.vramGb}GB VRAM` : null,
        part.gpuLengthMm ? `Dài ${part.gpuLengthMm}mm` : null,
        part.tdpWatts ? `${part.tdpWatts}W` : null,
      ]
        .filter(Boolean)
        .join(' · ');
    case 'PSU':
      return [part.psuWattage ? `${part.psuWattage}W` : null, part.psuEfficiency].filter(Boolean).join(' · ');
    case 'CASE':
      return [
        part.supportedFormFactors.join('/'),
        part.maxGpuLengthMm ? `GPU ≤ ${part.maxGpuLengthMm}mm` : null,
      ]
        .filter(Boolean)
        .join(' · ');
    case 'COOLER':
      return [
        part.coolerType === 'AIO'
          ? `Tản nước ${part.radiatorSizeMm ?? ''}mm`
          : `Tháp khí ${part.coolerHeightMm ?? ''}mm`,
      ]
        .filter(Boolean)
        .join(' · ');
    case 'SSD':
      return [part.ssdCapacityGb ? `${part.ssdCapacityGb}GB` : null, part.ssdInterface]
        .filter(Boolean)
        .join(' · ');
    case 'HDD':
      return [part.hddCapacityGb ? `${Math.round(part.hddCapacityGb / 1000)}TB` : null, '3.5" SATA']
        .filter(Boolean)
        .join(' · ');
    case 'CASE_FAN':
      return [part.fanSizeMm ? `${part.fanSizeMm}mm PWM` : 'Quạt thùng máy', part.brand]
        .filter(Boolean)
        .join(' · ');
    case 'EXPANSION_CARD':
      return [part.expansionType ?? 'PCIe Mở rộng', part.brand].filter(Boolean).join(' · ');
    case 'MONITOR':
      return [
        part.screenSizeInch ? `${part.screenSizeInch}"` : null,
        part.resolution,
        part.panelType,
        part.refreshRateHz ? `${part.refreshRateHz}Hz` : null,
        part.srgbCoverage ? `${part.srgbCoverage}% sRGB` : null,
      ]
        .filter(Boolean)
        .join(' · ');
    case 'KEYBOARD':
    case 'MOUSE':
    case 'AUDIO':
      return [part.brand, part.colorTheme !== 'ANY' ? part.colorTheme : null].filter(Boolean).join(' · ');
    default:
      return part.brand;
  }
}

export function buildSlotSnapshots(
  slots: Partial<Record<CoreComponentCategory, ComponentRecord | null>>,
  addons: BuildAddonInput[] = [],
  peripherals: ComponentRecord[] = [],
  quantities?: Quantities,
): BuildSlotSnapshot[] {
  const order: CoreComponentCategory[] = ['CPU', 'MAINBOARD', 'RAM', 'GPU', 'SSD', 'PSU', 'CASE', 'COOLER'];
  const out: BuildSlotSnapshot[] = [];

  for (const cat of order) {
    const part = slots[cat];
    if (!part) continue;
    const quantity =
      cat === 'RAM'
        ? (quantities?.RAM ?? 1)
        : cat === 'SSD'
          ? (quantities?.SSD ?? 1)
          : 1;
    out.push({
      category: cat,
      tier: 'CORE',
      quantity,
      componentId: part.id,
      name: part.name,
      brand: part.brand,
      priceVnd: part.priceVnd,
      imageUrl: part.imageUrl,
      specSummary: formatSpecSummary(part),
    });
  }

  for (const addon of addons) {
    const part = addon.component;
    out.push({
      category: part.category,
      tier: part.slotGroup ?? getCategorySlotGroup(part.category),
      quantity: Math.max(1, addon.quantity),
      componentId: part.id,
      name: part.name,
      brand: part.brand,
      priceVnd: part.priceVnd,
      imageUrl: part.imageUrl,
      specSummary: formatSpecSummary(part),
    });
  }

  for (const periph of peripherals) {
    out.push({
      category: periph.category,
      tier: periph.slotGroup ?? getCategorySlotGroup(periph.category),
      quantity: 1,
      componentId: periph.id,
      name: periph.name,
      brand: periph.brand,
      priceVnd: periph.priceVnd,
      imageUrl: periph.imageUrl,
      specSummary: formatSpecSummary(periph),
    });
  }

  return out;
}

export function toBuildDto(row: {
  id: string;
  sessionId: string | null;
  parentBuildId: string | null;
  userId: string | null;
  workloadId: string;
  objectivePolicy: string;
  ruleVersion: string;
  useIgpu?: boolean;
  totalPriceVnd: number;
  pcTotalPriceVnd?: number | null;
  peripheralsTotalPriceVnd?: number | null;
  isCompatible: boolean;
  verificationStatus: string;
  checkedRulesJson: unknown;
  issuesJson: unknown;
  warningsJson: unknown;
  scoreBreakdownJson: unknown;
  slotsJson: unknown;
  isPublic: boolean;
  createdAt: Date;
}): BuildSnapshotDto {
  const rawSlots = (row.slotsJson as BuildSlotSnapshot[]) ?? [];
  const normalizedSlots = rawSlots.map((s) => ({
    ...s,
    tier: s.tier ?? getCategorySlotGroup(s.category),
    quantity: s.quantity ?? 1,
  }));

  const computedPeripheralsPrice = normalizedSlots
    .filter((s) => s.tier === 'PERIPHERAL')
    .reduce((sum, s) => sum + s.priceVnd * (s.quantity ?? 1), 0);
  const peripheralsTotalPriceVnd = row.peripheralsTotalPriceVnd ?? computedPeripheralsPrice;
  const pcTotalPriceVnd =
    row.pcTotalPriceVnd ?? Math.max(0, row.totalPriceVnd - peripheralsTotalPriceVnd);

  return {
    id: row.id,
    sessionId: row.sessionId,
    parentBuildId: row.parentBuildId,
    userId: row.userId,
    workloadId: row.workloadId,
    objectivePolicy: row.objectivePolicy as ObjectivePolicy,
    ruleVersion: row.ruleVersion,
    useIgpu: Boolean(row.useIgpu),
    totalPriceVnd: row.totalPriceVnd,
    pcTotalPriceVnd,
    peripheralsTotalPriceVnd,
    isCompatible: row.isCompatible,
    verificationStatus: row.verificationStatus === 'VERIFIED' ? 'VERIFIED' : 'PARTIAL',
    checkedRules: row.checkedRulesJson as string[],
    issues: row.issuesJson as CompatibilityCheckOutput['issues'],
    warnings: row.warningsJson as CompatibilityCheckOutput['warnings'],
    scores: row.scoreBreakdownJson as ScoreBreakdown,
    slots: normalizedSlots,
    isPublic: row.isPublic,
    createdAt: row.createdAt.toISOString(),
  };
}

export interface ConfirmationPayload {
  action: 'APPLY_REPLACEMENT' | 'APPLY_REOPTIMIZE' | 'SAVE_BUILD';
  buildId: string;
  userId?: string;
  proposalData?: Record<string, unknown>;
  exp: number;
}

export function signConfirmationToken(payload: Omit<ConfirmationPayload, 'exp'>, ttlSec = 900): string {
  const fullPayload: ConfirmationPayload = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + ttlSec,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', env.JWT_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyConfirmationToken(token: string): ConfirmationPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const expectedSig = crypto.createHmac('sha256', env.JWT_SECRET).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as ConfirmationPayload;
    if (!parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return parsed;
  } catch {
    return null;
  }
}
