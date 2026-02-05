
import React, { useState, useMemo, useEffect } from 'react';
import { dataStore } from '../services/dataStore';
import {
  Briefcase, Search, Plus, Phone, MapPin,
  Calendar, CheckCircle, AlertCircle, Clock, ChevronRight, User, Users as UsersIcon, ArrowLeft, UserPlus, CreditCard, History, Banknote, Star, Trash2, Link as LinkIcon, Wallet, Info, Repeat, Timer, TrendingUp, Target, Calculator, ShieldCheck, AlertTriangle, ShieldAlert, ThumbsUp, StickyNote
} from 'lucide-react';
import { LoanType, TenureType, LoanStatus, Loan, EmiStatus, PaymentModeSplit } from '../types';
import { calculateEndDate, generateEmiSchedule, getAggregatedLoanStatus, calculateOverdueAmount } from '../utils/calculations';
import { v4 as uuidv4 } from 'uuid';
import { startOfToday, parseISO, format, isBefore } from 'date-fns';

const LoansHub = () => {
  const [data, setData] = useState(dataStore.get());

  // Subscribe to data store updates
  useEffect(() => {
    const unsubscribe = dataStore.subscribe(() => {
      setData(dataStore.get());
    });
    return unsubscribe;
  }, []);
  const [view, setView] = useState<'list' | 'create' | 'detail' | 'catchup'>('list');
  const [filter, setFilter] = useState<'all' | 'ending_soon'>('all');
  const [selectedLoanId, setSelectedLoanId] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  const today = useMemo(() => startOfToday(), []);

  // Create Loan Form - Initialized with empty strings for numeric fields
  const [form, setForm] = useState({
    type: LoanType.GROUP,
    groupId: '',
    borrowerId: '',
    amount: '' as unknown as number,
    emi: '' as unknown as number,
    tenure: 12,
    tenureType: TenureType.MONTHLY,
    startDate: new Date().toISOString().split('T')[0],
    parentLoanId: '' as string | undefined
  });

  const [memberSplits, setMemberSplits] = useState<Record<string, any>>({});
  const [showPaymentForm, setShowPaymentForm] = useState(false);
  const [paymentForm, setPaymentForm] = useState({
    amount: '' as unknown as number,
    date: new Date().toISOString().split('T')[0],
    mode: 'Cash' as 'Cash' | 'UPI'
  });

  const [catchupForm, setCatchupForm] = useState({
    borrowerId: '',
    amount: '' as unknown as number,
    emi: '' as unknown as number,
    joiningWeek: 1
  });

  const selectedLoan = useMemo(() => data.loans.find(l => l.loan_id === selectedLoanId), [data, selectedLoanId]);
  const loanPayments = useMemo(() => data.payments.filter(p => p.loan_id === selectedLoanId && !p.is_deleted), [data, selectedLoanId]);

  const groupMembers = useMemo(() => {
    if (form.type !== LoanType.GROUP || !form.groupId) return [];
    return data.borrowers.filter(b => b.group_id === form.groupId && b.status !== 'Deleted');
  }, [form.type, form.groupId, data.borrowers]);

  useEffect(() => {
    const newSplits: Record<string, any> = {};
    groupMembers.forEach(m => {
      newSplits[m.borrower_id] = memberSplits[m.borrower_id] !== undefined ? memberSplits[m.borrower_id] : '';
    });
    setMemberSplits(newSplits);
  }, [groupMembers]);

  const totalSplit = useMemo(() => {
    return Object.values(memberSplits).reduce((sum: number, val: any) => sum + (Number(val) || 0), 0);
  }, [memberSplits]);

  // Risk Intelligence Calculation for selected entity
  const selectedEntityRisk = useMemo(() => {
    const targetId = form.type === LoanType.GROUP ? form.groupId : form.borrowerId;
    if (!targetId) return null;

    const targetLoans = data.loans.filter(l =>
      (form.type === LoanType.GROUP ? l.group_id === targetId : l.borrower_id === targetId) &&
      l.loan_status !== LoanStatus.DELETED
    );

    if (targetLoans.length === 0) return { score: 100, isNew: true };

    let totalEmis = 0;
    let onTimePayments = 0;
    let overduePayments = 0;
    let totalAmountExpected = 0;
    let totalAmountCollected = 0;

    // Collect previous notes from all historical payments for this entity
    const loanIds = targetLoans.map(l => l.loan_id);
    const previousNotes = data.payments
      .filter(p => !p.is_deleted && loanIds.includes(p.loan_id) && p.notes)
      .map(p => ({ date: p.payment_date, note: p.notes! }))
      .sort((a, b) => b.date.localeCompare(a.date));

    targetLoans.forEach(loan => {
      totalAmountExpected += (Number(loan.lending_amount) + Number(loan.interest_amount));
      loan.schedule.forEach(emi => {
        totalEmis++;
        totalAmountCollected += (Number(emi.paid_principal) + Number(emi.paid_interest));
        const isOverdue = emi.status !== EmiStatus.PAID && isBefore(parseISO(emi.due_date), today);
        if (isOverdue) overduePayments++;
        if (emi.status === EmiStatus.PAID) {
          const payDate = parseISO(emi.last_updated_at);
          const dueDate = parseISO(emi.due_date);
          if (!isBefore(dueDate, payDate)) onTimePayments++;
        }
      });
    });

    const onTimeRatio = totalEmis > 0 ? (onTimePayments / totalEmis) : 1;
    const defaultRate = totalEmis > 0 ? (overduePayments / totalEmis) : 0;
    const recoveryRate = totalAmountExpected > 0 ? (totalAmountCollected / totalAmountExpected) : 0;

    let score = (onTimeRatio * 50) + (recoveryRate * 50) - (defaultRate * 80);
    score = Math.round(Math.max(0, Math.min(100, score)));

    return { score, onTimeRatio, overduePayments, previousNotes, isNew: false };
  }, [form.type, form.groupId, form.borrowerId, data.loans, data.payments, today]);

  const financialMetrics = useMemo(() => {
    if (!selectedLoan) return null;

    const principalLent = Number(selectedLoan.lending_amount);
    const interestExpected = Number(selectedLoan.interest_amount);
    const totalAmountExpected = principalLent + interestExpected;

    const principalCollected = selectedLoan.schedule.reduce((sum, emi) => sum + Number(emi.paid_principal), 0);
    const interestCollected = selectedLoan.schedule.reduce((sum, emi) => sum + Number(emi.paid_interest), 0);
    const collectedTotal = principalCollected + interestCollected;

    const principalOutstanding = principalLent - principalCollected;
    const interestOutstanding = interestExpected - interestCollected;
    const totalOutstanding = totalAmountExpected - collectedTotal;

    const cashPaid = data.payments
      .filter(p => p.loan_id === selectedLoan.loan_id && !p.is_deleted && p.mode_splits.some(s => s.mode === 'Cash'))
      .reduce((sum, p) => sum + Number(p.amount_paid), 0);
    const upiPaid = data.payments
      .filter(p => p.loan_id === selectedLoan.loan_id && !p.is_deleted && p.mode_splits.some(s => s.mode === 'UPI'))
      .reduce((sum, p) => sum + Number(p.amount_paid), 0);

    return {
      principalLent, interestExpected, totalAmountExpected,
      principalCollected, interestCollected, collectedTotal,
      principalOutstanding, interestOutstanding, totalOutstanding,
      cashPaid, upiPaid
    };
  }, [selectedLoan, data.payments]);

  const handleCreateLoan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.type === LoanType.GROUP && !form.groupId) { alert("Select group."); return; }
    if (form.type === LoanType.INDIVIDUAL && !form.borrowerId) { alert("Select borrower."); return; }

    const numAmount = Number(form.amount);
    const numEmi = Number(form.emi);

    if (form.type === LoanType.GROUP && totalSplit !== numAmount) {
      if (!confirm(`Warning: Member total split (₹${totalSplit}) does not match principal (₹${numAmount}). Proceed anyway?`)) return;
    }

    const numericSplits: Record<string, number> = {};
    if (form.type === LoanType.GROUP) {
      Object.entries(memberSplits).forEach(([bid, val]) => {
        numericSplits[bid] = Number(val) || 0;
      });
    }

    try {
      const loanId = uuidv4();
      const newLoan: Loan = {
        loan_id: loanId,
        parent_loan_id: form.parentLoanId,
        loan_type: form.type,
        borrower_id: (form.type === LoanType.INDIVIDUAL) ? form.borrowerId : undefined,
        group_id: form.type === LoanType.GROUP ? form.groupId : undefined,
        lending_amount: numAmount,
        emi_amount: numEmi,
        tenure_value: Number(form.tenure),
        tenure_type: form.tenureType,
        interest_amount: (numEmi * Number(form.tenure)) - numAmount,
        start_date: form.startDate,
        end_date: calculateEndDate(form.startDate, Number(form.tenure), form.tenureType),
        emi_count: Number(form.tenure),
        loan_status: LoanStatus.ACTIVE,
        created_date: new Date().toISOString(),
        schedule: generateEmiSchedule(loanId, form.startDate, Number(form.tenure), form.tenureType, numAmount, numEmi),
        distribution_ref: form.type === LoanType.GROUP ? numericSplits : undefined
      };
      await dataStore.addLoan(newLoan);
      setView('list');
    } catch (err: any) { alert(err.message); }
  };

  const handleAddPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedLoanId || !financialMetrics) return;

    const numAmount = Number(paymentForm.amount);
    if (numAmount > financialMetrics.totalOutstanding + 0.01) {
      alert(`Invalid Amount: Payment exceeds outstanding balance of ₹${financialMetrics.totalOutstanding.toLocaleString()}`);
      return;
    }

    try {
      await dataStore.addPayment({
        loan_id: selectedLoanId, payment_date: paymentForm.date, amount_paid: numAmount, payment_type: 'REGULAR', mode_splits: [{ mode: paymentForm.mode, amount: numAmount }], collected_by: 'Admin'
      });
      setShowPaymentForm(false);
    } catch (err: any) {
      alert(err.message);
    }
  };

  const handleDeleteLoan = async () => {
    if (!selectedLoanId) return;
    if (!confirm("Are you sure you want to terminate this asset registry? This action will mark the loan as Deleted and void all associated payment records. This cannot be undone.")) return;

    try {
      await dataStore.softDelete('loan', selectedLoanId);
      setView('list');
      setSelectedLoanId(null);
    } catch (err: any) {
      alert(err.message);
    }
  };

  const handleCatchupMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedLoanId || !catchupForm.borrowerId) return;

    try {
      await dataStore.addCatchupToLoan({
        parent_loan_id: selectedLoanId,
        borrower_id: catchupForm.borrowerId,
        amount: Number(catchupForm.amount),
        emi: Number(catchupForm.emi),
        joining_week: Number(catchupForm.joiningWeek)
      });
      setView('detail');
      setCatchupForm({ borrowerId: '', amount: '' as any, emi: '' as any, joiningWeek: 1 });
    } catch (err: any) { alert(err.message); }
  };

  const filteredLoans = data.loans.filter(l => {
    if (l.loan_status === LoanStatus.DELETED) return false;

    // Apply "Ending Soon" filter: only borrowers/groups who paid EMIs and have <= 2 pending EMIs
    if (filter === 'ending_soon') {
      const paidCount = l.schedule.filter(emi => emi.status === EmiStatus.PAID).length;
      const pendingCount = l.schedule.filter(emi => emi.status !== EmiStatus.PAID).length;
      if (paidCount === 0 || pendingCount > 2 || pendingCount === 0) return false;
    }

    if (!search) return true;
    const s = search.toLowerCase();
    const loanGroup = data.groups.find(g => g.group_id === l.group_id);
    const loanBorrower = data.borrowers.find(b => b.borrower_id === l.borrower_id);
    const town = loanGroup ? data.towns.find(t => t.town_id === loanGroup.town_id) : (loanBorrower ? data.towns.find(t => t.town_id === loanBorrower.town_id) : null);
    const holderName = loanGroup ? (loanGroup.group_name || '') : (loanBorrower ? (loanBorrower.full_name || '') : '');
    return holderName.toLowerCase().includes(s) || (town && town.town_name.toLowerCase().includes(s));
  });

  const RiskBadge = ({ risk }: { risk: any }) => {
    if (!risk) return null;
    if (risk.isNew) return (
      <div className="flex items-center gap-3 p-4 bg-indigo-50 border border-indigo-100 rounded-2xl animate-in fade-in">
        <ShieldCheck size={20} className="text-indigo-500" />
        <div>
          <p className="text-[10px] font-black text-indigo-400 uppercase tracking-widest leading-none">New Account Profile</p>
          <p className="text-[11px] font-bold text-indigo-700 mt-1">No historical behavioral data. Proceed with standard vetting.</p>
        </div>
      </div>
    );

    const isSafe = risk.score >= 70;
    const isWarning = risk.score >= 40 && risk.score < 70;

    return (
      <div className={`p-6 rounded-[32px] border animate-in slide-in-from-left-4 ${isSafe ? 'bg-emerald-50 border-emerald-100' : (isWarning ? 'bg-amber-50 border-amber-100' : 'bg-rose-50 border-rose-100')
        }`}>
        <div className="flex justify-between items-center mb-4">
          <div className="flex items-center gap-3">
            <div className={`p-2 rounded-xl ${isSafe ? 'bg-emerald-500' : (isWarning ? 'bg-amber-500' : 'bg-rose-500')} text-white shadow-lg`}>
              {isSafe ? <ThumbsUp size={16} /> : (isWarning ? <AlertTriangle size={16} /> : <ShieldAlert size={16} />)}
            </div>
            <p className={`text-[10px] font-black uppercase tracking-widest ${isSafe ? 'text-emerald-600' : (isWarning ? 'text-amber-600' : 'text-rose-600')}`}>
              {isSafe ? 'Platinum Clearance' : (isWarning ? 'Strict Vetting' : 'High Risk Alert')}
            </p>
          </div>
          <div className="text-right">
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Trust Score</p>
            <p className="text-xl font-black text-slate-800">{risk.score}<span className="text-[10px] text-slate-400 ml-0.5">/100</span></p>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div className="p-3 bg-white/60 rounded-2xl border border-white/50">
            <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">On-Time Ratio</p>
            <p className="text-sm font-black text-slate-800">{(risk.onTimeRatio * 100).toFixed(0)}%</p>
          </div>
          <div className="p-3 bg-white/60 rounded-2xl border border-white/50">
            <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Breach Count</p>
            <p className="text-sm font-black text-rose-500">{risk.overduePayments}</p>
          </div>
        </div>

        {risk.previousNotes && risk.previousNotes.length > 0 && (
          <div className="mt-6 border-t border-black/5 pt-6">
            <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-3 flex items-center gap-2">
              <StickyNote size={12} /> Historical Field Observations
            </p>
            <div className="max-h-32 overflow-y-auto space-y-2 pr-2 custom-scrollbar">
              {risk.previousNotes.map((n: any, i: number) => (
                <div key={i} className="p-3 bg-white/40 rounded-xl border border-white/50">
                  <p className="text-[8px] font-black text-slate-400 uppercase mb-1">{n.date}</p>
                  <p className="text-[10px] font-bold text-slate-600 leading-tight italic">"{n.note}"</p>
                </div>
              ))}
            </div>
          </div>
        )}

        <p className={`text-[10px] font-bold italic mt-4 ${isSafe ? 'text-emerald-700' : (isWarning ? 'text-amber-700' : 'text-rose-700')}`}>
          {isSafe ? '✓ Recommended for disbursement extension.' : (isWarning ? '! Require additional collateral or smaller principal.' : '× Disbursement not recommended based on repayment velocity.')}
        </p>
      </div>
    );
  };

  if (view === 'detail' && selectedLoan && financialMetrics) {
    const loanGroup = data.groups.find(g => g.group_id === selectedLoan.group_id);
    const loanBorrower = data.borrowers.find(b => b.borrower_id === selectedLoan.borrower_id);
    const town = loanGroup ? data.towns.find(t => t.town_id === loanGroup.town_id) : (loanBorrower ? data.towns.find(t => t.town_id === loanBorrower.town_id) : null);

    return (
      <div className="space-y-8 pb-10">
        <button onClick={() => setView('list')} className="flex items-center gap-2 text-[#6a848c] font-bold text-xs hover:text-[#13747d] transition-colors"><ArrowLeft size={16} /> Back</button>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-8 space-y-8">
            <div className="glass-card p-10 rounded-[48px] shadow-sm relative overflow-hidden">
              <div className="flex justify-between items-start mb-10">
                <div>
                  <span className="px-3 py-1 bg-[#13747d]/10 text-[#13747d] rounded-full text-[10px] font-bold uppercase tracking-widest mb-4 inline-block">Loan Details</span>
                  <h3 className="text-4xl font-black text-[#1a2e35] uppercase tracking-tight">{selectedLoan.loan_type === LoanType.GROUP ? loanGroup?.group_name : loanBorrower?.full_name}</h3>
                  <p className="text-xs font-bold text-slate-400 mt-2 flex items-center gap-2"><Phone size={12} className="text-[#13747d]" /> {loanBorrower?.phone_number || '1111111111'}</p>
                </div>
                <div className="flex gap-4">
                  <button onClick={() => setView('catchup')} className="bg-amber-100 text-amber-700 px-6 py-3 rounded-2xl font-bold text-[10px] uppercase tracking-widest flex items-center gap-2 hover:bg-amber-200 transition-all"><Repeat size={14} /> Catchup New Member</button>
                  <button onClick={() => setShowPaymentForm(!showPaymentForm)} className="bg-[#13747d] text-white px-8 py-3 rounded-2xl font-bold text-[10px] uppercase tracking-widest shadow-xl flex items-center gap-2 hover:bg-slate-900 transition-all"><CreditCard size={14} /> Collect EMI</button>
                </div>
              </div>

              {showPaymentForm && (
                <div className="mb-10 p-8 bg-indigo-50/50 border border-indigo-100 rounded-[32px] animate-in slide-in-from-top-4">
                  <form onSubmit={handleAddPayment} className="grid grid-cols-3 gap-6">
                    <div className="col-span-3 mb-2">
                      <p className="text-[10px] font-black text-indigo-400 uppercase tracking-widest">Max Allowable: ₹{financialMetrics.totalOutstanding.toLocaleString()}</p>
                    </div>
                    <div className="space-y-1"><label className="text-[10px] font-bold text-indigo-400 uppercase">Amount</label><input type="number" step="0.01" max={financialMetrics.totalOutstanding} className="w-full px-5 py-3 bg-white border border-indigo-100 rounded-2xl text-sm font-bold outline-none" value={paymentForm.amount} onChange={e => setPaymentForm({ ...paymentForm, amount: e.target.value as any })} /></div>
                    <div className="space-y-1"><label className="text-[10px] font-bold text-indigo-400 uppercase">Date</label><input type="date" className="w-full px-5 py-3 bg-white border border-indigo-100 rounded-2xl text-xs font-bold outline-none" value={paymentForm.date} onChange={e => setPaymentForm({ ...paymentForm, date: e.target.value })} /></div>
                    <div className="space-y-1"><label className="text-[10px] font-bold text-indigo-400 uppercase">Mode</label><select className="w-full px-5 py-3 bg-white border border-indigo-100 rounded-2xl text-xs font-bold outline-none" value={paymentForm.mode} onChange={e => setPaymentForm({ ...paymentForm, mode: e.target.value as any })}><option value="Cash">Cash</option><option value="UPI">UPI</option></select></div>
                    <button type="submit" className="col-span-3 w-full bg-indigo-600 text-white font-bold py-4 rounded-2xl shadow-xl hover:bg-indigo-700 transition-all uppercase text-xs tracking-widest">Confirm Payment Entry</button>
                  </form>
                </div>
              )}

              <div className="grid grid-cols-2 md:grid-cols-4 gap-6 border-t border-slate-100 pt-8">
                <div className="space-y-1">
                  <p className="text-[10px] font-bold text-slate-400 uppercase">Principal</p>
                  <p className="text-xl font-black text-[#1a2e35]">₹{financialMetrics.principalLent.toLocaleString()}</p>
                </div>
                <div className="space-y-1">
                  <p className="text-[10px] font-bold text-[#13747d] uppercase">Total Interest</p>
                  <p className="text-xl font-black text-[#13747d]">₹{financialMetrics.interestExpected.toLocaleString()}</p>
                </div>
                <div className="space-y-1">
                  <p className="text-[10px] font-bold text-indigo-400 uppercase">EMI Amount</p>
                  <p className="text-xl font-black text-indigo-600">₹{Number(selectedLoan.emi_amount).toLocaleString()}</p>
                </div>
                <div className="space-y-1">
                  <p className="text-[10px] font-bold text-emerald-400 uppercase">Paid Amount</p>
                  <p className="text-xl font-black text-emerald-600">₹{financialMetrics.collectedTotal.toLocaleString()}</p>
                </div>
              </div>
            </div>

            {selectedLoan.distribution_ref && (
              <div className="glass-card p-8 rounded-[40px] border border-white">
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-6 flex items-center gap-2"><UsersIcon size={14} /> Member Distribution Split</p>
                <div className="space-y-3">
                  {Object.entries(selectedLoan.distribution_ref).map(([bid, amt]) => {
                    const b = data.borrowers.find(x => x.borrower_id === bid);
                    return (
                      <div key={bid} className="flex justify-between items-center p-6 bg-slate-50/50 rounded-[28px] border border-white shadow-sm">
                        <span className="text-sm font-black text-[#1a2e35]">{b?.full_name || 'Unknown Participant'}</span>
                        <span className="text-sm font-black text-[#13747d]">₹{Number(amt).toLocaleString()}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-6">
              <div className="glass-card p-8 rounded-[40px] border border-white flex justify-between items-center">
                <div className="flex items-center gap-4">
                  <div className="p-3 bg-orange-50 text-orange-500 rounded-2xl"><Banknote size={20} /></div>
                  <div><p className="text-[10px] font-bold text-slate-400 uppercase">Cash Paid</p><p className="text-xl font-black text-slate-900">₹{financialMetrics.cashPaid.toLocaleString()}</p></div>
                </div>
                <span className="text-[10px] font-black text-orange-400">{financialMetrics.collectedTotal > 0 ? ((financialMetrics.cashPaid / financialMetrics.collectedTotal) * 100).toFixed(0) : 0}%</span>
              </div>
              <div className="glass-card p-8 rounded-[40px] border border-white flex justify-between items-center">
                <div className="flex items-center gap-4">
                  <div className="p-3 bg-indigo-50 text-indigo-500 rounded-2xl"><CreditCard size={20} /></div>
                  <div><p className="text-[10px] font-bold text-slate-400 uppercase">Online (UPI) Paid</p><p className="text-xl font-black text-slate-900">₹{financialMetrics.upiPaid.toLocaleString()}</p></div>
                </div>
                <span className="text-[10px] font-black text-indigo-400">{financialMetrics.collectedTotal > 0 ? ((financialMetrics.upiPaid / financialMetrics.collectedTotal) * 100).toFixed(0) : 0}%</span>
              </div>
            </div>

            {/* Detailed Performance Metrics */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="glass-card p-8 rounded-[32px] border border-white shadow-sm space-y-4">
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest flex items-center gap-2"><TrendingUp size={14} /> Amount Lent</p>
                <div className="space-y-3">
                  <div className="flex justify-between text-[11px] font-bold"><span className="text-slate-400">Principal </span><span className="text-slate-900 font-black">₹{financialMetrics.principalLent.toLocaleString()}</span></div>
                  <div className="flex justify-between text-[11px] font-bold"><span className="text-slate-400">Interest Expected</span><span className="text-slate-900 font-black">₹{financialMetrics.interestExpected.toLocaleString()}</span></div>
                  <div className="flex justify-between text-[11px] font-bold border-t border-slate-50 pt-2"><span className="text-[#13747d] uppercase">Total Expected</span><span className="text-[#13747d]">₹{financialMetrics.totalAmountExpected.toLocaleString()}</span></div>
                </div>
              </div>
              <div className="glass-card p-8 rounded-[32px] border border-white shadow-sm space-y-4">
                <p className="text-[10px] font-black text-emerald-600 uppercase tracking-widest flex items-center gap-2"><Target size={14} /> Collected</p>
                <div className="space-y-3">
                  <div className="flex justify-between text-[11px] font-bold"><span className="text-slate-400">Principal </span><span className="text-slate-900 font-black">₹{financialMetrics.principalCollected.toLocaleString()}</span></div>
                  <div className="flex justify-between text-[11px] font-bold"><span className="text-slate-400">Interest </span><span className="text-slate-900 font-black">₹{financialMetrics.interestCollected.toLocaleString()}</span></div>
                  <div className="flex justify-between text-[11px] font-black border-t border-emerald-50 pt-2"><span className="text-emerald-700 uppercase">Total </span><span className="text-emerald-700">₹{financialMetrics.collectedTotal.toLocaleString()}</span></div>
                </div>
              </div>
              <div className="glass-card p-8 rounded-[32px] border border-white shadow-sm space-y-4">
                <p className="text-[10px] font-black text-rose-500 uppercase tracking-widest flex items-center gap-2"><Calculator size={14} /> Outstanding</p>
                <div className="space-y-3">
                  <div className="flex justify-between text-[11px] font-bold"><span className="text-slate-400">Principal </span><span className="text-slate-900 font-black">₹{financialMetrics.principalOutstanding.toLocaleString()}</span></div>
                  <div className="flex justify-between text-[11px] font-bold"><span className="text-slate-400">Interest </span><span className="text-slate-900 font-black">₹{financialMetrics.interestOutstanding.toLocaleString()}</span></div>
                  <div className="flex justify-between text-[11px] font-black border-t border-rose-50 pt-2"><span className="text-rose-600 uppercase">Total </span><span className="text-rose-600">₹{financialMetrics.totalOutstanding.toLocaleString()}</span></div>
                </div>
              </div>
            </div>

            <div className="glass-card rounded-[40px] overflow-hidden border border-white shadow-sm">
              <div className="p-8 border-b border-white bg-white/20"><h3 className="text-sm font-bold text-[#1a2e35] uppercase tracking-widest flex items-center gap-2"><LinkIcon size={18} /> Repayment Schedule</h3></div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-slate-50 text-[9px] font-bold text-slate-400 uppercase tracking-widest">
                    <tr><th className="px-8 py-5">#</th><th className="px-8 py-5">Due Date</th><th className="px-8 py-5">EMI Base</th><th className="px-8 py-5">Interest Paid</th><th className="px-8 py-5">Principal Paid</th><th className="px-8 py-5">Balance</th><th className="px-8 py-5 text-center">Status</th></tr>
                  </thead>
                  <tbody className="divide-y divide-white/20 text-[11px] font-bold">
                    {selectedLoan.schedule.map(emi => {
                      const isOverdue = emi.status !== EmiStatus.PAID && isBefore(parseISO(emi.due_date), today);
                      let statusLabel = emi.status;
                      let statusClasses = 'bg-slate-50 text-slate-400 border-slate-100';

                      if (emi.status === EmiStatus.PAID) {
                        statusLabel = EmiStatus.PAID;
                        statusClasses = 'bg-emerald-50 text-emerald-600 border-emerald-100';
                      } else if (isOverdue) {
                        statusLabel = EmiStatus.OVERDUE;
                        statusClasses = 'bg-rose-50 text-rose-600 border-rose-100';
                      } else if (emi.status === EmiStatus.PARTIAL) {
                        statusLabel = EmiStatus.PARTIAL;
                        statusClasses = 'bg-amber-50 text-amber-600 border-amber-100';
                      } else {
                        statusLabel = EmiStatus.PENDING;
                        statusClasses = 'bg-slate-50 text-slate-400 border-slate-100';
                      }

                      return (
                        <tr key={emi.emi_id} className="hover:bg-white transition-colors">
                          <td className="px-8 py-5">EMI {emi.emi_number}</td>
                          <td className="px-8 py-5 text-slate-400">{emi.due_date}</td>
                          <td className="px-8 py-5 text-slate-900">₹{Number(emi.emi_amount).toLocaleString()}</td>
                          <td className="px-8 py-5 text-orange-600">₹{Number(emi.paid_interest).toLocaleString()}</td>
                          <td className="px-8 py-5 text-[#13747d]">₹{Number(emi.paid_principal).toLocaleString()}</td>
                          <td className="px-8 py-5 text-rose-500">₹{Number(emi.balance_amount).toLocaleString()}</td>
                          <td className="px-8 py-5 text-center">
                            <span className={`px-3 py-1 rounded-full text-[9px] uppercase font-black border shadow-sm ${statusClasses}`}>
                              {statusLabel}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <div className="lg:col-span-4 space-y-8">
            <div className="glass-card p-8 rounded-[32px] border border-white bg-white/40 shadow-sm">
              <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-6 flex items-center gap-2"><Timer size={14} /> Timeline</h4>
              <div className="space-y-6">
                <div className="flex justify-between items-center text-xs font-bold text-slate-400"><span>Creation Date</span><span className="text-slate-800 font-black">{format(parseISO(selectedLoan.created_date), 'dd MMM yyyy')}</span></div>
                <div className="flex justify-between items-center text-xs font-bold text-slate-400"><span>Issue Date</span><span className="text-indigo-600 font-black">{selectedLoan.start_date}</span></div>
                <div className="flex justify-between items-center text-xs font-bold text-slate-400"><span>EMI Start Date</span><span className="text-indigo-600 font-black">{selectedLoan.schedule[0].due_date}</span></div>
                <div className="flex justify-between items-center text-xs font-bold text-slate-400"><span>Loan End Date</span><span className="text-rose-500 font-black">{selectedLoan.end_date}</span></div>
              </div>
            </div>

            <div className="glass-card p-8 rounded-[32px] border border-white bg-white/40 shadow-sm">
              <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-6">Loan Meta</h4>
              <div className="space-y-4">
                <div className="flex justify-between items-center text-xs font-bold text-slate-400"><span>Type</span><span className="text-[#13747d] font-black">{selectedLoan.loan_type}</span></div>
                <div className="flex justify-between items-center text-xs font-bold text-slate-400"><span>Town</span><span className="text-[#1a2e35] font-black uppercase">{town?.town_name || 'Unknown'}</span></div>
              </div>
            </div>

            <div className="glass-card rounded-[32px] overflow-hidden border border-white shadow-sm">
              <div className="p-6 bg-slate-900 text-white flex justify-between items-center"><p className="text-[10px] font-black uppercase tracking-widest">Payment Ledger</p><History size={14} className="opacity-50" /></div>
              <div className="divide-y divide-slate-100 max-h-[400px] overflow-y-auto">
                {loanPayments.slice().reverse().map(p => (
                  <div key={p.payment_id} className="p-5 hover:bg-slate-50 transition-all flex justify-between items-center">
                    <div><p className="text-sm font-black text-[#1a2e35]">₹{Number(p.amount_paid).toLocaleString()}</p><p className="text-[9px] font-bold text-slate-400">{p.payment_date}</p></div>
                    <span className="text-[8px] font-black uppercase bg-indigo-50 text-indigo-600 px-2 py-1 rounded">{p.mode_splits[0].mode}</span>
                  </div>
                ))}
                {loanPayments.length === 0 && <p className="p-10 text-center text-slate-300 italic text-[10px]">No payments recorded.</p>}
              </div>
            </div>

            {/* Administrative Protocol Section */}
            <div className="glass-card p-10 rounded-[56px] bg-[#1a2e35] text-white shadow-2xl space-y-10 relative overflow-hidden group">
              <div className="relative z-10">
                <p className="text-[10px] font-black text-slate-500 uppercase tracking-[0.4em] mb-12"></p>
                <div className="space-y-4">
                  <button
                    onClick={handleDeleteLoan}
                    className="w-full bg-rose-500/10 border border-rose-500/20 py-6 rounded-[28px] text-[10px] font-black uppercase text-rose-500 tracking-widest hover:bg-rose-500 hover:text-white transition-all flex items-center justify-center gap-4 shadow-xl"
                  >
                    <Trash2 size={16} /> Delete Loan Permanently
                  </button>
                </div>
              </div>
              <Calculator size={220} className="absolute right-[-15%] bottom-[-15%] opacity-5 -rotate-12 pointer-events-none group-hover:scale-110 group-hover:rotate-0 duration-1000" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-col md:flex-row justify-between items-center gap-6 mb-10">
        <div className="flex gap-2 bg-white/40 p-1.5 rounded-3xl border border-white/50 backdrop-blur-md">
          <button onClick={() => setFilter('all')} className={`px-8 py-2.5 rounded-2xl text-[10px] font-bold uppercase tracking-widest transition-all ${filter === 'all' ? 'bg-[#13747d] text-white shadow-lg' : 'text-slate-400 hover:bg-white'}`}>All Loans</button>
          <button onClick={() => setFilter('ending_soon')} className={`px-8 py-2.5 rounded-2xl text-[10px] font-bold uppercase tracking-widest transition-all ${filter === 'ending_soon' ? 'bg-emerald-500 text-white shadow-lg' : 'text-slate-400 hover:bg-white'}`}>Ending Soon</button>
        </div>
        <div className="flex-1 flex justify-end items-center gap-6 w-full md:w-auto">
          <div className="relative w-full md:w-80 group">
            <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-[#13747d] opacity-50" /><input className="w-full pl-12 pr-4 py-3 bg-white/60 border border-white rounded-2xl outline-none text-xs font-bold text-[#1a2e35] focus:bg-white transition-all shadow-sm" placeholder="Search holders..." value={search} onChange={e => setSearch(e.target.value)} />
          </div>
          <button onClick={() => setView('create')} className="bg-[#13747d] text-white px-10 py-4 rounded-2xl font-black text-[10px] uppercase tracking-widest shadow-2xl hover:bg-[#1e929c] transition-all"><Plus size={16} /> Create Loan</button>
        </div>
      </header>

      {view === 'list' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
          {filteredLoans.map(l => (
            <div key={l.loan_id} onClick={() => { setSelectedLoanId(l.loan_id); setView('detail'); }} className="glass-card p-10 rounded-[48px] hover:shadow-2xl transition-all cursor-pointer border border-white relative group">
              <div className="flex justify-between items-start mb-8"><div className="w-16 h-16 bg-white border border-slate-100 rounded-[24px] flex items-center justify-center text-[#13747d] group-hover:scale-110 transition-transform shadow-sm">{l.loan_type === LoanType.GROUP ? <UsersIcon size={32} /> : <User size={32} />}</div><span className="px-3 py-1 text-[9px] font-black rounded-full uppercase bg-emerald-50 text-emerald-600 border border-emerald-100 shadow-sm">{l.loan_status}</span></div>
              <h4 className="text-2xl font-black text-[#1a2e35] mb-2 truncate">{(l.loan_type === LoanType.GROUP ? data.groups.find(g => g.group_id === l.group_id)?.group_name : data.borrowers.find(b => b.borrower_id === l.borrower_id)?.full_name) || 'Unknown'}</h4>
              <p className="text-[10px] font-bold text-slate-400 uppercase mb-2 flex items-center gap-2"><Phone size={12} className="text-[#13747d]" /> {(l.loan_type === 'Group' ? data.borrowers.find(b => b.borrower_id === data.groups.find(g => g.group_id === l.group_id)?.group_leader_id)?.phone_number : data.borrowers.find(b => b.borrower_id === l.borrower_id)?.phone_number) || '1111111111'}</p>
              <p className="text-[10px] font-bold text-slate-400 uppercase mb-8 flex items-center gap-2"><MapPin size={12} className="text-[#13747d]" /> {(l.loan_type === LoanType.GROUP ? data.towns.find(t => t.town_id === data.groups.find(g => g.group_id === l.group_id)?.town_id)?.town_name : data.towns.find(t => t.town_id === data.borrowers.find(b => b.borrower_id === l.borrower_id)?.town_id)?.town_name) || 'Unknown'}</p>
              <div className="grid grid-cols-2 gap-4 mb-8">
                <div className="p-4 bg-slate-50/50 rounded-3xl border border-white"><p className="text-[9px] font-bold text-slate-400 uppercase">Principal</p><p className="text-sm font-black text-[#1a2e35]">₹{Number(l.lending_amount).toLocaleString()}</p></div>
                <div className="p-4 bg-emerald-50/50 rounded-3xl border border-emerald-100"><p className="text-[9px] font-bold text-emerald-600 uppercase">EMI</p><p className="text-sm font-black text-emerald-800">₹{Number(l.emi_amount).toLocaleString()}</p></div>
              </div>
              <div className="flex justify-between items-center bg-indigo-50/40 p-5 rounded-3xl border border-indigo-100 text-indigo-900 group-hover:bg-white group-hover:translate-x-1 transition-all shadow-sm"><div><p className="text-[9px] font-bold text-indigo-400 uppercase tracking-widest">End Date</p><p className="text-[11px] font-black">{l.end_date}</p></div><ChevronRight size={18} /></div>
            </div>
          ))}
        </div>
      ) : (
        <div className="max-w-4xl mx-auto glass-card rounded-[48px] p-16 border border-white shadow-2xl animate-in zoom-in-95 relative overflow-hidden">
          <div className="flex justify-between items-center mb-12">
            <h3 className="text-3xl font-black text-[#1a2e35] uppercase tracking-tight">{view === 'catchup' ? 'Catchup New Member' : 'Create New Loan'}</h3>
            <button onClick={() => setView(view === 'catchup' ? 'detail' : 'list')} className="p-3 text-slate-300 hover:text-rose-500 transition-colors"><Trash2 size={24} /></button>
          </div>

          {view === 'catchup' ? (
            <form onSubmit={handleCatchupMember} className="space-y-12">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-10">
                <div className="space-y-2">
                  <label className="text-[11px] font-black text-slate-400 uppercase tracking-widest pl-1">Principal Amount (₹)</label>
                  <input type="number" className="w-full px-6 py-5 bg-white border border-slate-100 rounded-3xl text-2xl font-black text-[#1a2e35] outline-none shadow-sm" value={catchupForm.amount} onChange={e => setCatchupForm({ ...catchupForm, amount: e.target.value as any })} required />
                </div>
                <div className="space-y-2">
                  <label className="text-[11px] font-black text-slate-400 uppercase tracking-widest pl-1">EMI Amount (₹)</label>
                  <input type="number" className="w-full px-6 py-5 bg-emerald-50 border border-emerald-100 rounded-3xl text-2xl font-black text-emerald-700 outline-none shadow-sm" value={catchupForm.emi} onChange={e => setCatchupForm({ ...catchupForm, emi: e.target.value as any })} required />
                </div>
                <div className="space-y-2">
                  <label className="text-[11px] font-black text-slate-400 uppercase tracking-widest pl-1">Joining Week</label>
                  <input type="number" min="1" className="w-full px-6 py-5 bg-white border border-slate-100 rounded-3xl text-lg font-black outline-none shadow-sm" value={catchupForm.joiningWeek} onChange={e => setCatchupForm({ ...catchupForm, joiningWeek: Number(e.target.value) })} required />
                </div>
                <div className="space-y-2">
                  <label className="text-[11px] font-black text-slate-400 uppercase tracking-widest pl-1">Select Borrower</label>
                  <select
                    className="w-full px-6 py-5 bg-white border border-slate-100 rounded-3xl font-black outline-none shadow-sm appearance-none cursor-pointer"
                    value={catchupForm.borrowerId}
                    onChange={e => setCatchupForm({ ...catchupForm, borrowerId: e.target.value })}
                    required
                  >
                    <option value="">Choose Borrower...</option>
                    {data.borrowers.filter(b => !b.group_id && b.status !== 'Deleted' && b.town_id === (data.groups.find(g => g.group_id === selectedLoan?.group_id)?.town_id || selectedLoan?.distribution_ref && Object.keys(selectedLoan.distribution_ref).length > 0 ? data.borrowers.find(bx => bx.borrower_id === Object.keys(selectedLoan.distribution_ref!)[0])?.town_id : '')).map(b => (
                      <option key={b.borrower_id} value={b.borrower_id}>{b.full_name}</option>
                    ))}
                  </select>
                </div>
              </div>
              <button type="submit" className="w-full bg-[#13747d] text-white font-black py-8 rounded-[36px] shadow-2xl uppercase tracking-[0.2em] text-sm flex items-center justify-center gap-3 hover:scale-[1.02] transition-all"><Repeat size={20} /> Authorize Catchup Loan</button>
            </form>
          ) : (
            <form onSubmit={handleCreateLoan} className="space-y-12">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-10">
                <div className="space-y-2">
                  <label className="text-[11px] font-black text-slate-400 uppercase tracking-widest pl-1">Principal Amount (₹)</label>
                  <input type="number" className="w-full px-6 py-5 bg-white border border-slate-100 rounded-3xl text-2xl font-black text-[#1a2e35] outline-none shadow-sm" value={form.amount} onChange={e => setForm({ ...form, amount: e.target.value as any })} required />
                </div>
                <div className="space-y-2">
                  <label className="text-[11px] font-black text-slate-400 uppercase tracking-widest pl-1">EMI Amount (₹)</label>
                  <input type="number" className="w-full px-6 py-5 bg-emerald-50 border border-emerald-100 rounded-3xl text-2xl font-black text-emerald-700 outline-none shadow-sm" value={form.emi} onChange={e => setForm({ ...form, emi: e.target.value as any })} required />
                </div>

                <div className="space-y-2">
                  <label className="text-[11px] font-black text-slate-400 uppercase tracking-widest pl-1">Loan Tenure</label>
                  <div className="flex gap-4">
                    <input type="number" className="flex-1 px-6 py-5 bg-white border border-slate-100 rounded-3xl text-lg font-black outline-none shadow-sm" value={form.tenure} onChange={e => setForm({ ...form, tenure: Number(e.target.value) })} required />
                    <select className="w-40 px-6 py-5 bg-white border border-slate-100 rounded-3xl text-sm font-black outline-none shadow-sm appearance-none cursor-pointer" value={form.tenureType} onChange={e => setForm({ ...form, tenureType: e.target.value as TenureType })}>
                      {Object.values(TenureType).map(t => <option key={t} value={t}>{t}</option>)}
                    </select>
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-[11px] font-black text-slate-400 uppercase tracking-widest pl-1">Start Date</label>
                  <input type="date" className="w-full px-6 py-5 bg-white border border-slate-100 rounded-3xl text-sm font-black outline-none shadow-sm" value={form.startDate} onChange={e => setForm({ ...form, startDate: e.target.value })} required />
                </div>
              </div>

              <div className="space-y-4">
                <p className="text-[11px] font-black text-slate-400 uppercase tracking-widest">Loan Ownership</p>
                <div className="grid grid-cols-2 gap-6">
                  <button type="button" onClick={() => setForm({ ...form, type: LoanType.GROUP })} className={`p-8 rounded-[40px] border flex flex-col gap-2 text-left transition-all ${form.type === LoanType.GROUP ? 'bg-[#13747d] text-white border-transparent shadow-xl' : 'bg-white border-slate-100 text-slate-400 hover:bg-slate-50'}`}><UsersIcon size={24} /><span className="text-sm font-black uppercase">Group Loan</span><span className="text-[10px] opacity-60 font-bold">Group Members</span></button>
                  <button type="button" onClick={() => setForm({ ...form, type: LoanType.INDIVIDUAL })} className={`p-8 rounded-[40px] border flex flex-col gap-2 text-left transition-all ${form.type === LoanType.INDIVIDUAL ? 'bg-[#13747d] text-white border-transparent shadow-xl' : 'bg-white border-slate-100 text-slate-400 hover:bg-slate-50'}`}><User size={24} /><span className="text-sm font-black uppercase">Individual</span><span className="text-[10px] opacity-60 font-bold">Single Holder</span></button>
                </div>
              </div>

              {form.type === LoanType.GROUP ? (
                <div className="space-y-8 animate-in slide-in-from-top-2">
                  <div className="space-y-2">
                    <label className="text-[11px] font-black text-slate-400 uppercase tracking-widest pl-1">Select Group</label>
                    <select className="w-full px-6 py-5 bg-white border border-slate-100 rounded-3xl font-black outline-none shadow-sm appearance-none cursor-pointer" value={form.groupId} onChange={e => setForm({ ...form, groupId: e.target.value })} required>
                      <option value="">Choose Group...</option>
                      {data.groups.filter(g => g.status !== 'Deleted').map(g => <option key={g.group_id} value={g.group_id}>{g.group_name}</option>)}
                    </select>
                  </div>

                  {/* Integrated Risk Intel Widget */}
                  {form.groupId && <RiskBadge risk={selectedEntityRisk} />}

                  {form.groupId && groupMembers.length > 0 && (
                    <div className="bg-[#13747d]/5 border border-[#13747d]/10 rounded-[32px] p-8 space-y-6">
                      <div className="flex justify-between items-center mb-4">
                        <p className="text-[10px] font-black text-[#13747d] uppercase tracking-widest flex items-center gap-2"><UsersIcon size={14} /> Member Allocation Split</p>
                        <span className={`px-4 py-1.5 rounded-full text-[10px] font-black uppercase shadow-sm border ${totalSplit === Number(form.amount) ? 'bg-emerald-50 text-emerald-600 border-emerald-100' : 'bg-rose-50 text-rose-600 border-rose-100'}`}>
                          Total: ₹{totalSplit.toLocaleString()} / ₹{(Number(form.amount) || 0).toLocaleString()}
                        </span>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        {groupMembers.map(m => (
                          <div key={m.borrower_id} className="space-y-2">
                            <label className="text-[9px] font-black text-slate-400 uppercase px-1">{m.full_name}</label>
                            <div className="relative">
                              <input
                                type="number"
                                className="w-full px-5 py-4 bg-white border border-slate-100 rounded-2xl text-sm font-black text-[#1a2e35] outline-none shadow-sm focus:ring-4 focus:ring-[#13747d]/5 transition-all"
                                placeholder="Amount for member..."
                                value={memberSplits[m.borrower_id]}
                                onChange={e => setMemberSplits({ ...memberSplits, [m.borrower_id]: e.target.value as any })}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-8 animate-in slide-in-from-top-2">
                  <div className="space-y-2">
                    <label className="text-[11px] font-black text-slate-400 uppercase tracking-widest pl-1">Select Borrower</label>
                    <select className="w-full px-6 py-5 bg-white border border-slate-100 rounded-3xl font-black outline-none shadow-sm appearance-none cursor-pointer" value={form.borrowerId} onChange={e => setForm({ ...form, borrowerId: e.target.value })} required>
                      <option value="">Choose Borrower...</option>
                      {data.borrowers.filter(b => b.status !== 'Deleted' && b.group_id === null).map(b => <option key={b.borrower_id} value={b.borrower_id}>{b.full_name}</option>)}
                    </select>
                  </div>

                  {/* Integrated Risk Intel Widget */}
                  {form.borrowerId && <RiskBadge risk={selectedEntityRisk} />}
                </div>
              )}

              <button type="submit" className="w-full bg-[#13747d] text-white font-black py-8 rounded-[36px] shadow-2xl uppercase tracking-[0.2em] text-sm flex items-center justify-center gap-3 hover:scale-[1.02] transition-all"><Briefcase size={20} /> Issue Loan</button>
            </form>
          )}
          <LinkIcon size={300} className="absolute right-[-10%] top-[-10%] opacity-[0.03] rotate-12 pointer-events-none" />
        </div>
      )}
    </div>
  );
};

export default LoansHub;
