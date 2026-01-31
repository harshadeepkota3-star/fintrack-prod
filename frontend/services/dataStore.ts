/**
 * FinTrack Data Store - API Version
 * 
 * THIS FILE REPLACES localStorage WITH API CALLS
 * ALL METHOD SIGNATURES ARE IDENTICAL TO YOUR ORIGINAL
 * YOUR PAGES DON'T NEED ANY CHANGES
 */

import { Town, Group, Loan, Borrower, Payment, AuditLog, PaymentAllocation, PaymentModeSplit } from '../types';

// API Configuration
const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001/api';
const TOKEN_KEY = 'fintrack_token';

// ============= TOKEN MANAGEMENT =============
function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

function setToken(token: string): void {
  localStorage.setItem(TOKEN_KEY, token);
}

function clearToken(): void {
  localStorage.removeItem(TOKEN_KEY);
}

// ============= API REQUEST HELPER =============
async function api<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();

  const response = await fetch(`${API_URL}${endpoint}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
      ...options.headers
    }
  });

  if (response.status === 401) {
    clearToken();
    window.location.href = '/#/login';
    throw new Error('Session expired');
  }

  if (!response.ok) {
    const err = await response.json().catch(() => ({ error: 'Request failed' }));
    throw new Error(err.error || `HTTP ${response.status}`);
  }

  return response.json();
}

// ============= DATA CACHE =============
interface AppDataV3 {
  towns: Town[];
  groups: Group[];
  loans: Loan[];
  borrowers: Borrower[];
  payments: Payment[];
  allocations: PaymentAllocation[];
  auditLogs: AuditLog[];
}

let cache: AppDataV3 = {
  towns: [],
  groups: [],
  loans: [],
  borrowers: [],
  payments: [],
  allocations: [],
  auditLogs: []
};

// ============= SUBSCRIPTION SYSTEM =============
type Listener = () => void;
let listeners: Listener[] = [];

function notifyListeners() {
  listeners.forEach(l => l());
}

let cacheLoaded = false;
let refreshPromise: Promise<void> | null = null;

// ============= CACHE REFRESH =============
async function refreshCache(): Promise<void> {
  // Prevent multiple simultaneous refreshes
  if (refreshPromise) return refreshPromise;

  if (!getToken()) return;

  refreshPromise = (async () => {
    try {
      const data = await api<AppDataV3>('/data');

      // Data comes pre-transformed from backend, just assign directly
      cache = {
        towns: data.towns || [],
        groups: data.groups || [],
        loans: data.loans || [],
        borrowers: data.borrowers || [],
        payments: data.payments || [],
        allocations: data.allocations || [],
        auditLogs: data.auditLogs || []
      };

      cacheLoaded = true;
      notifyListeners();
    } catch (error) {
      console.error('Cache refresh failed:', error);
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

// ============= EXPORTED dataStore =============
// All method signatures match your original dataStore.ts exactly

export const dataStore = {
  // GET DATA - Returns cached data (matches original lines 29-49)
  get: (): AppDataV3 => {
    if (!cacheLoaded && getToken()) {
      // Trigger async refresh but return current cache
      refreshCache();
    }
    return {
      towns: cache.towns || [],
      groups: cache.groups || [],
      loans: cache.loans || [],
      borrowers: cache.borrowers || [],
      payments: cache.payments || [],
      allocations: cache.allocations || [],
      auditLogs: cache.auditLogs || []
    };
  },

  // SUBSCRIPTION
  subscribe: (listener: Listener): (() => void) => {
    listeners.push(listener);
    // Return unsubscribe function
    return () => {
      listeners = listeners.filter(l => l !== listener);
    };
  },

  // SAVE - Not needed with API (kept for compatibility)
  save: (data: AppDataV3): void => {
    // No-op - API handles persistence
  },

  // AUTH (matches original lines 55-72)
  isAuthenticated: (): boolean => {
    return !!getToken();
  },

  login: async (username: string, password: string): Promise<boolean> => {
    try {
      const result = await fetch(`${API_URL}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password })
      });

      if (!result.ok) return false;

      const data = await result.json();
      setToken(data.token);
      await refreshCache();
      return true;
    } catch {
      return false;
    }
  },

  logout: (): void => {
    api('/auth/logout', { method: 'POST' }).catch(() => { });
    clearToken();
    cacheLoaded = false;
    cache = { towns: [], groups: [], loans: [], borrowers: [], payments: [], allocations: [], auditLogs: [] };
    notifyListeners();
  },

  // CHANGE PASSWORD (admin-only)
  changePassword: async (oldPassword: string, newPassword: string): Promise<boolean> => {
    try {
      await api('/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ old_password: oldPassword, new_password: newPassword })
      });
      return true;
    } catch (error) {
      console.error('Change password failed:', error);
      return false;
    }
  },

  // AUDIT LOG (matches original lines 74-84)
  log: (entityId: string, action: string, details: string): void => {
    // Server handles logging automatically on each operation
    console.log(`[Audit] ${action}: ${details}`);
  },

  // RECALCULATE LOAN (matches original lines 86-151)
  recalculateLoan: async (data: AppDataV3, loanId: string): Promise<void> => {
    await api(`/loans/${loanId}/recalculate`, { method: 'POST' });
    await refreshCache();
  },

  // ADD PAYMENT (matches original lines 153-188)
  addPayment: async (payload: {
    loan_id: string;
    payment_date: string;
    amount_paid: number;
    payment_type: 'REGULAR' | 'BULK' | 'CATCHUP';
    mode_splits: PaymentModeSplit[];
    collected_by: string;
    notes?: string;
  }): Promise<void> => {
    await api('/payments', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    await refreshCache();
  },

  // UPDATE PAYMENT (matches original lines 190-224)
  updatePayment: async (paymentId: string, payload: {
    payment_date: string;
    amount_paid: number;
    mode_splits: PaymentModeSplit[];
    notes?: string;
  }): Promise<void> => {
    await api(`/payments/${paymentId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload)
    });
    await refreshCache();
  },

  // ADD CATCHUP TO LOAN (matches original lines 226-285)
  addCatchupToLoan: async (params: {
    parent_loan_id: string;
    borrower_id: string;
    amount: number;
    emi: number;
    joining_week: number;
  }): Promise<void> => {
    await api('/catchup', {
      method: 'POST',
      body: JSON.stringify(params)
    });
    await refreshCache();
  },

  // DELETE PAYMENT (matches original lines 287-296)
  deletePayment: async (paymentId: string): Promise<void> => {
    await api(`/payments/${paymentId}`, { method: 'DELETE' });
    await refreshCache();
  },

  // ADD BORROWER (matches original lines 298-308)
  addBorrower: async (borrower: Omit<Borrower, 'borrower_id' | 'created_date'>): Promise<void> => {
    await api('/borrowers', {
      method: 'POST',
      body: JSON.stringify(borrower)
    });
    await refreshCache();
  },

  // UPDATE BORROWER (matches original lines 310-319)
  updateBorrower: async (id: string, updates: Partial<Borrower>): Promise<void> => {
    await api(`/borrowers/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(updates)
    });
    await refreshCache();
  },

  // ADD TOWN (matches original lines 321-332)
  addTown: async (name: string): Promise<void> => {
    await api('/towns', {
      method: 'POST',
      body: JSON.stringify({ name })
    });
    await refreshCache();
  },

  // ADD GROUP (matches original lines 334-349)
  addGroup: async (group: Omit<Group, 'group_id' | 'created_date' | 'status'>): Promise<void> => {
    await api('/groups', {
      method: 'POST',
      body: JSON.stringify(group)
    });
    await refreshCache();
  },

  // UPDATE GROUP (matches original lines 351-375) - NEW METHOD
  updateGroup: async (groupId: string, updates: { group_name?: string; group_leader_id?: string }): Promise<void> => {
    await api(`/groups/${groupId}`, {
      method: 'PATCH',
      body: JSON.stringify(updates)
    });
    await refreshCache();
  },

  // ADD LOAN (matches original lines 377-382)
  addLoan: async (loan: Loan): Promise<void> => {
    await api('/loans', {
      method: 'POST',
      body: JSON.stringify(loan)
    });
    await refreshCache();
  },

  // ADD MEMBER TO GROUP (matches original lines 384-391)
  addMemberToGroup: async (groupId: string, borrowerId: string): Promise<void> => {
    await api(`/groups/${groupId}/members`, {
      method: 'POST',
      body: JSON.stringify({ borrowerId })
    });
    await refreshCache();
  },

  // REMOVE MEMBER FROM GROUP (matches original lines 393-401)
  removeMemberFromGroup: async (groupId: string, borrowerId: string): Promise<void> => {
    await api(`/groups/${groupId}/members/${borrowerId}`, { method: 'DELETE' });
    await refreshCache();
  },

  // SOFT DELETE (matches original lines 404-439)
  softDelete: async (entityType: 'town' | 'group' | 'loan' | 'borrower', id: string): Promise<void> => {
    await api(`/${entityType}/${id}`, { method: 'DELETE' });
    await refreshCache();
  }
};

// Initialize cache on module load if authenticated
if (dataStore.isAuthenticated()) {
  refreshCache();
}
