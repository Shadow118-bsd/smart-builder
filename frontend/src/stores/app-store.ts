import { create } from 'zustand';
import { getSlotGroup } from '../lib/format';
import type {
  BuildSnapshot,
  ComponentCategory,
  ComponentItem,
  ObjectivePolicy,
  SlotGroup,
} from '../lib/types';

export type PageTab =
  | 'home'
  | 'storefront'
  | 'configurator'
  | 'workbench'
  | 'compare'
  | 'saved'
  | 'wishlist'
  | 'cart'
  | 'admin';
export type AdminSection =
  | 'overview'
  | 'inventory'
  | 'workloads'
  | 'orders'
  | 'transactions'
  | 'vouchers'
  | 'users'
  | 'audit';
export type ThemeMode = 'dark' | 'light';
export type PolicyTopicKey = 'warranty' | 'returns' | 'shipping' | 'privacy';

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: 'USER' | 'ADMIN';
  phone?: string;
  defaultAddress?: string;
}

export interface ConfiguratorPreset {
  budget: number;
  workloadId: string;
  objectivePolicy: ObjectivePolicy;
  useIgpu?: boolean;
  includeMonitor?: boolean;
  promptText?: string;
  autoRunToken: number;
}

export interface WorkbenchAddonItem {
  part: ComponentItem;
  quantity: number;
}

interface AppState {
  theme: ThemeMode;
  activePage: PageTab;
  adminSection: AdminSection;
  sidebarCollapsed: boolean;
  chatOpen: boolean;
  authModalOpen: boolean;
  profileModalOpen: boolean;
  cartTab: 'cart' | 'orders';
  token: string | null;
  user: AuthUser | null;
  cartSessionToken: string;
  activeBuildId: string | null;
  recentBuilds: BuildSnapshot[];
  compareBuildIds: string[];
  workbenchParentBuildId: string | null;
  workbenchParentBuild: BuildSnapshot | null;
  workbenchSlots: Partial<Record<ComponentCategory, ComponentItem>>;
  workbenchUseIgpu: boolean;
  workbenchAddons: WorkbenchAddonItem[];
  workbenchPeripherals: ComponentItem[];
  workbenchActiveTier: SlotGroup;
  configuratorPreset: ConfiguratorPreset | null;
  policyDialogTopic: PolicyTopicKey | null;
  deepLinkPartId: string | null;
  toastMessage: string | null;

  toggleTheme: () => void;
  setActivePage: (page: PageTab) => void;
  setCartTab: (tab: 'cart' | 'orders') => void;
  openOrdersPage: () => void;
  setAdminSection: (section: AdminSection) => void;
  setPolicyDialogTopic: (topic: PolicyTopicKey | null) => void;
  setDeepLinkPartId: (partId: string | null) => void;
  openStorefrontPart: (partId: string) => void;
  toggleSidebar: () => void;
  setChatOpen: (open: boolean) => void;
  setAuthModalOpen: (open: boolean) => void;
  setProfileModalOpen: (open: boolean) => void;
  setAuth: (token: string, user: AuthUser, rememberMe?: boolean) => void;
  syncAuthUser: (serverUser: AuthUser) => void;
  updateUserProfile: (patch: Partial<Pick<AuthUser, 'fullName' | 'phone' | 'defaultAddress'>>) => void;
  logout: () => void;
  setActiveBuild: (buildId: string | null) => void;
  setRecentBuilds: (builds: BuildSnapshot[]) => void;
  openBuildInConfigurator: (build: BuildSnapshot) => void;
  applyPresetAndOpenConfigurator: (preset: Omit<ConfiguratorPreset, 'autoRunToken'>) => void;
  toggleCompareBuild: (buildId: string) => void;
  setCompareBuilds: (ids: string[]) => void;
  setWorkbenchActiveTier: (tier: SlotGroup) => void;
  setWorkbenchUseIgpu: (enabled: boolean) => void;
  putWorkbenchPart: (part: ComponentItem) => void;
  removeWorkbenchSlot: (category: ComponentCategory) => void;
  setWorkbenchAddonQty: (componentId: string, quantity: number) => void;
  removeWorkbenchAddon: (componentId: string) => void;
  removeWorkbenchPeripheral: (componentId: string) => void;
  cloneBuildToWorkbench: (build: BuildSnapshot, fullParts: ComponentItem[]) => void;
  restoreWorkbenchClone: (fullParts: ComponentItem[]) => void;
  clearWorkbench: () => void;
  showToast: (msg: string) => void;
}

