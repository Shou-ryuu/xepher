import type { Timestamp } from 'firebase/firestore';

export type FlockStatus = 'aktif' | 'sanitasi' | 'selesai' | 'non_aktif';
export type EggCategory = string;
export type PaymentMethod = 'tunai' | 'transfer' | 'tempo';
export type PaymentStatus = 'lunas' | 'belum_lunas';

export type ExpenseCategory =
  | 'pakan'
  | 'obat_vaksin'
  | 'operasional'
  | 'peralatan'
  | 'tenaga_kerja'
  | 'lainnya';

export const DEFAULT_EGG_CATEGORY_NAMES = ['Normal', 'Tanggung', 'Kecil'] as const;

export const VALIDATION_LIMITS = {
  ID_PATTERN: /^[a-zA-Z0-9_\-]+$/,
  DATE_PATTERN: /^\d{4}-\d{2}-\d{2}$/,
  DISPLAY_NAME_MAX: 80,
  FARM_NAME_MAX: 100,
  FLOCK_NAME_MAX: 50,
  CATEGORY_NAME_MAX: 50,
  BUYER_NAME_MAX: 150,
  CUSTOM_CATEGORY_MAX: 100,
  INGREDIENT_NAME_MAX: 100,
  FORMULATION_NAME_MAX: 100,
  EXPENSE_TITLE_MAX: 150,
  UNIT_MAX: 20,
  NOTES_MAX: 300,
} as const;

export interface UserProfile {
  ownerId: string;
  displayName: string;
  farmName: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface Flock {
  id: string;
  ownerId: string;
  name: string;
  chickInDate: string;
  entryAgeDays: number;
  initialPopulation: number;
  currentPopulation: number;
  status: FlockStatus;
  closedAtDate: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface DailyProduction {
  id: string;
  ownerId: string;
  flockId: string;
  flockName: string;
  date: string;
  populationCount: number;
  goodEggs: number;
  crackedEggs: number;
  totalEggs: number;
  hdpPercent: number;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface EggCategoryItem {
  id: string;
  ownerId: string;
  name: string;
  defaultPricePerEgg: number;
  isActive: boolean;
  sortOrder: number;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface EggPrice {
  id: string;
  ownerId: string;
  date: string;
  normalPricePerEgg: number;
  mediumPricePerEgg: number;
  smallPricePerEgg: number;
  customPricePerEgg: number;
  notes: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface EggSale {
  id: string;
  ownerId: string;
  date: string;
  buyerName: string;
  eggCategory: EggCategory;
  customCategoryName: string;
  eggCount: number;
  pricePerEgg: number;
  totalAmount: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  notes: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface BuyerProfile {
  id: string;
  ownerId: string;
  name: string;
  normalPricePerEgg: number;
  mediumPricePerEgg: number;
  smallPricePerEgg: number;
  customPricePerEgg: number;
  isActive: boolean;
  notes: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface FeedIngredient {
  id: string;
  ownerId: string;
  name: string;
  unit: string;
  pricePerUnit: number;
  notes: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface FeedFormulationItem {
  ingredientId: string;
  ingredientName: string;
  quantity: number;
  unit: string;
  pricePerUnit: number;
}

export interface FeedFormulation {
  id: string;
  ownerId: string;
  name: string;
  items: FeedFormulationItem[];
  totalQuantity: number;
  totalCost: number;
  costPerKg: number;
  notes: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface FarmExpense {
  id: string;
  ownerId: string;
  date: string;
  category: ExpenseCategory;
  title: string;
  formulationId: string;
  formulationName: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  totalAmount: number;
  notes: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export type ActiveTab =
  | 'dashboard'
  | 'production'
  | 'sales'
  | 'expenses'
  | 'prices'
  | 'flocks';
