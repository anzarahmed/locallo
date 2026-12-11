import { useEffect, useState, type JSX } from 'react';
import { X, Plus, Trash2 } from 'lucide-react';
import { getExpenses, deleteExpense } from '../../services/pnlService';
import { useToast } from '../../hooks/useToast';
import { ApiError } from '../../lib/axios';
import { formatShortDate } from '../../lib/dateFormat';
import type { Expense } from '../../types';
import ExpenseFormModal from '../expenses/ExpenseFormModal';
import ConfirmDeleteModal from '../../components/ui/ConfirmDeleteModal';

const EXPENSE_LIMIT = 50;

function formatCurrency(n: number): string {
  return `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
}

interface LedgerExpensesModalProps {
  ledger: { id: string; name: string };
  from: string;
  to: string;
  rangeLabel: string;
  onChanged: () => void;
  onClose: () => void;
}

export default function LedgerExpensesModal({
  ledger,
  from,
  to,
  rangeLabel,
  onChanged,
  onClose,
}: LedgerExpensesModalProps): JSX.Element {
  const toast = useToast();
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [count, setCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);
  const [showAdd, setShowAdd] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Expense | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let active = true;
    getExpenses({ page: 1, limit: EXPENSE_LIMIT, ledgerId: ledger.id, from, to })
      .then(data => {
        if (!active) return;
        setExpenses(data.expenses);
        setCount(data.total);
      })
      .catch(err => {
        if (active) toast.error(err instanceof ApiError ? err.message : 'Failed to load expenses');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [ledger.id, from, to, reloadKey]); // toast is stable

  async function handleDelete(): Promise<void> {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteExpense(deleteTarget.id);
      toast.success('Expense deleted successfully.');
      setExpenses(prev => prev.filter(e => e.id !== deleteTarget.id));
      setCount(c => Math.max(0, c - 1));
      setDeleteTarget(null);
      onChanged();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Failed to delete expense');
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40">
      <div className="bg-white w-full max-w-md rounded-3xl shadow-xl max-h-[85vh] flex flex-col sm:max-w-sm sm:rounded-2xl">
        <div className="px-6 pt-5 pb-3 flex items-start justify-between gap-3 shrink-0 sm:px-5 sm:pt-4 sm:pb-2">
          <div className="min-w-0">
            <span className="inline-flex max-w-full items-center rounded-full bg-teal-50 px-4 py-1.5 text-sm font-semibold text-teal-800 sm:px-3 sm:py-1 sm:text-xs">
              <span className="truncate">To {ledger.name}</span>
            </span>
            <p className="text-sm text-gray-500 mt-2 sm:text-xs sm:mt-1.5">{rangeLabel}</p>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 -mr-1 shrink-0">
            <X size={24} className="sm:w-5 sm:h-5" />
          </button>
        </div>

        <div className="min-h-0 overflow-y-auto px-6 sm:px-5">
          {loading ? (
            <div className="space-y-5 animate-pulse pt-2">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="flex items-center justify-between gap-4">
                  <div className="space-y-2">
                    <div className="h-4 w-28 rounded bg-gray-100" />
                    <div className="h-3 w-20 rounded bg-gray-100" />
                  </div>
                  <div className="h-4 w-14 rounded bg-gray-100" />
                </div>
              ))}
            </div>
          ) : expenses.length === 0 ? (
            <div className="py-16 text-center">
              <p className="text-sm font-semibold text-gray-500">No expenses in this period</p>
              <p className="text-xs text-gray-400 mt-1">Add an expense to see it here</p>
            </div>
          ) : (
            <div>
              {expenses.map(expense => (
                <div key={expense.id} className="flex items-start justify-between gap-4 py-4 sm:gap-3 sm:py-3">
                  <div className="min-w-0">
                    <p className="text-base sm:text-sm font-bold text-gray-800">To {expense.ledger?.name ?? ledger.name}</p>
                    <p className="text-sm sm:text-xs text-gray-500 mt-0.5 break-words">
                      {formatShortDate(expense.expenseDate)}
                      {expense.description ? ` · ${expense.description}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-4 shrink-0 sm:gap-3">
                    <span className="text-base sm:text-sm font-bold text-gray-800">{formatCurrency(expense.amount)}</span>
                    <button
                      onClick={() => setDeleteTarget(expense)}
                      className="text-red-500 hover:text-red-600 transition-colors"
                      title="Delete expense"
                    >
                      <Trash2 size={18} className="sm:w-4 sm:h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
          {!loading && count > expenses.length && (
            <p className="text-[11px] text-gray-400 py-3">
              Showing latest {expenses.length} of {count} expenses
            </p>
          )}
        </div>

        <div className="px-6 pb-6 pt-3 shrink-0 sm:px-5 sm:pb-5 sm:pt-2">
          <button
            type="button"
            onClick={() => setShowAdd(true)}
            className="w-full flex items-center justify-center gap-2 py-4 rounded-2xl text-base font-bold text-white transition-opacity hover:opacity-90 sm:py-3 sm:text-sm sm:rounded-xl"
            style={{ background: 'linear-gradient(135deg, #26B8B2 0%, #14817C 100%)' }}
          >
            <Plus size={20} className="sm:w-4 sm:h-4" /> Add Expense
          </button>
        </div>
      </div>

      {showAdd && (
        <ExpenseFormModal
          expense={null}
          fixedLedger={ledger}
          onSaved={() => {
            setShowAdd(false);
            setReloadKey(k => k + 1);
            onChanged();
          }}
          onClose={() => setShowAdd(false)}
        />
      )}

      {deleteTarget && (
        <ConfirmDeleteModal
          title="Delete this expense?"
          message={`${formatCurrency(deleteTarget.amount)} will be removed from ${ledger.name}.`}
          loading={deleting}
          onConfirm={() => void handleDelete()}
          onCancel={() => setDeleteTarget(null)}
        />
      )}
    </div>
  );
}
