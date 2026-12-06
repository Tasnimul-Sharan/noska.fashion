import { Check, Cloud, Database, Save, Server } from "lucide-react";
import { useEffect, useState } from "react";
import { AdminShell } from "@/components/admin/AdminShell";
import { PageHeading, StatusBadge, buttonPrimary, inputClass } from "@/components/admin/AdminUi";
import { useAdmin } from "@/context/AdminContext";

export default function AdminSettingsPage() {
  const { session } = useAdmin();
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [store, setStore] = useState({ name: "Noska", email: "support@noska.com", phone: "01232300344", currency: "BDT", country: "Bangladesh" });
  const [integrations, setIntegrations] = useState({ database: true, cloudinary: true });

  useEffect(() => {
    if (!session) return;
    let active = true;
    fetch("/api/admin/settings", { credentials: "same-origin" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        if (data.settings) setStore(data.settings);
        if (data.integrations) setIntegrations(data.integrations);
      })
      .catch(() => {});
    return () => { active = false; };
  }, [session]);

  const update = (key, value) => setStore((current) => ({ ...current, [key]: value }));

  const save = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const res = await fetch("/api/admin/settings", {
        method: "PUT",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(store),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || "Could not save settings.");
      if (data.settings) setStore(data.settings);
      setSaved(true);
      window.setTimeout(() => setSaved(false), 1600);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return <AdminShell>
    <PageHeading eyebrow="Configuration" title="Settings" description="Store details and connected infrastructure." />
    {error && <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800" role="alert">{error}</div>}
    <div className="mt-6 grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
      <form className="rounded-lg border border-[#231f20]/10 bg-white" onSubmit={save}>
        <div className="border-b border-[#231f20]/10 p-5"><h2 className="font-semibold">Store profile</h2><p className="mt-1 text-xs text-[#231f20]/50">Used in customer communication and store metadata.</p></div>
        <div className="grid gap-4 p-5 sm:grid-cols-2"><Field label="Store name"><input className={inputClass} value={store.name} onChange={(event) => update("name", event.target.value)} required /></Field><Field label="Support email"><input className={inputClass} type="email" value={store.email} onChange={(event) => update("email", event.target.value)} required /></Field><Field label="Support phone"><input className={inputClass} value={store.phone} onChange={(event) => update("phone", event.target.value)} required /></Field><Field label="Country"><input className={inputClass} value={store.country} onChange={(event) => update("country", event.target.value)} required /></Field><Field label="Store currency"><select className={inputClass} value={store.currency} onChange={(event) => update("currency", event.target.value)}><option>BDT</option><option>USD</option></select></Field></div>
        <div className="flex justify-end border-t border-[#231f20]/10 p-5"><button className={buttonPrimary} type="submit" disabled={saving}>{saved ? <Check size={16} /> : <Save size={16} />}{saving ? "Saving..." : saved ? "Saved" : "Save settings"}</button></div>
      </form>

      <div className="grid content-start gap-5">
        <section className="rounded-lg border border-[#231f20]/10 bg-white"><div className="border-b border-[#231f20]/10 p-5"><h2 className="font-semibold">Service connections</h2><p className="mt-1 text-xs text-[#231f20]/50">Live service status for this workspace.</p></div><div className="divide-y divide-[#231f20]/10"><Integration icon={Server} name="Next.js + Vercel" detail="Application and deployment" status="Connected" /><Integration icon={Database} name="Neon Postgres" detail="Catalog, orders, and accounts" status={integrations.database ? "Connected" : "Not configured"} /><Integration icon={Cloud} name="Cloudinary" detail="Product and collection media" status={integrations.cloudinary ? "Connected" : "Not configured"} /></div><div className="border-t border-[#231f20]/10 p-4 text-xs leading-5 text-[#231f20]/50">Production keys are managed through server environment variables, never stored in this interface.</div></section>
      </div>
    </div>
  </AdminShell>;
}

function Integration({ icon: Icon, name, detail, status }) { return <div className="flex items-center gap-3 p-4"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#231f20]/[0.06]"><Icon size={18} /></span><div className="min-w-0 flex-1"><p className="text-sm font-semibold">{name}</p><p className="mt-0.5 text-xs text-[#231f20]/45">{detail}</p></div><StatusBadge tone={status === "Connected" ? "dark" : "outline"}>{status}</StatusBadge></div>; }
function Field({ label, children }) { return <label className="block"><span className="mb-2 block text-xs font-semibold">{label}</span>{children}</label>; }
AdminSettingsPage.adminPage = true;
