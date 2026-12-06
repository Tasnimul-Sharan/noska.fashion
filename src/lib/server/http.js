export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function apiHandler(methods, handler) {
  return async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");

    if (!methods.includes(req.method)) {
      res.setHeader("Allow", methods.join(", "));
      return res.status(405).json({ message: "Method not allowed" });
    }

    try {
      await handler(req, res);
    } catch (error) {
      if (error instanceof HttpError) {
        return res.status(error.status).json({ message: error.message });
      }
      if (error?.code === "23505") {
        return res.status(409).json({ message: "A record with this unique value already exists." });
      }
      if (error?.code === "23503") {
        return res.status(409).json({ message: "This record is referenced by other items." });
      }
      console.error("API error:", error?.code || error?.name || "unknown", error?.message || "");
      return res.status(500).json({ message: "Something went wrong. Please try again." });
    }
  };
}

export function cleanText(value, { required = false, label = "Field", max = 500 } = {}) {
  const trimmed = typeof value === "string" ? value.trim() : "";
  if (required && !trimmed) {
    throw new HttpError(400, `${label} is required.`);
  }
  if (trimmed.length > max) {
    throw new HttpError(400, `${label} exceeds ${max} characters.`);
  }
  return trimmed;
}

export function cleanEmail(value) {
  const email = typeof value === "string" ? value.trim().toLowerCase() : "";
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new HttpError(400, "Enter a valid email address.");
  }
  return email;
}

export function cleanNonNegativeInt(value, { label = "Value", max = 100_000_000 } = {}) {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0 || !Number.isInteger(num) || num > max) {
    throw new HttpError(400, `${label} must be a whole number of 0 or greater.`);
  }
  return num;
}

export function requireHttpsUrl(value, { required = false, label = "Image URL" } = {}) {
  const urlStr = typeof value === "string" ? value.trim() : "";
  if (!urlStr) {
    if (required) throw new HttpError(400, `${label} is required.`);
    return "";
  }
  try {
    const parsed = new URL(urlStr);
    if (parsed.protocol !== "https:") {
      throw new HttpError(400, `${label} must use https://.`);
    }
    return parsed.toString();
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(400, `${label} must be a valid https:// URL.`);
  }
}
