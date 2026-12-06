import { createContext, useCallback, useContext, useEffect, useState } from "react";

const CustomerContext = createContext(null);

const EMPTY_PREFERENCES = { email: true, sms: false, whatsapp: true };
const EMPTY_PROFILE = { id: "", name: "", email: "", phone: "", birthday: "", tier: "Member" };

async function customerFetch(url, options = {}) {
  const headers = { ...options.headers };
  if (options.body && !(options.body instanceof FormData)) {
    headers["Content-Type"] = "application/json";
  }
  let response;
  try {
    response = await fetch(url, {
      credentials: "same-origin",
      ...options,
      headers,
    });
  } catch {
    throw new Error("Unable to connect to the server. Please try again.");
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.message || "Request failed.");
    error.status = response.status;
    throw error;
  }
  return data;
}

export function CustomerProvider({ children }) {
  const [hydrated, setHydrated] = useState(false);
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(EMPTY_PROFILE);
  const [addresses, setAddresses] = useState([]);
  const [preferences, setPreferences] = useState(EMPTY_PREFERENCES);
  const [orders, setOrders] = useState([]);

  const refresh = useCallback(async () => {
    try {
      const data = await customerFetch("/api/customer/me");
      setSession(data.profile);
      setProfile(data.profile);
      setAddresses(data.addresses || []);
      setPreferences(data.preferences || EMPTY_PREFERENCES);
      setOrders(data.orders || []);
      return { ok: true };
    } catch {
      setSession(null);
      setProfile(EMPTY_PROFILE);
      setAddresses([]);
      setPreferences(EMPTY_PREFERENCES);
      setOrders([]);
      return { ok: false };
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      await refresh();
      if (active) setHydrated(true);
    })();
    return () => {
      active = false;
    };
  }, [refresh]);

  const login = async (email, password) => {
    try {
      await customerFetch("/api/customer/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      await refresh();
      return { ok: true };
    } catch (err) {
      return { ok: false, message: err.message || "Sign in failed. Please try again." };
    }
  };

  const register = async ({ name, email, phone, password }) => {
    try {
      await customerFetch("/api/customer/register", {
        method: "POST",
        body: JSON.stringify({ name, email, phone, password }),
      });
      await refresh();
      return { ok: true };
    } catch (err) {
      return { ok: false, message: err.message || "Could not create account." };
    }
  };

  const logout = async () => {
    try {
      await customerFetch("/api/customer/logout", { method: "POST" });
    } catch {}
    setSession(null);
    setProfile(EMPTY_PROFILE);
    setAddresses([]);
    setPreferences(EMPTY_PREFERENCES);
    setOrders([]);
  };

  const updateProfile = async (nextProfile) => {
    try {
      const data = await customerFetch("/api/customer/profile", {
        method: "PATCH",
        body: JSON.stringify(nextProfile),
      });
      setProfile(data.profile);
      setSession(data.profile);
      return { ok: true, profile: data.profile };
    } catch (err) {
      return { ok: false, message: err.message };
    }
  };

  const saveAddress = async (address) => {
    try {
      const isEdit = Boolean(address.id);
      const data = await customerFetch(
        isEdit ? `/api/customer/addresses/${address.id}` : "/api/customer/addresses",
        {
          method: isEdit ? "PATCH" : "POST",
          body: JSON.stringify(address),
        },
      );
      const saved = data.address;
      setAddresses((current) => {
        let next = isEdit
          ? current.map((item) => (item.id === saved.id ? saved : item))
          : [...current, saved];
        if (saved.isDefault) {
          next = next.map((item) => ({ ...item, isDefault: item.id === saved.id }));
        }
        return next;
      });
      return { ok: true, address: saved };
    } catch (err) {
      return { ok: false, message: err.message };
    }
  };

  const deleteAddress = async (id) => {
    try {
      await customerFetch(`/api/customer/addresses/${id}`, { method: "DELETE" });
      await refresh();
      return { ok: true };
    } catch (err) {
      return { ok: false, message: err.message };
    }
  };

  const setDefaultAddress = async (id) => {
    try {
      await customerFetch(`/api/customer/addresses/${id}/default`, { method: "POST" });
      setAddresses((current) =>
        current.map((item) => ({ ...item, isDefault: item.id === id })),
      );
      return { ok: true };
    } catch (err) {
      return { ok: false, message: err.message };
    }
  };

  const updatePreference = async (key, value) => {
    setPreferences((current) => ({ ...current, [key]: value }));
    try {
      const data = await customerFetch("/api/customer/preferences", {
        method: "PATCH",
        body: JSON.stringify({ [key]: value }),
      });
      setPreferences(data.preferences);
      return { ok: true };
    } catch (err) {
      return { ok: false, message: err.message };
    }
  };

  return (
    <CustomerContext.Provider
      value={{
        hydrated,
        session,
        profile,
        addresses,
        preferences,
        orders,
        refresh,
        login,
        register,
        logout,
        updateProfile,
        saveAddress,
        deleteAddress,
        setDefaultAddress,
        updatePreference,
      }}
    >
      {children}
    </CustomerContext.Provider>
  );
}

export function useCustomer() {
  const context = useContext(CustomerContext);
  if (!context) throw new Error("useCustomer must be used within CustomerProvider");
  return context;
}
