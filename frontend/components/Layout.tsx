
import React, { useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, Map, Users, CreditCard,
  FileSpreadsheet, UserCircle, Briefcase, Menu, X, ListTodo, CalendarClock, LogOut, Wallet, ShieldAlert
} from 'lucide-react';
import { Eye, EyeOff } from 'lucide-react';
import { dataStore } from '../services/dataStore';

const Layout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  const navItems = [
    { to: '/', icon: <LayoutDashboard size={18} />, label: 'Dashboard' },
    { to: '/emi-tracker', icon: <CalendarClock size={18} />, label: 'EMI Tracker' },
    { to: '/collection-hub', icon: <Wallet size={18} />, label: 'Collection Hub' },
    { to: '/risk-assessment', icon: <ShieldAlert size={18} />, label: 'Risk Intelligence' },
    { to: '/towns', icon: <Map size={18} />, label: 'Towns' },
    { to: '/borrowers', icon: <UserCircle size={18} />, label: 'Borrowers' },
    { to: '/groups', icon: <Users size={18} />, label: 'Groups' },
    { to: '/loans', icon: <Briefcase size={18} />, label: 'Finance' },
    { to: '/payments', icon: <CreditCard size={18} />, label: 'Payments' },
    { to: '/activity', icon: <ListTodo size={18} />, label: 'Activity Log' },
    { to: '/reports', icon: <FileSpreadsheet size={18} />, label: 'Statistic' },
  ];

  const getPageTitle = () => {
    const current = navItems.find(item => item.to === location.pathname);
    return current ? current.label : 'Dashboard';
  };

  const closeSidebar = () => setIsSidebarOpen(false);

  const handleLogout = () => {
    if (confirm("Terminate administrative session?")) {
      dataStore.logout();
      navigate('/login');
    }
  };

  // Change password modal state
  const [showChangePwd, setShowChangePwd] = useState(false);
  const [oldPwd, setOldPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [pwdMsg, setPwdMsg] = useState<string | null>(null);
  const [pwdLoading, setPwdLoading] = useState(false);
  const [showOldPwd, setShowOldPwd] = useState(false);
  const [showNewPwd, setShowNewPwd] = useState(false);
  const [showConfirmPwd, setShowConfirmPwd] = useState(false);

  const handleChangePassword = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setPwdMsg(null);
    if (!oldPwd || !newPwd) {
      setPwdMsg('Enter both fields');
      return;
    }
    if (newPwd !== confirmPwd) {
      setPwdMsg('New passwords do not match');
      return;
    }
    setPwdLoading(true);
    const ok = await dataStore.changePassword(oldPwd, newPwd);
    setPwdLoading(false);
    if (ok) {
      setPwdMsg('Password updated successfully');
      setOldPwd(''); setNewPwd(''); setConfirmPwd('');
      setTimeout(() => setShowChangePwd(false), 900);
    } else {
      setPwdMsg('Failed to change password');
    }
  };

  return (
    <div className="flex min-h-screen relative overflow-x-hidden">
      {/* Mobile Sidebar Overlay */}
      {isSidebarOpen && (
        <div
          className="fixed inset-0 bg-black/20 backdrop-blur-sm z-[60] lg:hidden"
          onClick={closeSidebar}
        />
      )}

      {/* Sidebar */}
      <aside className={`
        fixed inset-y-0 left-0 w-64 flex flex-col px-6 py-8 z-[70] transition-transform duration-300 ease-in-out lg:translate-x-0
        ${isSidebarOpen ? 'translate-x-0 bg-white/90 backdrop-blur-xl border-r border-white/50 shadow-2xl' : '-translate-x-full lg:bg-transparent'}
      `}>
        <div className="mb-10 px-2 flex justify-between items-center">
          <h1 className="text-xl font-bold tracking-tight text-[#1a2e35] flex items-center gap-2">
            GK Finance
          </h1>
          <button onClick={closeSidebar} className="lg:hidden text-[#6a848c] hover:text-[#1a2e35]">
            <X size={20} />
          </button>
        </div>

        <nav className="flex-1 space-y-2 overflow-y-auto">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={closeSidebar}
              className={({ isActive }) =>
                `flex items-center gap-3 px-4 py-3 rounded-xl transition-all duration-300 group ${isActive
                  ? 'sidebar-item-active text-white shadow-lg'
                  : 'text-[#6a848c] hover:bg-white/50 hover:text-[#1a2e35]'
                }`
              }
            >
              <span className="transition-transform group-hover:scale-110">
                {item.icon}
              </span>
              <span className="font-semibold text-sm">{item.label}</span>
            </NavLink>
          ))}
        </nav>

        <button
          onClick={handleLogout}
          className="mt-6 flex items-center gap-3 px-4 py-4 text-rose-500 hover:bg-rose-50 rounded-xl transition-all font-bold text-sm"
        >
          <LogOut size={18} />
          End Session
        </button>
      </aside>

      {/* Main Content Area */}
      <main className={`flex-1 flex flex-col p-4 md:p-8 w-full transition-all duration-300 ${isSidebarOpen ? 'lg:ml-64' : 'lg:ml-64'}`}>
        {/* Header */}
        <header className="flex flex-col md:flex-row md:justify-between md:items-center gap-4 mb-6 md:mb-10 px-2 print:hidden">
          <div className="flex items-center gap-4">
            <button
              onClick={() => setIsSidebarOpen(true)}
              className="p-2 -ml-2 rounded-xl hover:bg-white/50 lg:hidden text-[#6a848c]"
            >
              <Menu size={24} />
            </button>
            <div>
              {/* <p className="text-[#6a848c] text-[10px] md:text-sm font-medium"></p> */}
              <h2 className="text-xl md:text-3xl font-bold text-[#1a2e35] tracking-tight">{getPageTitle()}</h2>
            </div>
          </div>

          <div className="flex items-center justify-between md:justify-end gap-6 border-t md:border-t-0 md:border-l border-white/40 pt-4 md:pt-0 md:pl-6">

            <div className="flex items-center gap-3">
              <div className="text-right hidden sm:block">
                <p className="text-sm font-bold text-[#1a2e35]">Gopi Krishna</p>
                <button
                  onClick={() => setShowChangePwd(true)}
                  className="text-[11px] text-slate-500 hover:text-indigo-600 font-bold mt-0.5"
                >
                  Change Password
                </button>
              </div>
              <div className="w-9 h-9 md:w-10 md:h-10 rounded-full bg-indigo-200 border-2 border-white shadow-sm overflow-hidden flex-shrink-0">
                <img src="https://api.dicebear.com/7.x/avataaars/svg?seed=Felix" alt="avatar" />
              </div>
            </div>
          </div>
        </header>

        {/* Content Wrapper */}
        <div className="flex-1 w-full max-w-[1400px] mx-auto">
          {children}
        </div>
      </main>

      {/* Change Password Modal */}
      {showChangePwd && (
        <div className="fixed inset-0 z-80 flex items-center justify-center bg-black/30">
          <div className="bg-white rounded-2xl p-6 w-full max-w-md shadow-2xl">
            <h3 className="text-lg font-bold mb-4">Change Password</h3>
            <form onSubmit={handleChangePassword} className="space-y-3">
              <div className="relative">
                <label className="text-xs font-bold">Current Password</label>
                <input type={showOldPwd ? 'text' : 'password'} value={oldPwd} onChange={e => setOldPwd(e.target.value)} className="w-full mt-1 px-3 py-2 border rounded pr-10" required />
                <button type="button" onClick={() => setShowOldPwd(s => !s)} className="absolute right-3 top-[34px] text-slate-400">
                  {showOldPwd ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              <div className="relative">
                <label className="text-xs font-bold">New Password</label>
                <input type={showNewPwd ? 'text' : 'password'} value={newPwd} onChange={e => setNewPwd(e.target.value)} className="w-full mt-1 px-3 py-2 border rounded pr-10" required />
                <button type="button" onClick={() => setShowNewPwd(s => !s)} className="absolute right-3 top-[34px] text-slate-400">
                  {showNewPwd ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              <div className="relative">
                <label className="text-xs font-bold">Confirm New Password</label>
                <input type={showConfirmPwd ? 'text' : 'password'} value={confirmPwd} onChange={e => setConfirmPwd(e.target.value)} className="w-full mt-1 px-3 py-2 border rounded pr-10" required />
                <button type="button" onClick={() => setShowConfirmPwd(s => !s)} className="absolute right-3 top-[34px] text-slate-400">
                  {showConfirmPwd ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              {pwdMsg && <p className="text-sm text-rose-500">{pwdMsg}</p>}
              <div className="flex justify-end gap-2 mt-3">
                <button type="button" onClick={() => setShowChangePwd(false)} className="px-4 py-2 rounded border">Cancel</button>
                <button type="submit" disabled={pwdLoading} className="px-4 py-2 rounded bg-indigo-600 text-white">{pwdLoading ? 'Saving...' : 'Save'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default Layout;