const storedSession =
  typeof window !== 'undefined'
    ? window.localStorage.getItem('spcb_cart_session') ?? crypto.randomUUID()
    : 'demo-cart-session';

const storedTheme: ThemeMode =
  typeof window !== 'undefined' && window.localStorage.getItem('spcb_theme_v2') === 'dark'
    ? 'dark'
    : 'light';

interface StoredAuthPayload {
  token: string;
  user: AuthUser;
}

function clearAdminUrlIfNeeded() {
  if (typeof window !== 'undefined' && /^\/admin(\/|$)/i.test(window.location.pathname)) {
    window.history.replaceState(null, '', '/');
  }
}

function readStoredAuth(): StoredAuthPayload | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw =
      window.localStorage.getItem('spcb_auth') ?? window.sessionStorage.getItem('spcb_auth');
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredAuthPayload>;
    if (parsed && typeof parsed.token === 'string' && parsed.user?.id) {
      return { token: parsed.token, user: parsed.user };
    }
    return null;
  } catch {
    return null;
  }
}

const initialAuth = readStoredAuth();

function syncHtmlTheme(theme: ThemeMode) {
  if (typeof document === 'undefined') return;
  document.documentElement.classList.remove('dark', 'light');
  document.documentElement.classList.add(theme);
  document.documentElement.style.colorScheme = theme;
}

if (typeof window !== 'undefined') {
  window.localStorage.setItem('spcb_cart_session', storedSession);
  syncHtmlTheme(storedTheme);
}

function hydrateWorkbenchFromBuild(build: BuildSnapshot, fullParts: ComponentItem[]) {
  const map = new Map(fullParts.map((p) => [p.id, p]));
  const workbenchSlots: Partial<Record<ComponentCategory, ComponentItem>> = {};
  const workbenchAddons: WorkbenchAddonItem[] = [];
  const workbenchPeripherals: ComponentItem[] = [];

  for (const slot of build.slots) {
    const found = map.get(slot.componentId);
    if (!found) continue;
    const tier = slot.tier ?? getSlotGroup(slot.category);
    if (tier === 'CORE') {
      workbenchSlots[slot.category] = found;
    } else if (tier === 'EXPANSION') {
      workbenchAddons.push({ part: found, quantity: Math.max(1, slot.quantity ?? 1) });
    } else {
      workbenchPeripherals.push(found);
    }
  }

  return {
    workbenchSlots,
    workbenchAddons,
    workbenchPeripherals,
    workbenchUseIgpu: Boolean(build.useIgpu),
  };
}

