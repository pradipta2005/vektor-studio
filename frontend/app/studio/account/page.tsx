"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Building2,
  Check,
  Cpu,
  LogOut,
  Save,
  ShieldCheck,
  UploadCloud,
  User,
} from "lucide-react";
import { fetchAccountProfile, updateAccountProfile } from "@/lib/api";
import { createBrowserSupabase } from "@/lib/supabase/client";
import { useProject } from "@/context/ProjectContext";
import { MagneticButton } from "@/components/ui/MagneticButton";
import { VektorLogo } from "@/components/ui/VektorLogo";

const MONOGRAM_COLORS = [
  { id: "monogram:#38BDF8", label: "Cyber Cyan", hex: "#38BDF8" },
  { id: "monogram:#10B981", label: "Emerald", hex: "#10B981" },
  { id: "monogram:#F59E0B", label: "Amber", hex: "#F59E0B" },
  { id: "monogram:#A855F7", label: "Violet", hex: "#A855F7" },
  { id: "monogram:#EC4899", label: "Rose", hex: "#EC4899" },
  { id: "monogram:#64748B", label: "Slate", hex: "#64748B" },
];

function getInitials(name: string, email: string): string {
  const src = (name || email || "VS").trim();
  const parts = src.split(/[\s@._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return src.slice(0, 2).toUpperCase();
}

async function resizeImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Failed to read image"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Invalid image file"));
      img.onload = () => {
        const size = 256;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        const scale = Math.max(size / img.width, size / img.height);
        const w = img.width * scale;
        const h = img.height * scale;
        ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
        resolve(canvas.toDataURL("image/webp", 0.85));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export default function AccountProfilePage() {
  const router = useRouter();
  const { projects, activeProject } = useProject();

  const [email, setEmail] = useState("local-dev@vektor.studio");
  const [userId, setUserId] = useState("local-dev-user");
  const [fullName, setFullName] = useState("");
  const [roleTitle, setRoleTitle] = useState("");
  const [organization, setOrganization] = useState("");
  const [bio, setBio] = useState("");
  const [avatarUrl, setAvatarUrl] = useState("monogram:#38BDF8");

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const sb = createBrowserSupabase();
        if (sb) {
          const { data } = await sb.auth.getUser();
          if (data.user && active) {
            setUserId(data.user.id);
            setEmail(data.user.email || "");
            const meta = (data.user.user_metadata || {}) as Record<string, string>;
            if (meta.full_name) setFullName(meta.full_name);
            if (meta.role_title) setRoleTitle(meta.role_title);
            if (meta.organization) setOrganization(meta.organization);
            if (meta.bio) setBio(meta.bio);
            if (meta.avatar_url) setAvatarUrl(meta.avatar_url);
          }
        }
        const res = await fetchAccountProfile();
        if (active && res.profile) {
          setUserId(res.user_id || userId);
          if (res.profile.full_name) setFullName(res.profile.full_name);
          if (res.profile.role_title) setRoleTitle(res.profile.role_title);
          if (res.profile.organization) setOrganization(res.profile.organization);
          if (res.profile.bio) setBio(res.profile.bio);
          if (res.profile.avatar_url) setAvatarUrl(res.profile.avatar_url);
        }
      } catch {
        // Ignore silent offline load error
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const initials = useMemo(() => getInitials(fullName, email), [fullName, email]);
  const isMonogram = !avatarUrl || avatarUrl.startsWith("monogram:");
  const monogramHex = isMonogram ? avatarUrl.replace("monogram:", "") || "#38BDF8" : "#38BDF8";

  const handleAvatarUpload = async (file: File | undefined) => {
    if (!file) return;
    setUploadingAvatar(true);
    try {
      const sb = createBrowserSupabase();
      if (sb) {
        const ext = file.name.split(".").pop() || "png";
        const path = `avatars/${userId}/avatar_${Date.now()}.${ext}`;
        const { error: upErr } = await sb.storage
          .from("user-datasets")
          .upload(path, file, { upsert: true });
        if (!upErr) {
          const { data } = sb.storage.from("user-datasets").getPublicUrl(path);
          if (data?.publicUrl) {
            setAvatarUrl(data.publicUrl);
            setToast("Uploaded avatar image");
            return;
          }
        }
      }
      // Graceful local/base64 fallback
      const dataUrl = await resizeImageToDataUrl(file);
      setAvatarUrl(dataUrl);
      setToast("Prepared avatar image — click Save Profile to persist");
    } catch (err) {
      setToast(err instanceof Error ? err.message : "Avatar upload failed");
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setToast(null);
    try {
      await updateAccountProfile({
        full_name: fullName.trim(),
        role_title: roleTitle.trim(),
        organization: organization.trim(),
        bio: bio.trim(),
        avatar_url: avatarUrl,
      });

      const sb = createBrowserSupabase();
      if (sb) {
        await sb.auth.updateUser({
          data: {
            full_name: fullName.trim(),
            role_title: roleTitle.trim(),
            organization: organization.trim(),
            bio: bio.trim(),
            avatar_url: avatarUrl,
          },
        });
      }
      setToast("Profile settings saved.");
    } catch (err) {
      setToast(err instanceof Error ? err.message : "Failed to save profile");
    } finally {
      setSaving(false);
    }
  };

  const handleSignOut = async () => {
    const sb = createBrowserSupabase();
    if (sb) {
      await sb.auth.signOut();
    }
    router.push("/login");
  };

  return (
    <div className="min-h-screen bg-[#06080F] text-[#F8FAFC]">
      {/* Top Bar */}
      <header className="border-b border-white/[0.08] bg-[#06080F]/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-6">
          <div className="flex items-center gap-4">
            <Link
              href="/studio"
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#0D121F] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-sky-400/40"
            >
              <ArrowLeft className="h-3.5 w-3.5 text-sky-400" />
              Back to Workbench
            </Link>
            <div className="flex items-center gap-2">
              <VektorLogo className="h-6 w-6" />
              <span className="text-sm font-bold tracking-tight">Account &amp; Profile</span>
            </div>
          </div>

          <button
            onClick={handleSignOut}
            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-300 hover:bg-rose-500/20"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-6 py-8">
        {/* Read-only Active Compute Engine Card */}
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-sky-400/25 bg-[#0D121F] p-5">
          <div className="flex items-start gap-3.5">
            <div className="rounded-xl border border-sky-400/30 bg-sky-400/10 p-2.5 text-sky-400">
              <Cpu className="h-5 w-5" />
            </div>
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Active Compute Engine
              </div>
              <div className="mt-0.5 text-sm font-bold text-slate-50">
                Vektor Smart Router (OpenRouter Auto-Optimized)
              </div>
              <p className="mt-1 text-xs text-slate-400">
                Server-managed low-latency routing across OpenRouter &amp; Gemini tiers with automatic
                failover. Zero manual API keys required.
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-3 py-1 font-mono text-xs text-emerald-300">
            <span className="h-2 w-2 rounded-full bg-emerald-400" />
            Active &bull; Zero-Config
          </span>
        </div>

        <div className="grid gap-6 lg:grid-cols-3">
          {/* Avatar & Workspace Summary Column */}
          <div className="space-y-4 rounded-2xl border border-white/[0.08] bg-[#0D121F] p-6">
            <div className="flex flex-col items-center text-center">
              {isMonogram ? (
                <div
                  className="flex h-24 w-24 items-center justify-center rounded-full border-2 border-white/15 font-mono text-2xl font-bold text-[#06080F] shadow-lg"
                  style={{ backgroundColor: monogramHex }}
                >
                  {initials}
                </div>
              ) : (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={avatarUrl}
                  alt={fullName || "User avatar"}
                  className="h-24 w-24 rounded-full border-2 border-sky-400/40 object-cover"
                />
              )}
              <h2 className="mt-3 text-base font-bold text-slate-100">
                {fullName || "Vektor Analyst"}
              </h2>
              <p className="font-mono text-xs text-slate-400">{email}</p>
              {roleTitle && (
                <p className="mt-1 text-xs text-sky-400">
                  {roleTitle}
                  {organization ? ` @ ${organization}` : ""}
                </p>
              )}
            </div>

            <div className="border-t border-white/[0.08] pt-4">
              <div className="mb-2 text-xs font-semibold text-slate-300">Choose Monogram Color</div>
              <div className="flex flex-wrap gap-2">
                {MONOGRAM_COLORS.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setAvatarUrl(c.id)}
                    title={c.label}
                    className={`h-7 w-7 rounded-full border-2 transition-transform hover:scale-110 ${
                      avatarUrl === c.id ? "border-white scale-110" : "border-transparent"
                    }`}
                    style={{ backgroundColor: c.hex }}
                  />
                ))}
              </div>

              <label className="mt-4 flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-white/15 bg-[#06080F] px-3 py-2 text-xs font-medium text-slate-200 hover:border-sky-400/40">
                <UploadCloud className="h-3.5 w-3.5 text-sky-400" />
                {uploadingAvatar ? "Uploading..." : "Upload Custom Avatar"}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => handleAvatarUpload(e.target.files?.[0])}
                />
              </label>
            </div>

            <div className="space-y-1.5 rounded-xl border border-white/[0.06] bg-[#06080F] p-3 font-mono text-[11px] text-slate-400">
              <div className="flex items-center justify-between">
                <span>Projects</span>
                <span className="text-slate-200">{projects.length}</span>
              </div>
              <div className="flex items-center justify-between">
                <span>Active Workspace</span>
                <span className="truncate pl-2 text-sky-300">{activeProject?.name || "Default"}</span>
              </div>
              <div className="flex items-center justify-between">
                <span>Tenant Security</span>
                <span className="inline-flex items-center gap-1 text-emerald-400">
                  <ShieldCheck className="h-3 w-3" /> RLS Isolated
                </span>
              </div>
            </div>
          </div>

          {/* Profile Update Form */}
          <form
            onSubmit={handleSave}
            className="space-y-4 rounded-2xl border border-white/[0.08] bg-[#0D121F] p-6 lg:col-span-2"
          >
            <div className="border-b border-white/[0.08] pb-3">
              <h3 className="text-sm font-semibold text-slate-100">Profile Details</h3>
              <p className="mt-0.5 text-xs text-slate-400">
                {loading
                  ? "Loading account settings..."
                  : "Synced cleanly with Vektor PostgreSQL & Supabase Auth metadata."}
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-300">
                  <User className="h-3.5 w-3.5 text-sky-400" />
                  Full Name
                </label>
                <input
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Pradipta Sahoo"
                  className="w-full rounded-lg border border-white/10 bg-[#06080F] px-3 py-2 text-sm text-slate-100 outline-none focus:border-sky-400"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">
                  Role / Job Title
                </label>
                <input
                  value={roleTitle}
                  onChange={(e) => setRoleTitle(e.target.value)}
                  placeholder="Lead Data Architect"
                  className="w-full rounded-lg border border-white/10 bg-[#06080F] px-3 py-2 text-sm text-slate-100 outline-none focus:border-sky-400"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-300">
                <Building2 className="h-3.5 w-3.5 text-sky-400" />
                Organization
              </label>
              <input
                value={organization}
                onChange={(e) => setOrganization(e.target.value)}
                placeholder="Acme Analytics Inc."
                className="w-full rounded-lg border border-white/10 bg-[#06080F] px-3 py-2 text-sm text-slate-100 outline-none focus:border-sky-400"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">Bio</label>
              <textarea
                rows={4}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="Building autonomous lakehouse workflows, executive BI dashboards, and predictive ML models..."
                className="w-full rounded-lg border border-white/10 bg-[#06080F] px-3 py-2 text-sm text-slate-100 outline-none focus:border-sky-400"
              />
            </div>

            {toast && (
              <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
                <Check className="h-3.5 w-3.5" />
                {toast}
              </div>
            )}

            <div className="flex justify-end pt-2">
              <MagneticButton type="submit" disabled={saving}>
                <Save className="h-3.5 w-3.5" />
                {saving ? "Saving..." : "Save Profile"}
              </MagneticButton>
            </div>
          </form>
        </div>
      </main>
    </div>
  );
}
