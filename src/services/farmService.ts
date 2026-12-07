import {
  addDoc,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  BuyerProfile,
  DailyProduction,
  EggCategory,
  EggCategoryItem,
  EggPrice,
  EggSale,
  ExpenseCategory,
  FarmExpense,
  FeedFormulation,
  FeedFormulationItem,
  FeedIngredient,
  Flock,
  FlockStatus,
  PaymentMethod,
  PaymentStatus,
  VALIDATION_LIMITS,
} from '../types';
import { calculateHDP, getTodayISO } from '../utils/format';

function clampStr(val: string, maxLen: number): string {
  return String(val ?? '').trim().slice(0, maxLen);
}

function clampNum(val: number, min: number, max: number): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return min;
  return Math.min(max, Math.max(min, num));
}

export function normalizeFlock(id: string, raw: Record<string, unknown>): Flock {
  const initialPop = Number(raw.initialPopulation ?? 0);
  const currentPop = Number(raw.currentPopulation ?? initialPop);
  return {
    id,
    ownerId: String(raw.ownerId ?? ''),
    name: String(raw.name ?? ''),
    chickInDate: String(raw.chickInDate ?? getTodayISO()),
    entryAgeDays: Number(raw.entryAgeDays ?? 112),
    initialPopulation: initialPop,
    currentPopulation: currentPop,
    status: (raw.status as FlockStatus) || 'aktif',
    closedAtDate: String(raw.closedAtDate ?? ''),
    createdAt: (raw.createdAt as Timestamp | null) ?? null,
    updatedAt: (raw.updatedAt as Timestamp | null) ?? null,
  };
}

export function normalizeProduction(
  id: string,
  raw: Record<string, unknown>
): DailyProduction {
  const goodEggs = Number(raw.goodEggs ?? 0);
  const crackedEggs = Number(raw.crackedEggs ?? 0);
  const totalEggs = goodEggs + crackedEggs;
  const populationCount = Number(raw.populationCount ?? 0);
  return {
    id,
    ownerId: String(raw.ownerId ?? ''),
    flockId: String(raw.flockId ?? ''),
    flockName: String(raw.flockName ?? ''),
    date: String(raw.date ?? getTodayISO()),
    populationCount,
    goodEggs,
    crackedEggs,
    totalEggs,
    hdpPercent: calculateHDP(totalEggs, populationCount),
    createdAt: (raw.createdAt as Timestamp | null) ?? null,
    updatedAt: (raw.updatedAt as Timestamp | null) ?? null,
  };
}

export function normalizePrice(
  id: string,
  raw: Record<string, unknown>
): EggPrice {
  const legacyNormalKg = Number(raw.normalPricePerKg ?? 0);
  const legacyCrackedKg = Number(raw.crackedPricePerKg ?? 0);
  const legacyPulletKg = Number(raw.pulletPricePerKg ?? 0);
  return {
    id,
    ownerId: String(raw.ownerId ?? ''),
    date: String(raw.date ?? getTodayISO()),
    normalPricePerEgg: Number(
      raw.normalPricePerEgg ?? (legacyNormalKg > 0 ? Math.round(legacyNormalKg / 16) : 0)
    ),
    mediumPricePerEgg: Number(
      raw.mediumPricePerEgg ?? (legacyNormalKg > 0 ? Math.round(legacyNormalKg / 18) : 0)
    ),
    smallPricePerEgg: Number(
      raw.smallPricePerEgg ?? (legacyPulletKg > 0 ? Math.round(legacyPulletKg / 20) : 0)
    ),
    customPricePerEgg: Number(
      raw.customPricePerEgg ?? (legacyCrackedKg > 0 ? Math.round(legacyCrackedKg / 16) : 0)
    ),
    notes: String(raw.notes ?? ''),
    createdAt: (raw.createdAt as Timestamp | null) ?? null,
    updatedAt: (raw.updatedAt as Timestamp | null) ?? null,
  };
}

export function normalizeEggCategory(
  id: string,
  raw: Record<string, unknown>
): EggCategoryItem {
  return {
    id,
    ownerId: String(raw.ownerId ?? ''),
    name: String(raw.name ?? '').trim(),
    defaultPricePerEgg: Number(raw.defaultPricePerEgg ?? 0),
    isActive: raw.isActive !== false,
    sortOrder: Number(raw.sortOrder ?? 0),
    createdAt: (raw.createdAt as Timestamp | null) ?? null,
    updatedAt: (raw.updatedAt as Timestamp | null) ?? null,
  };
}

export function normalizeBuyer(
  id: string,
  raw: Record<string, unknown>
): BuyerProfile {
  return {
    id,
    ownerId: String(raw.ownerId ?? ''),
    name: String(raw.name ?? '').trim(),
    normalPricePerEgg: Number(raw.normalPricePerEgg ?? 0),
    mediumPricePerEgg: Number(raw.mediumPricePerEgg ?? 0),
    smallPricePerEgg: Number(raw.smallPricePerEgg ?? 0),
    customPricePerEgg: Number(raw.customPricePerEgg ?? 0),
    isActive: raw.isActive !== false,
    notes: String(raw.notes ?? ''),
    createdAt: (raw.createdAt as Timestamp | null) ?? null,
    updatedAt: (raw.updatedAt as Timestamp | null) ?? null,
  };
}

export function normalizeFeedIngredient(
  id: string,
  raw: Record<string, unknown>
): FeedIngredient {
  return {
    id,
    ownerId: String(raw.ownerId ?? ''),
    name: String(raw.name ?? '').trim(),
    unit: String(raw.unit ?? 'kg').trim() || 'kg',
    pricePerUnit: Number(raw.pricePerUnit ?? 0),
    notes: String(raw.notes ?? ''),
    createdAt: (raw.createdAt as Timestamp | null) ?? null,
    updatedAt: (raw.updatedAt as Timestamp | null) ?? null,
  };
}

