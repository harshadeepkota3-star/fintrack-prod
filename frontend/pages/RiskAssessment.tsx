
import React, { useState, useMemo } from 'react';
import { dataStore } from '../services/dataStore';
import {
   ShieldAlert, ShieldCheck, TrendingUp, AlertTriangle, Search,
   Users, User, Filter, ArrowUpRight, ArrowDownRight, Info,
   CheckCircle, XCircle, Clock, ChevronRight, Briefcase, ThumbsUp, StickyNote
} from 'lucide-react';
import { LoanType, EmiStatus, LoanStatus } from '../types';
import { isBefore, parseISO, startOfToday, format } from 'date-fns';

const RiskAssessment = () => {
   const [data] = useState(dataStore.get());
   const [search, setSearch] = useState('');
   const [activeView, setActiveView] = useState<'groups' | 'individuals'>('groups');
   const [selectedEntityId, setSelectedEntityId] = useState<string | null>(null);

   const today = startOfToday();

   // 1. Calculate Risk Scores for all entities
   const riskProfiles = useMemo(() => {
      const profiles: any[] = [];

      // Process Groups
      data.groups.forEach(group => {
         const groupLoans = data.loans.filter(l => l.group_id === group.group_id && l.loan_status !== LoanStatus.DELETED);
         if (groupLoans.length === 0) return;

         let totalEmis = 0;
         let onTimePayments = 0;
         let overduePayments = 0;
         let totalAmountExpected = 0;
         let totalAmountCollected = 0;
         const loanIds = groupLoans.map(l => l.loan_id);
         const paymentObservations = data.payments.filter(p => !p.is_deleted && loanIds.includes(p.loan_id) && p.notes).map(p => ({
            date: p.payment_date,
            note: p.notes,
            loanId: p.loan_id
         }));

         groupLoans.forEach(loan => {
            totalAmountExpected += (loan.lending_amount + loan.interest_amount);
            loan.schedule.forEach(emi => {
               totalEmis++;
               totalAmountCollected += (emi.paid_principal + emi.paid_interest);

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
         score = Math.max(0, Math.min(100, score));

         profiles.push({
            id: group.group_id,
            name: group.group_name,
            type: 'group',
            score: Math.round(score),
            onTimeRatio,
            recoveryRate,
            overdueCount: overduePayments,
            loanCount: groupLoans.length,
            region: data.towns.find(t => t.town_id === group.town_id)?.town_name,
            observations: paymentObservations
         });
      });

      // Process Individuals
      data.borrowers.forEach(borrower => {
         if (borrower.status === 'Deleted') return;
         const individualLoans = data.loans.filter(l => l.borrower_id === borrower.borrower_id && l.loan_status !== LoanStatus.DELETED);
         if (individualLoans.length === 0) return;

         let totalEmis = 0;
         let onTimePayments = 0;
         let overduePayments = 0;
         let totalAmountExpected = 0;
         let totalAmountCollected = 0;
         const loanIds = individualLoans.map(l => l.loan_id);
         const paymentObservations = data.payments.filter(p => !p.is_deleted && loanIds.includes(p.loan_id) && p.notes).map(p => ({
            date: p.payment_date,
            note: p.notes,
            loanId: p.loan_id
         }));

         individualLoans.forEach(loan => {
            totalAmountExpected += (loan.lending_amount + loan.interest_amount);
            loan.schedule.forEach(emi => {
               totalEmis++;
               totalAmountCollected += (emi.paid_principal + emi.paid_interest);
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
         score = Math.max(0, Math.min(100, score));

         profiles.push({
            id: borrower.borrower_id,
            name: borrower.full_name,
            type: 'individual',
            score: Math.round(score),
            onTimeRatio,
            recoveryRate,
            overdueCount: overduePayments,
            loanCount: individualLoans.length,
            region: data.towns.find(t => t.town_id === borrower.town_id)?.town_name,
            observations: paymentObservations
         });
      });

      return profiles;
   }, [data, today]);

   const filteredProfiles = useMemo(() => {
      return riskProfiles.filter(p => {
         const matchesType = activeView === 'groups' ? p.type === 'group' : p.type === 'individual';
         const matchesSearch = p.name.toLowerCase().includes(search.toLowerCase());
         return matchesType && matchesSearch;
      }).sort((a, b) => b.score - a.score);
   }, [riskProfiles, activeView, search]);

   const selectedProfile = useMemo(() =>
      riskProfiles.find(p => p.id === selectedEntityId),
      [riskProfiles, selectedEntityId]
   );

   const getRiskColor = (score: number) => {
      if (score >= 90) return 'text-emerald-500 bg-emerald-50 border-emerald-100';
      if (score >= 70) return 'text-indigo-500 bg-indigo-50 border-indigo-100';
      if (score >= 50) return 'text-amber-500 bg-amber-50 border-amber-100';
      return 'text-rose-500 bg-rose-50 border-rose-100';
   };

   const getRiskLabel = (score: number) => {
      if (score >= 90) return 'Platinum Credit';
      if (score >= 70) return 'Standard Credit';
      if (score >= 50) return 'Sub-Prime Risk';
      return 'Critical Risk';
   };

   return (
      <div className="space-y-10 pb-20">
         {/* Risk Distribution Header */}
         <section className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="glass-card p-8 rounded-[40px] border border-emerald-100 bg-emerald-50/10 flex items-center gap-6">
               <div className="p-5 bg-emerald-500 text-white rounded-3xl shadow-xl shadow-emerald-500/20"><ShieldCheck size={32} /></div>
               <div>
                  <p className="text-[10px] font-black text-emerald-600 uppercase tracking-widest">Safe Assets</p>
                  <p className="text-3xl font-black text-slate-800">{riskProfiles.filter(p => p.score >= 70).length}</p>
                  <p className="text-[9px] font-bold text-slate-400 mt-1 uppercase">Ready for expansion</p>
               </div>
            </div>
            <div className="glass-card p-8 rounded-[40px] border border-amber-100 bg-amber-50/10 flex items-center gap-6">
               <div className="p-5 bg-amber-500 text-white rounded-3xl shadow-xl shadow-amber-500/20"><AlertTriangle size={32} /></div>
               <div>
                  <p className="text-[10px] font-black text-amber-600 uppercase tracking-widest">Watchlist</p>
                  <p className="text-3xl font-black text-slate-800">{riskProfiles.filter(p => p.score >= 40 && p.score < 70).length}</p>
                  <p className="text-[9px] font-bold text-slate-400 mt-1 uppercase">Irregular Behavior</p>
               </div>
            </div>
            <div className="glass-card p-8 rounded-[40px] border border-rose-100 bg-rose-50/10 flex items-center gap-6">
               <div className="p-5 bg-rose-500 text-white rounded-3xl shadow-xl shadow-rose-500/20"><ShieldAlert size={32} /></div>
               <div>
                  <p className="text-[10px] font-black text-rose-600 uppercase tracking-widest">Critical Alert</p>
                  <p className="text-3xl font-black text-slate-800">{riskProfiles.filter(p => p.score < 40).length}</p>
                  <p className="text-[9px] font-bold text-slate-400 mt-1 uppercase">Disbursement Not Rec.</p>
               </div>
            </div>
         </section>

         {/* Main Analysis Engine */}
         <div className="grid grid-cols-12 gap-8">
            <div className="col-span-12 lg:col-span-8 space-y-8">
               <div className="flex flex-col md:flex-row justify-between items-center gap-6">
                  <div className="flex bg-white/40 p-1.5 rounded-[24px] border border-white">
                     <button onClick={() => setActiveView('groups')} className={`px-10 py-3 rounded-[20px] text-[10px] font-black uppercase tracking-widest transition-all ${activeView === 'groups' ? 'bg-[#13747d] text-white shadow-xl' : 'text-slate-400 hover:bg-white'}`}>Group Audit</button>
                     <button onClick={() => setActiveView('individuals')} className={`px-10 py-3 rounded-[20px] text-[10px] font-black uppercase tracking-widest transition-all ${activeView === 'individuals' ? 'bg-[#13747d] text-white shadow-xl' : 'text-slate-400 hover:bg-white'}`}>Individual Audit</button>
                  </div>
                  <div className="relative w-full md:w-80 group">
                     <Search className="absolute left-6 top-1/2 -translate-y-1/2 text-[#13747d] opacity-50" size={18} />
                     <input className="w-full pl-14 pr-6 py-4 bg-white/60 border border-white rounded-[24px] outline-none text-xs font-black text-[#1a2e35] shadow-sm focus:bg-white transition-all" placeholder="Search entity in hub..." value={search} onChange={e => setSearch(e.target.value)} />
                  </div>
               </div>

               <div className="glass-card rounded-[48px] overflow-hidden border border-white shadow-sm">
                  <div className="p-10 border-b border-white flex justify-between items-center bg-white/20">
                     <h3 className="text-sm font-black text-[#1a2e35] uppercase tracking-widest flex items-center gap-3"><ShieldCheck size={20} className="text-[#13747d]" /> Behavioral Credit Ledger</h3>
                     <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{filteredProfiles.length} Profiles Scanned</p>
                  </div>
                  <div className="divide-y divide-white/20">
                     {filteredProfiles.map(profile => (
                        <div
                           key={profile.id}
                           onClick={() => setSelectedEntityId(profile.id)}
                           className={`p-10 hover:bg-white transition-all cursor-pointer group flex items-center gap-10 ${selectedEntityId === profile.id ? 'bg-white shadow-inner' : ''}`}
                        >
                           <div className="w-20 h-20 rounded-[32px] bg-slate-50 border border-white flex items-center justify-center text-slate-300 group-hover:scale-110 transition-transform shadow-sm">
                              {profile.type === 'group' ? <Users size={32} /> : <User size={32} />}
                           </div>
                           <div className="flex-1 space-y-2">
                              <div className="flex items-center gap-4">
                                 <h4 className="text-xl font-black text-[#1a2e35] uppercase tracking-tight">{profile.name}</h4>
                                 <span className="text-[9px] font-black text-slate-400 uppercase tracking-widest opacity-60">{profile.region} Town</span>
                              </div>
                              <div className="flex gap-10">
                                 <div className="flex items-center gap-2 text-[10px] font-bold text-slate-400 uppercase"><Briefcase size={12} className="text-[#13747d]" /> {profile.loanCount} Assets</div>
                                 <div className="flex items-center gap-2 text-[10px] font-bold text-slate-400 uppercase"><Clock size={12} className="text-rose-400" /> {profile.overdueCount} Default Events</div>
                              </div>
                           </div>
                           <div className="text-right space-y-2">
                              <div className={`px-4 py-2 rounded-2xl border text-[10px] font-black uppercase tracking-widest shadow-sm ${getRiskColor(profile.score)}`}>
                                 {getRiskLabel(profile.score)}
                              </div>
                              <p className="text-2xl font-black text-slate-800">{profile.score}<span className="text-xs text-slate-400 ml-1">/ 100</span></p>
                           </div>
                        </div>
                     ))}
                     {filteredProfiles.length === 0 && (
                        <div className="py-40 text-center space-y-4 opacity-40">
                           <ShieldAlert size={64} className="mx-auto text-slate-300" />
                           <p className="text-[10px] font-black uppercase tracking-[0.4em]">Intelligence pool empty</p>
                        </div>
                     )}
                  </div>
               </div>
            </div>

            {/* Detailed Credit Scorecard */}
            <div className="col-span-12 lg:col-span-4 space-y-8">
               {selectedProfile ? (
                  <div className="space-y-8 animate-in slide-in-from-right-6 duration-500">
                     <div className={`glass-card p-10 rounded-[56px] border shadow-2xl relative overflow-hidden bg-white`}>
                        <p className="text-[10px] font-black text-slate-400 uppercase tracking-[0.3em] mb-10">Intelligence Report</p>

                        <div className="flex flex-col items-center text-center mb-10 space-y-4">
                           <div className={`w-32 h-32 rounded-[48px] border-4 border-white shadow-2xl flex flex-col items-center justify-center text-white ${selectedProfile.score >= 70 ? 'bg-[#13747d]' : (selectedProfile.score >= 50 ? 'bg-amber-500' : 'bg-rose-500')}`}>
                              <p className="text-[10px] font-black uppercase opacity-60">Score</p>
                              <p className="text-4xl font-black">{selectedProfile.score}</p>
                           </div>
                           <div>
                              <h4 className="text-2xl font-black text-slate-800 uppercase tracking-tight">{selectedProfile.name}</h4>
                              <p className={`text-[10px] font-black uppercase tracking-[0.2em] mt-2 ${selectedProfile.score >= 70 ? 'text-emerald-500' : (selectedProfile.score >= 50 ? 'text-amber-500' : 'text-rose-500')}`}>
                                 {getRiskLabel(selectedProfile.score)}
                              </p>
                           </div>
                        </div>

                        <div className="space-y-6">
                           <div className="p-6 bg-slate-50/50 rounded-[32px] border border-white space-y-4">
                              <div className="flex justify-between items-center text-[10px] font-black uppercase tracking-widest text-slate-400">
                                 <span>On-Time Protocol</span>
                                 <span className="text-slate-800">{(selectedProfile.onTimeRatio * 100).toFixed(1)}%</span>
                              </div>
                              <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden shadow-inner">
                                 <div className="h-full bg-[#13747d]" style={{ width: `${selectedProfile.onTimeRatio * 100}%` }}></div>
                              </div>
                           </div>

                           <div className="p-6 bg-slate-50/50 rounded-[32px] border border-white space-y-4">
                              <div className="flex justify-between items-center text-[10px] font-black uppercase tracking-widest text-slate-400">
                                 <span>Recovery Protocol</span>
                                 <span className="text-slate-800">{(selectedProfile.recoveryRate * 100).toFixed(1)}%</span>
                              </div>
                              <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden shadow-inner">
                                 <div className="h-full bg-emerald-500" style={{ width: `${selectedProfile.recoveryRate * 100}%` }}></div>
                              </div>
                           </div>
                        </div>

                        <div className="mt-10 pt-10 border-t border-slate-100 text-center">
                           {selectedProfile.score >= 70 ? (
                              <div className="space-y-4">
                                 <div className="p-5 bg-emerald-50 text-emerald-600 rounded-[28px] border border-emerald-100 flex items-center justify-center gap-3">
                                    <ThumbsUp size={24} />
                                    <p className="text-[11px] font-black uppercase tracking-widest">Disbursement Recommended</p>
                                 </div>
                                 <p className="text-[10px] font-bold text-slate-400 leading-relaxed italic">Asset demonstrates high fiduciary responsibility across multiple loan cycles.</p>
                              </div>
                           ) : (
                              <div className="space-y-4">
                                 <div className="p-5 bg-rose-50 text-rose-600 rounded-[28px] border border-rose-100 flex items-center justify-center gap-3">
                                    <ShieldAlert size={24} />
                                    <p className="text-[11px] font-black uppercase tracking-widest">Enhanced Vetting Required</p>
                                 </div>
                                 <p className="text-[10px] font-bold text-slate-400 leading-relaxed italic">Irregular behavior detected. Disbursement discouraged without exceptional collateral.</p>
                              </div>
                           )}
                        </div>
                        <ShieldCheck size={200} className="absolute right-[-15%] bottom-[-15%] opacity-[0.03] rotate-12 pointer-events-none" />
                     </div>

                     {/* Behavioral Timeline from Payment Notes */}
                     <div className="glass-card p-10 rounded-[56px] border border-white shadow-sm bg-white/60">
                        <p className="text-[10px] font-black text-[#13747d] uppercase tracking-[0.3em] mb-8 flex items-center gap-2"><StickyNote size={14} /> Behavioral Timeline</p>
                        <div className="space-y-6 max-h-[300px] overflow-y-auto pr-4 custom-scrollbar">
                           {selectedProfile.observations && selectedProfile.observations.length > 0 ? (
                              selectedProfile.observations.sort((a, b) => b.date.localeCompare(a.date)).map((obs, idx) => (
                                 <div key={idx} className="relative pl-6 pb-6 border-l border-slate-100 last:pb-0">
                                    <div className="absolute left-[-5px] top-0 w-[10px] h-[10px] rounded-full bg-slate-300 border-2 border-white"></div>
                                    <p className="text-[9px] font-black text-slate-400 uppercase mb-1">{obs.date}</p>
                                    <div className="p-4 bg-white rounded-2xl border border-slate-50 shadow-sm italic text-[11px] font-bold text-slate-600 leading-relaxed">
                                       "{obs.note}"
                                    </div>
                                 </div>
                              ))
                           ) : (
                              <div className="text-center py-10 opacity-30">
                                 <Clock size={32} className="mx-auto mb-2 text-slate-400" />
                                 <p className="text-[10px] font-black uppercase tracking-widest">No field observations recorded</p>
                              </div>
                           )}
                        </div>
                     </div>

                     <div className="glass-card p-10 rounded-[56px] bg-[#1a2e35] text-white shadow-2xl relative overflow-hidden group">
                        <p className="text-[10px] font-black text-slate-500 uppercase tracking-[0.4em] mb-8">Asset History</p>
                        <div className="space-y-4 relative z-10">
                           <button onClick={() => window.location.hash = '/loans'} className="w-full py-5 rounded-[24px] bg-[#13747d] text-white font-black text-[10px] uppercase tracking-widest shadow-xl hover:scale-[1.02] transition-all flex items-center justify-center gap-3">
                              <Briefcase size={16} /> View All Asset Loans
                           </button>
                           <button onClick={() => window.location.hash = '/activity'} className="w-full py-5 rounded-[24px] bg-white/10 text-white font-black text-[10px] uppercase tracking-widest hover:bg-white/20 transition-all">
                              Audit Profile Logs
                           </button>
                        </div>
                        <TrendingUp size={220} className="absolute left-[-10%] bottom-[-10%] opacity-5 rotate-12 group-hover:rotate-0 transition-transform duration-1000 pointer-events-none" />
                     </div>
                  </div>
               ) : (
                  <div className="glass-card p-16 rounded-[56px] border border-white border-dashed h-full flex flex-col items-center justify-center text-center space-y-6 opacity-40">
                     <ShieldCheck size={64} className="text-slate-300" />
                     <div>
                        <h4 className="text-sm font-black text-slate-400 uppercase tracking-widest">Registry Selection</h4>
                        <p className="text-[10px] font-bold text-slate-400 mt-1">Select an entity to scan behavioral patterns</p>
                     </div>
                  </div>
               )}
            </div>
         </div>
      </div>
   );
};

export default RiskAssessment;
