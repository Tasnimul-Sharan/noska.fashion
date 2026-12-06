function formatLastActive(ts) {
  if (!ts) return "Never";
  try {
    return new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Dhaka",
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(ts));
  } catch {
    return new Date(ts).toISOString().slice(0, 16).replace("T", " ");
  }
}

export function toStaffDto(row) {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    roleId: row.role_id,
    status: row.status,
    lastActive: formatLastActive(row.last_active_at),
    joined: new Date(row.created_at).toISOString().slice(0, 10),
  };
}

export function toRoleDto(row) {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    permissions: Array.isArray(row.permissions) ? row.permissions : [],
    system: Boolean(row.system),
  };
}

export function toAddressDto(row) {
  return {
    id: row.id,
    label: row.label,
    name: row.name,
    phone: row.phone,
    address: row.address,
    city: row.city,
    postcode: row.postcode,
    isDefault: Boolean(row.is_default),
  };
}