export function normalizeFeedFormulation(
  id: string,
  raw: Record<string, unknown>
): FeedFormulation {
  const rawItems = Array.isArray(raw.items) ? raw.items : [];
  const items: FeedFormulationItem[] = rawItems.map((entry) => {
    const obj = (entry && typeof entry === 'object'
      ? entry
      : {}) as Record<string, unknown>;
    return {
      ingredientId: String(obj.ingredientId ?? ''),
      ingredientName: String(obj.ingredientName ?? ''),
      quantity: Number(obj.quantity ?? 0),
      unit: String(obj.unit ?? 'kg') || 'kg',
      pricePerUnit: Number(obj.pricePerUnit ?? 0),
    };
  });
  const totalQuantity = Number(
    raw.totalQuantity ?? items.reduce((s, i) => s + i.quantity, 0)
  );
  const totalCost = Number(
    raw.totalCost ?? items.reduce((s, i) => s + i.quantity * i.pricePerUnit, 0)
  );
  const costPerKg = Number(
    raw.costPerKg ?? (totalQuantity > 0 ? totalCost / totalQuantity : 0)
  );
  return {
    id,
    ownerId: String(raw.ownerId ?? ''),
    name: String(raw.name ?? '').trim(),
    items,
    totalQuantity,
    totalCost,
    costPerKg,
    notes: String(raw.notes ?? ''),
    createdAt: (raw.createdAt as Timestamp | null) ?? null,
    updatedAt: (raw.updatedAt as Timestamp | null) ?? null,
  };
}

export function normalizeExpense(
  id: string,
  raw: Record<string, unknown>
): FarmExpense {
  const quantity = Math.max(0.01, Number(raw.quantity ?? 1));
  const unitPrice = Math.max(0, Number(raw.unitPrice ?? 0));
  const totalAmount = Number(
    raw.totalAmount !== undefined ? raw.totalAmount : quantity * unitPrice
  );
  return {
    id,
    ownerId: String(raw.ownerId ?? ''),
    date: String(raw.date ?? getTodayISO()),
    category: (raw.category as ExpenseCategory) || 'pakan',
    title: String(raw.title ?? '').trim(),
    formulationId: String(raw.formulationId ?? ''),
    formulationName: String(raw.formulationName ?? ''),
    quantity,
    unit: String(raw.unit ?? 'kg').trim() || 'kg',
    unitPrice,
    totalAmount,
    notes: String(raw.notes ?? ''),
    createdAt: (raw.createdAt as Timestamp | null) ?? null,
    updatedAt: (raw.updatedAt as Timestamp | null) ?? null,
  };
}

export function normalizeSale(id: string, raw: Record<string, unknown>): EggSale {
  const rawCat = String(raw.eggCategory ?? '').trim();
  let eggCategory: EggCategory = 'Normal';
  if (rawCat.length > 0) {
    eggCategory = rawCat.slice(0, VALIDATION_LIMITS.CATEGORY_NAME_MAX);
  } else if (raw.grade === 'pullet') {
    eggCategory = 'Kecil';
  } else if (raw.grade === 'retak') {
    eggCategory = 'Custom';
  }

  const customCategoryName =
    eggCategory === 'Custom'
      ? String(
          raw.customCategoryName ||
            (raw.grade === 'retak' ? 'Telur Retak / Bentes' : 'Custom')
        )
      : '';

  const legacyWeight = Number(raw.weightKg ?? 0);
  const eggCount = Math.max(
    1,
    Math.round(Number(raw.eggCount ?? (legacyWeight > 0 ? legacyWeight * 16 : 1)))
  );
  const rawTotal = Number(raw.totalAmount ?? 0);
  const pricePerEgg = Number(
    raw.pricePerEgg ?? (rawTotal > 0 ? Math.round(rawTotal / eggCount) : 0)
  );
  const totalAmount =
    raw.totalAmount !== undefined
      ? rawTotal
      : Math.round(eggCount * pricePerEgg);

  return {
    id,
    ownerId: String(raw.ownerId ?? ''),
    date: String(raw.date ?? getTodayISO()),
    buyerName: String(raw.buyerName ?? ''),
    eggCategory,
    customCategoryName,
    eggCount,
    pricePerEgg,
    totalAmount,
    paymentMethod: (raw.paymentMethod as PaymentMethod) || 'tunai',
    paymentStatus: (raw.paymentStatus as PaymentStatus) || 'lunas',
    notes: String(raw.notes ?? ''),
    createdAt: (raw.createdAt as Timestamp | null) ?? null,
    updatedAt: (raw.updatedAt as Timestamp | null) ?? null,
  };
}

export async function ensureUserProfile(
  uid: string,
  displayName: string | null,
  farmName?: string
): Promise<void> {
  const ref = doc(db, 'users', uid);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ownerId: uid,
        displayName:
          clampStr(displayName || 'Peternak', VALIDATION_LIMITS.DISPLAY_NAME_MAX) ||
          'Peternak',
        farmName: clampStr(
          farmName || 'Peternakan Layer Saya',
          VALIDATION_LIMITS.FARM_NAME_MAX
        ),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
  }
}

