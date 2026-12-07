import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Download,
  Pencil,
  Plus,
  Receipt,
  Search,
  Sparkles,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import {
  ExpenseCategory,
  FarmExpense,
  FeedFormulation,
  FeedFormulationItem,
  FeedIngredient,
  VALIDATION_LIMITS,
} from '../types';
import {
  createExpense,
  createFeedFormulation,
  createFeedIngredient,
  deleteExpense,
  deleteExpensesBatch,
  deleteFeedFormulation,
  deleteFeedIngredient,
  seedDefaultFeedIngredients,
  updateExpense,
  updateFeedFormulation,
  updateFeedIngredient,
} from '../services/farmService';
import {
  exportToCSV,
  formatDateID,
  formatIDR,
  formatNumber,
  getTodayISO,
} from '../utils/format';

interface ExpensesPanelProps {
  uid: string;
  ingredients: FeedIngredient[];
  formulations: FeedFormulation[];
  expenses: FarmExpense[];
}

const EXPENSE_CATEGORY_LABEL: Record<ExpenseCategory, string> = {
  pakan: 'Pakan',
  obat_vaksin: 'Obat & Vaksin',
  operasional: 'Operasional',
  peralatan: 'Peralatan',
  tenaga_kerja: 'Tenaga Kerja',
  lainnya: 'Lainnya',
};

type SectionView = 'all' | 'formulations' | 'ingredients' | 'history';

interface BuilderRow {
  rowKey: string;
  ingredientId: string;
  quantity: number;
}

