import { createContext, useContext, useMemo, useState } from 'react';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => localStorage.getItem('sp_token') || '');
  const [customer, setCustomer] = useState(() => {
    const saved = localStorage.getItem('sp_customer');
    return saved ? JSON.parse(saved) : null;
  });

  // role is derived from the signed-in customer object.
  const role = customer?.role || '';

  const login = (data) => {
    localStorage.setItem('sp_token', data.token);
    localStorage.setItem('sp_customer', JSON.stringify(data.customer));
    setToken(data.token);
    setCustomer(data.customer);
  };

  const logout = () => {
    localStorage.removeItem('sp_token');
    localStorage.removeItem('sp_customer');
    setToken('');
    setCustomer(null);
  };

  const value = useMemo(
    () => ({ customer, token, role, login, logout }),
    [customer, token, role]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}
