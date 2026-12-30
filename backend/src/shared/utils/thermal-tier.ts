export const ENTRY_CHIPSET_RE = /\b(H610|A520|A620|H510)[A-Z0-9-]*\b/i;

export const DUAL_TOWER_NAME_RE =
  /\b(D15|NH-D|PA120|PS120|AK620|AG620|DUAL|ASSASSIN|FUMA)\b/i;

export function isEntryChipsetMainboard(name: string): boolean {
  return ENTRY_CHIPSET_RE.test(name);
}

export function isAdequateCoolerForHighTdp(cooler: {
  coolerType?: string | null;
  name: string;
}): boolean {
  if (cooler.coolerType === 'AIO' || cooler.coolerType === 'DUAL_TOWER') {
    return true;
  }
  return DUAL_TOWER_NAME_RE.test(cooler.name);
}

export function estimateCoolerTdpWatts(cooler: {
  coolerType?: string | null;
  radiatorSizeMm?: number | null;
  name: string;
}): number {
  if (cooler.coolerType === 'AIO') {
    if ((cooler.radiatorSizeMm ?? 0) >= 360) return 300;
    if ((cooler.radiatorSizeMm ?? 0) >= 240) return 240;
    return 180;
  }
  if (isAdequateCoolerForHighTdp(cooler)) {
    return 220;
  }
  return 135;
}