export const useAppStore = create<AppState>((set) => ({
  theme: storedTheme,
  activePage: 'home',
  adminSection: 'overview',
  sidebarCollapsed: false,
  chatOpen: false,
  authModalOpen: false,
  profileModalOpen: false,
  cartTab: 'cart',
  token: initialAuth?.token ?? null,
  user: initialAuth?.user ?? null,
  cartSessionToken: storedSession,
  activeBuildId: null,
  recentBuilds: [],
  compareBuildIds: [],
  workbenchParentBuildId: null,
  workbenchParentBuild: null,
  workbenchSlots: {},
  workbenchUseIgpu: false,
  workbenchAddons: [],
  workbenchPeripherals: [],
  workbenchActiveTier: 'CORE',
  configuratorPreset: null,
  policyDialogTopic: null,
  deepLinkPartId: null,
  toastMessage: null,

  toggleTheme: () =>
    set((s) => {
      const next: ThemeMode = s.theme === 'dark' ? 'light' : 'dark';
      if (typeof window !== 'undefined') {
        window.localStorage.setItem('spcb_theme_v2', next);
      }
      syncHtmlTheme(next);
      return { theme: next };
    }),
  setActivePage: (activePage) =>
    set((s) => {
      if (activePage === 'admin' && s.user?.role !== 'ADMIN') {
        clearAdminUrlIfNeeded();
        return {
          activePage: s.activePage === 'admin' ? 'home' : s.activePage,
          toastMessage: 'Chỉ Quản trị viên mới có quyền truy cập trang Quản trị',
        };
      }
      if (activePage !== 'admin') {
        clearAdminUrlIfNeeded();
      }
      return { activePage };
    }),
  setCartTab: (cartTab) => set({ cartTab }),
  openOrdersPage: () => set({ activePage: 'cart', cartTab: 'orders' }),
  setAdminSection: (adminSection) => set({ adminSection }),
  setPolicyDialogTopic: (policyDialogTopic) => set({ policyDialogTopic }),
  setDeepLinkPartId: (deepLinkPartId) => set({ deepLinkPartId }),
  openStorefrontPart: (partId) => set({ activePage: 'storefront', deepLinkPartId: partId }),
  toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
  setChatOpen: (chatOpen) => set({ chatOpen }),
  setAuthModalOpen: (authModalOpen) => set({ authModalOpen }),
  setProfileModalOpen: (profileModalOpen) => set({ profileModalOpen }),
  setAuth: (token, user, rememberMe = true) => {
    const normalizedUser: AuthUser = {
      ...user,
      phone: user.phone ?? '0909 123 456',
      defaultAddress: user.defaultAddress ?? '268 Lý Thường Kiệt, Quận 10, TP.HCM',
    };
    if (typeof window !== 'undefined') {
      const payload = JSON.stringify({ token, user: normalizedUser });
      if (rememberMe) {
        window.localStorage.setItem('spcb_auth', payload);
        window.sessionStorage.removeItem('spcb_auth');
      } else {
        window.sessionStorage.setItem('spcb_auth', payload);
        window.localStorage.removeItem('spcb_auth');
      }
    }
    if (normalizedUser.role !== 'ADMIN') {
      clearAdminUrlIfNeeded();
    }
    set((s) => ({
      token,
      user: normalizedUser,
      authModalOpen: false,
      activePage: s.activePage === 'admin' && normalizedUser.role !== 'ADMIN' ? 'home' : s.activePage,
    }));
  },
  syncAuthUser: (serverUser) =>
    set((s) => {
      const normalizedUser: AuthUser = {
        ...serverUser,
        phone: serverUser.phone ?? s.user?.phone ?? '0909 123 456',
        defaultAddress:
          serverUser.defaultAddress ?? s.user?.defaultAddress ?? '268 Lý Thường Kiệt, Quận 10, TP.HCM',
      };
      if (typeof window !== 'undefined' && s.token) {
        const payload = JSON.stringify({ token: s.token, user: normalizedUser });
        if (window.localStorage.getItem('spcb_auth') !== null) {
          window.localStorage.setItem('spcb_auth', payload);
        } else if (window.sessionStorage.getItem('spcb_auth') !== null) {
          window.sessionStorage.setItem('spcb_auth', payload);
        }
      }
      const deniedAdmin = s.activePage === 'admin' && normalizedUser.role !== 'ADMIN';
      if (normalizedUser.role !== 'ADMIN') {
        clearAdminUrlIfNeeded();
      }
      return {
        user: normalizedUser,
        ...(deniedAdmin
          ? {
              activePage: 'home' as PageTab,
              toastMessage: 'Chỉ Quản trị viên mới có quyền truy cập trang Quản trị',
            }
          : {}),
      };
    }),
  updateUserProfile: (patch) =>
    set((s) => ({
      user: s.user ? { ...s.user, ...patch } : null,
    })),
  logout: () => {
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem('spcb_auth');
      window.sessionStorage.removeItem('spcb_auth');
    }
    clearAdminUrlIfNeeded();
    set((s) => ({
      token: null,
      user: null,
      profileModalOpen: false,
      activePage: s.activePage === 'admin' ? 'home' : s.activePage,
    }));
  },
  setActiveBuild: (activeBuildId) => set({ activeBuildId }),
  setRecentBuilds: (recentBuilds) =>
    set({
      recentBuilds,
      activeBuildId: recentBuilds[0]?.id ?? null,
      compareBuildIds: recentBuilds.slice(0, 3).map((b) => b.id),
    }),
  openBuildInConfigurator: (build) =>
    set((s) => {
      const exists = s.recentBuilds.some((b) => b.id === build.id);
      return {
        recentBuilds: exists ? s.recentBuilds : [build, ...s.recentBuilds],
        activeBuildId: build.id,
        activePage: 'configurator',
      };
    }),
  applyPresetAndOpenConfigurator: (preset) =>
    set({
      configuratorPreset: { ...preset, autoRunToken: Date.now() },
      activePage: 'configurator',
    }),
  toggleCompareBuild: (buildId) =>
    set((s) => {
      const exists = s.compareBuildIds.includes(buildId);
      if (exists) return { compareBuildIds: s.compareBuildIds.filter((id) => id !== buildId) };
      if (s.compareBuildIds.length >= 3) {
        return { compareBuildIds: [...s.compareBuildIds.slice(1), buildId] };
      }
      return { compareBuildIds: [...s.compareBuildIds, buildId] };
    }),
  setCompareBuilds: (compareBuildIds) => set({ compareBuildIds: compareBuildIds.slice(0, 3) }),
  setWorkbenchActiveTier: (workbenchActiveTier) => set({ workbenchActiveTier }),
  setWorkbenchUseIgpu: (enabled) =>
    set((s) => {
      const nextSlots = { ...s.workbenchSlots };
      if (enabled) delete nextSlots.GPU;
      return { workbenchUseIgpu: enabled, workbenchSlots: nextSlots };
    }),
  putWorkbenchPart: (part) =>
    set((s) => {
      const tier = part.slotGroup ?? getSlotGroup(part.category);
      if (tier === 'EXPANSION') {
        const exists = s.workbenchAddons.find((a) => a.part.id === part.id);
        const workbenchAddons = exists
          ? s.workbenchAddons.map((a) =>
              a.part.id === part.id ? { ...a, quantity: Math.min(12, a.quantity + 1) } : a,
            )
          : [...s.workbenchAddons, { part, quantity: 1 }];
        return { workbenchAddons, workbenchActiveTier: 'EXPANSION' };
      }
      if (tier === 'PERIPHERAL') {
        const filtered = s.workbenchPeripherals.filter((p) => p.category !== part.category);
        return {
          workbenchPeripherals: [...filtered, part],
          workbenchActiveTier: 'PERIPHERAL',
        };
      }
      const nextUseIgpu = part.category === 'GPU' ? false : s.workbenchUseIgpu;
      return {
        workbenchSlots: { ...s.workbenchSlots, [part.category]: part },
        workbenchUseIgpu: nextUseIgpu,
        workbenchActiveTier: 'CORE',
      };
    }),
  removeWorkbenchSlot: (category) =>
    set((s) => {
      const copy = { ...s.workbenchSlots };
      delete copy[category];
      return { workbenchSlots: copy };
    }),
  setWorkbenchAddonQty: (componentId, quantity) =>
    set((s) => ({
      workbenchAddons: s.workbenchAddons.map((a) =>
        a.part.id === componentId ? { ...a, quantity: Math.max(1, Math.min(12, quantity)) } : a,
      ),
    })),
  removeWorkbenchAddon: (componentId) =>
    set((s) => ({
      workbenchAddons: s.workbenchAddons.filter((a) => a.part.id !== componentId),
    })),
  removeWorkbenchPeripheral: (componentId) =>
    set((s) => ({
      workbenchPeripherals: s.workbenchPeripherals.filter((p) => p.id !== componentId),
    })),
  cloneBuildToWorkbench: (build, fullParts) =>
    set(() => ({
      workbenchParentBuildId: build.id,
      workbenchParentBuild: build,
      ...hydrateWorkbenchFromBuild(build, fullParts),
      workbenchActiveTier: 'CORE',
      activePage: 'workbench',
    })),
  restoreWorkbenchClone: (fullParts) =>
    set((s) => {
      if (!s.workbenchParentBuild) return {};
      return hydrateWorkbenchFromBuild(s.workbenchParentBuild, fullParts);
    }),
  clearWorkbench: () =>
    set({
      workbenchParentBuildId: null,
      workbenchParentBuild: null,
      workbenchSlots: {},
      workbenchUseIgpu: false,
      workbenchAddons: [],
      workbenchPeripherals: [],
      workbenchActiveTier: 'CORE',
    }),
  showToast: (toastMessage) => {
    set({ toastMessage });
    setTimeout(() => {
      set((s) => (s.toastMessage === toastMessage ? { toastMessage: null } : s));
    }, 3200);
  },
}));
