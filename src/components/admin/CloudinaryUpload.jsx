import { Loader2, Upload } from "lucide-react";
import { useRef, useState } from "react";

const MAX_BYTES = 10 * 1024 * 1024;

export function CloudinaryUpload({
  folder = "products",
  label = "Upload image to Cloudinary",
  onUploaded,
  className = "",
}) {
  const inputRef = useRef(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");

  async function handleFileChange(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      setError("Please select an image file.");
      return;
    }
    if (file.size > MAX_BYTES) {
      setError("Image size must be 10 MB or less.");
      return;
    }

    setUploading(true);
    setError("");
    try {
      const signRes = await fetch("/api/admin/uploads/sign", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ folder }),
      });
      const signData = await signRes.json().catch(() => ({}));
      if (!signRes.ok) {
        throw new Error(signData.message || "Could not prepare upload.");
      }

      const formData = new FormData();
      formData.append("file", file);
      formData.append("api_key", signData.apiKey);
      formData.append("timestamp", String(signData.timestamp));
      formData.append("signature", signData.signature);
      formData.append("folder", signData.folder);

      const uploadRes = await fetch(
        `https://api.cloudinary.com/v1_1/${signData.cloudName}/image/upload`,
        {
          method: "POST",
          body: formData,
        },
      );
      const uploadData = await uploadRes.json().catch(() => ({}));
      if (!uploadRes.ok || !uploadData.secure_url) {
        throw new Error(uploadData?.error?.message || "Cloudinary upload failed.");
      }

      onUploaded?.(uploadData.secure_url);
    } catch (err) {
      setError(err?.message || "Image upload failed.");
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className={className}>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleFileChange}
        disabled={uploading}
      />
      <button
        type="button"
        disabled={uploading}
        onClick={() => inputRef.current?.click()}
        className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-[#231f20]/20 bg-white px-4 text-sm font-semibold text-[#231f20] transition hover:bg-[#231f20]/[0.04] disabled:opacity-50"
      >
        {uploading ? <Loader2 size={15} className="animate-spin" /> : <Upload size={15} />}
        {uploading ? "Uploading to Cloudinary..." : label}
      </button>
      {error && (
        <p className="mt-2 text-xs font-medium text-red-700" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
