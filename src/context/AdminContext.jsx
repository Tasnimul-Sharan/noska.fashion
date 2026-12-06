import { createContext, useCallback, useContext, useEffect, useState } from "react";

const AdminContext = createContext(null);

export const adminPermissions = [
  { id: "view_dashboard", label: "View dashboard", description: "Store overview, revenue and recent activity", group: "Overview" },
  { id: "manage_products", label: "Manage products", description: "Create, edit and remove catalog products", group: "Catalog" },
  { id: "manage_collections", label: "Manage collections", description: "Create edits and organize storefront collections", group: "Catalog" },
  { id: "manage_inventory", label: "Manage inventory", description: "View and update product stock quantities", group: "Catalog" },
  { id: "manage_orders", label: "Manage orders", description: "View orders and change fulfilment status", group: "Commerce" },
  { id: "view_customers", label: "View customers", description: "Access customer profiles and purchase metrics", group: "Commerce" },
  { id: "manage_users", label: "Manage staff", description: "Invite, edit, disable and remove admin users", group: "Administration" },
  { id: "manage_roles", label: "Manage roles", description: "Create roles and configure their permissions", group: "Administration" },
  { id: "manage_settings", label: "Manage settings", description: "Update store settings and integration details", group: "Administration" },
];

export function permissionForPath(pathname) {
  if (pathname === "/admin") return "view_dashboard";
  if (pathname.startsWith("/admin/products")) return "manage_products";
  if (pathname.startsWith("/admin/collections")) return "manage_collections";
  if (pathname.startsWith("/admin/orders")) return "manage_orders";
  if (pathname.startsWith("/admin/inventory")) return "manage_inventory";
  if (pathname.startsWith("/admin/customers")) return "view_customers";
  if (pathname.startsWith("/admin/team")) return "manage_users";
  if (pathname.startsWith("/admin/roles")) return "manage_roles";
  if (pathname.startsWith("/admin/settings")) return "manage_settings";
  return null;
}

