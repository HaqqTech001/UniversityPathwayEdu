import React, { useEffect, useState, type FormEvent } from 'react';
import { getStudentToken } from '../../context/AuthContext';
import { Building2, CheckCircle2, Clock3, RefreshCw, UploadCloud } from 'lucide-react';

const API = (import.meta.env.VITE_API_URL || 'http://localhost:4000').replace(/\/$/, '');
const money = (value: number | string | null | undefined) =>
  new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN' }).format(Number(value || 0));

interface RegistrationInvoice {
  id: string;
  programme_code: string;
  academic_session: string;
  fee_amount_ngn: number | string;
  amount_paid_ngn: number | string;
  status: string;
}

interface RegistrationReceipt {
  id: string;
  bank_reference: string;
  created_at: string;
  rejection_reason?: string | null;
  review_status: 'pending' | 'approved' | 'rejected' | string;
}

interface ApiResponse<T> {
  [key: string]: unknown;
  data?: T;
}

export default function StudentRegistrationTransfer() {
  const [invoices, setInvoices] = useState<RegistrationInvoice[]>([]);
  const [receipts, setReceipts] = useState<RegistrationReceipt[]>([]);
  const [invoiceId, setInvoiceId] = useState('');
  const [amount, setAmount] = useState('');
  const [reference, setReference] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const token = getStudentToken();

  const request = async <T,>(path: string, options: RequestInit = {}): Promise<T> => {
    const response = await fetch(API + '/api/student' + path, {
      ...options,
      headers: {
        Authorization: 'Bearer ' + token,
        ...(options.headers || {}),
      },
    });
    const data = await response.json().catch(() => ({})) as Record<string, unknown>;
    if (!response.ok) {
      throw new Error(typeof data.error === 'string' ? data.error : 'Request failed.');
    }
    return data as T;
  };

  const load = async () => {
    if (!token) {
      setError('Sign in to submit payment evidence.');
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [invoiceResponse, receiptResponse] = await Promise.all([
        request<{ invoices?: RegistrationInvoice[] }>('/finance/registration-invoices'),
        request<{ receipts?: RegistrationReceipt[] }>('/finance/registration-receipts'),
      ]);
      setInvoices(invoiceResponse.invoices || []);
      setReceipts(receiptResponse.receipts || []);
      setError('');
    } catch (loadError: unknown) {
      setError(loadError instanceof Error ? loadError.message : 'Unable to load your invoices.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const selected = invoices.find((invoice) => invoice.id === invoiceId);
  const balance = selected
    ? Number(selected.fee_amount_ngn) - Number(selected.amount_paid_ngn)
    : 0;
  const outstandingInvoices = invoices.filter(
    (invoice) => Number(invoice.fee_amount_ngn) > Number(invoice.amount_paid_ngn) && invoice.status !== 'paid',
  );

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setSuccess('');
    if (!selected || !file) {
      setError('Select an outstanding registration invoice and attach your receipt.');
      return;
    }
    if (!['application/pdf', 'image/jpeg', 'image/png'].includes(file.type) || file.size < 1 || file.size > 5 * 1024 * 1024) {
      setError('Use a PDF, JPG or PNG file up to 5 MB.');
      return;
    }
    const transferredAmount = Number(amount);
    if (!Number.isFinite(transferredAmount) || transferredAmount <= 0 || transferredAmount > balance) {
      setError('Enter a valid transferred amount not exceeding the invoice balance.');
      return;
    }
    if (reference.trim().length < 3) {
      setError('Enter the bank transfer reference.');
      return;
    }

    setBusy(true);
    try {
      const upload = await request<{ signedUrl: string; path: string }>('/finance/registration-receipts/upload-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          invoiceId,
          mimeType: file.type,
          sizeBytes: file.size,
          amountNgn: transferredAmount,
          bankReference: reference.trim(),
        }),
      });
      const uploaded = await fetch(upload.signedUrl, {
        method: 'PUT',
        headers: { 'Content-Type': file.type },
        body: file,
      });
      if (!uploaded.ok) throw new Error('Receipt upload to secure storage failed.');

      await request('/finance/registration-receipts/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          invoiceId,
          path: upload.path,
          mimeType: file.type,
          amountNgn: transferredAmount,
          bankReference: reference.trim(),
        }),
      });
      setSuccess('Receipt submitted. It remains pending until the Accounts Office verifies the bank credit.');
      setAmount('');
      setReference('');
      setFile(null);
      setInvoiceId('');
      await load();
    } catch (submitError: unknown) {
      setError(submitError instanceof Error ? submitError.message : 'Receipt submission failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="space-y-5">
      <div className="rounded-2xl border border-[#dce5f0] bg-white p-5">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#111A43]/[.06] text-[#111A43]">
            <Building2 size={20} />
          </span>
          <div>
            <h3 className="text-sm font-extrabold text-[#111A43]">Registration bank transfer</h3>
            <p className="mt-1 text-xs text-slate-500">Transfer to the official account, then attach evidence to the exact registration invoice.</p>
          </div>
        </div>

        {loading ? (
          <p className="mt-5 text-xs text-slate-500">Loading registration invoices…</p>
        ) : outstandingInvoices.length === 0 ? (
          <p className="mt-5 rounded-xl bg-emerald-50 p-4 text-xs text-emerald-800">No outstanding registration invoice is available for receipt submission.</p>
        ) : (
          <form onSubmit={submit} className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="text-xs font-bold text-[#111A43] sm:col-span-2">
              Registration invoice
              <select required value={invoiceId} onChange={(event) => setInvoiceId(event.target.value)} className="mt-1.5 block w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm font-normal">
                <option value="">Select invoice</option>
                {outstandingInvoices.map((invoice) => (
                  <option key={invoice.id} value={invoice.id}>
                    {invoice.programme_code} · {invoice.academic_session} · Balance {money(Number(invoice.fee_amount_ngn) - Number(invoice.amount_paid_ngn))}
                  </option>
                ))}
              </select>
            </label>
            {selected && (
              <p className="rounded-lg bg-[#F7F8FC] p-3 text-xs text-slate-600 sm:col-span-2">
                Outstanding balance: <strong className="text-[#111A43]">{money(balance)}</strong>
              </p>
            )}
            <label className="text-xs font-bold text-[#111A43]">
              Amount transferred (NGN)
              <input required type="number" min="0.01" max={balance || undefined} step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="e.g. 15000" className="mt-1.5 block w-full rounded-xl border border-slate-200 px-3 py-3 text-sm font-normal" />
            </label>
            <label className="text-xs font-bold text-[#111A43]">
              Bank transfer reference
              <input required minLength={3} maxLength={120} value={reference} onChange={(event) => setReference(event.target.value)} placeholder="Transaction / teller reference" className="mt-1.5 block w-full rounded-xl border border-slate-200 px-3 py-3 text-sm font-normal" />
            </label>
            <label className="text-xs font-bold text-[#111A43] sm:col-span-2">
              Receipt / transfer evidence
              <input required type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" onChange={(event) => setFile(event.target.files?.[0] || null)} className="mt-1.5 block w-full rounded-xl border border-dashed border-slate-300 bg-[#F7F8FC] p-3 text-xs font-normal file:mr-3 file:rounded-lg file:border-0 file:bg-[#111A43] file:px-3 file:py-2 file:text-xs file:font-bold file:text-white" />
              <span className="mt-1 block text-[10px] font-normal text-slate-500">PDF, JPG or PNG · Maximum 5 MB</span>
            </label>
            <div className="sm:col-span-2">
              <button disabled={busy || !selected || !file} className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#111A43] px-5 py-3 text-xs font-bold text-white disabled:opacity-50">
                <UploadCloud size={15} />{busy ? 'Uploading securely…' : 'Submit receipt for verification'}
              </button>
            </div>
          </form>
        )}
        {error && <p role="alert" className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">{error}</p>}
        {success && <p role="status" className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">{success}</p>}
      </div>

      <div className="rounded-2xl border border-[#dce5f0] bg-white p-5">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-extrabold text-[#111A43]">Registration receipt status</h3>
          <button type="button" onClick={() => void load()} className="inline-flex items-center gap-1 text-xs font-bold text-[#111A43]">
            <RefreshCw size={13} /> Refresh
          </button>
        </div>
        {receipts.length === 0 ? (
          <p className="mt-4 text-xs text-slate-500">No registration transfer receipts submitted yet.</p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100">
            {receipts.map((receipt) => (
              <li key={receipt.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs">
                <span>
                  <strong className="block font-mono text-[#111A43]">{receipt.bank_reference}</strong>
                  <span className="text-slate-500">{new Date(receipt.created_at).toLocaleString('en-NG')}</span>
                  {receipt.rejection_reason && <span className="mt-1 block text-red-700">Reason: {receipt.rejection_reason}</span>}
                </span>
                <span className={`inline-flex items-center gap-1 rounded-full px-3 py-1 font-bold capitalize ${receipt.review_status === 'approved' ? 'bg-emerald-50 text-emerald-700' : receipt.review_status === 'rejected' ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-800'}`}>
                  {receipt.review_status === 'approved' ? <CheckCircle2 size={12} /> : <Clock3 size={12} />} {receipt.review_status}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
