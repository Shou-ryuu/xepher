import React, { useEffect, useMemo, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { FirebaseAuthentication } from '@capacitor-firebase/authentication';
import { getRedirectResult, onAuthStateChanged, signOut, User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import {
  BarChart3,
  ClipboardList,
  Egg,
  Globe,
  Home,
  LogOut,
  Menu,
  Plus,
  Receipt,
  Tag,
  Wallet,
  WifiOff,
  X,
} from 'lucide-react';
import {
  auth,
  db,
  ensureAuthPersistence,
  handleFirestoreError,
  OperationType,
  testConnection,
} from './firebase';
import {
  ActiveTab,
  BuyerProfile,
  DailyProduction,
  EggCategoryItem,
  EggPrice,
  EggSale,
  FarmExpense,
  FeedFormulation,
  FeedIngredient,
  Flock,
} from './types';
import {
  ensureUserProfile,
  normalizeBuyer,
  normalizeEggCategory,
  normalizeExpense,
  normalizeFeedFormulation,
  normalizeFeedIngredient,
  normalizeFlock,
  normalizePrice,
  normalizeProduction,
  normalizeSale,
  updateFarmProfile,
} from './services/farmService';
import { AuthGate } from './components/AuthGate';
import { DashboardOverview } from './components/DashboardOverview';
import { ProductionPanel } from './components/ProductionPanel';
import { SalesPanel } from './components/SalesPanel';
import { ExpensesPanel } from './components/ExpensesPanel';
import { PricePanel } from './components/PricePanel';
import { FlockPanel } from './components/FlockPanel';
import {
  AndroidPublishGuideModal,
  PWAInstallButton,
} from './components/PWAInstallControls';

const TAB_LABELS: Record<ActiveTab, string> = {
  dashboard: 'Ringkasan & Grafik HDP',
  production: 'Produksi Harian',
  sales: 'Penjualan Telur',
  expenses: 'Pengeluaran & Formulasi Pakan',
  prices: 'Kategori & Harga Telur',
  flocks: 'Data Kandang',
};

const FLOCK_CACHE_KEY = 'telurlog_flocks_cache_v1';

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authRedirectError, setAuthRedirectError] = useState<{
    code?: string;
    message: string;
  } | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showGuideModal, setShowGuideModal] = useState(false);

  const [farmName, setFarmName] = useState('Peternakan Layer');
  const [editingFarmName, setEditingFarmName] = useState(false);
  const [farmNameDraft, setFarmNameDraft] = useState('');

  const [flocks, setFlocks] = useState<Flock[]>([]);
  const [productions, setProductions] = useState<DailyProduction[]>([]);
  const [prices, setPrices] = useState<EggPrice[]>([]);
  const [eggCategories, setEggCategories] = useState<EggCategoryItem[]>([]);
  const [buyers, setBuyers] = useState<BuyerProfile[]>([]);
  const [sales, setSales] = useState<EggSale[]>([]);
  const [feedIngredients, setFeedIngredients] = useState<FeedIngredient[]>([]);
  const [feedFormulations, setFeedFormulations] = useState<FeedFormulation[]>([]);
  const [expenses, setExpenses] = useState<FarmExpense[]>([]);
  const [loadingData, setLoadingData] = useState(true);

  const [prodSignal, setProdSignal] = useState(0);
  const [saleSignal, setSaleSignal] = useState(0);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    let mounted = true;
    let unsubAuth: (() => void) | undefined;

    testConnection();

    const initAuth = async () => {
      await ensureAuthPersistence();

      try {
        await getRedirectResult(auth);
      } catch (error) {
        if (mounted) {
          const code =
            typeof error === 'object' && error !== null && 'code' in error
              ? String((error as { code?: unknown }).code || '')
              : undefined;
          const message =
            error instanceof Error
              ? error.message
              : 'Gagal menyelesaikan login Google.';
          setAuthRedirectError({ code, message });
        }
      }

      if (!mounted) return;

      unsubAuth = onAuthStateChanged(auth, async (nextUser) => {
        if (!mounted) return;
        setUser(nextUser);
        setAuthReady(true);

        if (nextUser) {
          setAuthRedirectError(null);
          if (navigator.onLine) {
            try {
              await ensureUserProfile(nextUser.uid, nextUser.displayName);
            } catch {
              // Keep existing session active even if profile sync fails transiently
            }
          }
          try {
            const snap = await getDoc(doc(db, 'users', nextUser.uid));
            if (snap.exists() && mounted) {
              const data = snap.data();
              if (typeof data.farmName === 'string' && data.farmName.trim()) {
                setFarmName(data.farmName);
              }
            }
          } catch (error) {
            if (navigator.onLine) {
              try {
                handleFirestoreError(error, OperationType.GET, `users/${nextUser.uid}`);
              } catch {
                // Non-fatal profile fetch error should not sign the user out
              }
            }
          }
        } else {
          setFlocks([]);
          setProductions([]);
          setPrices([]);
          setEggCategories([]);
          setBuyers([]);
          setSales([]);
          setFeedIngredients([]);
          setFeedFormulations([]);
          setExpenses([]);
          setLoadingData(false);
        }
      });
    };

    initAuth();

    return () => {
      mounted = false;
      unsubAuth?.();
    };
  }, []);

  const uid = user?.uid;

  useEffect(() => {
    if (!authReady || !uid) return;
    setLoadingData(true);

    // Load cached flocks immediately as offline safeguard
    try {
      const cached = localStorage.getItem(`${FLOCK_CACHE_KEY}_${uid}`);
      if (cached) {
        const parsed = JSON.parse(cached) as Record<string, unknown>[];
        if (Array.isArray(parsed)) {
          setFlocks(parsed.map((item) => normalizeFlock(String(item.id || ''), item)));
        }
      }
    } catch {
      // Ignore storage error
    }

    let flocksLoaded = false;
    let prodsLoaded = false;
    let pricesLoaded = false;
    let eggCategoriesLoaded = false;
    let buyersLoaded = false;
    let salesLoaded = false;
    let feedIngredientsLoaded = false;
    let feedFormulationsLoaded = false;
    let expensesLoaded = false;
    const markDone = () => {
      if (
        flocksLoaded &&
        prodsLoaded &&
        pricesLoaded &&
        eggCategoriesLoaded &&
        buyersLoaded &&
        salesLoaded &&
        feedIngredientsLoaded &&
        feedFormulationsLoaded &&
        expensesLoaded
      ) {
        setLoadingData(false);
      }
    };

    const unsubFlocks = onSnapshot(
      query(collection(db, 'flocks'), where('ownerId', '==', uid), limit(100)),
      (snap) => {
        const nextFlocks = snap.docs.map((d) =>
          normalizeFlock(d.id, d.data() as Record<string, unknown>)
        );
        setFlocks(nextFlocks);
        try {
          localStorage.setItem(
            `${FLOCK_CACHE_KEY}_${uid}`,
            JSON.stringify(nextFlocks)
          );
        } catch {
          // Ignore quota error
        }
        flocksLoaded = true;
        markDone();
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'flocks')
    );

    const unsubProds = onSnapshot(
      query(collection(db, 'productions'), where('ownerId', '==', uid), limit(200)),
      (snap) => {
        setProductions(
          snap.docs.map((d) =>
            normalizeProduction(d.id, d.data() as Record<string, unknown>)
          )
        );
        prodsLoaded = true;
        markDone();
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'productions')
    );

    const unsubPrices = onSnapshot(
      query(collection(db, 'prices'), where('ownerId', '==', uid), limit(100)),
      (snap) => {
        setPrices(
          snap.docs.map((d) =>
            normalizePrice(d.id, d.data() as Record<string, unknown>)
          )
        );
        pricesLoaded = true;
        markDone();
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'prices')
    );

    const unsubEggCategories = onSnapshot(
      query(collection(db, 'eggCategories'), where('ownerId', '==', uid), limit(100)),
      (snap) => {
        setEggCategories(
          snap.docs.map((d) =>
            normalizeEggCategory(d.id, d.data() as Record<string, unknown>)
          )
        );
        eggCategoriesLoaded = true;
        markDone();
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'eggCategories')
    );

    const unsubBuyers = onSnapshot(
      query(collection(db, 'buyers'), where('ownerId', '==', uid), limit(200)),
      (snap) => {
        setBuyers(
          snap.docs.map((d) =>
            normalizeBuyer(d.id, d.data() as Record<string, unknown>)
          )
        );
        buyersLoaded = true;
        markDone();
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'buyers')
    );

    const unsubSales = onSnapshot(
      query(collection(db, 'sales'), where('ownerId', '==', uid), limit(200)),
      (snap) => {
        setSales(
          snap.docs.map((d) =>
            normalizeSale(d.id, d.data() as Record<string, unknown>)
          )
        );
        salesLoaded = true;
        markDone();
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'sales')
    );

    const unsubFeedIngredients = onSnapshot(
      query(collection(db, 'feedIngredients'), where('ownerId', '==', uid), limit(200)),
      (snap) => {
        setFeedIngredients(
          snap.docs.map((d) =>
            normalizeFeedIngredient(d.id, d.data() as Record<string, unknown>)
          )
        );
        feedIngredientsLoaded = true;
        markDone();
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'feedIngredients')
    );

    const unsubFeedFormulations = onSnapshot(
      query(collection(db, 'feedFormulations'), where('ownerId', '==', uid), limit(100)),
      (snap) => {
        setFeedFormulations(
          snap.docs.map((d) =>
            normalizeFeedFormulation(d.id, d.data() as Record<string, unknown>)
          )
        );
        feedFormulationsLoaded = true;
        markDone();
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'feedFormulations')
    );

    const unsubExpenses = onSnapshot(
      query(collection(db, 'expenses'), where('ownerId', '==', uid), limit(200)),
      (snap) => {
        setExpenses(
          snap.docs.map((d) =>
            normalizeExpense(d.id, d.data() as Record<string, unknown>)
          )
        );
        expensesLoaded = true;
        markDone();
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'expenses')
    );

    return () => {
      unsubFlocks();
      unsubProds();
      unsubPrices();
      unsubEggCategories();
      unsubBuyers();
      unsubSales();
      unsubFeedIngredients();
      unsubFeedFormulations();
      unsubExpenses();
    };
  }, [authReady, uid]);

  const latestPrice = useMemo(() => {
    if (prices.length === 0) return null;
    return [...prices].sort((a, b) => b.date.localeCompare(a.date))[0];
  }, [prices]);

  const handleSaveFarmName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uid || !farmNameDraft.trim() || !isOnline) {
      setEditingFarmName(false);
      return;
    }
    const clean = farmNameDraft.trim();
    await updateFarmProfile(uid, user?.displayName || 'Peternak', clean);
    setFarmName(clean);
    setEditingFarmName(false);
  };

  const handleQuickLogProduction = () => {
    setActiveTab('production');
    setProdSignal((n) => n + 1);
  };

  const handleQuickLogSale = () => {
    setActiveTab('sales');
    setSaleSignal((n) => n + 1);
  };

  const handleSignOut = async () => {
    if (Capacitor.isNativePlatform()) {
      await FirebaseAuthentication.signOut().catch(() => undefined);
    }
    await signOut(auth);
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-sm font-medium text-slate-600">
          Memulihkan sesi aplikasi...
        </div>
      </div>
    );
  }

  if (!user || !uid) {
    return <AuthGate initialError={authRedirectError} />;
  }

  const navItems: { id: ActiveTab; label: string; icon: React.ReactNode }[] = [
    {
      id: 'dashboard',
      label: 'Ringkasan & HDP',
      icon: <BarChart3 className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'production',
      label: 'Produksi Harian',
      icon: <ClipboardList className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'sales',
      label: 'Penjualan Telur',
      icon: <Receipt className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'expenses',
      label: 'Pengeluaran & Pakan',
      icon: <Wallet className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'prices',
      label: 'Kategori & Harga',
      icon: <Tag className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'flocks',
      label: 'Data Kandang',
      icon: <Home className="w-4 h-4 shrink-0" />,
    },
  ];

  const SidebarContent = (
    <div className="flex flex-col h-full justify-between bg-white border-r border-slate-200">
      <div>
        <div className="h-16 px-5 border-b border-slate-200 flex items-center justify-between">
          <button
            type="button"
            onClick={() => {
              setActiveTab('dashboard');
              setMobileMenuOpen(false);
            }}
            className="inline-flex items-center gap-2 font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            <Egg className="w-5 h-5 text-amber-600 shrink-0" />
            <span>TelurLog</span>
          </button>
          <button
            type="button"
            aria-label="Tutup menu"
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="p-3 space-y-1">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      <div className="p-4 border-t border-slate-200 space-y-3">
        {editingFarmName ? (
          <form onSubmit={handleSaveFarmName} className="space-y-2">
            <input
              type="text"
              value={farmNameDraft}
              onChange={(e) => setFarmNameDraft(e.target.value)}
              placeholder="Nama peternakan"
              maxLength={100}
              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-slate-900/15"
              autoFocus
            />
            <div className="flex items-center gap-2">
              <button
                type="submit"
                className="px-2.5 py-1 text-xs font-medium text-white bg-slate-900 rounded"
              >
                Simpan
              </button>
              <button
                type="button"
                onClick={() => setEditingFarmName(false)}
                className="px-2.5 py-1 text-xs text-slate-600 hover:text-slate-900"
              >
                Batal
              </button>
            </div>
          </form>
        ) : (
          <div>
            <button
              type="button"
              onClick={() => {
                setFarmNameDraft(farmName);
                setEditingFarmName(true);
              }}
              className="text-left group w-full"
            >
              <div className="text-xs font-semibold text-slate-900 truncate group-hover:underline">
                {farmName}
              </div>
              <div className="text-[11px] text-slate-500 truncate">
                {user.displayName || user.email}
              </div>
            </button>
          </div>
        )}

        <div className="space-y-2">
          <PWAInstallButton
            variant="sidebar"
            onOpenGuide={() => {
              setMobileMenuOpen(false);
              setShowGuideModal(true);
            }}
          />

          <button
            type="button"
            onClick={() => {
              setMobileMenuOpen(false);
              setShowGuideModal(true);
            }}
            className="w-full min-h-[40px] inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
          >
            <Globe className="w-3.5 h-3.5 shrink-0" />
            <span>Panduan Publish Gratis</span>
          </button>

          <button
            type="button"
            onClick={handleSignOut}
            className="w-full min-h-[40px] inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-600 hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors"
          >
            <LogOut className="w-3.5 h-3.5 shrink-0" />
            <span>Keluar Akun</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {SidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-64 max-w-[80vw] h-full z-10">
            {SidebarContent}
          </div>
        </div>
      )}

      {/* Main Workspace */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-14 sm:h-16 bg-white/95 backdrop-blur-md border-b border-slate-200 px-3 sm:px-6 flex items-center justify-between gap-3 sticky top-0 z-20">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              aria-label="Buka menu"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-100"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-sm text-slate-500 truncate">
              <span className="hidden sm:inline">{farmName} / </span>
              <span className="font-semibold text-slate-900">
                {TAB_LABELS[activeTab]}
              </span>
              {!isOnline && (
                <span className="ml-3 inline-flex items-center gap-1 text-xs font-medium text-amber-700">
                  <WifiOff className="w-3.5 h-3.5" />
                  Offline
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton
              variant="header"
              onOpenGuide={() => setShowGuideModal(true)}
            />
            <button
              type="button"
              onClick={handleQuickLogProduction}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Catat Produksi</span>
              <span className="sm:hidden">Produksi</span>
            </button>
            <button
              type="button"
              onClick={handleQuickLogSale}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Catat Penjualan</span>
              <span className="sm:hidden">Jual</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 pb-24 sm:p-6 sm:pb-24 lg:p-8 lg:pb-8 max-w-[1320px] w-full mx-auto">
          {!isOnline && (
            <div className="mb-5 bg-amber-50 border border-amber-200 rounded-xl px-4 py-2.5 flex items-center gap-2.5 text-xs text-amber-900">
              <WifiOff className="w-4 h-4 text-amber-700 shrink-0" />
              <span>
                Mode Offline aktif — Data tersimpan tetap bisa dilihat dan catatan baru akan disinkronkan saat koneksi kembali.
              </span>
            </div>
          )}
          {activeTab === 'dashboard' && (
            <DashboardOverview
              uid={uid}
              flocks={flocks}
              productions={productions}
              sales={sales}
              prices={prices}
              expenses={expenses}
              loadingData={loadingData}
              onNavigate={setActiveTab}
              onQuickLogProduction={handleQuickLogProduction}
              onQuickLogSale={handleQuickLogSale}
            />
          )}

          {activeTab === 'production' && (
            <ProductionPanel
              uid={uid}
              flocks={flocks}
              productions={productions}
              openFormSignal={prodSignal}
              onGoToFlocks={() => setActiveTab('flocks')}
            />
          )}

          {activeTab === 'sales' && (
            <SalesPanel
              uid={uid}
              sales={sales}
              buyers={buyers}
              eggCategories={eggCategories}
              latestPrice={latestPrice}
              openFormSignal={saleSignal}
            />
          )}

          {activeTab === 'expenses' && (
            <ExpensesPanel
              uid={uid}
              ingredients={feedIngredients}
              formulations={feedFormulations}
              expenses={expenses}
            />
          )}

          {activeTab === 'prices' && (
            <PricePanel
              uid={uid}
              prices={prices}
              eggCategories={eggCategories}
            />
          )}

          {activeTab === 'flocks' && (
            <FlockPanel
              uid={uid}
              flocks={flocks}
              productions={productions}
              isOnline={isOnline}
            />
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar (Thumb Zone) */}
      <nav
        aria-label="Navigasi utama mobile"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-5 h-16">
          {(
            [
              {
                id: 'dashboard' as ActiveTab,
                label: 'Ringkasan',
                icon: BarChart3,
              },
              {
                id: 'production' as ActiveTab,
                label: 'Produksi',
                icon: ClipboardList,
              },
              {
                id: 'sales' as ActiveTab,
                label: 'Jual',
                icon: Receipt,
              },
              {
                id: 'expenses' as ActiveTab,
                label: 'Pakan',
                icon: Wallet,
              },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`min-h-[44px] flex flex-col items-center justify-center gap-1 transition-colors ${
                  active
                    ? 'text-slate-900 font-semibold'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                <Icon
                  className={`w-5 h-5 ${active ? 'text-amber-600' : 'text-slate-500'}`}
                />
                <span className="text-[11px] leading-none whitespace-nowrap">
                  {item.label}
                </span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-1 transition-colors ${
              activeTab === 'prices' || activeTab === 'flocks' || mobileMenuOpen
                ? 'text-slate-900 font-semibold'
                : 'text-slate-500 hover:text-slate-900'
            }`}
          >
            <Menu
              className={`w-5 h-5 ${
                activeTab === 'prices' || activeTab === 'flocks'
                  ? 'text-amber-600'
                  : 'text-slate-500'
              }`}
            />
            <span className="text-[11px] leading-none whitespace-nowrap">Menu</span>
          </button>
        </div>
      </nav>

      <AndroidPublishGuideModal
        open={showGuideModal}
        onClose={() => setShowGuideModal(false)}
      />
    </div>
  );
}