async function adminFetch(url, options = {}) {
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

export function AdminProvider({ children }) {
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState(null);
  const [permissions, setPermissions] = useState([]);
  const [products, setProducts] = useState([]);
  const [collections, setCollections] = useState([]);
  const [orders, setOrders] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [roles, setRoles] = useState([]);
  const [staff, setStaff] = useState([]);

  const loadWorkspaceData = useCallback(async (perms) => {
    const hasAny = (...needed) => needed.some((p) => perms.includes(p));
    const tasks = [];

    if (hasAny("manage_products", "manage_inventory", "view_dashboard")) {
      tasks.push(
        adminFetch("/api/admin/products")
          .then((d) => setProducts(d.products || []))
          .catch(() => {}),
      );
    }
    if (hasAny("manage_collections", "manage_products", "view_dashboard")) {
      tasks.push(
        adminFetch("/api/admin/collections")
          .then((d) => setCollections(d.collections || []))
          .catch(() => {}),
      );
    }
    if (hasAny("manage_orders", "view_dashboard")) {
      tasks.push(
        adminFetch("/api/admin/orders")
          .then((d) => setOrders(d.orders || []))
          .catch(() => {}),
      );
    }
    if (hasAny("view_customers", "view_dashboard")) {
      tasks.push(
        adminFetch("/api/admin/customers")
          .then((d) => setCustomers(d.customers || []))
          .catch(() => {}),
      );
    }
    if (hasAny("manage_users")) {
      tasks.push(
        adminFetch("/api/admin/staff")
          .then((d) => setStaff(d.staff || []))
          .catch(() => {}),
      );
    }
    tasks.push(
      adminFetch("/api/admin/roles")
        .then((d) => setRoles(d.roles || []))
        .catch(() => {}),
    );

    await Promise.all(tasks);
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const data = await adminFetch("/api/admin/auth/session");
        if (!active) return;
        setSession(data.user);
        setPermissions(data.permissions || []);
        await loadWorkspaceData(data.permissions || []);
      } catch {
        if (!active) return;
        setSession(null);
        setPermissions([]);
      } finally {
        if (active) setReady(true);
      }
    })();
    return () => {
      active = false;
    };
  }, [loadWorkspaceData]);

  const can = useCallback(
    (permission) => permissions.includes(permission),
    [permissions],
  );

  const currentRole =
    roles.find((role) => role.id === session?.roleId) ||
    (session
      ? { id: session.roleId, name: session.role, permissions }
      : null);

  const login = async (email, password) => {
    try {
      const data = await adminFetch("/api/admin/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      setSession(data.user);
      setPermissions(data.permissions || []);
      await loadWorkspaceData(data.permissions || []);
      return { ok: true };
    } catch (err) {
      return { ok: false, message: err.message || "Sign in failed. Please try again." };
    }
  };

  const logout = async () => {
    try {
      await adminFetch("/api/admin/auth/logout", { method: "POST" });
    } catch {}
    setSession(null);
    setPermissions([]);
    setProducts([]);
    setCollections([]);
    setOrders([]);
    setCustomers([]);
    setRoles([]);
    setStaff([]);
  };

  const saveProduct = async (payload) => {
    try {
      const isEdit = Boolean(payload.id);
      const data = await adminFetch(
        isEdit ? `/api/admin/products/${payload.id}` : "/api/admin/products",
        {
          method: isEdit ? "PATCH" : "POST",
          body: JSON.stringify(payload),
        },
      );
      const saved = data.product;
      setProducts((current) =>
        isEdit
          ? current.map((item) => (item.id === saved.id ? saved : item))
          : [saved, ...current],
      );
      return { ok: true, product: saved };
    } catch (err) {
      return { ok: false, message: err.message };
    }
  };

  const deleteProduct = async (id) => {
    try {
      await adminFetch(`/api/admin/products/${id}`, { method: "DELETE" });
      setProducts((current) => current.filter((item) => item.id !== id));
      return { ok: true };
    } catch (err) {
      return { ok: false, message: err.message };
    }
  };

  const updateStock = async (id, stock) => {
    const clean = Math.max(0, Number(stock) || 0);
    setProducts((current) =>
      current.map((item) => (item.id === id ? { ...item, stock: clean } : item)),
    );
    try {
      const data = await adminFetch(`/api/admin/products/${id}/stock`, {
        method: "PATCH",
        body: JSON.stringify({ stock: clean }),
      });
      setProducts((current) =>
        current.map((item) =>
          item.id === id ? { ...item, stock: data.stock } : item,
        ),
      );
      return { ok: true };
    } catch (err) {
      const fresh = await adminFetch("/api/admin/products").catch(() => null);
      if (fresh?.products) setProducts(fresh.products);
      return { ok: false, message: err.message };
    }
  };

  const updateOrderStatus = async (id, status) => {
    try {
      const data = await adminFetch(`/api/admin/orders/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      setOrders((current) =>
        current.map((order) =>
          order.id === id ? { ...order, status: data.order.status } : order,
        ),
      );
      if (status === "Cancelled" && can("manage_products")) {
        const fresh = await adminFetch("/api/admin/products").catch(() => null);
        if (fresh?.products) setProducts(fresh.products);
      }
      return { ok: true };
    } catch (err) {
      return { ok: false, message: err.message };
    }
  };

  const saveCollection = async (payload) => {
    try {
      const isEdit = Boolean(payload.id);
      const data = await adminFetch(
        isEdit ? `/api/admin/collections/${payload.id}` : "/api/admin/collections",
        {
          method: isEdit ? "PATCH" : "POST",
          body: JSON.stringify(payload),
        },
      );
      const saved = data.collection;
      setCollections((current) =>
        isEdit
          ? current.map((item) => (item.id === saved.id ? saved : item))
          : [...current, saved],
      );
      if (isEdit) {
        const freshProducts = await adminFetch("/api/admin/products").catch(() => null);
        if (freshProducts?.products) setProducts(freshProducts.products);
      }
      return { ok: true, collection: saved };
    } catch (err) {
      return { ok: false, message: err.message };
    }
  };

  const deleteCollection = async (id) => {
    try {
      await adminFetch(`/api/admin/collections/${id}`, { method: "DELETE" });
      setCollections((current) => current.filter((item) => item.id !== id));
      return { ok: true };
    } catch (err) {
      return { ok: false, message: err.message };
    }
  };

  const saveStaff = async (payload) => {
    try {
      const isEdit = Boolean(payload.id);
      const data = await adminFetch(
        isEdit ? `/api/admin/staff/${payload.id}` : "/api/admin/staff",
        {
          method: isEdit ? "PATCH" : "POST",
          body: JSON.stringify(payload),
        },
      );
      const user = data.user;
      setStaff((current) =>
        isEdit
          ? current.map((item) => (item.id === user.id ? user : item))
          : [user, ...current],
      );
      if (user.id === session?.userId) {
        setSession((current) =>
          current ? { ...current, name: user.name, email: user.email } : current,
        );
      }
      return { ok: true, user };
    } catch (err) {
      return { ok: false, message: err.message };
    }
  };

  const deleteStaff = async (id) => {
    try {
      await adminFetch(`/api/admin/staff/${id}`, { method: "DELETE" });
      setStaff((current) => current.filter((item) => item.id !== id));
      return { ok: true };
    } catch (err) {
      return { ok: false, message: err.message };
    }
  };

  const toggleStaffStatus = async (id) => {
    try {
      const data = await adminFetch(`/api/admin/staff/${id}/toggle`, {
        method: "POST",
      });
      setStaff((current) =>
        current.map((item) => (item.id === id ? data.user : item)),
      );
      return { ok: true, user: data.user };
    } catch (err) {
      return { ok: false, message: err.message };
    }
  };

  const saveRole = async (payload) => {
    try {
      const isEdit = Boolean(payload.id);
      const data = await adminFetch(
        isEdit ? `/api/admin/roles/${payload.id}` : "/api/admin/roles",
        {
          method: isEdit ? "PATCH" : "POST",
          body: JSON.stringify(payload),
        },
      );
      const role = data.role;
      setRoles((current) =>
        isEdit
          ? current.map((item) => (item.id === role.id ? role : item))
          : [...current, role],
      );
      return { ok: true, role };
    } catch (err) {
      return { ok: false, message: err.message };
    }
  };

  const deleteRole = async (id) => {
    try {
      await adminFetch(`/api/admin/roles/${id}`, { method: "DELETE" });
      setRoles((current) => current.filter((item) => item.id !== id));
      return { ok: true };
    } catch (err) {
      return { ok: false, message: err.message };
    }
  };

  return (
    <AdminContext.Provider
      value={{
        ready,
        session,
        currentRole,
        permissions,
        can,
        products,
        collections,
        orders,
        customers,
        roles,
        staff,
        login,
        logout,
        saveStaff,
        deleteStaff,
        toggleStaffStatus,
        saveRole,
        deleteRole,
        saveProduct,
        deleteProduct,
        updateStock,
        updateOrderStatus,
        saveCollection,
        deleteCollection,
      }}
    >
      {children}
    </AdminContext.Provider>
  );
}

export function useAdmin() {
  const context = useContext(AdminContext);
  if (!context) throw new Error("useAdmin must be used within AdminProvider");
  return context;
}
