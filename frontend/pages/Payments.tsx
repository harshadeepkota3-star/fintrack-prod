
import React, { useState, useMemo, useEffect } from 'react';
import { dataStore } from '../services/dataStore';
import {
  CreditCard, Search, Calendar, History,
  ArrowRight, CheckCircle2, AlertCircle, Edit2, StickyNote, X, Info
} from 'lucide-react';
import { Loan, EmiStatus, Payment } from '../types';
import { v4 as uuidv4 } from 'uuid';

const Payments = () => {
  const [data, setData] = useState(dataStore.get());

  // Subscribe to data store updates
  useEffect(() => {
    const unsubscribe = dataStore.subscribe(() => {
      setData(dataStore.get());
    });
    return unsubscribe;
  }, []);
  const [selectedLoanId, setSelectedLoanId] = useState('');
  const [editingPaymentId, setEditingPaymentId] = useState<string | null>(null);
  const [showLoanSearch, setShowLoanSearch] = useState(false);
  const [loanSearchTerm, setLoanSearchTerm] = useState('');
  const [ledgerSearchTerm, setLedgerSearchTerm] = useState('');

  const [form, setForm] = useState({
    emiId: '',
    amount: 0,
    date: new Date().toISOString().split('T')[0],
    mode: 'Cash' as 'Cash' | 'UPI' | 'Others',
    collectedBy: 'Admin',
    notes: ''
  });

  const selectedLoan = useMemo(() =>
    data.loans.find(l => l.loan_id === (editingPaymentId ? data.payments.find(p => p.payment_id === editingPaymentId)?.loan_id : selectedLoanId)),
    [data, selectedLoanId, editingPaymentId]
  );

  const loanOutstanding = useMemo(() => {
    if (!selectedLoan) return 0;
    const totalPayable = selectedLoan.lending_amount + selectedLoan.interest_amount;
    const totalPaid = data.payments
      .filter(p => p.loan_id === selectedLoan.loan_id && !p.is_deleted && p.payment_id !== editingPaymentId)
      .reduce((sum, p) => sum + p.amount_paid, 0);
    return Number((totalPayable - totalPaid).toFixed(2));
  }, [selectedLoan, data.payments, editingPaymentId]);

  const handlePay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedLoan) return;

    if (form.amount > loanOutstanding + 0.01) {
      alert(`Invalid Amount: Payment exceeds outstanding balance of ₹${loanOutstanding.toLocaleString()}`);
      return;
    }

    const payload = {
      loan_id: selectedLoan.loan_id,
      amount_paid: form.amount,
      payment_date: form.date,
      payment_type: 'REGULAR' as any,
      mode_splits: [{
        mode: form.mode === 'Others' ? 'Cash' : form.mode as 'Cash' | 'UPI',
        amount: form.amount
      }],
      collected_by: form.collectedBy,
      notes: form.notes
    };

    try {
      if (editingPaymentId) {
        await dataStore.updatePayment(editingPaymentId, {
          amount_paid: payload.amount_paid,
          payment_date: payload.payment_date,
          mode_splits: payload.mode_splits,
          notes: payload.notes
        });
      } else {
        if (!form.emiId) return;
        await dataStore.addPayment(payload);
      }
      resetForm();
    } catch (err: any) {
      alert(err.message);
    }
  };

  const resetForm = () => {
    setEditingPaymentId(null);
    setSelectedLoanId('');
    setForm({
      emiId: '',
      amount: 0,
      date: new Date().toISOString().split('T')[0],
      mode: 'Cash',
      collectedBy: 'Admin',
      notes: ''
    });
  };

  const startEditing = (payment: Payment) => {
    setEditingPaymentId(payment.payment_id);
    setSelectedLoanId(payment.loan_id);
    setForm({
      emiId: 'N/A',
      amount: payment.amount_paid,
      date: payment.payment_date,
      mode: payment.mode_splits[0]?.mode as any || 'Cash',
      collectedBy: payment.collected_by,
      notes: payment.notes || ''
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="space-y-6">
      <header>
        <h2 className="text-2xl font-bold text-slate-900 tracking-tight">Collection Desk</h2>
        <p className="text-slate-400 text-sm font-medium">Record EMI payments and maintain the immutable collection ledger.</p>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className={`lg:col-span-1 p-8 rounded-3xl shadow-sm border transition-all h-fit ${editingPaymentId ? 'bg-indigo-50 border-indigo-200 ring-2 ring-indigo-100' : 'bg-white border-slate-100'}`}>
          <div className="flex justify-between items-center mb-8">
            <h3 className="text-sm font-bold text-slate-900 uppercase tracking-widest flex items-center gap-2">
              <CreditCard size={16} className={editingPaymentId ? 'text-indigo-600' : 'text-slate-400'} />
              {editingPaymentId ? 'Modify Entry' : 'Record Collection'}
            </h3>
            {editingPaymentId && (
              <button onClick={resetForm} className="p-1.5 bg-white rounded-lg text-rose-500 hover:bg-rose-50 transition-colors shadow-sm">
                <X size={14} />
              </button>
            )}
          </div>

          <div className="space-y-6">
            {!editingPaymentId && (
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-400 uppercase">Target Loan</label>

                <div className="relative">
                  {showLoanSearch ? (
                    <div className="relative">
                      <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        placeholder="Search borrower or group name..."
                        className="w-full pl-9 pr-10 py-2.5 bg-white border border-indigo-200 rounded-xl text-sm font-medium text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500 transition-all shadow-sm"
                        value={loanSearchTerm}
                        onChange={e => setLoanSearchTerm(e.target.value)}
                        autoFocus
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setShowLoanSearch(false);
                          setLoanSearchTerm('');
                        }}
                        className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-rose-500 transition-colors"
                      >
                        <X size={16} />
                      </button>
                    </div>
                  ) : (
                    <div className="relative group">
                      <select
                        className="w-full pl-4 pr-12 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900 font-medium focus:bg-white outline-none focus:ring-2 focus:ring-indigo-500 transition-all cursor-pointer"
                        value={selectedLoanId}
                        onChange={e => setSelectedLoanId(e.target.value)}
                      >
                        <option value="">Select Active Loan...</option>
                        {data.loans
                          .filter(l => l.loan_status !== 'Closed' && l.loan_status !== 'Deleted')
                          .filter(l => {
                            if (!loanSearchTerm) return true;
                            const group = data.groups.find(g => g.group_id === l.group_id);
                            const borrower = data.borrowers.find(b => b.borrower_id === l.borrower_id);
                            const name = (l.loan_type === 'Group' ? group?.group_name : borrower?.full_name) || '';
                            const phone = borrower?.phone_number || '';
                            const searchStr = `${name} ${l.loan_id} ${phone}`.toLowerCase();
                            return searchStr.includes(loanSearchTerm.toLowerCase());
                          })
                          .map(l => {
                            const group = data.groups.find(g => g.group_id === l.group_id);
                            const borrower = data.borrowers.find(b => b.borrower_id === l.borrower_id);
                            return <option key={l.loan_id} value={l.loan_id} className="text-slate-900">{l.loan_type === 'Group' ? group?.group_name : borrower?.full_name} (₹{l.emi_amount})</option>
                          })}
                      </select>
                      <button
                        type="button"
                        onClick={() => setShowLoanSearch(true)}
                        className="absolute right-10 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-indigo-600 transition-all bg-white/0 hover:bg-white rounded-lg"
                        title="Search Loan"
                      >
                        <Search size={14} />
                      </button>
                    </div>
                  )}
                </div>

                {loanSearchTerm && (
                  <p className="text-[9px] font-bold text-indigo-500 mt-1 px-1">
                    Showing results for "{loanSearchTerm}"
                  </p>
                )}
              </div>
            )}

            {selectedLoan && (
              <form onSubmit={handlePay} className="space-y-4">
                <div className="p-4 bg-amber-50 border border-amber-100 rounded-2xl flex items-start gap-3">
                  <Info size={16} className="text-amber-600 mt-0.5 shrink-0" />
                  <div>
                    <p className="text-[10px] font-black text-amber-800 uppercase tracking-widest leading-none">Loan Limit</p>
                    <p className="text-[11px] font-bold text-amber-700 mt-1">Outstanding Balance: ₹{loanOutstanding.toLocaleString()}</p>
                  </div>
                </div>

                {!editingPaymentId && (
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-slate-400 uppercase">Select EMI Installment</label>
                    <select
                      className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900 font-medium focus:bg-white outline-none focus:ring-2 focus:ring-indigo-500 transition-all"
                      value={form.emiId}
                      onChange={e => {
                        const emi = selectedLoan.schedule.find(se => se.emi_id === e.target.value);
                        const suggested = emi ? Math.min(emi.emi_amount, loanOutstanding) : 0;
                        setForm({ ...form, emiId: e.target.value, amount: suggested });
                      }}
                      required
                    >
                      <option value="">Choose Pending EMI...</option>
                      {selectedLoan.schedule.filter(e => e.status !== EmiStatus.PAID).map(e => (
                        <option key={e.emi_id} value={e.emi_id} className="text-slate-900">EMI #{e.emi_number} - Due {e.due_date}</option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-400 uppercase">Amount Received</label>
                  <input
                    type="number"
                    max={loanOutstanding}
                    step="0.01"
                    className="w-full px-4 py-2.5 bg-indigo-50 border border-indigo-200 rounded-xl text-lg font-bold text-indigo-700 outline-none focus:bg-white focus:ring-2 focus:ring-indigo-500 transition-all"
                    value={form.amount}
                    onChange={e => setForm({ ...form, amount: Number(e.target.value) })}
                    required
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-slate-400 uppercase">Date</label>
                    <input type="date" className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 font-medium outline-none focus:bg-white transition-all" value={form.date} onChange={e => setForm({ ...form, date: e.target.value })} required />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-slate-400 uppercase">Mode</label>
                    <select className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 font-medium outline-none focus:bg-white transition-all" value={form.mode} onChange={e => setForm({ ...form, mode: e.target.value as any })}>
                      <option value="Cash" className="text-slate-900">Cash</option>
                      <option value="UPI" className="text-slate-900">UPI</option>
                      <option value="Others" className="text-slate-900">Others</option>
                    </select>
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-400 uppercase">Collection Notes</label>
                  <textarea
                    className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900 outline-none focus:bg-white focus:ring-2 focus:ring-indigo-500 transition-all min-h-[80px]"
                    placeholder="e.g. Borrower was late, promised next week..."
                    value={form.notes}
                    onChange={e => setForm({ ...form, notes: e.target.value })}
                  />
                </div>

                <button className={`w-full text-white font-black py-4 rounded-2xl shadow-lg transition-all uppercase tracking-widest text-xs mt-4 ${editingPaymentId ? 'bg-indigo-600 hover:bg-indigo-700' : 'bg-slate-900 hover:bg-black'}`}>
                  {editingPaymentId ? 'Update Transaction' : 'Record Receipt'}
                </button>
              </form>
            )}
          </div>
        </div>

        <div className="lg:col-span-2 space-y-4">
          <div className="bg-white rounded-3xl shadow-sm border border-slate-100 overflow-hidden">
            <div className="p-6 border-b border-slate-50 flex justify-between items-center bg-white">
              <div className="flex items-center gap-6">
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2 uppercase tracking-widest whitespace-nowrap">
                  <History size={16} className="text-slate-400" />
                  Ledger Log
                </h3>
                <div className="relative group min-w-[300px]">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-300 group-focus-within:text-indigo-400 transition-colors" />
                  <input
                    type="text"
                    placeholder="Search by name or mode..."
                    className="w-full pl-9 pr-4 py-2 bg-slate-50 border border-slate-100 rounded-xl text-[11px] font-bold text-slate-900 outline-none focus:bg-white focus:ring-2 focus:ring-indigo-100 focus:border-indigo-200 transition-all"
                    value={ledgerSearchTerm}
                    onChange={e => setLedgerSearchTerm(e.target.value)}
                  />
                  {ledgerSearchTerm && (
                    <button
                      onClick={() => setLedgerSearchTerm('')}
                      className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-300 hover:text-rose-500 transition-colors"
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>
              </div>
              <div className="flex gap-2">
                <span className="px-2 py-0.5 bg-emerald-50 text-emerald-600 rounded text-[9px] font-bold">IMMUTABLE</span>
                <span className="px-2 py-0.5 bg-amber-50 text-amber-600 rounded text-[9px] font-bold">EDITABLE</span>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead className="bg-slate-50 text-slate-400 text-[9px] font-bold uppercase tracking-widest">
                  <tr>
                    <th className="px-6 py-4 text-center w-12">#</th>
                    <th className="px-6 py-4">Loan / Group</th>
                    <th className="px-6 py-4 text-center">Date</th>
                    <th className="px-6 py-4 text-center">Amount</th>
                    <th className="px-6 py-4">Notes</th>
                    <th className="px-6 py-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50 text-slate-900">
                  {data.payments.slice().sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()).filter(p => {
                    if (p.is_deleted) return false;
                    if (!ledgerSearchTerm) return true;
                    const loan = data.loans.find(l => l.loan_id === p.loan_id);
                    const group = data.groups.find(g => g.group_id === loan?.group_id);
                    const borrower = data.borrowers.find(b => b.borrower_id === (loan?.loan_type === 'Group' ? group?.group_leader_id : loan?.borrower_id));
                    const searchStr = `${loan?.loan_type === 'Group' ? group?.group_name : borrower?.full_name} ${p.mode_splits[0]?.mode}`.toLowerCase();
                    return searchStr.includes(ledgerSearchTerm.toLowerCase());
                  }).map((p, idx) => {
                    const loan = data.loans.find(l => l.loan_id === p.loan_id);
                    const group = data.groups.find(g => g.group_id === loan?.group_id);
                    const borrower = data.borrowers.find(b => b.borrower_id === (loan?.loan_type === 'Group' ? group?.group_leader_id : loan?.borrower_id));

                    return (
                      <tr key={p.payment_id} className={`hover:bg-slate-50 transition-colors group ${editingPaymentId === p.payment_id ? 'bg-indigo-50/50' : ''}`}>
                        <td className="px-6 py-4 text-center text-[10px] font-bold text-slate-400">#{data.payments.length - idx}</td>
                        <td className="px-6 py-4">
                          <p className="text-sm font-bold">{loan?.loan_type === 'Group' ? group?.group_name : borrower?.full_name}</p>
                          <p className="text-[9px] font-bold text-slate-500 uppercase tracking-tighter">{p.mode_splits[0]?.mode}</p>
                        </td>
                        <td className="px-6 py-4 text-center text-xs font-medium">{p.payment_date}</td>
                        <td className="px-6 py-4 text-center font-bold">₹{p.amount_paid.toLocaleString()}</td>
                        <td className="px-6 py-4">
                          {p.notes ? (
                            <div className="flex items-start gap-2 max-w-[200px]">
                              <StickyNote size={12} className="text-[#13747d] mt-1 shrink-0" />
                              <p className="text-[10px] font-bold text-slate-500 leading-tight italic truncate" title={p.notes}>{p.notes}</p>
                            </div>
                          ) : <span className="text-slate-200 text-[10px]">-</span>}
                        </td>
                        <td className="px-6 py-4 text-right">
                          <button
                            onClick={() => startEditing(p)}
                            className={`p-2 rounded-lg transition-all opacity-0 group-hover:opacity-100 ${editingPaymentId === p.payment_id ? 'text-indigo-600 bg-white' : 'text-slate-300 hover:text-indigo-600 hover:bg-indigo-50'}`}
                          >
                            <Edit2 size={14} />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                  {data.payments.length === 0 && (
                    <tr><td colSpan={6} className="py-24 text-center text-slate-400 text-sm italic">Ledger is empty. Start recording collections.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Payments;
