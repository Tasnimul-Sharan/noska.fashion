import postgres from "postgres";

const globalForDatabase = globalThis;

export function hasDatabaseConfig() {
  return Boolean(process.env.DATABASE_URL);
}

export function sanitizeDatabaseUrl(rawUrl) {
  if (!rawUrl) {
    throw new Error("DATABASE_URL is not configured.");
  }
  const url = new URL(rawUrl);
  url.searchParams.delete("sslmode");
  url.searchParams.delete("channel_binding");
  return url.toString();
}

export function getDatabase() {
  if (!hasDatabaseConfig()) {
    throw new Error("DATABASE_URL is not configured.");
  }

  if (!globalForDatabase.__noskaDatabase) {
    const connectionString = sanitizeDatabaseUrl(process.env.DATABASE_URL);
    globalForDatabase.__noskaDatabase = postgres(connectionString, {
      max: 5,
      idle_timeout: 20,
      connect_timeout: 10,
      prepare: false,
      ssl: "require",
    });
  }

  return globalForDatabase.__noskaDatabase;
}