export async function updateFarmProfile(
  uid: string,
  displayName: string,
  farmName: string
): Promise<void> {
  const ref = doc(db, 'users', uid);
  try {
    await updateDoc(ref, {
      displayName:
        clampStr(displayName, VALIDATION_LIMITS.DISPLAY_NAME_MAX) || 'Peternak',
      farmName:
        clampStr(farmName, VALIDATION_LIMITS.FARM_NAME_MAX) || 'Peternakan Layer',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }
}

export interface FlockInput {
  name: string;
  chickInDate: string;
  entryAgeDays: number;
  initialPopulation: number;
  currentPopulation?: number;
  status: FlockStatus;
}

export async function createFlock(uid: string, input: FlockInput): Promise<string> {
  const initialPop =
    input.status === 'sanitasi'
      ? 0
      : Math.round(clampNum(input.initialPopulation, 1, 10000000));

  try {
    const docRef = await addDoc(collection(db, 'flocks'), {
      ownerId: uid,
      name: clampStr(input.name, VALIDATION_LIMITS.FLOCK_NAME_MAX),
      chickInDate: input.chickInDate,
      entryAgeDays: Math.round(clampNum(input.entryAgeDays, 0, 3650)),
      initialPopulation: initialPop,
      currentPopulation: initialPop,
      status: input.status,
      closedAtDate: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return docRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'flocks');
  }
}

export async function updateFlock(
  existingFlock: Flock,
  input: FlockInput,
  flockProductions: DailyProduction[]
): Promise<void> {
  const initialPop =
    input.status === 'sanitasi'
      ? 0
      : Math.round(clampNum(input.initialPopulation, 1, 10000000));
  const currentPop =
    input.status === 'sanitasi'
      ? 0
      : Math.round(
          clampNum(
            input.currentPopulation ?? existingFlock.currentPopulation,
            0,
            10000000
          )
        );
  const cleanName = clampStr(input.name, VALIDATION_LIMITS.FLOCK_NAME_MAX);

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'flocks', existingFlock.id), {
      name: cleanName,
      chickInDate: input.chickInDate,
      entryAgeDays: Math.round(clampNum(input.entryAgeDays, 0, 3650)),
      initialPopulation: initialPop,
      currentPopulation: currentPop,
      status: input.status,
      closedAtDate: existingFlock.closedAtDate || '',
      housingType: deleteField(),
      notes: deleteField(),
      batchCode: deleteField(),
      strain: deleteField(),
      capacity: deleteField(),
      updatedAt: serverTimestamp(),
    });

    if (cleanName !== existingFlock.name) {
      for (const row of flockProductions) {
        const popCount = Math.max(1, Math.round(row.populationCount));
        const totalEggs = row.goodEggs + row.crackedEggs;
        batch.update(doc(db, 'productions', row.id), {
          flockName: cleanName,
          populationCount: popCount,
          totalEggs,
          hdpPercent: clampNum(calculateHDP(totalEggs, popCount), 0, 150),
          brokenEggs: deleteField(),
          totalWeightKg: deleteField(),
          feedType: deleteField(),
          feedKg: deleteField(),
          mortality: deleteField(),
          culling: deleteField(),
          depletionCause: deleteField(),
          notes: deleteField(),
          updatedAt: serverTimestamp(),
        });
      }
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `flocks/${existingFlock.id}`);
  }
}

export async function closeFlockCycle(uid: string, flock: Flock): Promise<void> {
  const today = getTodayISO();
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'flocks', flock.id), {
      name: flock.name,
      chickInDate: flock.chickInDate,
      entryAgeDays: flock.entryAgeDays ?? 112,
      initialPopulation: Math.max(1, flock.initialPopulation),
      currentPopulation: Math.max(0, flock.currentPopulation),
      status: 'selesai',
      closedAtDate: today,
      housingType: deleteField(),
      notes: deleteField(),
      batchCode: deleteField(),
      strain: deleteField(),
      capacity: deleteField(),
      updatedAt: serverTimestamp(),
    });

    const nextSlotRef = doc(collection(db, 'flocks'));
    batch.set(nextSlotRef, {
      ownerId: uid,
      name: flock.name,
      chickInDate: today,
      entryAgeDays: 0,
      initialPopulation: 0,
      currentPopulation: 0,
      status: 'sanitasi',
      closedAtDate: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `closeFlockCycle/${flock.id}`);
  }
}

export async function startNewCycleFromSanitasi(
  sanitasiFlock: Flock,
  input: FlockInput
): Promise<void> {
  const initialPop = Math.round(clampNum(input.initialPopulation, 1, 10000000));
  try {
    await updateDoc(doc(db, 'flocks', sanitasiFlock.id), {
      name: clampStr(input.name, VALIDATION_LIMITS.FLOCK_NAME_MAX),
      chickInDate: input.chickInDate,
      entryAgeDays: Math.round(clampNum(input.entryAgeDays, 0, 3650)),
      initialPopulation: initialPop,
      currentPopulation: initialPop,
      status: 'aktif',
      closedAtDate: '',
      housingType: deleteField(),
      notes: deleteField(),
      batchCode: deleteField(),
      strain: deleteField(),
      capacity: deleteField(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `flocks/${sanitasiFlock.id}`);
  }
}

export async function deleteFlock(flockId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'flocks', flockId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `flocks/${flockId}`);
  }
}

export interface ProductionInput {
  flock: Flock;
  date: string;
  populationCount: number;
  goodEggs: number;
  crackedEggs: number;
}

