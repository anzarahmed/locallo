import { useState, type JSX } from 'react';
import { useFormik } from 'formik';
import type { FormikHelpers } from 'formik';
import { X, Plus, ChevronDown } from 'lucide-react';
import { createExpense, updateExpense, createLedger } from '../../services/pnlService';
import { expenseSchema, type ExpenseFormValues } from '../../validation/pnlSchemas';
import { useToast } from '../../hooks/useToast';
import { ApiError } from '../../lib/axios';
import type { Ledger, Expense } from '../../types';
import DatePicker from '../../components/ui/DatePicker';
import { toIsoDate } from '../../lib/dateFormat';
import { MAX_CUSTOM_LEDGERS, MAX_CUSTOM_LEDGERS_MESSAGE } from '../../validation/pnlSchemas';

function todayIso(): string {
  return toIsoDate(new Date());
}

const LABEL_CLS = 'text-sm sm:text-xs font-semibold text-gray-800 block mb-1.5';

function inputCls(hasError: boolean): string {
  return `w-full px-4 py-3.5 text-base rounded-2xl border outline-none transition-colors sm:px-3.5 sm:py-2.5 sm:text-sm sm:rounded-xl ${
    hasError
      ? 'border-red-400 bg-red-50'
      : 'border-transparent bg-gray-100 focus:border-teal-400'
  }`;
}

interface ExpenseFormModalProps {
  expense: Expense | null;
  ledgers?: Ledger[];
  fixedLedger?: { id: string; name: string } | null;
  onLedgerCreated?: (ledger: Ledger) => void;
  onSaved: (expense: Expense) => void;
  onClose: () => void;
}

