
import React, { useState, useMemo } from 'react';
import { dataStore } from '../services/dataStore';
import {
   Banknote, Calendar, Search, Printer, TrendingUp, CreditCard,
   ArrowUpRight, ArrowDownRight, Wallet, User, Users, Clock, ShieldCheck
} from 'lucide-react';
import {
   format, parseISO, isSameDay, startOfToday, subDays,
   startOfWeek, startOfMonth, isWithinInterval, endOfDay
} from 'date-fns';
import { LoanType } from '../types';

const CollectionHub = () => {
   const [data] = useState(dataStore.get());
   const [selectedDate, setSelectedDate] = useState(format(startOfToday(), 'yyyy-MM-dd'));
   const [search, setSearch] = useState('');

   const today = startOfToday();
   const yesterday = subDays(today, 1);
   const weekStart = startOfWeek(today);
   const monthStart = startOfMonth(today);

   // Stats calculation
   const stats = useMemo(() => {
      const validPayments = data.payments.filter(p => !p.is_deleted);

      const sum = (list: any[]) => list.reduce((s, p) => s + p.amount_paid, 0);

      const todayList = validPayments.filter(p => isSameDay(parseISO(p.payment_date), today));
      const yesterdayList = validPayments.filter(p => isSameDay(parseISO(p.payment_date), yesterday));
      const weekList = validPayments.filter(p => {
         const d = parseISO(p.payment_date);
         return isWithinInterval(d, { start: weekStart, end: endOfDay(today) });
      });
      const monthList = validPayments.filter(p => {
         const d = parseISO(p.payment_date);
         return isWithinInterval(d, { start: monthStart, end: endOfDay(today) });
      });

      return {
         today: sum(todayList),
         yesterday: sum(yesterdayList),
         week: sum(weekList),
         month: sum(monthList)
      };
   }, [data.payments, today, yesterday, weekStart, monthStart]);

   // Daily list filtering
   const dailyRegistry = useMemo(() => {
      return data.payments
         .filter(p => !p.is_deleted && isSameDay(parseISO(p.payment_date), parseISO(selectedDate)))
         .map(p => {
            const loan = data.loans.find(l => l.loan_id === p.loan_id);
            const group = loan?.group_id ? data.groups.find(g => g.group_id === loan.group_id) : null;
            const borrower = loan?.borrower_id ? data.borrowers.find(b => b.borrower_id === loan.borrower_id) : null;
            const holderName = loan?.loan_type === LoanType.GROUP ? group?.group_name : borrower?.full_name;

            return {
               ...p,
               holderName: holderName || 'Unknown Holder',
               loanType: loan?.loan_type || 'N/A'
            };
         })
         .filter(p => p.holderName.toLowerCase().includes(search.toLowerCase()))
         .sort((a, b) => b.created_at.localeCompare(a.created_at));
   }, [data.payments, data.loans, data.groups, data.borrowers, selectedDate, search]);

   const modeSplit = useMemo(() => {
      let cash = 0;
      let upi = 0;
      dailyRegistry.forEach(p => {
         p.mode_splits.forEach(s => {
            if (s.mode === 'Cash') cash += s.amount;
            else upi += s.amount;
         });
      });
      return { cash, upi };
   }, [dailyRegistry]);

   const handlePrint = () => {
      window.print();
   };

   const MetricCard = ({ label, amount, icon: Icon, colorClass, diff }: any) => (
      <div className="glass-card p-8 rounded-[40px] border border-white shadow-sm hover:shadow-xl transition-all group">
         <div className="flex justify-between items-center mb-6">
            <div className={`p-4 rounded-3xl ${colorClass} text-white shadow-lg`}>
               <Icon size={24} />
            </div>
            <div className={`text-[10px] font-black uppercase px-3 py-1 rounded-full bg-white/50 border border-white`}>
               Protocol Hub
            </div>
         </div>
         <div>
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-[0.2em] mb-1">{label}</p>
            <p className="text-3xl font-black text-[#1a2e35]">₹{amount.toLocaleString()}</p>
         </div>
      </div>
   );

   return (
      <div className="space-y-10 pb-20">
         {/* 1. Dashboard Metrics Summary */}
         <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 print:hidden">
            <MetricCard label="Today's Collection" amount={stats.today} icon={TrendingUp} colorClass="bg-[#13747d]" />
            <MetricCard label="Yesterday's Collection" amount={stats.yesterday} icon={Clock} colorClass="bg-indigo-600" />
            <MetricCard label="This Week Collection" amount={stats.week} icon={Wallet} colorClass="bg-emerald-600" />
            <MetricCard label="This Month Collection" amount={stats.month} icon={Banknote} colorClass="bg-slate-800" />
         </section>

         {/* 2. Registry Controls */}
         <section className="flex flex-col md:flex-row justify-between items-center gap-6 print:hidden">
            <div className="flex items-center gap-4 bg-white/40 p-2 rounded-[28px] border border-white/50 shadow-sm">
               <div className="flex flex-col items-center px-6">
                  <p className="text-[9px] font-black text-[#13747d] uppercase tracking-widest">{format(parseISO(selectedDate), 'EEEE')}</p>
                  <input
                     type="date"
                     className="bg-transparent text-sm font-black text-[#1a2e35] outline-none cursor-pointer"
                     value={selectedDate}
                     onChange={e => setSelectedDate(e.target.value)}
                  />
               </div>
            </div>

            <div className="flex-1 flex justify-end gap-4 w-full md:w-auto">
               <div className="relative w-full md:w-80 group">
                  <Search size={16} className="absolute left-6 top-1/2 -translate-y-1/2 text-slate-300" />
                  <input
                     className="w-full pl-14 pr-6 py-4 bg-white/60 border border-white rounded-[24px] outline-none text-xs font-bold text-[#1a2e35] focus:bg-white shadow-sm transition-all"
                     placeholder="Search holders in registry..."
                     value={search}
                     onChange={e => setSearch(e.target.value)}
                  />
               </div>
               <button
                  onClick={handlePrint}
                  className="bg-white text-slate-700 px-8 py-4 rounded-[24px] font-black text-[10px] uppercase tracking-widest shadow-sm border border-slate-100 flex items-center gap-3 hover:bg-slate-50 transition-all"
               >
                  <Printer size={18} /> Print Document
               </button>
            </div>
         </section>

         {/* 3. Main Collection Registry */}
         <div className="grid grid-cols-12 gap-8">
            <div className="col-span-12 lg:col-span-8">
               <div className="glass-card rounded-[48px] overflow-hidden border border-white shadow-sm">
                  {/* Print Only Header */}
                  <div className="hidden print:block p-10 border-b-4 border-slate-900 mb-6">
                     <div className="flex justify-between items-end">
                        <div>
                           <h1 className="text-3xl font-black text-slate-900 uppercase tracking-tighter">Collection Settlement Report</h1>
                           <p className="text-[10px] font-bold text-slate-500 uppercase tracking-[0.4em]">Audit Registry • Protocol Ver. 9.4</p>
                        </div>
                        <div className="text-right">
                           <p className="text-sm font-black text-slate-900">{format(parseISO(selectedDate), 'PPPP')}</p>
                           <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Digital Signature: #{selectedDate.replace(/-/g, '')}</p>
                        </div>
                     </div>
                  </div>

                  <div className="p-8 border-b border-white bg-white/20 flex justify-between items-center print:hidden">
                     <h3 className="text-sm font-black text-[#1a2e35] uppercase tracking-widest flex items-center gap-3"><Clock size={18} className="text-[#13747d]" /> Transaction Registry</h3>
                     <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{dailyRegistry.length} Verified Entries</span>
                  </div>

                  <div className="overflow-x-auto">
                     <table className="w-full text-left border-collapse">
                        <thead className="bg-slate-50/50 border-b border-white">
                           <tr className="text-[9px] font-black text-slate-400 uppercase tracking-widest">
                              <th className="px-10 py-6">Asset Holder</th>
                              <th className="px-10 py-6 text-center">Type</th>
                              <th className="px-10 py-6 text-center">Mode</th>
                              <th className="px-10 py-6 text-right">Settled Amount</th>
                              <th className="hidden print:table-cell px-10 py-6 text-center">Reference Initials</th>
                           </tr>
                        </thead>
                        <tbody className="divide-y divide-white/20">
                           {dailyRegistry.map(p => (
                              <tr key={p.payment_id} className="hover:bg-white transition-all group">
                                 <td className="px-10 py-6">
                                    <div className="flex items-center gap-4">
                                       <div className="w-10 h-10 rounded-2xl bg-slate-50 flex items-center justify-center text-[#13747d] print:hidden">
                                          {p.loanType === LoanType.GROUP ? <Users size={18} /> : <User size={18} />}
                                       </div>
                                       <div>
                                          <p className="text-sm font-black text-[#1a2e35] uppercase tracking-tight">{p.holderName}</p>
                                          <p className="text-[9px] font-bold text-slate-400 uppercase">Ref: #{p.payment_id.slice(0, 8)}</p>
                                       </div>
                                    </div>
                                 </td>
                                 <td className="px-10 py-6 text-center">
                                    <span className={`px-3 py-1 rounded-full text-[9px] font-black uppercase tracking-widest ${p.loanType === LoanType.GROUP ? 'bg-indigo-50 text-indigo-600' : 'bg-emerald-50 text-emerald-600'}`}>
                                       {p.loanType}
                                    </span>
                                 </td>
                                 <td className="px-10 py-6 text-center">
                                    <span className={`px-3 py-1 rounded-full text-[9px] font-black uppercase tracking-widest ${p.mode_splits[0].mode === 'Cash' ? 'bg-orange-50 text-orange-600' : 'bg-violet-50 text-violet-600'}`}>
                                       {p.mode_splits[0].mode}
                                    </span>
                                 </td>
                                 <td className="px-10 py-6 text-right">
                                    <p className="text-base font-black text-slate-900">₹{p.amount_paid.toLocaleString()}</p>
                                 </td>
                                 <td className="hidden print:table-cell px-10 py-6">
                                    <div className="w-12 h-6 border-b border-dashed border-slate-300 mx-auto"></div>
                                 </td>
                              </tr>
                           ))}
                           {dailyRegistry.length === 0 && (
                              <tr>
                                 <td colSpan={5} className="py-32 text-center">
                                    <div className="opacity-20 space-y-4">
                                       <Wallet size={48} className="mx-auto" />
                                       <p className="text-[10px] font-black uppercase tracking-[0.4em]">Zero Transactions Identified</p>
                                    </div>
                                 </td>
                              </tr>
                           )}
                        </tbody>
                     </table>
                  </div>

                  {/* Print Only Footer */}
                  <div className="hidden print:block p-16 border-t-2 border-slate-100 mt-10">
                     {/* Payment Split - Print View */}
                     <div className="mb-14 pb-10 border-b border-slate-100">
                        <p className="text-[10px] font-black text-slate-400 uppercase tracking-[0.3em] mb-8">Payment Mode Split</p>
                        <div className="grid grid-cols-2 gap-12">
                           <div className="flex justify-between items-center p-6 bg-slate-50 border border-slate-100 rounded-2xl">
                              <div>
                                 <p className="text-[9px] font-bold text-slate-400 uppercase tracking-tighter">Cash</p>
                                 <p className="text-xl font-black text-slate-900">₹{modeSplit.cash.toLocaleString()}</p>
                              </div>
                              <span className="text-[10px] font-black text-slate-300">{(modeSplit.cash + modeSplit.upi > 0 ? (modeSplit.cash / (modeSplit.cash + modeSplit.upi)) * 100 : 0).toFixed(0)}%</span>
                           </div>
                           <div className="flex justify-between items-center p-6 bg-slate-50 border border-slate-100 rounded-2xl">
                              <div>
                                 <p className="text-[9px] font-bold text-slate-400 uppercase tracking-tighter">Online (UPI)</p>
                                 <p className="text-xl font-black text-slate-900">₹{modeSplit.upi.toLocaleString()}</p>
                              </div>
                              <span className="text-[10px] font-black text-slate-300">{(modeSplit.cash + modeSplit.upi > 0 ? (modeSplit.upi / (modeSplit.cash + modeSplit.upi)) * 100 : 0).toFixed(0)}%</span>
                           </div>
                        </div>
                     </div>

                     <div className="flex justify-between items-end">
                        <div className="text-left space-y-12">
                           <div>
                              <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-10">Reporting Officer</p>
                              <div className="w-56 border-b-2 border-slate-900"></div>
                              <p className="text-[9px] font-bold text-slate-500 mt-2 uppercase">Official Designation & Seal</p>
                           </div>
                        </div>
                        <div className="text-right space-y-4">
                           <p className="text-[10px] font-black text-slate-900 uppercase">Total Registry Settlement</p>
                           <p className="text-4xl font-black text-slate-900">₹{dailyRegistry.reduce((s, p) => s + p.amount_paid, 0).toLocaleString()}</p>
                        </div>
                     </div>
                  </div>
               </div>
            </div>

            <div className="col-span-12 lg:col-span-4 space-y-8 print:hidden">
               <div className="glass-card p-10 rounded-[48px] border border-white shadow-sm flex flex-col items-center">
                  <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-10">Payment Mode Split</h4>
                  <div className="w-full space-y-6">
                     <div className="p-6 bg-white border border-slate-100 rounded-[32px] flex justify-between items-center shadow-sm">
                        <div className="flex items-center gap-4">
                           <div className="p-3 bg-orange-50 text-orange-500 rounded-2xl"><Banknote size={20} /></div>
                           <div><p className="text-[10px] font-bold text-slate-400 uppercase">Cash Intake</p><p className="text-xl font-black text-slate-900">₹{modeSplit.cash.toLocaleString()}</p></div>
                        </div>
                        <span className="text-[10px] font-black text-orange-400">{modeSplit.cash + modeSplit.upi > 0 ? ((modeSplit.cash / (modeSplit.cash + modeSplit.upi)) * 100).toFixed(0) : 0}%</span>
                     </div>
                     <div className="p-6 bg-white border border-slate-100 rounded-[32px] flex justify-between items-center shadow-sm">
                        <div className="flex items-center gap-4">
                           <div className="p-3 bg-violet-50 text-violet-500 rounded-2xl"><CreditCard size={20} /></div>
                           <div><p className="text-[10px] font-bold text-slate-400 uppercase">Online Intake</p><p className="text-xl font-black text-slate-900">₹{modeSplit.upi.toLocaleString()}</p></div>
                        </div>
                        <span className="text-[10px] font-black text-violet-400">{modeSplit.cash + modeSplit.upi > 0 ? ((modeSplit.upi / (modeSplit.cash + modeSplit.upi)) * 100).toFixed(0) : 0}%</span>
                     </div>
                  </div>
               </div>

               <div className="glass-card p-10 rounded-[48px] bg-[#1a2e35] text-white shadow-2xl relative overflow-hidden group">
                  <div className="relative z-10 space-y-6">
                     <p className="text-[10px] font-black text-slate-500 uppercase tracking-[0.4em]">Administrative Hub</p>
                     <h3 className="text-2xl font-bold leading-tight">Authorize Daily Settlement Registry & Audit Physical Cash</h3>
                     <div className="flex flex-col gap-3 pt-6">
                        <button onClick={handlePrint} className="w-full bg-[#13747d] py-5 rounded-[24px] text-[10px] font-black uppercase tracking-widest hover:bg-[#1e929c] transition-all flex items-center justify-center gap-3"><Printer size={16} /> Print Daily Registry</button>
                        <button onClick={() => window.location.hash = '/payments'} className="w-full bg-white/10 border border-white/20 py-5 rounded-[24px] text-[10px] font-black uppercase tracking-widest hover:bg-white/20 transition-all">New Collection Entry</button>
                     </div>
                  </div>
                  <ShieldCheck size={200} className="absolute right-[-10%] bottom-[-10%] opacity-5 rotate-12 group-hover:rotate-0 transition-transform duration-1000" />
               </div>
            </div>
         </div>

         <style>{`
        @media print {
          body { background: white !important; }
          .glass-card { background: transparent !important; border: none !important; box-shadow: none !important; backdrop-filter: none !important; }
          aside, nav, header, footer, .print\\:hidden { display: none !important; }
          main { margin-left: 0 !important; padding: 0 !important; }
          table { width: 100% !important; border-collapse: collapse !important; border: 1px solid #e2e8f0 !important; }
          th, td { border: 1px solid #e2e8f0 !important; padding: 12px !important; font-size: 10px !important; }
          th { background: #f8fafc !important; }
          tr { page-break-inside: avoid !important; }
        }
      `}</style>
      </div>
   );
};

export default CollectionHub;