export async function createProduction(
  uid: string,
  input: ProductionInput
): Promise<string> {
  const populationCount = Math.round(clampNum(input.populationCount, 1, 10000000));
  const goodEggs = Math.round(clampNum(input.goodEggs, 0, 10000000));
  const crackedEggs = Math.round(clampNum(input.crackedEggs, 0, 10000000));
  const totalEggs = goodEggs + crackedEggs;
  const hdpPercent = clampNum(calculateHDP(totalEggs, populationCount), 0, 150);

  try {
    const docRef = await addDoc(collection(db, 'productions'), {
      ownerId: uid,
      flockId: input.flock.id,
      flockName: clampStr(input.flock.name, VALIDATION_LIMITS.FLOCK_NAME_MAX),
      date: input.date,
      populationCount,
      goodEggs,
      crackedEggs,
      totalEggs,
      hdpPercent,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return docRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'productions');
  }
}

export async function updateProduction(
  productionId: string,
  input: ProductionInput
): Promise<void> {
  const populationCount = Math.round(clampNum(input.populationCount, 1, 10000000));
  const goodEggs = Math.round(clampNum(input.goodEggs, 0, 10000000));
  const crackedEggs = Math.round(clampNum(input.crackedEggs, 0, 10000000));
  const totalEggs = goodEggs + crackedEggs;
  const hdpPercent = clampNum(calculateHDP(totalEggs, populationCount), 0, 150);

  try {
    await updateDoc(doc(db, 'productions', productionId), {
      flockId: input.flock.id,
      flockName: clampStr(input.flock.name, VALIDATION_LIMITS.FLOCK_NAME_MAX),
      date: input.date,
      populationCount,
      goodEggs,
      crackedEggs,
      totalEggs,
      hdpPercent,
      brokenEggs: deleteField(),
      totalWeightKg: deleteField(),
      feedType: deleteField(),
      feedKg: deleteField(),
      mortality: deleteField(),
      culling: deleteField(),
      depletionCause: deleteField(),
      notes: deleteField(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `productions/${productionId}`);
  }
}

async function deleteDocsInBatches(
  collectionName: 'productions' | 'sales' | 'prices' | 'expenses',
  ids: string[]
): Promise<number> {
  const uniqueIds = Array.from(new Set(ids.filter(Boolean)));
  if (uniqueIds.length === 0) return 0;

  try {
    const CHUNK_SIZE = 400;
    for (let i = 0; i < uniqueIds.length; i += CHUNK_SIZE) {
      const chunk = uniqueIds.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const id of chunk) {
        batch.delete(doc(db, collectionName, id));
      }
      await batch.commit();
    }
    return uniqueIds.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${collectionName}/batch`);
  }
}

export async function deleteProduction(productionId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'productions', productionId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `productions/${productionId}`);
  }
}

export async function deleteProductionsBatch(ids: string[]): Promise<number> {
  return deleteDocsInBatches('productions', ids);
}

export type DuplicateImportMode = 'skip' | 'overwrite';

export interface ImportBatchResult {
  createdCount: number;
  updatedCount: number;
  skippedCount: number;
}

export async function importProductionsBatch(
  uid: string,
  rows: ProductionInput[],
  mode: DuplicateImportMode,
  existingProductions: DailyProduction[]
): Promise<ImportBatchResult> {
  const existingMap = new Map<string, DailyProduction>();
  for (const p of existingProductions) {
    existingMap.set(`${p.flockId}__${p.date}`, p);
  }

  let createdCount = 0;
  let updatedCount = 0;
  let skippedCount = 0;

  type PendingOp =
    | { type: 'create'; payload: Record<string, unknown> }
    | { type: 'update'; id: string; payload: Record<string, unknown> };

  const ops: PendingOp[] = [];

  for (const input of rows) {
    const populationCount = Math.round(clampNum(input.populationCount, 1, 10000000));
    const goodEggs = Math.round(clampNum(input.goodEggs, 0, 10000000));
    const crackedEggs = Math.round(clampNum(input.crackedEggs, 0, 10000000));
    const totalEggs = goodEggs + crackedEggs;
    const hdpPercent = clampNum(calculateHDP(totalEggs, populationCount), 0, 150);
    const flockName = clampStr(input.flock.name, VALIDATION_LIMITS.FLOCK_NAME_MAX);

    const existing = existingMap.get(`${input.flock.id}__${input.date}`);
    if (existing) {
      if (mode === 'skip') {
        skippedCount++;
        continue;
      }
      updatedCount++;
      ops.push({
        type: 'update',
        id: existing.id,
        payload: {
          flockId: input.flock.id,
          flockName,
          date: input.date,
          populationCount,
          goodEggs,
          crackedEggs,
          totalEggs,
          hdpPercent,
          brokenEggs: deleteField(),
          totalWeightKg: deleteField(),
          feedType: deleteField(),
          feedKg: deleteField(),
          mortality: deleteField(),
          culling: deleteField(),
          depletionCause: deleteField(),
          notes: deleteField(),
          updatedAt: serverTimestamp(),
        },
      });
    } else {
      createdCount++;
      ops.push({
        type: 'create',
        payload: {
          ownerId: uid,
          flockId: input.flock.id,
          flockName,
          date: input.date,
          populationCount,
          goodEggs,
          crackedEggs,
          totalEggs,
          hdpPercent,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
      });
    }
  }

  try {
    const CHUNK_SIZE = 400;
    for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
      const chunk = ops.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const op of chunk) {
        if (op.type === 'create') {
          batch.set(doc(collection(db, 'productions')), op.payload);
        } else {
          batch.update(doc(db, 'productions', op.id), op.payload);
        }
      }
      await batch.commit();
    }
    return { createdCount, updatedCount, skippedCount };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'productions/importBatch');
  }
}

export interface PriceInput {
  date: string;
  normalPricePerEgg: number;
  mediumPricePerEgg: number;
  smallPricePerEgg: number;
  customPricePerEgg: number;
  notes: string;
}

export async function createPrice(uid: string, input: PriceInput): Promise<string> {
  try {
    const docRef = await addDoc(collection(db, 'prices'), {
      ownerId: uid,
      date: input.date,
      normalPricePerEgg: Number(clampNum(input.normalPricePerEgg, 0, 10000000).toFixed(2)),
      mediumPricePerEgg: Number(clampNum(input.mediumPricePerEgg, 0, 10000000).toFixed(2)),
      smallPricePerEgg: Number(clampNum(input.smallPricePerEgg, 0, 10000000).toFixed(2)),
      customPricePerEgg: Number(clampNum(input.customPricePerEgg, 0, 10000000).toFixed(2)),
      notes: clampStr(input.notes, VALIDATION_LIMITS.NOTES_MAX),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return docRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'prices');
  }
}

export async function deletePrice(priceId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'prices', priceId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `prices/${priceId}`);
  }
}

export async function deletePricesBatch(ids: string[]): Promise<number> {
  return deleteDocsInBatches('prices', ids);
}

export interface EggCategoryInput {
  name: string;
  defaultPricePerEgg: number;
  isActive: boolean;
  sortOrder: number;
}

export async function createEggCategory(
  uid: string,
  input: EggCategoryInput
): Promise<string> {
  const name = clampStr(input.name, VALIDATION_LIMITS.CATEGORY_NAME_MAX);
  try {
    const docRef = await addDoc(collection(db, 'eggCategories'), {
      ownerId: uid,
      name,
      defaultPricePerEgg: Number(clampNum(input.defaultPricePerEgg, 0, 10000000).toFixed(2)),
      isActive: Boolean(input.isActive),
      sortOrder: Math.round(clampNum(input.sortOrder, 0, 10000)),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return docRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'eggCategories');
  }
}

export async function updateEggCategory(
  categoryId: string,
  input: EggCategoryInput
): Promise<void> {
  const name = clampStr(input.name, VALIDATION_LIMITS.CATEGORY_NAME_MAX);
  try {
    await updateDoc(doc(db, 'eggCategories', categoryId), {
      name,
      defaultPricePerEgg: Number(clampNum(input.defaultPricePerEgg, 0, 10000000).toFixed(2)),
      isActive: Boolean(input.isActive),
      sortOrder: Math.round(clampNum(input.sortOrder, 0, 10000)),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `eggCategories/${categoryId}`);
  }
}

export async function deleteEggCategory(categoryId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'eggCategories', categoryId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `eggCategories/${categoryId}`);
  }
}

export async function seedDefaultEggCategories(
  uid: string,
  latestPrice: EggPrice | null
): Promise<void> {
  const defaults: EggCategoryInput[] = [
    {
      name: 'Normal',
      defaultPricePerEgg: latestPrice?.normalPricePerEgg || 1750,
      isActive: true,
      sortOrder: 1,
    },
    {
      name: 'Tanggung',
      defaultPricePerEgg: latestPrice?.mediumPricePerEgg || 1600,
      isActive: true,
      sortOrder: 2,
    },
    {
      name: 'Kecil',
      defaultPricePerEgg: latestPrice?.smallPricePerEgg || 1400,
      isActive: true,
      sortOrder: 3,
    },
  ];

  try {
    const batch = writeBatch(db);
    for (const item of defaults) {
      const ref = doc(collection(db, 'eggCategories'));
      batch.set(ref, {
        ownerId: uid,
        name: item.name,
        defaultPricePerEgg: item.defaultPricePerEgg,
        isActive: item.isActive,
        sortOrder: item.sortOrder,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'seedDefaultEggCategories');
  }
}

export interface BuyerInput {
  name: string;
  normalPricePerEgg: number;
  mediumPricePerEgg: number;
  smallPricePerEgg: number;
  customPricePerEgg: number;
  isActive: boolean;
  notes: string;
}

export async function createBuyer(uid: string, input: BuyerInput): Promise<string> {
  const name = clampStr(input.name, VALIDATION_LIMITS.BUYER_NAME_MAX);
  try {
    const docRef = await addDoc(collection(db, 'buyers'), {
      ownerId: uid,
      name,
      normalPricePerEgg: Number(clampNum(input.normalPricePerEgg, 0, 10000000).toFixed(2)),
      mediumPricePerEgg: Number(clampNum(input.mediumPricePerEgg, 0, 10000000).toFixed(2)),
      smallPricePerEgg: Number(clampNum(input.smallPricePerEgg, 0, 10000000).toFixed(2)),
      customPricePerEgg: Number(clampNum(input.customPricePerEgg, 0, 10000000).toFixed(2)),
      isActive: Boolean(input.isActive),
      notes: clampStr(input.notes, VALIDATION_LIMITS.NOTES_MAX),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return docRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'buyers');
  }
}

export async function updateBuyer(
  buyerId: string,
  input: BuyerInput
): Promise<void> {
  const name = clampStr(input.name, VALIDATION_LIMITS.BUYER_NAME_MAX);
  try {
    await updateDoc(doc(db, 'buyers', buyerId), {
      name,
      normalPricePerEgg: Number(clampNum(input.normalPricePerEgg, 0, 10000000).toFixed(2)),
      mediumPricePerEgg: Number(clampNum(input.mediumPricePerEgg, 0, 10000000).toFixed(2)),
      smallPricePerEgg: Number(clampNum(input.smallPricePerEgg, 0, 10000000).toFixed(2)),
      customPricePerEgg: Number(clampNum(input.customPricePerEgg, 0, 10000000).toFixed(2)),
      isActive: Boolean(input.isActive),
      notes: clampStr(input.notes, VALIDATION_LIMITS.NOTES_MAX),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `buyers/${buyerId}`);
  }
}

export async function deleteBuyer(buyerId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'buyers', buyerId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `buyers/${buyerId}`);
  }
}

export async function upsertBuyerPricesFromSale(
  uid: string,
  buyerName: string,
  existingBuyers: BuyerProfile[],
  prices: {
    normalPricePerEgg: number;
    mediumPricePerEgg: number;
    smallPricePerEgg: number;
    customPricePerEgg: number;
  }
): Promise<void> {
  const cleanName = clampStr(buyerName, VALIDATION_LIMITS.BUYER_NAME_MAX);
  if (!cleanName) return;

  const normal = Number(clampNum(prices.normalPricePerEgg, 0, 10000000).toFixed(2));
  const medium = Number(clampNum(prices.mediumPricePerEgg, 0, 10000000).toFixed(2));
  const small = Number(clampNum(prices.smallPricePerEgg, 0, 10000000).toFixed(2));
  const custom = Number(clampNum(prices.customPricePerEgg, 0, 10000000).toFixed(2));

  const matched = existingBuyers.find(
    (b) => b.name.trim().toLowerCase() === cleanName.toLowerCase()
  );

  if (matched) {
    const unchanged =
      Number(matched.normalPricePerEgg.toFixed(2)) === normal &&
      Number(matched.mediumPricePerEgg.toFixed(2)) === medium &&
      Number(matched.smallPricePerEgg.toFixed(2)) === small &&
      Number(matched.customPricePerEgg.toFixed(2)) === custom;

    if (unchanged) return;

    await updateBuyer(matched.id, {
      name: matched.name,
      normalPricePerEgg: normal,
      mediumPricePerEgg: medium,
      smallPricePerEgg: small,
      customPricePerEgg: custom,
      isActive: matched.isActive,
      notes: matched.notes,
    });
    return;
  }

  await createBuyer(uid, {
    name: cleanName,
    normalPricePerEgg: normal,
    mediumPricePerEgg: medium,
    smallPricePerEgg: small,
    customPricePerEgg: custom,
    isActive: true,
    notes: '',
  });
}

export async function seedBuyersFromSalesHistory(
  uid: string,
  sales: EggSale[],
  existingBuyers: BuyerProfile[],
  fallbackPrices: {
    normal: number;
    medium: number;
    small: number;
    custom: number;
  }
): Promise<number> {
  const existingNames = new Set(
    existingBuyers.map((b) => b.name.trim().toLowerCase())
  );
  const sortedSales = [...sales].sort((a, b) => {
    const cmp = b.date.localeCompare(a.date);
    if (cmp !== 0) return cmp;
    return (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0);
  });

  const buyerMap = new Map<
    string,
    {
      name: string;
      normal: number;
      medium: number;
      small: number;
      custom: number;
    }
  >();

  for (const s of sortedSales) {
    const clean = clampStr(s.buyerName, VALIDATION_LIMITS.BUYER_NAME_MAX);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (existingNames.has(key)) continue;

    if (!buyerMap.has(key)) {
      buyerMap.set(key, {
        name: clean,
        normal: fallbackPrices.normal,
        medium: fallbackPrices.medium,
        small: fallbackPrices.small,
        custom: fallbackPrices.custom,
      });
    }

    const entry = buyerMap.get(key)!;
    const cat = s.eggCategory.trim().toLowerCase();
    if (cat === 'normal' && entry.normal === fallbackPrices.normal) {
      entry.normal = s.pricePerEgg;
    } else if (cat === 'tanggung' && entry.medium === fallbackPrices.medium) {
      entry.medium = s.pricePerEgg;
    } else if (cat === 'kecil' && entry.small === fallbackPrices.small) {
      entry.small = s.pricePerEgg;
    } else if (
      cat !== 'normal' &&
      cat !== 'tanggung' &&
      cat !== 'kecil' &&
      entry.custom === fallbackPrices.custom
    ) {
      entry.custom = s.pricePerEgg;
    }
  }

  const candidates = Array.from(buyerMap.values()).slice(0, 50);
  if (candidates.length === 0) return 0;

  try {
    const batch = writeBatch(db);
    for (const item of candidates) {
      const ref = doc(collection(db, 'buyers'));
      batch.set(ref, {
        ownerId: uid,
        name: item.name,
        normalPricePerEgg: Number(clampNum(item.normal, 0, 10000000).toFixed(2)),
        mediumPricePerEgg: Number(clampNum(item.medium, 0, 10000000).toFixed(2)),
        smallPricePerEgg: Number(clampNum(item.small, 0, 10000000).toFixed(2)),
        customPricePerEgg: Number(clampNum(item.custom, 0, 10000000).toFixed(2)),
        isActive: true,
        notes: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    return candidates.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'seedBuyersFromSalesHistory');
  }
}

export interface SaleInput {
  date: string;
  buyerName: string;
  eggCategory: EggCategory;
  customCategoryName: string;
  eggCount: number;
  pricePerEgg: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  notes: string;
}

export async function createSale(uid: string, input: SaleInput): Promise<string> {
  const eggCategory =
    clampStr(input.eggCategory, VALIDATION_LIMITS.CATEGORY_NAME_MAX) || 'Normal';
  const eggCount = Math.round(clampNum(input.eggCount, 1, 50000000));
  const pricePerEgg = Number(clampNum(input.pricePerEgg, 0, 10000000).toFixed(2));
  const totalAmount = Number((eggCount * pricePerEgg).toFixed(2));
  const customCategoryName =
    eggCategory === 'Custom'
      ? clampStr(input.customCategoryName, VALIDATION_LIMITS.CUSTOM_CATEGORY_MAX)
      : '';

  try {
    const docRef = await addDoc(collection(db, 'sales'), {
      ownerId: uid,
      date: input.date,
      buyerName: clampStr(input.buyerName, VALIDATION_LIMITS.BUYER_NAME_MAX),
      eggCategory,
      customCategoryName,
      eggCount,
      pricePerEgg,
      totalAmount,
      paymentMethod: input.paymentMethod,
      paymentStatus: input.paymentStatus,
      notes: clampStr(input.notes, VALIDATION_LIMITS.NOTES_MAX),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return docRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'sales');
  }
}

export async function importSalesBatch(
  uid: string,
  rows: SaleInput[]
): Promise<number> {
  const payloads = rows.map((input) => {
    const eggCategory =
      clampStr(input.eggCategory, VALIDATION_LIMITS.CATEGORY_NAME_MAX) || 'Normal';
    const eggCount = Math.round(clampNum(input.eggCount, 1, 50000000));
    const pricePerEgg = Number(clampNum(input.pricePerEgg, 0, 10000000).toFixed(2));
    const totalAmount = Number((eggCount * pricePerEgg).toFixed(2));
    const customCategoryName =
      eggCategory === 'Custom'
        ? clampStr(input.customCategoryName, VALIDATION_LIMITS.CUSTOM_CATEGORY_MAX) ||
          'Custom'
        : '';

    return {
      ownerId: uid,
      date: input.date,
      buyerName: clampStr(input.buyerName, VALIDATION_LIMITS.BUYER_NAME_MAX),
      eggCategory,
      customCategoryName,
      eggCount,
      pricePerEgg,
      totalAmount,
      paymentMethod: input.paymentMethod,
      paymentStatus: input.paymentStatus,
      notes: clampStr(input.notes, VALIDATION_LIMITS.NOTES_MAX),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
  });

  try {
    const CHUNK_SIZE = 400;
    for (let i = 0; i < payloads.length; i += CHUNK_SIZE) {
      const chunk = payloads.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const payload of chunk) {
        batch.set(doc(collection(db, 'sales')), payload);
      }
      await batch.commit();
    }
    return payloads.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'sales/importBatch');
  }
}

export async function updateSale(saleId: string, input: SaleInput): Promise<void> {
  const eggCategory =
    clampStr(input.eggCategory, VALIDATION_LIMITS.CATEGORY_NAME_MAX) || 'Normal';
  const eggCount = Math.round(clampNum(input.eggCount, 1, 50000000));
  const pricePerEgg = Number(clampNum(input.pricePerEgg, 0, 10000000).toFixed(2));
  const totalAmount = Number((eggCount * pricePerEgg).toFixed(2));
  const customCategoryName =
    eggCategory === 'Custom'
      ? clampStr(input.customCategoryName, VALIDATION_LIMITS.CUSTOM_CATEGORY_MAX)
      : '';

  try {
    await updateDoc(doc(db, 'sales', saleId), {
      date: input.date,
      buyerName: clampStr(input.buyerName, VALIDATION_LIMITS.BUYER_NAME_MAX),
      eggCategory,
      customCategoryName,
      eggCount,
      pricePerEgg,
      totalAmount,
      paymentMethod: input.paymentMethod,
      paymentStatus: input.paymentStatus,
      notes: clampStr(input.notes, VALIDATION_LIMITS.NOTES_MAX),
      grade: deleteField(),
      weightKg: deleteField(),
      pricePerKg: deleteField(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `sales/${saleId}`);
  }
}

export async function updateSalePaymentStatus(
  sale: EggSale,
  paymentStatus: PaymentStatus,
  paymentMethod: PaymentMethod
): Promise<void> {
  const totalAmount = Number((sale.eggCount * sale.pricePerEgg).toFixed(2));
  try {
    await updateDoc(doc(db, 'sales', sale.id), {
      date: sale.date,
      buyerName: clampStr(sale.buyerName, VALIDATION_LIMITS.BUYER_NAME_MAX),
      eggCategory: sale.eggCategory,
      customCategoryName:
        sale.eggCategory === 'Custom'
          ? clampStr(
              sale.customCategoryName || 'Custom',
              VALIDATION_LIMITS.CUSTOM_CATEGORY_MAX
            )
          : '',
      eggCount: Math.max(1, Math.round(sale.eggCount)),
      pricePerEgg: Math.max(0, Number(sale.pricePerEgg)),
      totalAmount,
      paymentStatus,
      paymentMethod,
      notes: clampStr(sale.notes, VALIDATION_LIMITS.NOTES_MAX),
      grade: deleteField(),
      weightKg: deleteField(),
      pricePerKg: deleteField(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `sales/${sale.id}`);
  }
}

export async function deleteSale(saleId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'sales', saleId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `sales/${saleId}`);
  }
}

export async function deleteSalesBatch(ids: string[]): Promise<number> {
  return deleteDocsInBatches('sales', ids);
}

/**
 * Explicit user-triggered sample data loader (strictly <= 10 documents total).
 */
export async function seedSampleFarmData(uid: string): Promise<void> {
  const today = new Date();
  const formatOffsetDate = (daysAgo: number): string => {
    const d = new Date(today);
    d.setDate(d.getDate() - daysAgo);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };

  try {
    const flockRef = await addDoc(collection(db, 'flocks'), {
      ownerId: uid,
      name: 'Kandang A-01',
      chickInDate: formatOffsetDate(45),
      entryAgeDays: 112,
      initialPopulation: 2000,
      currentPopulation: 1995,
      status: 'aktif',
      closedAtDate: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const batch = writeBatch(db);
    const sampleHdpDays = [
      { daysAgo: 5, pop: 2000, good: 1680, cracked: 24 },
      { daysAgo: 4, pop: 1998, good: 1692, cracked: 22 },
      { daysAgo: 3, pop: 1997, good: 1710, cracked: 20 },
      { daysAgo: 2, pop: 1996, good: 1724, cracked: 21 },
      { daysAgo: 1, pop: 1995, good: 1735, cracked: 19 },
      { daysAgo: 0, pop: 1995, good: 1748, cracked: 18 },
    ];

    sampleHdpDays.forEach((row) => {
      const totalEggs = row.good + row.cracked;
      const prodRef = doc(collection(db, 'productions'));
      batch.set(prodRef, {
        ownerId: uid,
        flockId: flockRef.id,
        flockName: 'Kandang A-01',
        date: formatOffsetDate(row.daysAgo),
        populationCount: row.pop,
        goodEggs: row.good,
        crackedEggs: row.cracked,
        totalEggs,
        hdpPercent: calculateHDP(totalEggs, row.pop),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    const priceRef = doc(collection(db, 'prices'));
    batch.set(priceRef, {
      ownerId: uid,
      date: formatOffsetDate(0),
      normalPricePerEgg: 1750,
      mediumPricePerEgg: 1600,
      smallPricePerEgg: 1400,
      customPricePerEgg: 1400,
      notes: 'Harga kandang acuan per butir per kategori',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const sale1Ref = doc(collection(db, 'sales'));
    batch.set(sale1Ref, {
      ownerId: uid,
      date: formatOffsetDate(1),
      buyerName: 'Agen Telur Berkah Jaya',
      eggCategory: 'Normal',
      customCategoryName: '',
      eggCount: 480,
      pricePerEgg: 1750,
      totalAmount: 840000,
      paymentMethod: 'tunai',
      paymentStatus: 'lunas',
      notes: 'Pengiriman pagi',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const sale2Ref = doc(collection(db, 'sales'));
    batch.set(sale2Ref, {
      ownerId: uid,
      date: formatOffsetDate(0),
      buyerName: 'Toko Kue Sari',
      eggCategory: 'Custom',
      customCategoryName: 'Telur Retak / Sortir',
      eggCount: 120,
      pricePerEgg: 1400,
      totalAmount: 168000,
      paymentMethod: 'transfer',
      paymentStatus: 'lunas',
      notes: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'seedSampleFarmData');
  }
}

export interface FeedIngredientInput {
  name: string;
  unit: string;
  pricePerUnit: number;
  notes: string;
}

export async function createFeedIngredient(
  uid: string,
  input: FeedIngredientInput
): Promise<string> {
  const name = clampStr(input.name, VALIDATION_LIMITS.INGREDIENT_NAME_MAX);
  const unit = clampStr(input.unit, VALIDATION_LIMITS.UNIT_MAX) || 'kg';
  try {
    const docRef = await addDoc(collection(db, 'feedIngredients'), {
      ownerId: uid,
      name,
      unit,
      pricePerUnit: Number(clampNum(input.pricePerUnit, 0, 10000000).toFixed(2)),
      notes: clampStr(input.notes, VALIDATION_LIMITS.NOTES_MAX),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return docRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'feedIngredients');
  }
}

export async function updateFeedIngredient(
  ingredientId: string,
  input: FeedIngredientInput
): Promise<void> {
  const name = clampStr(input.name, VALIDATION_LIMITS.INGREDIENT_NAME_MAX);
  const unit = clampStr(input.unit, VALIDATION_LIMITS.UNIT_MAX) || 'kg';
  try {
    await updateDoc(doc(db, 'feedIngredients', ingredientId), {
      name,
      unit,
      pricePerUnit: Number(clampNum(input.pricePerUnit, 0, 10000000).toFixed(2)),
      notes: clampStr(input.notes, VALIDATION_LIMITS.NOTES_MAX),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `feedIngredients/${ingredientId}`);
  }
}

export async function deleteFeedIngredient(ingredientId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'feedIngredients', ingredientId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `feedIngredients/${ingredientId}`);
  }
}

export async function seedDefaultFeedIngredients(uid: string): Promise<void> {
  const defaults: FeedIngredientInput[] = [
    { name: 'Jagung Giling', unit: 'kg', pricePerUnit: 5800, notes: 'Sumber energi utama' },
    { name: 'Konsentrat Layer', unit: 'kg', pricePerUnit: 11200, notes: 'Protein & asam amino' },
    { name: 'Dedak Halus / Bekatul', unit: 'kg', pricePerUnit: 3500, notes: 'Serat & pengisi' },
    { name: 'Mineral / Grit Kalsium', unit: 'kg', pricePerUnit: 4500, notes: 'Kualitas kerabang telur' },
  ];

  try {
    const batch = writeBatch(db);
    for (const item of defaults) {
      const ref = doc(collection(db, 'feedIngredients'));
      batch.set(ref, {
        ownerId: uid,
        name: item.name,
        unit: item.unit,
        pricePerUnit: item.pricePerUnit,
        notes: item.notes,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'seedDefaultFeedIngredients');
  }
}

export interface FeedFormulationInput {
  name: string;
  items: FeedFormulationItem[];
  notes: string;
}

function sanitizeFormulationItems(items: FeedFormulationItem[]) {
  const cleanItems = items
    .slice(0, 20)
    .map((item) => ({
      ingredientId: clampStr(item.ingredientId, 128),
      ingredientName: clampStr(item.ingredientName, VALIDATION_LIMITS.INGREDIENT_NAME_MAX),
      quantity: Number(clampNum(item.quantity, 0.01, 1000000).toFixed(2)),
      unit: clampStr(item.unit, VALIDATION_LIMITS.UNIT_MAX) || 'kg',
      pricePerUnit: Number(clampNum(item.pricePerUnit, 0, 10000000).toFixed(2)),
    }))
    .filter((i) => i.ingredientId && i.ingredientName && i.quantity > 0);

  const totalQuantity = Number(
    cleanItems.reduce((sum, item) => sum + item.quantity, 0).toFixed(2)
  );
  const totalCost = Number(
    cleanItems.reduce((sum, item) => sum + item.quantity * item.pricePerUnit, 0).toFixed(2)
  );
  const costPerKg =
    totalQuantity > 0 ? Number((totalCost / totalQuantity).toFixed(2)) : 0;

  return { cleanItems, totalQuantity, totalCost, costPerKg };
}

export async function createFeedFormulation(
  uid: string,
  input: FeedFormulationInput
): Promise<string> {
  const name = clampStr(input.name, VALIDATION_LIMITS.FORMULATION_NAME_MAX);
  const { cleanItems, totalQuantity, totalCost, costPerKg } = sanitizeFormulationItems(
    input.items
  );
  if (cleanItems.length === 0) {
    throw new Error('Minimal 1 bahan pakan harus dipilih dalam formulasi.');
  }

  try {
    const docRef = await addDoc(collection(db, 'feedFormulations'), {
      ownerId: uid,
      name,
      items: cleanItems,
      totalQuantity,
      totalCost,
      costPerKg,
      notes: clampStr(input.notes, VALIDATION_LIMITS.NOTES_MAX),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return docRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'feedFormulations');
  }
}

export async function updateFeedFormulation(
  formulationId: string,
  input: FeedFormulationInput
): Promise<void> {
  const name = clampStr(input.name, VALIDATION_LIMITS.FORMULATION_NAME_MAX);
  const { cleanItems, totalQuantity, totalCost, costPerKg } = sanitizeFormulationItems(
    input.items
  );
  if (cleanItems.length === 0) {
    throw new Error('Minimal 1 bahan pakan harus dipilih dalam formulasi.');
  }

  try {
    await updateDoc(doc(db, 'feedFormulations', formulationId), {
      name,
      items: cleanItems,
      totalQuantity,
      totalCost,
      costPerKg,
      notes: clampStr(input.notes, VALIDATION_LIMITS.NOTES_MAX),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `feedFormulations/${formulationId}`);
  }
}

export async function deleteFeedFormulation(formulationId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'feedFormulations', formulationId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `feedFormulations/${formulationId}`);
  }
}

export interface ExpenseInput {
  date: string;
  category: ExpenseCategory;
  title: string;
  formulationId: string;
  formulationName: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  notes: string;
}

export async function createExpense(uid: string, input: ExpenseInput): Promise<string> {
  const quantity = Number(clampNum(input.quantity, 0.01, 50000000).toFixed(2));
  const unitPrice = Number(clampNum(input.unitPrice, 0, 1000000000).toFixed(2));
  const totalAmount = Number((quantity * unitPrice).toFixed(2));
  const formulationId = clampStr(input.formulationId, 128);
  const formulationName = formulationId
    ? clampStr(input.formulationName, VALIDATION_LIMITS.FORMULATION_NAME_MAX)
    : '';

  try {
    const docRef = await addDoc(collection(db, 'expenses'), {
      ownerId: uid,
      date: input.date,
      category: input.category,
      title: clampStr(input.title, VALIDATION_LIMITS.EXPENSE_TITLE_MAX),
      formulationId,
      formulationName,
      quantity,
      unit: clampStr(input.unit, VALIDATION_LIMITS.UNIT_MAX) || 'kg',
      unitPrice,
      totalAmount,
      notes: clampStr(input.notes, VALIDATION_LIMITS.NOTES_MAX),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return docRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'expenses');
  }
}

export async function updateExpense(
  expenseId: string,
  input: ExpenseInput
): Promise<void> {
  const quantity = Number(clampNum(input.quantity, 0.01, 50000000).toFixed(2));
  const unitPrice = Number(clampNum(input.unitPrice, 0, 1000000000).toFixed(2));
  const totalAmount = Number((quantity * unitPrice).toFixed(2));
  const formulationId = clampStr(input.formulationId, 128);
  const formulationName = formulationId
    ? clampStr(input.formulationName, VALIDATION_LIMITS.FORMULATION_NAME_MAX)
    : '';

  try {
    await updateDoc(doc(db, 'expenses', expenseId), {
      date: input.date,
      category: input.category,
      title: clampStr(input.title, VALIDATION_LIMITS.EXPENSE_TITLE_MAX),
      formulationId,
      formulationName,
      quantity,
      unit: clampStr(input.unit, VALIDATION_LIMITS.UNIT_MAX) || 'kg',
      unitPrice,
      totalAmount,
      notes: clampStr(input.notes, VALIDATION_LIMITS.NOTES_MAX),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `expenses/${expenseId}`);
  }
}

export async function deleteExpense(expenseId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'expenses', expenseId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `expenses/${expenseId}`);
  }
}

export async function deleteExpensesBatch(ids: string[]): Promise<number> {
  return deleteDocsInBatches('expenses', ids);
}