export default function ExpenseFormModal({
  expense,
  ledgers = [],
  fixedLedger = null,
  onLedgerCreated,
  onSaved,
  onClose,
}: ExpenseFormModalProps): JSX.Element {
  const toast = useToast();
  const isEdit = expense !== null;
  const [showNewLedger, setShowNewLedger] = useState(false);
  const [newLedgerName, setNewLedgerName] = useState('');
  const [creatingLedger, setCreatingLedger] = useState(false);

  const customLedgerLimitReached = ledgers.filter(l => !l.isDefault).length >= MAX_CUSTOM_LEDGERS;

  const form = useFormik<ExpenseFormValues>({
    initialValues: {
      ledgerId: expense?.ledgerId ?? fixedLedger?.id ?? '',
      amount: expense?.amount ?? 0,
      description: expense?.description ?? '',
      expenseDate: expense ? expense.expenseDate.slice(0, 10) : todayIso(),
    },
    validationSchema: expenseSchema,
    validateOnBlur: true,
    validateOnChange: false,
    onSubmit: handleSubmit,
  });

  async function handleSubmit(values: ExpenseFormValues, helpers: FormikHelpers<ExpenseFormValues>): Promise<void> {
    const payload = {
      ledgerId: values.ledgerId,
      amount: Number(values.amount),
      description: values.description || undefined,
      expenseDate: values.expenseDate,
    };
    try {
      const { expense: saved } = isEdit
        ? await updateExpense(expense.id, payload)
        : await createExpense(payload);
      toast.success(isEdit ? 'Expense updated successfully.' : 'Expense added successfully.');
      onSaved(saved);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Failed to save expense');
    } finally {
      helpers.setSubmitting(false);
    }
  }

  async function handleCreateLedger(): Promise<void> {
    const name = newLedgerName.trim();
    if (!name) return;
    setCreatingLedger(true);
    try {
      const { ledger } = await createLedger(name);
      onLedgerCreated?.(ledger);
      form.setFieldValue('ledgerId', ledger.id);
      setNewLedgerName('');
      setShowNewLedger(false);
      toast.success('Ledger entry added successfully.');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Failed to create ledger');
    } finally {
      setCreatingLedger(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40">
      <div className="bg-white rounded-3xl p-6 max-w-md w-full shadow-xl sm:max-w-sm sm:rounded-2xl sm:p-5">
        <div className="flex items-start justify-between mb-4">
          <h3 className="text-xl sm:text-lg font-bold text-gray-800">{isEdit ? 'Edit Expense' : 'Add Expense'}</h3>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 -mr-1 -mt-1">
            <X size={22} className="sm:w-5 sm:h-5" />
          </button>
        </div>

        <form noValidate onSubmit={form.handleSubmit} className="space-y-4">
          {fixedLedger ? (
            <span className="inline-flex max-w-full items-center rounded-full bg-teal-50 px-4 py-1.5 text-sm font-semibold text-teal-800 sm:px-3 sm:py-1 sm:text-xs">
              <span className="truncate">To {fixedLedger.name}</span>
            </span>
          ) : (
            <div>
              <label className={LABEL_CLS}>Ledger</label>
              {!showNewLedger ? (
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <select
                      name="ledgerId"
                      value={form.values.ledgerId}
                      onChange={form.handleChange}
                      onBlur={form.handleBlur}
                      className={`appearance-none pr-9 sm:pr-8 ${inputCls(!!form.touched.ledgerId && !!form.errors.ledgerId)}`}
                    >
                      <option value="">Select ledger</option>
                      {ledgers.map(l => (
                        <option key={l.id} value={l.id}>{l.name}</option>
                      ))}
                    </select>
                    <ChevronDown size={16} className="absolute right-4 sm:right-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowNewLedger(true)}
                    disabled={customLedgerLimitReached}
                    className="shrink-0 w-12 rounded-2xl bg-teal-50 text-teal-600 flex items-center justify-center hover:bg-teal-100 transition-colors disabled:opacity-50 disabled:hover:bg-teal-50 sm:w-10 sm:rounded-xl"
                    title={customLedgerLimitReached ? MAX_CUSTOM_LEDGERS_MESSAGE : 'New ledger'}
                  >
                    <Plus size={20} />
                  </button>
                </div>
              ) : (
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newLedgerName}
                    onChange={(e) => setNewLedgerName(e.target.value)}
                    placeholder="Ledger name"
                    className={inputCls(false)}
                    autoFocus
                  />
                  <button
                    type="button"
                    onClick={() => void handleCreateLedger()}
                    disabled={creatingLedger || !newLedgerName.trim()}
                    className="shrink-0 px-4 rounded-2xl bg-teal-600 text-white text-sm font-semibold disabled:opacity-50 sm:px-3 sm:rounded-xl"
                  >
                    {creatingLedger ? '…' : 'Add'}
                  </button>
                  <button
                    type="button"
                    onClick={() => { setShowNewLedger(false); setNewLedgerName(''); }}
                    className="shrink-0 w-12 rounded-2xl border border-gray-200 text-gray-500 flex items-center justify-center sm:w-10 sm:rounded-xl"
                  >
                    <X size={16} />
                  </button>
                </div>
              )}
              {form.touched.ledgerId && form.errors.ledgerId && (
                <p className="mt-1 text-xs text-red-500">{form.errors.ledgerId}</p>
              )}
            </div>
          )}

          <div>
            <label htmlFor="expenseDate" className={LABEL_CLS}>Date</label>
            <DatePicker
              name="expenseDate"
              required
              max={todayIso()}
              value={form.values.expenseDate}
              onChange={(val) => void form.setFieldValue('expenseDate', val)}
              onBlur={() => void form.setFieldTouched('expenseDate')}
              inputClassName={inputCls(!!form.touched.expenseDate && !!form.errors.expenseDate)}
            />
          </div>

          <div>
            <label className={LABEL_CLS}>Amount (₹)</label>
            <input
              type="number"
              name="amount"
              placeholder="0"
              value={form.values.amount}
              onChange={form.handleChange}
              onBlur={form.handleBlur}
              className={inputCls(!!form.touched.amount && !!form.errors.amount)}
            />
            {form.touched.amount && form.errors.amount && (
              <p className="mt-1 text-xs text-red-500">{form.errors.amount}</p>
            )}
          </div>

          <div>
            <label className={LABEL_CLS}>Narration (optional)</label>
            <input
              type="text"
              name="description"
              placeholder="Add a narration..."
              value={form.values.description}
              onChange={form.handleChange}
              onBlur={form.handleBlur}
              className={inputCls(false)}
            />
          </div>

          <button
            type="submit"
            disabled={form.isSubmitting}
            className="w-full py-4 rounded-full text-base font-bold text-white disabled:opacity-60 transition-opacity sm:py-3 sm:text-sm"
            style={{ background: 'linear-gradient(135deg, #26B8B2 0%, #14817C 100%)' }}
          >
            {form.isSubmitting ? 'Saving…' : 'Save Expense'}
          </button>
        </form>
      </div>
    </div>
  );
}
