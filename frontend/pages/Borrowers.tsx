
import React, { useState, useMemo, useEffect } from 'react';
import { dataStore } from '../services/dataStore';
import { UserPlus, Search, ShieldCheck, MapPin, Trash2, Edit2, Phone, Briefcase, Upload, FileText, X, Eye, Save, Camera, StickyNote, Users, Plus } from 'lucide-react';
import { Borrower, LoanStatus } from '../types';

const MAX_FILE_SIZE = 1 * 1024 * 1024; // 1MB

const Borrowers = () => {
  const [data, setData] = useState(dataStore.get());

  // Subscribe to data store updates
  useEffect(() => {
    const unsubscribe = dataStore.subscribe(() => {
      setData(dataStore.get());
    });
    return unsubscribe;
  }, []);
  const [isAdding, setIsAdding] = useState(false);
  const [editingBorrowerId, setEditingBorrowerId] = useState<string | null>(null);
  const [selectedBorrowerId, setSelectedBorrowerId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [activeTab, setActiveTab] = useState<'all' | 'unassigned'>('all');
  const [uploadedDocs, setUploadedDocs] = useState<string[]>([]);
  const [profilePhoto, setProfilePhoto] = useState<string | null>(null);

  const [form, setForm] = useState({
    full_name: '',
    parent_name: '',
    spouse_name: '',
    age: '' as unknown as number,
    phone_number: '',
    aadhaar_number: '',
    address: '',
    town_id: '',
    notes: ''
  });

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > MAX_FILE_SIZE) {
      alert("Profile photo exceeds 1MB limit.");
      return;
    }
    const reader = new FileReader();
    reader.onloadend = () => setProfilePhoto(reader.result as string);
    reader.readAsDataURL(file);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;

    Array.from(files).forEach((file: File) => {
      if (file.size > MAX_FILE_SIZE) {
        alert(`File "${file.name}" exceeds the 1MB limit and was skipped.`);
        return;
      }

      const reader = new FileReader();
      reader.onloadend = () => {
        setUploadedDocs(prev => [...prev, reader.result as string]);
      };
      reader.readAsDataURL(file);
    });
    e.target.value = '';
  };

  const removeDoc = (index: number) => {
    setUploadedDocs(prev => prev.filter((_, i) => i !== index));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.phone_number.length !== 10) { alert("Phone number must be 10 digits."); return; }
    if (form.aadhaar_number.length !== 12) { alert("Aadhaar must be 12 digits."); return; }

    try {
      if (editingBorrowerId) {
        await dataStore.updateBorrower(editingBorrowerId, {
          ...form,
          age: Number(form.age),
          documents: uploadedDocs,
          profile_photo: profilePhoto || undefined
        });
      } else {
        await dataStore.addBorrower({
          ...form,
          age: Number(form.age),
          group_id: null,
          documents: uploadedDocs,
          status: 'Active',
          profile_photo: profilePhoto || undefined
        });
      }
      resetForm();
    } catch (err: any) { alert(err.message); }
  };

  const resetForm = () => {
    setIsAdding(false);
    setEditingBorrowerId(null);
    setUploadedDocs([]);
    setProfilePhoto(null);
    setForm({ full_name: '', parent_name: '', spouse_name: '', age: '' as any, phone_number: '', aadhaar_number: '', address: '', town_id: '', notes: '' });
  };

  const handleDelete = async (id: string, name: string) => {
    if (confirm(`Are you sure you want to remove ${name} from the registry? This will mark the record as deleted and void any active associations.`)) {
      await dataStore.softDelete('borrower', id);
      if (selectedBorrowerId === id) setSelectedBorrowerId(null);
    }
  };

  const startEditing = (borrower: Borrower) => {
    setForm({
      full_name: borrower.full_name,
      parent_name: borrower.parent_name,
      spouse_name: borrower.spouse_name || '',
      age: borrower.age,
      phone_number: borrower.phone_number,
      aadhaar_number: borrower.aadhaar_number,
      address: borrower.address,
      town_id: borrower.town_id,
      notes: borrower.notes || ''
    });
    setUploadedDocs(borrower.documents || []);
    setProfilePhoto(borrower.profile_photo || null);
    setEditingBorrowerId(borrower.borrower_id);
    setIsAdding(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const filteredBorrowers = data.borrowers.filter(b => {
    if (b.status === 'Deleted') return false;
    const matchesSearch = b.full_name.toLowerCase().includes(search.toLowerCase()) ||
      b.phone_number.includes(search) ||
      b.aadhaar_number?.includes(search);
    if (!matchesSearch) return false;
    if (activeTab === 'unassigned') return b.group_id === null;
    return true;
  });

  const getBorrowerFinancials = (borrowerId: string) => {
    const activeLoans = data.loans.filter(l => {
      if (l.loan_status === LoanStatus.DELETED || l.loan_status === LoanStatus.CLOSED) return false;
      if (l.borrower_id === borrowerId) return true;
      if (l.distribution_ref && l.distribution_ref[borrowerId]) return true;
      return false;
    });

    const referenceAmount = data.loans.reduce((sum, l) => {
      if (l.loan_status === LoanStatus.DELETED) return sum;
      if (l.borrower_id === borrowerId) return sum + Number(l.lending_amount || 0);
      if (l.distribution_ref && l.distribution_ref[borrowerId]) return sum + Number(l.distribution_ref[borrowerId] || 0);
      return sum;
    }, 0);

    return { activeLoansCount: activeLoans.length, referenceAmount };
  };

  const selectedBorrower = data.borrowers.find(b => b.borrower_id === selectedBorrowerId);
  const selectedBorrowerFin = selectedBorrower ? getBorrowerFinancials(selectedBorrower.borrower_id) : { activeLoansCount: 0, referenceAmount: 0 };
  const selectedGroup = selectedBorrower?.group_id ? data.groups.find(g => g.group_id === selectedBorrower.group_id) : null;
  const selectedTown = selectedBorrower?.town_id ? data.towns.find(t => t.town_id === selectedBorrower.town_id) : null;

  return (
    <div className="space-y-8 pb-20">
      {/* Borrower Profile View Modal */}
      {selectedBorrower && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-md animate-in fade-in duration-300">
          <div className="glass-card w-full max-w-5xl max-h-[90vh] overflow-y-auto rounded-[48px] p-8 md:p-12 border border-white relative shadow-2xl">
            <button onClick={() => setSelectedBorrowerId(null)} className="absolute top-8 right-8 p-3 hover:bg-slate-100 rounded-full transition-colors text-slate-400"><X size={24} /></button>

            <div className="flex flex-col md:flex-row gap-12 items-start mb-12">
              <div className="w-44 h-44 rounded-[56px] bg-white overflow-hidden shadow-2xl border-4 border-white flex-shrink-0">
                <img src={selectedBorrower.profile_photo || `https://api.dicebear.com/7.x/initials/svg?seed=${selectedBorrower.full_name}`} className="w-full h-full object-cover" />
              </div>
              <div className="flex-1 space-y-6">
                <div className="flex items-center gap-4">
                  <h2 className="text-4xl font-black text-[#1a2e35] uppercase tracking-tight">{selectedBorrower.full_name}</h2>
                  <span className="px-4 py-1 bg-emerald-50 text-emerald-600 rounded-full text-[10px] font-black uppercase tracking-widest border border-emerald-100">{selectedBorrower.status}</span>
                </div>

                {/* Meta Matrix */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
                  <div className="p-5 bg-white/50 rounded-3xl border border-white shadow-sm">
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">Guardian/Parent</p>
                    <p className="text-sm font-black text-[#1a2e35] uppercase">{selectedBorrower.parent_name}</p>
                  </div>
                  <div className="p-5 bg-white/50 rounded-3xl border border-white shadow-sm">
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">Group</p>
                    <p className="text-sm font-black text-[#13747d] uppercase flex items-center gap-2"><Users size={14} /> {selectedGroup?.group_name || 'Unassigned'}</p>
                  </div>
                  <div className="p-5 bg-white/50 rounded-3xl border border-white shadow-sm">
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">Town</p>
                    <p className="text-sm font-black text-[#1a2e35] uppercase flex items-center gap-2"><MapPin size={14} className="text-[#13747d]" /> {selectedTown?.town_name || 'N/A'}</p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
                  <div className="p-5 bg-white/50 rounded-3xl border border-white shadow-sm">
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">Contact Number</p>
                    <p className="text-sm font-black text-[#1a2e35] flex items-center gap-2"><Phone size={14} className="text-[#13747d]" /> {selectedBorrower.phone_number}</p>
                  </div>
                  <div className="p-5 bg-white/50 rounded-3xl border border-white shadow-sm">
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">Aadhaar ID</p>
                    <p className="text-sm font-black text-[#1a2e35]">{selectedBorrower.aadhaar_number}</p>
                  </div>
                  <div className="p-5 bg-white/50 rounded-3xl border border-white shadow-sm">
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">Age</p>
                    <p className="text-sm font-black text-[#1a2e35]">{selectedBorrower.age} Years</p>
                  </div>
                </div>

                <div className="p-6 bg-slate-50/70 rounded-[32px] border border-white shadow-inner">
                  <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2 flex items-center gap-2"><MapPin size={14} className="text-[#13747d]" />Address</p>
                  <p className="text-sm font-bold text-[#1a2e35] leading-relaxed uppercase">{selectedBorrower.address}</p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 border-t border-slate-100 pt-10">
              <div className="lg:col-span-8 space-y-10">
                <div className="grid grid-cols-2 gap-8">
                  <div className="p-10 bg-indigo-50/50 rounded-[48px] border border-indigo-100 shadow-sm">
                    <p className="text-[10px] font-black text-indigo-400 uppercase tracking-widest mb-3">Total Amount</p>
                    <p className="text-4xl font-black text-indigo-900">₹{Number(selectedBorrowerFin.referenceAmount).toLocaleString()}</p>
                  </div>
                  <div className="p-10 bg-emerald-50/50 rounded-[48px] border border-emerald-100 shadow-sm">
                    <p className="text-[10px] font-black text-emerald-400 uppercase tracking-widest mb-3">Active Loans</p>
                    <p className="text-4xl font-black text-emerald-900">{selectedBorrowerFin.activeLoansCount}</p>
                  </div>
                </div>

                <div className="space-y-6">
                  <h4 className="text-[11px] font-black text-slate-400 uppercase tracking-[0.2em] flex items-center gap-2"><FileText size={18} /> KYC Document</h4>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-6">
                    {selectedBorrower.documents.map((doc, i) => (
                      <div key={i} className="aspect-square rounded-3xl overflow-hidden border border-slate-100 shadow-lg relative group cursor-pointer">
                        {doc.startsWith('data:image/') ? <img src={doc} className="w-full h-full object-cover" /> : <div className="w-full h-full flex items-center justify-center bg-slate-50 text-slate-300 font-bold uppercase text-[10px]">Document</div>}
                        <div className="absolute inset-0 bg-slate-900/10 opacity-0 group-hover:opacity-100 transition-all flex items-center justify-center"><Eye size={32} className="text-white" /></div>
                      </div>
                    ))}
                    {selectedBorrower.documents.length === 0 && <div className="col-span-full py-20 text-center border-4 border-dashed border-slate-50 rounded-[48px] text-slate-300 font-black uppercase text-[10px] tracking-widest">Repository is empty</div>}
                  </div>
                </div>
              </div>

              <div className="lg:col-span-4 space-y-8">
                <div className="p-10 bg-slate-900 text-white rounded-[48px] shadow-2xl relative overflow-hidden group">
                  <h4 className="text-[10px] font-black text-slate-500 uppercase tracking-widest mb-6 flex items-center gap-2"><StickyNote size={18} /> Admin Profile Notes</h4>
                  <p className="text-xs font-bold text-slate-300 leading-relaxed italic opacity-80">
                    {selectedBorrower.notes || 'No historical behavioral data points recorded for this custodian.'}
                  </p>
                  <StickyNote size={120} className="absolute right-[-10%] bottom-[-10%] opacity-5 rotate-12 transition-transform group-hover:rotate-0 duration-700 pointer-events-none" />
                </div>

                <div className="p-10 bg-white border border-slate-100 rounded-[48px] shadow-sm">
                  <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-8 flex items-center gap-2"><Briefcase size={18} />Loan</h4>
                  <div className="space-y-4">
                    {data.loans.filter(l => (l.borrower_id === selectedBorrower.borrower_id || (l.distribution_ref && l.distribution_ref[selectedBorrower.borrower_id])) && l.loan_status !== 'Deleted').map(l => {
                      const borrowerPrincipal = l.borrower_id === selectedBorrower.borrower_id
                        ? Number(l.lending_amount)
                        : Number(l.distribution_ref?.[selectedBorrower.borrower_id] || 0);

                      const totalLent = Number(l.lending_amount);
                      const emiAmount = Number(l.emi_amount);

                      const borrowerEmi = l.borrower_id === selectedBorrower.borrower_id
                        ? emiAmount
                        : Math.round((borrowerPrincipal / (totalLent || 1)) * emiAmount);

                      return (
                        <div key={l.loan_id} className="p-5 bg-slate-50 rounded-[24px] flex justify-between items-center border border-slate-100 shadow-sm">
                          <div>
                            <p className="text-[9px] font-black text-[#13747d] uppercase mb-1">{l.loan_type} </p>
                            <p className="text-sm font-black text-slate-800">Principal: ₹{borrowerPrincipal.toLocaleString()}</p>
                            <p className="text-[10px] font-black text-indigo-600 uppercase mt-0.5">EMI: ₹{borrowerEmi.toLocaleString()}</p>
                          </div>
                          <span className="text-[10px] font-black text-slate-400 uppercase">{l.loan_status}</span>
                        </div>
                      );
                    })}
                    {data.loans.filter(l => (l.borrower_id === selectedBorrower.borrower_id || (l.distribution_ref && l.distribution_ref[selectedBorrower.borrower_id])) && l.loan_status !== 'Deleted').length === 0 && (
                      <p className="text-[10px] text-slate-300 italic text-center py-6 font-bold uppercase tracking-widest">No Active Liability</p>
                    )}
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-14 pt-10 border-t border-slate-100 flex justify-end gap-6">
              <button
                onClick={() => handleDelete(selectedBorrower.borrower_id, selectedBorrower.full_name)}
                className="px-12 py-5 bg-rose-50 text-rose-500 border border-rose-100 rounded-[24px] font-black text-xs uppercase tracking-widest hover:bg-rose-500 hover:text-white transition-all mr-auto"
              >
                Permanent Delete
              </button>
              <button onClick={() => { startEditing(selectedBorrower); setSelectedBorrowerId(null); }} className="px-12 py-5 bg-[#13747d] text-white rounded-[24px] font-black text-xs uppercase tracking-[0.2em] shadow-2xl hover:scale-105 transition-transform">Edit</button>
              <button onClick={() => setSelectedBorrowerId(null)} className="px-12 py-5 bg-white border border-slate-100 text-slate-400 rounded-[24px] font-black text-xs uppercase tracking-widest hover:bg-slate-50 transition-all">Dismiss</button>
            </div>
          </div>
        </div>
      )}

      {/* Main UI */}
      <div className="flex flex-col md:flex-row justify-between items-center gap-6 mb-10">
        <div className="flex gap-2 p-1.5 bg-white/40 backdrop-blur rounded-[24px] border border-white/50">
          <button onClick={() => setActiveTab('all')} className={`px-8 py-3 rounded-2xl text-[10px] font-black uppercase tracking-widest transition-all ${activeTab === 'all' ? 'bg-[#13747d] text-white shadow-xl' : 'text-slate-400 hover:bg-white'}`}>All Borrowers</button>
          <button onClick={() => setActiveTab('unassigned')} className={`px-8 py-3 rounded-2xl text-[10px] font-black uppercase tracking-widest transition-all ${activeTab === 'unassigned' ? 'bg-[#13747d] text-white shadow-xl' : 'text-slate-400 hover:bg-white'}`}>Unassigned Borrowers</button>
        </div>

        <div className="flex-1 flex justify-end gap-6 w-full md:w-auto">
          <div className="relative w-full md:w-80 group">
            <Search className="absolute left-6 top-1/2 -translate-y-1/2 text-[#13747d] opacity-50" size={18} />
            <input type="text" placeholder="Search registry..." className="w-full pl-14 pr-6 py-4 bg-white/60 border border-white rounded-[24px] outline-none text-sm font-black text-[#1a2e35] focus:bg-white shadow-sm transition-all" value={search} onChange={e => setSearch(e.target.value)} />
          </div>
          <button onClick={() => { resetForm(); setIsAdding(!isAdding); }} className="bg-[#13747d] text-white px-10 py-4 rounded-[24px] font-black text-xs uppercase tracking-widest shadow-2xl hover:scale-105 transition-transform"><UserPlus size={18} /> Register Borrower</button>
        </div>
      </div>

      {isAdding && (
        <div className="glass-card rounded-[56px] p-16 animate-in slide-in-from-top-6 mb-14 border border-white shadow-2xl relative overflow-hidden">
          <div className="flex items-center gap-6 mb-14 relative z-10">
            <div className="w-16 h-16 rounded-[24px] bg-[#13747d] flex items-center justify-center text-white shadow-2xl shadow-[#13747d]/30">
              {editingBorrowerId ? <Edit2 size={28} /> : <ShieldCheck size={28} />}
            </div>
            <div>
              <h3 className="text-3xl font-black text-[#1a2e35] uppercase tracking-tight">{editingBorrowerId ? 'Edit Registry' : 'Borrower Onboarding'}</h3>
              <p className="text-[10px] font-black text-slate-400 uppercase tracking-[0.3em]"></p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-12 relative z-10">
            <div className="flex flex-col md:flex-row gap-16">
              <div className="flex-shrink-0 flex flex-col items-center gap-6">
                <label className="relative w-56 h-56 rounded-[64px] bg-slate-50 border-4 border-white shadow-2xl cursor-pointer overflow-hidden group/photo hover:scale-[1.02] transition-all">
                  {profilePhoto ? (
                    <img src={profilePhoto} className="w-full h-full object-cover" />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center text-slate-300 gap-3">
                      <Camera size={48} />
                      <span className="text-[10px] font-black uppercase tracking-widest">Profile Picture</span>
                    </div>
                  )}
                  <div className="absolute inset-0 bg-black/40 opacity-0 group-hover/photo:opacity-100 transition-opacity flex items-center justify-center"><Upload size={32} className="text-white" /></div>
                  <input type="file" className="hidden" accept="image/*" onChange={handlePhotoUpload} />
                </label>
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest"></p>
              </div>

              <div className="flex-1 grid grid-cols-1 md:grid-cols-2 gap-10">
                <div className="space-y-2"><label className="text-[10px] font-black text-slate-400 uppercase tracking-widest px-1">Full Name *</label><input className="w-full px-6 py-5 bg-white border border-slate-100 rounded-[28px] text-base font-black text-[#1a2e35] outline-none shadow-sm focus:ring-4 focus:ring-[#13747d]/5 transition-all" value={form.full_name} onChange={e => setForm({ ...form, full_name: e.target.value })} required /></div>
                <div className="space-y-2"><label className="text-[10px] font-black text-slate-400 uppercase tracking-widest px-1">Parent/ Spouse *</label><input className="w-full px-6 py-5 bg-white border border-slate-100 rounded-[28px] text-base font-black text-[#1a2e35] outline-none shadow-sm focus:ring-4 focus:ring-[#13747d]/5 transition-all" value={form.parent_name} onChange={e => setForm({ ...form, parent_name: e.target.value })} required /></div>
                <div className="space-y-2"><label className="text-[10px] font-black text-slate-400 uppercase tracking-widest px-1">Phone Number *</label><input type="tel" maxLength={10} className="w-full px-6 py-5 bg-white border border-slate-100 rounded-[28px] text-base font-black text-[#1a2e35] outline-none shadow-sm" value={form.phone_number} onChange={e => setForm({ ...form, phone_number: e.target.value.replace(/\D/g, '').slice(0, 10) })} placeholder="0000000000" required /></div>
                <div className="space-y-2"><label className="text-[10px] font-black text-slate-400 uppercase tracking-widest px-1">Aadhaar ID *</label><input type="text" maxLength={12} className="w-full px-6 py-5 bg-white border border-slate-100 rounded-[28px] text-base font-black text-[#1a2e35] outline-none shadow-sm" value={form.aadhaar_number} onChange={e => setForm({ ...form, aadhaar_number: e.target.value.replace(/\D/g, '') })} placeholder="0000 0000 0000" required /></div>
                <div className="space-y-2"><label className="text-[10px] font-black text-slate-400 uppercase tracking-widest px-1">Town *</label><select className="w-full px-6 py-5 bg-white border border-slate-100 rounded-[28px] text-base font-black outline-none shadow-sm appearance-none cursor-pointer" value={form.town_id} onChange={e => setForm({ ...form, town_id: e.target.value })} required><option value="">Select Region...</option>{data.towns.filter(t => t.status !== 'Deleted').map(t => <option key={t.town_id} value={t.town_id}>{t.town_name}</option>)}</select></div>
                <div className="space-y-2"><label className="text-[10px] font-black text-slate-400 uppercase tracking-widest px-1">Age *</label><input type="number" className="w-full px-6 py-5 bg-white border border-slate-100 rounded-[28px] text-base font-black outline-none shadow-sm" value={form.age} onChange={e => setForm({ ...form, age: e.target.value as any })} required /></div>
              </div>
            </div>

            {/* KYC Upload Section */}
            <div className="space-y-6">
              <h4 className="text-[11px] font-black text-slate-400 uppercase tracking-[0.2em] flex items-center gap-2"><FileText size={18} /> KYC Document</h4>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
                {uploadedDocs.map((doc, i) => (
                  <div key={i} className="aspect-square rounded-3xl overflow-hidden border border-slate-100 shadow-lg relative group">
                    {doc.startsWith('data:image/') ? <img src={doc} className="w-full h-full object-cover" /> : <div className="w-full h-full flex items-center justify-center bg-slate-50 text-slate-300 font-bold uppercase text-[10px]">Document</div>}
                    <button type="button" onClick={() => removeDoc(i)} className="absolute top-3 right-3 p-2 bg-rose-500 text-white rounded-xl shadow-xl opacity-0 group-hover:opacity-100 transition-all hover:scale-110"><Trash2 size={14} /></button>
                  </div>
                ))}
                <label className="aspect-square rounded-3xl border-4 border-dashed border-slate-100 flex flex-col items-center justify-center text-slate-300 gap-3 cursor-pointer hover:bg-slate-50 hover:border-[#13747d]/20 transition-all group">
                  <Plus size={32} className="group-hover:scale-110 transition-transform" />
                  <span className="text-[10px] font-black uppercase tracking-widest">Attach Doc</span>
                  <input type="file" className="hidden" accept="image/*" multiple onChange={handleFileChange} />
                </label>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-10">
              <div className="space-y-2"><label className="text-[10px] font-black text-slate-400 uppercase tracking-widest px-1">Registered Address</label><textarea className="w-full px-8 py-6 bg-white border border-slate-100 rounded-[40px] text-base font-black text-[#1a2e35] outline-none shadow-sm min-h-[160px]" value={form.address} onChange={e => setForm({ ...form, address: e.target.value })} required /></div>
              <div className="space-y-2"><label className="text-[10px] font-black text-slate-400 uppercase tracking-widest px-1">Notes</label><textarea className="w-full px-8 py-6 bg-[#13747d]/5 border border-[#13747d]/10 rounded-[40px] text-base font-black text-[#13747d] outline-none shadow-inner min-h-[160px]" value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} /></div>
            </div>

            <div className="flex gap-8 pt-12 border-t border-slate-100"><button type="submit" className="flex-1 bg-[#13747d] text-white font-black py-8 rounded-[36px] shadow-2xl uppercase tracking-[0.2em] text-sm hover:scale-[1.01] transition-all flex items-center justify-center gap-4"><Save size={24} /> Create Profile</button><button type="button" onClick={resetForm} className="px-16 py-8 bg-white border border-slate-100 text-slate-400 font-black rounded-[36px] uppercase tracking-widest text-sm hover:bg-slate-50 transition-all">Dismiss</button></div>
          </form>
          <UserPlus size={400} className="absolute right-[-10%] top-[-10%] opacity-[0.02] rotate-12 pointer-events-none" />
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8">
        {filteredBorrowers.map(b => {
          const fin = getBorrowerFinancials(b.borrower_id);
          return (
            <div key={b.borrower_id} className="glass-card rounded-[64px] p-10 flex flex-col items-center text-center group hover:bg-white transition-all border border-white relative overflow-hidden cursor-pointer shadow-lg" onClick={() => setSelectedBorrowerId(b.borrower_id)}>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  handleDelete(b.borrower_id, b.full_name);
                }}
                className="absolute top-8 right-8 p-3 text-slate-300 hover:text-rose-500 transition-all opacity-0 group-hover:opacity-100 z-10"
              >
                <Trash2 size={20} />
              </button>
              <div className="w-24 h-24 rounded-[40px] bg-slate-50 border-2 border-white flex items-center justify-center text-slate-300 mb-8 overflow-hidden shadow-2xl group-hover:scale-110 transition-transform"><img src={b.profile_photo || `https://api.dicebear.com/7.x/initials/svg?seed=${b.full_name}`} alt="user" className="w-full h-full object-cover" /></div>
              <h4 className="font-black text-[#1a2e35] text-xl mb-1 truncate w-full uppercase tracking-tight">{b.full_name}</h4>
              <p className="text-[10px] font-black text-[#13747d] uppercase tracking-widest mb-10 opacity-60">{b.group_id ? 'Group Member' : 'Unassigned'}</p>

              <div className="w-full space-y-4 mb-10 border-t border-slate-50 pt-8">
                <div className="flex justify-between items-center text-[10px] font-black text-slate-400 uppercase tracking-tighter"><span>Total Loans</span><span className="text-slate-900">{fin.activeLoansCount}</span></div>
                <div className="flex justify-between items-center text-[10px] font-black text-slate-400 uppercase tracking-tighter"><span>Amount</span><span className="text-indigo-600">₹{Number(fin.referenceAmount).toLocaleString()}</span></div>
              </div>
              <button className="w-full bg-slate-900 text-white py-4 rounded-[24px] text-[10px] font-black uppercase tracking-widest opacity-0 group-hover:opacity-100 transition-all">Profile</button>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default Borrowers;