export const ExpensesPanel: React.FC<ExpensesPanelProps> = ({
  uid,
  ingredients,
  formulations,
  expenses,
}) => {
  const [sectionView, setSectionView] = useState<SectionView>('all');
  const [notice, setNotice] = useState<string | null>(null);

  // Live ingredient lookup map
  const ingredientMap = useMemo(() => {
    const map = new Map<string, FeedIngredient>();
    for (const ing of ingredients) {
      map.set(ing.id, ing);
    }
    return map;
  }, [ingredients]);

  const sortedIngredients = useMemo(
    () =>
      [...ingredients].sort((a, b) => a.name.localeCompare(b.name, 'id-ID')),
    [ingredients]
  );

  // Compute live cost metrics for every saved formulation using current ingredient prices
  const liveFormulations = useMemo(() => {
    return [...formulations]
      .sort((a, b) => a.name.localeCompare(b.name, 'id-ID'))
      .map((f) => {
        const resolvedItems = f.items.map((item) => {
          const liveIng = ingredientMap.get(item.ingredientId);
          const currentPrice = liveIng ? liveIng.pricePerUnit : item.pricePerUnit;
          const currentName = liveIng ? liveIng.name : item.ingredientName;
          const currentUnit = liveIng ? liveIng.unit : item.unit;
          const subtotal = Number((item.quantity * currentPrice).toFixed(2));
          return {
            ...item,
            ingredientName: currentName,
            unit: currentUnit,
            pricePerUnit: currentPrice,
            subtotal,
            priceChanged: liveIng ? liveIng.pricePerUnit !== item.pricePerUnit : false,
          };
        });
        const totalQuantity = Number(
          resolvedItems.reduce((sum, i) => sum + i.quantity, 0).toFixed(2)
        );
        const totalCost = Number(
          resolvedItems.reduce((sum, i) => sum + i.subtotal, 0).toFixed(2)
        );
        const costPerKg =
          totalQuantity > 0 ? Number((totalCost / totalQuantity).toFixed(2)) : 0;

        return {
          ...f,
          resolvedItems,
          liveTotalQuantity: totalQuantity,
          liveTotalCost: totalCost,
          liveCostPerKg: costPerKg,
        };
      });
  }, [formulations, ingredientMap]);

  // --- Master Bahan Pakan State ---
  const [showIngAddForm, setShowIngAddForm] = useState(false);
  const [ingName, setIngName] = useState('');
  const [ingUnit, setIngUnit] = useState('kg');
  const [ingPrice, setIngPrice] = useState<number>(5000);
  const [ingNotes, setIngNotes] = useState('');
  const [ingSaving, setIngSaving] = useState(false);
  const [ingError, setIngError] = useState<string | null>(null);
  const [seedingIng, setSeedingIng] = useState(false);

  const [editingIngId, setEditingIngId] = useState<string | null>(null);
  const [editIngName, setEditIngName] = useState('');
  const [editIngUnit, setEditIngUnit] = useState('kg');
  const [editIngPrice, setEditIngPrice] = useState<number>(0);
  const [editIngNotes, setEditIngNotes] = useState('');
  const [savingIngEdit, setSavingIngEdit] = useState(false);
  const [confirmDeleteIngId, setConfirmDeleteIngId] = useState<string | null>(null);

  // --- Formulasi Pakan State ---
  const [showFormBuilder, setShowFormBuilder] = useState(false);
  const [editingFormId, setEditingFormId] = useState<string | null>(null);
  const [formName, setFormName] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [builderRows, setBuilderRows] = useState<BuilderRow[]>([]);
  const [formSaving, setFormSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmDeleteFormId, setConfirmDeleteFormId] = useState<string | null>(null);

  // --- Catatan Pengeluaran State ---
  const [showExpForm, setShowExpForm] = useState(false);
  const [editingExpId, setEditingExpId] = useState<string | null>(null);
  const [expDate, setExpDate] = useState(getTodayISO());
  const [expCategory, setExpCategory] = useState<ExpenseCategory>('pakan');
  const [expSourceMode, setExpSourceMode] = useState<'formulation' | 'ingredient' | 'manual'>(
    'formulation'
  );
  const [expFormulationId, setExpFormulationId] = useState('');
  const [expSelectedIngId, setExpSelectedIngId] = useState('');
  const [expTitle, setExpTitle] = useState('');
  const [expQuantity, setExpQuantity] = useState<number>(100);
  const [expUnit, setExpUnit] = useState('kg');
  const [expUnitPrice, setExpUnitPrice] = useState<number>(0);
  const [expNotes, setExpNotes] = useState('');
  const [expSaving, setExpSaving] = useState(false);
  const [quickFeedSaving, setQuickFeedSaving] = useState(false);
  const [expError, setExpError] = useState<string | null>(null);

  // --- Riwayat Filter & Bulk Delete State ---
  const [filterCategory, setFilterCategory] = useState<'all' | ExpenseCategory>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [confirmDeleteExpId, setConfirmDeleteExpId] = useState<string | null>(null);
  const [selectedExpIds, setSelectedExpIds] = useState<string[]>([]);
  const [bulkDeleteTarget, setBulkDeleteTarget] = useState<'selected' | 'all' | null>(null);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const selectAllRef = useRef<HTMLInputElement>(null);

  // --- KPIs ---
  const metrics = useMemo(() => {
    const totalAmount = expenses.reduce((s, e) => s + e.totalAmount, 0);
    const feedAmount = expenses
      .filter((e) => e.category === 'pakan')
      .reduce((s, e) => s + e.totalAmount, 0);
    const feedShare = totalAmount > 0 ? (feedAmount / totalAmount) * 100 : 0;
    const avgCostPerKg =
      liveFormulations.length > 0
        ? liveFormulations.reduce((s, f) => s + f.liveCostPerKg, 0) /
          liveFormulations.length
        : 0;
    return {
      totalAmount,
      feedAmount,
      feedShare,
      avgCostPerKg,
    };
  }, [expenses, liveFormulations]);

  // --- 1-Click Feed Expense Preset (Matches Latest Feed Expense History) ---
  const latestFeedExpensePreset = useMemo(() => {
    const sortedFeedHistory = expenses
      .filter((e) => e.category === 'pakan')
      .sort((a, b) => {
        const cmp = b.date.localeCompare(a.date);
        if (cmp !== 0) return cmp;
        return (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0);
      });

    const lastFeed = sortedFeedHistory[0];
    if (lastFeed) {
      if (lastFeed.formulationId) {
        const liveForm = liveFormulations.find((f) => f.id === lastFeed.formulationId);
        if (liveForm) {
          const quantity = lastFeed.quantity > 0 ? lastFeed.quantity : liveForm.liveTotalQuantity || 100;
          const unit = lastFeed.unit || 'kg';
          const unitPrice = liveForm.liveCostPerKg;
          const summaryNotes = liveForm.resolvedItems
            .map((i) => `${i.ingredientName} ${formatNumber(i.quantity, 2)} ${i.unit}`)
            .join(', ')
            .slice(0, VALIDATION_LIMITS.NOTES_MAX);
          return {
            sourceLabel: 'Sesuai riwayat pakan terakhir',
            title: `Racik Pakan: ${liveForm.name}`.slice(0, VALIDATION_LIMITS.EXPENSE_TITLE_MAX),
            formulationId: liveForm.id,
            formulationName: liveForm.name,
            quantity,
            unit,
            unitPrice,
            notes: summaryNotes || lastFeed.notes,
          };
        }
      }

      if (lastFeed.title.startsWith('Beli Bahan: ')) {
        const ingNameFromTitle = lastFeed.title.slice('Beli Bahan: '.length).trim().toLowerCase();
        const liveIng = ingredients.find(
          (i) => i.name.trim().toLowerCase() === ingNameFromTitle
        );
        if (liveIng) {
          return {
            sourceLabel: 'Sesuai riwayat pakan terakhir',
            title: `Beli Bahan: ${liveIng.name}`.slice(0, VALIDATION_LIMITS.EXPENSE_TITLE_MAX),
            formulationId: '',
            formulationName: '',
            quantity: lastFeed.quantity,
            unit: lastFeed.unit || liveIng.unit,
            unitPrice: liveIng.pricePerUnit,
            notes: lastFeed.notes,
          };
        }
      }

      return {
        sourceLabel: 'Sesuai riwayat pakan terakhir',
        title: lastFeed.title,
        formulationId: lastFeed.formulationId || '',
        formulationName: lastFeed.formulationName || '',
        quantity: lastFeed.quantity,
        unit: lastFeed.unit || 'kg',
        unitPrice: lastFeed.unitPrice,
        notes: lastFeed.notes,
      };
    }

    if (liveFormulations.length > 0) {
      const firstForm = liveFormulations[0];
      const summaryNotes = firstForm.resolvedItems
        .map((i) => `${i.ingredientName} ${formatNumber(i.quantity, 2)} ${i.unit}`)
        .join(', ')
        .slice(0, VALIDATION_LIMITS.NOTES_MAX);
      return {
        sourceLabel: 'Dari formulasi pakan aktif',
        title: `Racik Pakan: ${firstForm.name}`.slice(0, VALIDATION_LIMITS.EXPENSE_TITLE_MAX),
        formulationId: firstForm.id,
        formulationName: firstForm.name,
        quantity: firstForm.liveTotalQuantity || 100,
        unit: 'kg',
        unitPrice: firstForm.liveCostPerKg,
        notes: summaryNotes,
      };
    }

    return null;
  }, [expenses, liveFormulations, ingredients]);

  // --- Builder Live Summary ---
  const builderPreview = useMemo(() => {
    const resolved = builderRows.map((row) => {
      const ing = ingredientMap.get(row.ingredientId);
      const qty = Math.max(0, Number(row.quantity || 0));
      const unitPrice = ing ? ing.pricePerUnit : 0;
      const subtotal = Number((qty * unitPrice).toFixed(2));
      return {
        ...row,
        ingredient: ing ?? null,
        qty,
        unitPrice,
        subtotal,
      };
    });
    const totalQty = Number(resolved.reduce((s, r) => s + r.qty, 0).toFixed(2));
    const totalCost = Number(resolved.reduce((s, r) => s + r.subtotal, 0).toFixed(2));
    const costPerKg = totalQty > 0 ? Number((totalCost / totalQty).toFixed(2)) : 0;
    return { resolved, totalQty, totalCost, costPerKg };
  }, [builderRows, ingredientMap]);

  // --- Handlers: Feed Ingredients ---
  const openAddIngredient = () => {
    setIngName('');
    setIngUnit('kg');
    setIngPrice(5000);
    setIngNotes('');
    setIngError(null);
    setShowIngAddForm(true);
  };

  const handleCreateIngredient = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = ingName.trim();
    if (!clean) {
      setIngError('Nama bahan pakan wajib diisi.');
      return;
    }
    if (
      ingredients.some(
        (i) => i.name.trim().toLowerCase() === clean.toLowerCase()
      )
    ) {
      setIngError(`Bahan pakan "${clean}" sudah ada di daftar.`);
      return;
    }
    if (ingPrice < 0) {
      setIngError('Harga bahan tidak boleh negatif.');
      return;
    }

    setIngSaving(true);
    setIngError(null);
    try {
      await createFeedIngredient(uid, {
        name: clean,
        unit: ingUnit.trim() || 'kg',
        pricePerUnit: ingPrice,
        notes: ingNotes.trim(),
      });
      setShowIngAddForm(false);
      setIngName('');
      setNotice(`Bahan pakan "${clean}" berhasil ditambahkan.`);
    } catch (error) {
      setIngError(
        error instanceof Error ? error.message : 'Gagal menambahkan bahan pakan.'
      );
    } finally {
      setIngSaving(false);
    }
  };

  const startEditIngredient = (ing: FeedIngredient) => {
    setEditingIngId(ing.id);
    setEditIngName(ing.name);
    setEditIngUnit(ing.unit);
    setEditIngPrice(ing.pricePerUnit);
    setEditIngNotes(ing.notes);
    setConfirmDeleteIngId(null);
    setIngError(null);
  };

  const handleSaveIngredientEdit = async (ingId: string) => {
    const clean = editIngName.trim();
    if (!clean) {
      setIngError('Nama bahan pakan wajib diisi.');
      return;
    }
    if (
      ingredients.some(
        (i) => i.id !== ingId && i.name.trim().toLowerCase() === clean.toLowerCase()
      )
    ) {
      setIngError(`Bahan pakan "${clean}" sudah ada di daftar.`);
      return;
    }
    if (editIngPrice < 0) {
      setIngError('Harga bahan tidak boleh negatif.');
      return;
    }

    setSavingIngEdit(true);
    setIngError(null);
    try {
      await updateFeedIngredient(ingId, {
        name: clean,
        unit: editIngUnit.trim() || 'kg',
        pricePerUnit: editIngPrice,
        notes: editIngNotes.trim(),
      });
      setEditingIngId(null);
      setNotice(`Harga & data bahan "${clean}" diperbarui.`);
    } catch (error) {
      setIngError(
        error instanceof Error ? error.message : 'Gagal menyimpan perubahan bahan.'
      );
    } finally {
      setSavingIngEdit(false);
    }
  };

  const handleDeleteIngredient = async (ingId: string) => {
    setIngError(null);
    try {
      await deleteFeedIngredient(ingId);
      setConfirmDeleteIngId(null);
    } catch (error) {
      setIngError(
        error instanceof Error ? error.message : 'Gagal menghapus bahan pakan.'
      );
    }
  };

  const handleSeedDefaultIngredients = async () => {
    setSeedingIng(true);
    setIngError(null);
    try {
      await seedDefaultFeedIngredients(uid);
      setNotice('4 bahan pakan standar berhasil dimuat. Anda dapat mengedit harganya kapan saja.');
    } catch (error) {
      setIngError(
        error instanceof Error ? error.message : 'Gagal memuat bahan standar.'
      );
    } finally {
      setSeedingIng(false);
    }
  };

  // --- Handlers: Feed Formulations ---
  const openCreateFormulation = () => {
    setEditingFormId(null);
    setFormName('');
    setFormNotes('');
    setFormError(null);
    if (sortedIngredients.length > 0) {
      setBuilderRows([
        {
          rowKey: `row_${Date.now()}_0`,
          ingredientId: sortedIngredients[0].id,
          quantity: 50,
        },
        ...(sortedIngredients.length > 1
          ? [
              {
                rowKey: `row_${Date.now()}_1`,
                ingredientId: sortedIngredients[1].id,
                quantity: 35,
              },
            ]
          : []),
      ]);
    } else {
      setBuilderRows([]);
    }
    setShowFormBuilder(true);
  };

  const openEditFormulation = (f: FeedFormulation) => {
    setEditingFormId(f.id);
    setFormName(f.name);
    setFormNotes(f.notes);
    setFormError(null);
    setBuilderRows(
      f.items.map((item, idx) => ({
        rowKey: `edit_${f.id}_${idx}_${Date.now()}`,
        ingredientId: item.ingredientId,
        quantity: item.quantity,
      }))
    );
    setShowFormBuilder(true);
  };

  const addBuilderRow = () => {
    if (builderRows.length >= 20) {
      setFormError('Maksimal 20 bahan dalam satu formulasi.');
      return;
    }
    const usedIds = new Set(builderRows.map((r) => r.ingredientId));
    const nextIng =
      sortedIngredients.find((i) => !usedIds.has(i.id)) ?? sortedIngredients[0];
    if (!nextIng) {
      setFormError('Tambahkan bahan pakan terlebih dahulu.');
      return;
    }
    setBuilderRows((prev) => [
      ...prev,
      {
        rowKey: `row_${Date.now()}_${Math.random()}`,
        ingredientId: nextIng.id,
        quantity: 10,
      },
    ]);
  };

  const updateBuilderRow = (
    rowKey: string,
    patch: Partial<{ ingredientId: string; quantity: number }>
  ) => {
    setBuilderRows((prev) =>
      prev.map((r) => (r.rowKey === rowKey ? { ...r, ...patch } : r))
    );
  };

  const removeBuilderRow = (rowKey: string) => {
    setBuilderRows((prev) => prev.filter((r) => r.rowKey !== rowKey));
  };

  const handleSaveFormulation = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = formName.trim();
    if (!cleanName) {
      setFormError('Nama formulasi pakan wajib diisi.');
      return;
    }
    if (builderRows.length === 0) {
      setFormError('Tambahkan minimal 1 bahan pakan.');
      return;
    }

    const items: FeedFormulationItem[] = [];
    for (const row of builderRows) {
      const ing = ingredientMap.get(row.ingredientId);
      if (!ing) {
        setFormError('Salah satu bahan pakan tidak ditemukan. Pilih ulang bahan.');
        return;
      }
      if (!row.quantity || row.quantity <= 0) {
        setFormError(`Jumlah untuk bahan "${ing.name}" harus lebih dari 0.`);
        return;
      }
      items.push({
        ingredientId: ing.id,
        ingredientName: ing.name,
        quantity: Number(row.quantity),
        unit: ing.unit,
        pricePerUnit: ing.pricePerUnit,
      });
    }

    setFormSaving(true);
    setFormError(null);
    try {
      if (editingFormId) {
        await updateFeedFormulation(editingFormId, {
          name: cleanName,
          items,
          notes: formNotes.trim(),
        });
        setNotice(`Formulasi "${cleanName}" berhasil diperbarui.`);
      } else {
        await createFeedFormulation(uid, {
          name: cleanName,
          items,
          notes: formNotes.trim(),
        });
        setNotice(`Formulasi "${cleanName}" berhasil disimpan.`);
      }
      setShowFormBuilder(false);
      setEditingFormId(null);
    } catch (error) {
      setFormError(
        error instanceof Error ? error.message : 'Gagal menyimpan formulasi pakan.'
      );
    } finally {
      setFormSaving(false);
    }
  };

  const handleDeleteFormulation = async (formId: string) => {
    setFormError(null);
    try {
      await deleteFeedFormulation(formId);
      setConfirmDeleteFormId(null);
    } catch (error) {
      setFormError(
        error instanceof Error ? error.message : 'Gagal menghapus formulasi.'
      );
    }
  };

  // --- Handlers: Expenses ---
  const applyFormulationToExpense = (formId: string) => {
    setExpFormulationId(formId);
    const f = liveFormulations.find((item) => item.id === formId);
    if (!f) return;
    setExpTitle(`Racik Pakan: ${f.name}`);
    setExpQuantity(f.liveTotalQuantity || 100);
    setExpUnit('kg');
    setExpUnitPrice(f.liveCostPerKg);
    const summaryText = f.resolvedItems
      .map((i) => `${i.ingredientName} ${formatNumber(i.quantity, 2)} ${i.unit}`)
      .join(', ');
    setExpNotes(summaryText.slice(0, VALIDATION_LIMITS.NOTES_MAX));
  };

  const applyIngredientToExpense = (ingId: string) => {
    setExpSelectedIngId(ingId);
    const ing = ingredientMap.get(ingId);
    if (!ing) return;
    setExpFormulationId('');
    setExpTitle(`Beli Bahan: ${ing.name}`);
    setExpQuantity(50);
    setExpUnit(ing.unit);
    setExpUnitPrice(ing.pricePerUnit);
  };

  const openCreateExpense = () => {
    setEditingExpId(null);
    setExpDate(getTodayISO());
    setExpCategory('pakan');
    setExpError(null);
    if (liveFormulations.length > 0) {
      setExpSourceMode('formulation');
      applyFormulationToExpense(liveFormulations[0].id);
    } else if (sortedIngredients.length > 0) {
      setExpSourceMode('ingredient');
      applyIngredientToExpense(sortedIngredients[0].id);
    } else {
      setExpSourceMode('manual');
      setExpFormulationId('');
      setExpSelectedIngId('');
      setExpTitle('');
      setExpQuantity(1);
      setExpUnit('paket');
      setExpUnitPrice(0);
      setExpNotes('');
    }
    setShowExpForm(true);
  };

  const openExpenseFromFormulation = (formId: string) => {
    setEditingExpId(null);
    setExpDate(getTodayISO());
    setExpCategory('pakan');
    setExpSourceMode('formulation');
    setExpError(null);
    applyFormulationToExpense(formId);
    setShowExpForm(true);
    setSectionView((prev) => (prev === 'formulations' || prev === 'ingredients' ? 'all' : prev));
  };

  const openEditExpense = (exp: FarmExpense) => {
    setEditingExpId(exp.id);
    setExpDate(exp.date);
    setExpCategory(exp.category);
    if (exp.formulationId) {
      setExpSourceMode('formulation');
      setExpFormulationId(exp.formulationId);
      setExpSelectedIngId('');
    } else if (exp.category === 'pakan' && exp.title.startsWith('Beli Bahan: ')) {
      const targetName = exp.title.slice('Beli Bahan: '.length).trim().toLowerCase();
      const matchedIng = ingredients.find(
        (i) => i.name.trim().toLowerCase() === targetName
      );
      setExpSourceMode(matchedIng ? 'ingredient' : 'manual');
      setExpFormulationId('');
      setExpSelectedIngId(matchedIng ? matchedIng.id : '');
    } else {
      setExpSourceMode('manual');
      setExpFormulationId('');
      setExpSelectedIngId('');
    }
    setExpTitle(exp.title);
    setExpQuantity(exp.quantity);
    setExpUnit(exp.unit);
    setExpUnitPrice(exp.unitPrice);
    setExpNotes(exp.notes);
    setExpError(null);
    setShowExpForm(true);
  };

  const handleSaveExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!VALIDATION_LIMITS.DATE_PATTERN.test(expDate)) {
      setExpError('Format tanggal pengeluaran tidak valid.');
      return;
    }
    if (!expQuantity || expQuantity <= 0) {
      setExpError('Jumlah harus lebih dari 0.');
      return;
    }
    if (expUnitPrice < 0) {
      setExpError('Harga satuan tidak boleh negatif.');
      return;
    }

    const matchedFormulation =
      expCategory === 'pakan' && expSourceMode === 'formulation' && expFormulationId
        ? liveFormulations.find((f) => f.id === expFormulationId)
        : null;
    const matchedIngredient =
      expCategory === 'pakan' && expSourceMode === 'ingredient' && expSelectedIngId
        ? ingredientMap.get(expSelectedIngId)
        : null;

    const cleanUnit = expUnit.trim() || 'kg';
    const cleanNotes = expNotes.trim();
    let autoTitle = '';
    if (matchedFormulation) {
      autoTitle = `Racik Pakan: ${matchedFormulation.name}`;
    } else if (matchedIngredient) {
      autoTitle = `Beli Bahan: ${matchedIngredient.name}`;
    } else if (cleanNotes) {
      autoTitle = cleanNotes;
    } else if (editingExpId && expTitle.trim() && expSourceMode === 'manual') {
      autoTitle = expTitle.trim();
    } else {
      autoTitle = `${EXPENSE_CATEGORY_LABEL[expCategory]} (${formatNumber(expQuantity, 2)} ${cleanUnit})`;
    }
    autoTitle = autoTitle.slice(0, VALIDATION_LIMITS.EXPENSE_TITLE_MAX);

    setExpSaving(true);
    setExpError(null);
    try {
      const payload = {
        date: expDate,
        category: expCategory,
        title: autoTitle,
        formulationId: matchedFormulation ? matchedFormulation.id : '',
        formulationName: matchedFormulation ? matchedFormulation.name : '',
        quantity: expQuantity,
        unit: cleanUnit,
        unitPrice: expUnitPrice,
        notes: cleanNotes,
      };
      if (editingExpId) {
        await updateExpense(editingExpId, payload);
        setNotice('Catatan pengeluaran berhasil diperbarui.');
      } else {
        await createExpense(uid, payload);
        setNotice('Pengeluaran baru berhasil dicatat.');
      }
      setShowExpForm(false);
      setEditingExpId(null);
    } catch (error) {
      setExpError(
        error instanceof Error ? error.message : 'Gagal menyimpan catatan pengeluaran.'
      );
    } finally {
      setExpSaving(false);
    }
  };

  const handleOneClickFeedExpense = async () => {
    if (!latestFeedExpensePreset || quickFeedSaving) return;
    setQuickFeedSaving(true);
    setExpError(null);
    try {
      const total = Number(
        (latestFeedExpensePreset.quantity * latestFeedExpensePreset.unitPrice).toFixed(2)
      );
      await createExpense(uid, {
        date: getTodayISO(),
        category: 'pakan',
        title: latestFeedExpensePreset.title,
        formulationId: latestFeedExpensePreset.formulationId,
        formulationName: latestFeedExpensePreset.formulationName,
        quantity: latestFeedExpensePreset.quantity,
        unit: latestFeedExpensePreset.unit,
        unitPrice: latestFeedExpensePreset.unitPrice,
        notes: latestFeedExpensePreset.notes,
      });
      setNotice(
        `Pengeluaran pakan hari ini tercatat: ${latestFeedExpensePreset.title} (${formatNumber(
          latestFeedExpensePreset.quantity,
          2
        )} ${latestFeedExpensePreset.unit} = ${formatIDR(total)}).`
      );
    } catch (error) {
      setExpError(
        error instanceof Error ? error.message : 'Gagal mencatat pengeluaran pakan otomatis.'
      );
    } finally {
      setQuickFeedSaving(false);
    }
  };

  const handleDeleteExpense = async (id: string) => {
    await deleteExpense(id);
    setConfirmDeleteExpId(null);
    setSelectedExpIds((prev) => prev.filter((item) => item !== id));
  };

  // --- Filtered Expenses & Bulk Selection ---
  const filteredExpenses = useMemo(() => {
    return expenses
      .filter((e) => (filterCategory === 'all' ? true : e.category === filterCategory))
      .filter((e) => {
        if (!searchTerm.trim()) return true;
        const q = searchTerm.toLowerCase();
        return (
          e.title.toLowerCase().includes(q) ||
          e.formulationName.toLowerCase().includes(q) ||
          e.date.includes(q) ||
          e.notes.toLowerCase().includes(q) ||
          EXPENSE_CATEGORY_LABEL[e.category].toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const cmp = b.date.localeCompare(a.date);
        if (cmp !== 0) return cmp;
        return (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0);
      });
  }, [expenses, filterCategory, searchTerm]);

  const filteredTotal = useMemo(
    () => filteredExpenses.reduce((s, e) => s + e.totalAmount, 0),
    [filteredExpenses]
  );

  const selectedSet = useMemo(() => new Set(selectedExpIds), [selectedExpIds]);
  const selectedVisibleIds = useMemo(
    () => filteredExpenses.filter((e) => selectedSet.has(e.id)).map((e) => e.id),
    [filteredExpenses, selectedSet]
  );
  const allFilteredSelected =
    filteredExpenses.length > 0 && selectedVisibleIds.length === filteredExpenses.length;
  const someFilteredSelected = selectedVisibleIds.length > 0;

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate =
        someFilteredSelected && !allFilteredSelected;
    }
  }, [someFilteredSelected, allFilteredSelected]);

  const toggleSelectAll = () => {
    setBulkDeleteTarget(null);
    if (allFilteredSelected) {
      const visibleSet = new Set(filteredExpenses.map((e) => e.id));
      setSelectedExpIds((prev) => prev.filter((id) => !visibleSet.has(id)));
    } else {
      setSelectedExpIds((prev) =>
        Array.from(new Set([...prev, ...filteredExpenses.map((e) => e.id)]))
      );
    }
  };

  const toggleSelectRow = (id: string) => {
    setBulkDeleteTarget(null);
    setSelectedExpIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleConfirmBulkDelete = async () => {
    const targetIds =
      bulkDeleteTarget === 'all'
        ? filteredExpenses.map((e) => e.id)
        : selectedVisibleIds;
    if (targetIds.length === 0) {
      setBulkDeleteTarget(null);
      return;
    }
    setBulkDeleting(true);
    try {
      const deletedCount = await deleteExpensesBatch(targetIds);
      const removedSet = new Set(targetIds);
      setSelectedExpIds((prev) => prev.filter((id) => !removedSet.has(id)));
      setBulkDeleteTarget(null);
      setNotice(`${formatNumber(deletedCount)} catatan pengeluaran berhasil dihapus.`);
    } finally {
      setBulkDeleting(false);
    }
  };

  const handleExportCSV = () => {
    exportToCSV(
      `pengeluaran-pakan-${getTodayISO()}.csv`,
      [
        'Tanggal',
        'Kategori',
        'Sumber / Rincian',
        'Formulasi',
        'Jumlah',
        'Satuan',
        'Harga Satuan (Rp)',
        'Total Pengeluaran (Rp)',
        'Catatan',
      ],
      filteredExpenses.map((e) => [
        e.date,
        EXPENSE_CATEGORY_LABEL[e.category],
        e.title,
        e.formulationName || '-',
        e.quantity,
        e.unit,
        e.unitPrice,
        e.totalAmount,
        e.notes,
      ])
    );
  };

  const showFormulationsSection = sectionView === 'all' || sectionView === 'formulations';
  const showIngredientsSection = sectionView === 'all' || sectionView === 'ingredients';
  const showHistorySection = sectionView === 'all' || sectionView === 'history';

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Pengeluaran &amp; Formulasi Pakan
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Kelola bahan pakan beserta harganya, susun formulasi ransum, dan catat pengeluaran peternakan.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {latestFeedExpensePreset && (
            <button
              type="button"
              onClick={handleOneClickFeedExpense}
              disabled={quickFeedSaving}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-amber-600 rounded-lg hover:bg-amber-700 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
            >
              <Zap className="w-3.5 h-3.5" />
              {quickFeedSaving ? 'Mencatat...' : 'Catat Pakan 1x Klik'}
            </button>
          )}
          <button
            type="button"
            onClick={handleExportCSV}
            disabled={filteredExpenses.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Ekspor CSV
          </button>
          <button
            type="button"
            onClick={openCreateExpense}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Catat Pengeluaran
          </button>
        </div>
      </div>

      {/* 4-Column KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Total Pengeluaran</div>
          <div className="text-2xl font-bold font-mono-num text-slate-900 mt-1">
            {formatIDR(metrics.totalAmount)}
          </div>
          <div className="text-xs text-slate-500 mt-1.5">
            <span className="font-mono-num font-medium text-slate-700">
              {formatNumber(expenses.length)}
            </span>{' '}
            catatan tercatat
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Pengeluaran Pakan</div>
          <div className="text-2xl font-bold font-mono-num text-amber-700 mt-1">
            {formatIDR(metrics.feedAmount)}
          </div>
          <div className="text-xs text-slate-500 mt-1.5">
            Porsi{' '}
            <span className="font-mono-num font-medium text-slate-700">
              {formatNumber(metrics.feedShare, 1)}%
            </span>{' '}
            dari total biaya
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">
            Rata-rata HPP Formulasi / kg
          </div>
          <div className="text-2xl font-bold font-mono-num text-slate-900 mt-1">
            {liveFormulations.length > 0 ? formatIDR(metrics.avgCostPerKg) : '-'}
          </div>
          <div className="text-xs text-slate-500 mt-1.5">
            <span className="font-mono-num font-medium text-slate-700">
              {formatNumber(liveFormulations.length)}
            </span>{' '}
            formulasi pakan aktif
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Bahan Pakan Terdaftar</div>
          <div className="text-2xl font-bold font-mono-num text-slate-900 mt-1">
            {formatNumber(ingredients.length)} bahan
          </div>
          <div className="text-xs text-slate-500 mt-1.5">
            Harga bahan otomatis menyinkronkan biaya formulasi
          </div>
        </div>
      </section>

      {latestFeedExpensePreset && (
        <section className="bg-white border border-slate-200 rounded-xl px-5 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-slate-900">
              Pengeluaran Pakan Otomatis 1x Klik
            </div>
            <p className="text-xs text-slate-600 mt-0.5 truncate">
              {latestFeedExpensePreset.sourceLabel} ·{' '}
              <span className="font-medium text-slate-900">
                {latestFeedExpensePreset.title}
              </span>{' '}
              ·{' '}
              <span className="font-mono-num">
                {formatNumber(latestFeedExpensePreset.quantity, 2)}{' '}
                {latestFeedExpensePreset.unit} ×{' '}
                {formatIDR(latestFeedExpensePreset.unitPrice)}
              </span>{' '}
              ={' '}
              <strong className="font-mono-num text-amber-700">
                {formatIDR(
                  latestFeedExpensePreset.quantity * latestFeedExpensePreset.unitPrice
                )}
              </strong>
            </p>
          </div>

          <button
            type="button"
            onClick={handleOneClickFeedExpense}
            disabled={quickFeedSaving}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-amber-600 rounded-lg hover:bg-amber-700 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
          >
            <Zap className="w-3.5 h-3.5" />
            {quickFeedSaving ? 'Menyimpan...' : '1x Klik Catat Hari Ini'}
          </button>
        </section>
      )}

      {expError && !showExpForm && (
        <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 flex items-center justify-between gap-3 text-xs text-red-900">
          <span>{expError}</span>
          <button
            type="button"
            aria-label="Tutup pesan kesalahan"
            onClick={() => setExpError(null)}
            className="text-red-700 hover:text-red-900"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {notice && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3 flex items-center justify-between gap-3 text-xs text-emerald-900">
          <span>{notice}</span>
          <button
            type="button"
            aria-label="Tutup pemberitahuan"
            onClick={() => setNotice(null)}
            className="text-emerald-700 hover:text-emerald-900"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Segmented Section Switcher */}
      <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
        {(
          [
            { id: 'all', label: 'Semua Bagian' },
            { id: 'formulations', label: `Formulasi Pakan (${formulations.length})` },
            { id: 'ingredients', label: `Bahan & Harga (${ingredients.length})` },
            { id: 'history', label: `Riwayat Pengeluaran (${expenses.length})` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setSectionView(tab.id)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              sectionView === tab.id
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Expense Entry / Edit Form */}
      {showExpForm && (
        <form
          onSubmit={handleSaveExpense}
          className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
        >
          <div className="flex items-center justify-between pb-3 border-b border-slate-200">
            <h2 className="text-base font-semibold text-slate-900">
              {editingExpId ? 'Ubah Catatan Pengeluaran' : 'Catat Pengeluaran Baru'}
            </h2>
            <button
              type="button"
              onClick={() => setShowExpForm(false)}
              className="text-sm text-slate-500 hover:text-slate-900"
            >
              Tutup
            </button>
          </div>

          {expError && (
            <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-2.5">
              {expError}
            </p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Tanggal Pengeluaran
              </label>
              <input
                type="date"
                required
                value={expDate}
                onChange={(e) => setExpDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Kategori Pengeluaran
              </label>
              <select
                value={expCategory}
                onChange={(e) => {
                  const next = e.target.value as ExpenseCategory;
                  setExpCategory(next);
                  if (next !== 'pakan') {
                    setExpSourceMode('manual');
                    setExpFormulationId('');
                    setExpSelectedIngId('');
                    if (expUnit === 'kg') setExpUnit('paket');
                  }
                }}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/15"
              >
                {(Object.keys(EXPENSE_CATEGORY_LABEL) as ExpenseCategory[]).map((cat) => (
                  <option key={cat} value={cat}>
                    {EXPENSE_CATEGORY_LABEL[cat]}
                  </option>
                ))}
              </select>
            </div>

            {expCategory === 'pakan' && (
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Sumber Biaya Pakan
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <select
                    aria-label="Mode sumber pakan"
                    value={expSourceMode}
                    onChange={(e) => {
                      const mode = e.target.value as 'formulation' | 'ingredient' | 'manual';
                      setExpSourceMode(mode);
                      if (mode === 'formulation' && liveFormulations[0]) {
                        applyFormulationToExpense(liveFormulations[0].id);
                      } else if (mode === 'ingredient' && sortedIngredients[0]) {
                        applyIngredientToExpense(sortedIngredients[0].id);
                      } else {
                        setExpFormulationId('');
                        setExpSelectedIngId('');
                      }
                    }}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                  >
                    <option value="formulation">Dari Formulasi Pakan</option>
                    <option value="ingredient">Beli Bahan Pakan Satuan</option>
                    <option value="manual">Input Manual</option>
                  </select>

                  {expSourceMode === 'formulation' && (
                    <select
                      aria-label="Pilih formulasi pakan"
                      value={expFormulationId}
                      onChange={(e) => applyFormulationToExpense(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                    >
                      {liveFormulations.length === 0 ? (
                        <option value="">Belum ada formulasi tersimpan</option>
                      ) : (
                        liveFormulations.map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.name} ({formatIDR(f.liveCostPerKg)}/kg)
                          </option>
                        ))
                      )}
                    </select>
                  )}

                  {expSourceMode === 'ingredient' && (
                    <select
                      aria-label="Pilih bahan pakan"
                      value={expSelectedIngId}
                      onChange={(e) => applyIngredientToExpense(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                    >
                      {sortedIngredients.length === 0 ? (
                        <option value="">Belum ada bahan pakan</option>
                      ) : (
                        sortedIngredients.map((ing) => (
                          <option key={ing.id} value={ing.id}>
                            {ing.name} ({formatIDR(ing.pricePerUnit)}/{ing.unit})
                          </option>
                        ))
                      )}
                    </select>
                  )}
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Jumlah *
                </label>
                <input
                  type="number"
                  required
                  min={0.01}
                  step="any"
                  value={expQuantity}
                  onChange={(e) => setExpQuantity(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Satuan *
                </label>
                <input
                  type="text"
                  required
                  maxLength={VALIDATION_LIMITS.UNIT_MAX}
                  placeholder="kg / sak / paket"
                  value={expUnit}
                  onChange={(e) => setExpUnit(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Harga per {expUnit || 'Satuan'} (Rp)
              </label>
              <input
                type="number"
                required
                min={0}
                step="any"
                value={expUnitPrice}
                onChange={(e) => setExpUnitPrice(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
              />
            </div>

            <div
              className={
                expCategory === 'pakan' ? 'sm:col-span-2' : 'sm:col-span-2 lg:col-span-4'
              }
            >
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Catatan / Rincian (opsional)
              </label>
              <input
                type="text"
                maxLength={VALIDATION_LIMITS.NOTES_MAX}
                placeholder="Contoh: Komposisi bahan, nama toko, atau catatan pembayaran"
                value={expNotes}
                onChange={(e) => setExpNotes(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
              />
            </div>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-4">
            <div className="text-xs text-slate-600">
              Total Biaya Pengeluaran:{' '}
              <strong className="font-mono-num text-base text-slate-900 ml-1">
                {formatIDR(Math.max(0, expQuantity || 0) * Math.max(0, expUnitPrice || 0))}
              </strong>
              <span className="ml-3 text-slate-500 font-mono-num">
                ({formatNumber(expQuantity || 0, 2)} {expUnit || 'unit'} ×{' '}
                {formatIDR(expUnitPrice || 0)})
              </span>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setShowExpForm(false)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={expSaving}
                className="px-5 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60"
              >
                {expSaving
                  ? 'Menyimpan...'
                  : editingExpId
                  ? 'Simpan Perubahan'
                  : 'Simpan Pengeluaran'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* SECTION 1: FORMULASI PAKAN */}
      {showFormulationsSection && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Formulasi Pakan (Kalkulator &amp; Resep Ransum)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Susun komposisi bahan pakan untuk menghitung total biaya racikan dan harga pokok pakan per kilogram secara otomatis.
              </p>
            </div>

            <button
              type="button"
              onClick={openCreateFormulation}
              disabled={sortedIngredients.length === 0}
              title={
                sortedIngredients.length === 0
                  ? 'Tambahkan bahan pakan terlebih dahulu'
                  : undefined
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
            >
              <Plus className="w-3.5 h-3.5" />
              Buat Formulasi Pakan
            </button>
          </div>

          {formError && (
            <div className="px-5 pt-4">
              <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-2.5">
                {formError}
              </p>
            </div>
          )}

          {showFormBuilder && (
            <form
              onSubmit={handleSaveFormulation}
              className="p-5 bg-slate-50 border-b border-slate-200 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-700">
                  {editingFormId ? 'Ubah Formulasi Pakan' : 'Susun Formulasi Pakan Baru'}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowFormBuilder(false)}
                  className="text-xs text-slate-500 hover:text-slate-900"
                >
                  Tutup
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Nama Formulasi Pakan *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={VALIDATION_LIMITS.FORMULATION_NAME_MAX}
                    placeholder="Contoh: Ransum Layer Produksi (100 kg)"
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Catatan Formulasi (opsional)
                  </label>
                  <input
                    type="text"
                    maxLength={VALIDATION_LIMITS.NOTES_MAX}
                    placeholder="Contoh: Untuk ayam umur > 20 minggu"
                    value={formNotes}
                    onChange={(e) => setFormNotes(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                  />
                </div>
              </div>

              <div className="border border-slate-200 bg-white rounded-lg overflow-hidden">
                <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-700">
                    Komposisi Bahan Pakan
                  </span>
                  <button
                    type="button"
                    onClick={addBuilderRow}
                    className="inline-flex items-center gap-1 text-xs font-medium text-slate-900 hover:underline"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Tambah Bahan
                  </button>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 text-left font-semibold text-slate-600">
                        <th className="py-2 px-3.5">Bahan Pakan</th>
                        <th className="py-2 px-3 text-right">Takaran</th>
                        <th className="py-2 px-3 text-right">Komposisi</th>
                        <th className="py-2 px-3 text-right">Harga Satuan</th>
                        <th className="py-2 px-3 text-right">Subtotal Biaya</th>
                        <th className="py-2 px-3 text-right w-12">Hapus</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {builderPreview.resolved.map((row) => {
                        const pct =
                          builderPreview.totalQty > 0
                            ? (row.qty / builderPreview.totalQty) * 100
                            : 0;
                        return (
                          <tr key={row.rowKey}>
                            <td className="py-2 px-3.5">
                              <select
                                aria-label="Pilih bahan pakan"
                                value={row.ingredientId}
                                onChange={(e) =>
                                  updateBuilderRow(row.rowKey, {
                                    ingredientId: e.target.value,
                                  })
                                }
                                className="w-full min-w-[180px] px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white"
                              >
                                {sortedIngredients.map((ing) => (
                                  <option key={ing.id} value={ing.id}>
                                    {ing.name} ({formatIDR(ing.pricePerUnit)}/{ing.unit})
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="py-2 px-3 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                <input
                                  type="number"
                                  min={0.01}
                                  step="any"
                                  aria-label="Takaran bahan"
                                  value={row.quantity}
                                  onChange={(e) =>
                                    updateBuilderRow(row.rowKey, {
                                      quantity: Number(e.target.value),
                                    })
                                  }
                                  className="w-20 px-2 py-1 text-xs font-mono-num text-right border border-slate-300 rounded"
                                />
                                <span className="text-slate-500">
                                  {row.ingredient?.unit || 'kg'}
                                </span>
                              </div>
                            </td>
                            <td className="py-2 px-3 text-right font-mono-num text-slate-600">
                              {formatNumber(pct, 1)}%
                            </td>
                            <td className="py-2 px-3 text-right font-mono-num text-slate-700">
                              {formatIDR(row.unitPrice)}
                            </td>
                            <td className="py-2 px-3 text-right font-mono-num font-semibold text-slate-900">
                              {formatIDR(row.subtotal)}
                            </td>
                            <td className="py-2 px-3 text-right">
                              <button
                                type="button"
                                aria-label="Hapus baris bahan"
                                onClick={() => removeBuilderRow(row.rowKey)}
                                className="p-1 text-slate-400 hover:text-red-700 rounded hover:bg-red-50"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
                  <span>
                    Total Takaran:{' '}
                    <strong className="font-mono-num text-slate-900">
                      {formatNumber(builderPreview.totalQty, 2)} kg
                    </strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Total Biaya Batch:{' '}
                    <strong className="font-mono-num text-slate-900">
                      {formatIDR(builderPreview.totalCost)}
                    </strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Harga Pokok / kg:{' '}
                    <strong className="font-mono-num text-amber-700 text-sm">
                      {formatIDR(builderPreview.costPerKg)}
                    </strong>
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowFormBuilder(false)}
                    className="px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={formSaving}
                    className="px-4 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60"
                  >
                    {formSaving
                      ? 'Menyimpan...'
                      : editingFormId
                      ? 'Simpan Perubahan'
                      : 'Simpan Formulasi'}
                  </button>
                </div>
              </div>
            </form>
          )}

          {liveFormulations.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-sm font-semibold text-slate-900">
                Belum ada formulasi pakan tersimpan
              </p>
              <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                {sortedIngredients.length === 0
                  ? 'Tambahkan atau muat bahan pakan beserta harganya di bagian bawah terlebih dahulu, lalu buat formulasi racikan pakan.'
                  : 'Buat formulasi pakan dari bahan yang tersedia untuk menghitung harga pokok pakan per kg dan mencatat pengeluaran otomatis.'}
              </p>
              {sortedIngredients.length > 0 && (
                <button
                  type="button"
                  onClick={openCreateFormulation}
                  className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Buat Formulasi Pertama
                </button>
              )}
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {liveFormulations.map((f) => (
                <div key={f.id} className="p-5 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">{f.name}</h3>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-1">
                        <span>
                          Total Racikan:{' '}
                          <strong className="font-mono-num text-slate-800">
                            {formatNumber(f.liveTotalQuantity, 2)} kg
                          </strong>
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          Total Biaya:{' '}
                          <strong className="font-mono-num text-slate-800">
                            {formatIDR(f.liveTotalCost)}
                          </strong>
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          HPP Pakan:{' '}
                          <strong className="font-mono-num text-amber-700">
                            {formatIDR(f.liveCostPerKg)} / kg
                          </strong>
                        </span>
                        {f.notes && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{f.notes}</span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => openExpenseFromFormulation(f.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap"
                      >
                        <Receipt className="w-3.5 h-3.5" />
                        Catat ke Pengeluaran
                      </button>

                      {confirmDeleteFormId === f.id ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            aria-label="Konfirmasi hapus formulasi"
                            onClick={() => handleDeleteFormulation(f.id)}
                            className="p-1.5 text-white bg-red-600 rounded hover:bg-red-700"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label="Batal hapus formulasi"
                            onClick={() => setConfirmDeleteFormId(null)}
                            className="p-1.5 text-slate-600 bg-slate-100 rounded hover:bg-slate-200"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            aria-label="Ubah formulasi"
                            onClick={() => openEditFormulation(f)}
                            className="p-1.5 text-slate-600 hover:text-slate-900 rounded hover:bg-slate-100"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            aria-label="Hapus formulasi"
                            onClick={() => setConfirmDeleteFormId(f.id)}
                            className="p-1.5 text-slate-500 hover:text-red-700 rounded hover:bg-red-50"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Ingredient breakdown table */}
                  <div className="overflow-x-auto border border-slate-200 rounded-lg">
                    <table className="w-full text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-left font-semibold text-slate-600">
                          <th className="py-2 px-3.5">Bahan Pakan</th>
                          <th className="py-2 px-3 text-right">Takaran</th>
                          <th className="py-2 px-3 text-right">Komposisi</th>
                          <th className="py-2 px-3 text-right">Harga Bahan</th>
                          <th className="py-2 px-3.5 text-right">Subtotal Biaya</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {f.resolvedItems.map((item, idx) => {
                          const share =
                            f.liveTotalQuantity > 0
                              ? (item.quantity / f.liveTotalQuantity) * 100
                              : 0;
                          return (
                            <tr key={`${f.id}_${item.ingredientId}_${idx}`}>
                              <td className="py-2 px-3.5 font-medium text-slate-900">
                                {item.ingredientName}
                              </td>
                              <td className="py-2 px-3 text-right font-mono-num text-slate-700">
                                {formatNumber(item.quantity, 2)} {item.unit}
                              </td>
                              <td className="py-2 px-3 text-right font-mono-num text-slate-600">
                                {formatNumber(share, 1)}%
                              </td>
                              <td className="py-2 px-3 text-right font-mono-num text-slate-700">
                                {formatIDR(item.pricePerUnit)}/{item.unit}
                              </td>
                              <td className="py-2 px-3.5 text-right font-mono-num font-semibold text-slate-900">
                                {formatIDR(item.subtotal)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* SECTION 2: MASTER BAHAN PAKAN & HARGA */}
      {showIngredientsSection && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Daftar Bahan Pakan &amp; Harga Bahan
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Perubahan harga bahan di daftar ini langsung memperbarui perhitungan biaya formulasi pakan tanpa mengubah riwayat pengeluaran lama.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {ingredients.length === 0 && (
                <button
                  type="button"
                  onClick={handleSeedDefaultIngredients}
                  disabled={seedingIng}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap"
                >
                  <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                  {seedingIng ? 'Memuat...' : 'Muat Bahan Standar'}
                </button>
              )}
              <button
                type="button"
                onClick={openAddIngredient}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Tambah Bahan Pakan
              </button>
            </div>
          </div>

          {ingError && (
            <div className="px-5 pt-4">
              <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-2.5">
                {ingError}
              </p>
            </div>
          )}

          {showIngAddForm && (
            <form
              onSubmit={handleCreateIngredient}
              className="p-5 bg-slate-50 border-b border-slate-200 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-700">
                  Tambah Bahan Pakan Baru
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIngAddForm(false)}
                  className="text-xs text-slate-500 hover:text-slate-900"
                >
                  Tutup
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                <div className="sm:col-span-4">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Nama Bahan Pakan *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={VALIDATION_LIMITS.INGREDIENT_NAME_MAX}
                    placeholder="Contoh: Jagung Giling, Konsentrat, Dedak"
                    value={ingName}
                    onChange={(e) => setIngName(e.target.value)}
                    autoFocus
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Satuan *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={VALIDATION_LIMITS.UNIT_MAX}
                    placeholder="kg / sak / liter"
                    value={ingUnit}
                    onChange={(e) => setIngUnit(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                  />
                </div>

                <div className="sm:col-span-3">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Harga per {ingUnit || 'Satuan'} (Rp) *
                  </label>
                  <input
                    type="number"
                    required
                    min={0}
                    step="any"
                    value={ingPrice}
                    onChange={(e) => setIngPrice(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm font-mono-num bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                  />
                </div>

                <div className="sm:col-span-3">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Catatan (opsional)
                  </label>
                  <input
                    type="text"
                    maxLength={VALIDATION_LIMITS.NOTES_MAX}
                    placeholder="Mis. Pemasok / kadar protein"
                    value={ingNotes}
                    onChange={(e) => setIngNotes(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowIngAddForm(false)}
                  className="px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={ingSaving}
                  className="px-4 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60"
                >
                  {ingSaving ? 'Menyimpan...' : 'Simpan Bahan'}
                </button>
              </div>
            </form>
          )}

          {sortedIngredients.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-sm font-semibold text-slate-900">
                Belum ada bahan pakan terdaftar
              </p>
              <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                Tambahkan bahan pakan seperti jagung, konsentrat, dan dedak beserta harganya, atau muat 4 bahan pakan standar untuk mulai menyusun formulasi.
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={handleSeedDefaultIngredients}
                  disabled={seedingIng}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-60"
                >
                  <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                  {seedingIng ? 'Memuat...' : 'Muat Bahan Pakan Standar'}
                </button>
                <button
                  type="button"
                  onClick={openAddIngredient}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Tambah Bahan Manual
                </button>
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold text-slate-600">
                    <th className="py-2.5 px-4">Nama Bahan Pakan</th>
                    <th className="py-2.5 px-4">Satuan</th>
                    <th className="py-2.5 px-4 text-right">Harga Bahan / Satuan</th>
                    <th className="py-2.5 px-4">Catatan</th>
                    <th className="py-2.5 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {sortedIngredients.map((ing) => {
                    const isEditing = editingIngId === ing.id;
                    return (
                      <tr key={ing.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-2.5 px-4 font-medium text-slate-900">
                          {isEditing ? (
                            <input
                              type="text"
                              maxLength={VALIDATION_LIMITS.INGREDIENT_NAME_MAX}
                              aria-label="Nama bahan"
                              value={editIngName}
                              onChange={(e) => setEditIngName(e.target.value)}
                              className="w-full min-w-[150px] px-2.5 py-1 text-sm border border-slate-300 rounded"
                              autoFocus
                            />
                          ) : (
                            ing.name
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-slate-600">
                          {isEditing ? (
                            <input
                              type="text"
                              maxLength={VALIDATION_LIMITS.UNIT_MAX}
                              aria-label="Satuan bahan"
                              value={editIngUnit}
                              onChange={(e) => setEditIngUnit(e.target.value)}
                              className="w-20 px-2 py-1 text-xs border border-slate-300 rounded"
                            />
                          ) : (
                            ing.unit
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono-num font-semibold text-slate-900 whitespace-nowrap">
                          {isEditing ? (
                            <input
                              type="number"
                              min={0}
                              step="any"
                              aria-label="Harga bahan"
                              value={editIngPrice}
                              onChange={(e) => setEditIngPrice(Number(e.target.value))}
                              className="w-28 ml-auto px-2.5 py-1 text-sm font-mono-num text-right border border-slate-300 rounded"
                            />
                          ) : (
                            `${formatIDR(ing.pricePerUnit)} / ${ing.unit}`
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-xs text-slate-500">
                          {isEditing ? (
                            <input
                              type="text"
                              maxLength={VALIDATION_LIMITS.NOTES_MAX}
                              aria-label="Catatan bahan"
                              value={editIngNotes}
                              onChange={(e) => setEditIngNotes(e.target.value)}
                              className="w-full min-w-[140px] px-2.5 py-1 text-xs border border-slate-300 rounded"
                            />
                          ) : (
                            ing.notes || '-'
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          {isEditing ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                aria-label="Simpan bahan"
                                disabled={savingIngEdit}
                                onClick={() => handleSaveIngredientEdit(ing.id)}
                                className="p-1.5 text-white bg-slate-900 rounded hover:bg-slate-800 disabled:opacity-50"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                aria-label="Batal ubah bahan"
                                onClick={() => {
                                  setEditingIngId(null);
                                  setIngError(null);
                                }}
                                className="p-1.5 text-slate-600 bg-slate-100 rounded hover:bg-slate-200"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : confirmDeleteIngId === ing.id ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                aria-label="Konfirmasi hapus bahan"
                                onClick={() => handleDeleteIngredient(ing.id)}
                                className="p-1.5 text-white bg-red-600 rounded hover:bg-red-700"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                aria-label="Batal hapus bahan"
                                onClick={() => setConfirmDeleteIngId(null)}
                                className="p-1.5 text-slate-600 bg-slate-100 rounded hover:bg-slate-200"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                aria-label="Ubah bahan"
                                onClick={() => startEditIngredient(ing)}
                                className="p-1.5 text-slate-600 hover:text-slate-900 rounded hover:bg-slate-100"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                aria-label="Hapus bahan"
                                onClick={() => {
                                  setEditingIngId(null);
                                  setConfirmDeleteIngId(ing.id);
                                }}
                                className="p-1.5 text-slate-500 hover:text-red-700 rounded hover:bg-red-50"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* SECTION 3: RIWAYAT PENGELUARAN */}
      {showHistorySection && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative min-w-[210px]">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Cari pengeluaran, formulasi, tanggal..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full pl-9 pr-3 py-1.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                />
              </div>
              <span className="text-xs text-slate-500">
                Total tampil:{' '}
                <strong className="font-mono-num text-slate-900">
                  {formatIDR(filteredTotal)}
                </strong>
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {someFilteredSelected ? (
                <div className="inline-flex items-center gap-2">
                  <span className="text-xs font-medium text-slate-700 font-mono-num">
                    {formatNumber(selectedVisibleIds.length)} dipilih
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedExpIds([]);
                      setBulkDeleteTarget(null);
                    }}
                    className="px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 bg-slate-100 rounded-lg"
                  >
                    Batal Pilih
                  </button>
                  <button
                    type="button"
                    onClick={() => setBulkDeleteTarget('selected')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg whitespace-nowrap"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Hapus Terpilih ({formatNumber(selectedVisibleIds.length)})
                  </button>
                </div>
              ) : (
                filteredExpenses.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setBulkDeleteTarget('all')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg whitespace-nowrap"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Hapus Semua ({formatNumber(filteredExpenses.length)})
                  </button>
                )
              )}

              <select
                aria-label="Filter kategori pengeluaran"
                value={filterCategory}
                onChange={(e) =>
                  setFilterCategory(e.target.value as 'all' | ExpenseCategory)
                }
                className="px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg bg-white text-slate-700"
              >
                <option value="all">Semua Kategori</option>
                {(Object.keys(EXPENSE_CATEGORY_LABEL) as ExpenseCategory[]).map((cat) => (
                  <option key={cat} value={cat}>
                    {EXPENSE_CATEGORY_LABEL[cat]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {bulkDeleteTarget && (
            <div className="px-4 py-3 bg-red-50 border-b border-red-200 flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs font-medium text-red-900">
                {bulkDeleteTarget === 'all'
                  ? `Yakin ingin menghapus semua ${formatNumber(filteredExpenses.length)} catatan pengeluaran yang tampil secara permanen?`
                  : `Yakin ingin menghapus ${formatNumber(selectedVisibleIds.length)} catatan pengeluaran yang dipilih secara permanen?`}
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={bulkDeleting}
                  onClick={() => setBulkDeleteTarget(null)}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={bulkDeleting}
                  onClick={handleConfirmBulkDelete}
                  className="px-3.5 py-1.5 text-xs font-medium text-white bg-red-600 rounded-lg hover:bg-red-700 disabled:opacity-60"
                >
                  {bulkDeleting
                    ? 'Menghapus...'
                    : `Ya, Hapus ${formatNumber(
                        bulkDeleteTarget === 'all'
                          ? filteredExpenses.length
                          : selectedVisibleIds.length
                      )} Data`}
                </button>
              </div>
            </div>
          )}

          {filteredExpenses.length === 0 ? (
            <div className="p-12 text-center">
              <p className="text-sm font-semibold text-slate-900">
                Belum ada catatan pengeluaran
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Catat pengeluaran dari formulasi pakan, pembelian bahan pakan, maupun biaya operasional lainnya.
              </p>
              <button
                type="button"
                onClick={openCreateExpense}
                className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800"
              >
                <Plus className="w-3.5 h-3.5" />
                Catat Pengeluaran Pertama
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold text-slate-600">
                    <th className="py-3 pl-4 pr-2 w-10">
                      <input
                        ref={selectAllRef}
                        type="checkbox"
                        aria-label="Pilih semua pengeluaran yang tampil"
                        checked={allFilteredSelected}
                        onChange={toggleSelectAll}
                        className="w-4 h-4 rounded border-slate-300 text-slate-900 focus:ring-slate-900 cursor-pointer"
                      />
                    </th>
                    <th className="py-3 px-4">Tanggal</th>
                    <th className="py-3 px-4">Kategori</th>
                    <th className="py-3 px-4">Sumber / Rincian</th>
                    <th className="py-3 px-4 text-right">Jumlah</th>
                    <th className="py-3 px-4 text-right">Harga Satuan</th>
                    <th className="py-3 px-4 text-right">Total Biaya</th>
                    <th className="py-3 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredExpenses.map((exp) => {
                    const showSubNotes =
                      Boolean(exp.formulationName) ||
                      (Boolean(exp.notes) && exp.notes !== exp.title);
                    return (
                    <tr
                      key={exp.id}
                      className={`transition-colors ${
                        selectedSet.has(exp.id)
                          ? 'bg-slate-50'
                          : 'hover:bg-slate-50/70'
                      }`}
                    >
                      <td className="py-2.5 pl-4 pr-2">
                        <input
                          type="checkbox"
                          aria-label={`Pilih pengeluaran ${exp.title}`}
                          checked={selectedSet.has(exp.id)}
                          onChange={() => toggleSelectRow(exp.id)}
                          className="w-4 h-4 rounded border-slate-300 text-slate-900 focus:ring-slate-900 cursor-pointer"
                        />
                      </td>
                      <td className="py-2.5 px-4 font-mono-num text-slate-900 whitespace-nowrap">
                        {formatDateID(exp.date)}
                      </td>
                      <td className="py-2.5 px-4 text-slate-700 whitespace-nowrap">
                        {EXPENSE_CATEGORY_LABEL[exp.category]}
                      </td>
                      <td className="py-2.5 px-4">
                        <div className="font-medium text-slate-900">{exp.title}</div>
                        {showSubNotes && (
                          <div className="text-[11px] text-slate-500 truncate max-w-[260px]">
                            {exp.formulationName ? `Formulasi: ${exp.formulationName}` : ''}
                            {exp.formulationName && exp.notes && exp.notes !== exp.title ? ' · ' : ''}
                            {exp.notes && exp.notes !== exp.title ? exp.notes : ''}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-num text-slate-700 whitespace-nowrap">
                        {formatNumber(exp.quantity, 2)} {exp.unit}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-num text-slate-700 whitespace-nowrap">
                        {formatIDR(exp.unitPrice)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-num font-semibold text-slate-900 whitespace-nowrap">
                        {formatIDR(exp.totalAmount)}
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        {confirmDeleteExpId === exp.id ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              aria-label="Konfirmasi hapus pengeluaran"
                              onClick={() => handleDeleteExpense(exp.id)}
                              className="p-1.5 text-white bg-red-600 rounded hover:bg-red-700"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              aria-label="Batal hapus pengeluaran"
                              onClick={() => setConfirmDeleteExpId(null)}
                              className="p-1.5 text-slate-600 bg-slate-100 rounded hover:bg-slate-200"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              aria-label="Ubah pengeluaran"
                              onClick={() => openEditExpense(exp)}
                              className="p-1.5 text-slate-600 hover:text-slate-900 rounded hover:bg-slate-100"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              aria-label="Hapus pengeluaran"
                              onClick={() => setConfirmDeleteExpId(exp.id)}
                              className="p-1.5 text-slate-500 hover:text-red-700 rounded hover:bg-red-50"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
};
