import React, { useState, useEffect } from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import {
  updateMe,
  changePassword,
} from "@/features/usuarios/usuariosService";
import { fetchWithAuth } from "@/services/auth";
import type { BackendUser } from "@/features/usuarios/types";

const ROLE_LABEL: Record<string, string> = {
  admin: "Administrador",
  operator: "Operario",
  readonly: "Colaborador",
};

// ── Helpers ────────────────────────────────────────────────────────────────
function initialsFrom(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "??";
  const a = parts[0][0] ?? "";
  const b = parts.length > 1 ? (parts[parts.length - 1][0] ?? "") : "";
  return (a + b).toUpperCase();
}

const fldCls =
  "w-full h-[38px] px-3 border border-border rounded-md text-sm text-foreground bg-card transition-[border-color,box-shadow] duration-[120ms] focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring";
const lblCls = "text-xs font-semibold text-muted-foreground";

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label className={lblCls}>{label}</label>
      {children}
    </div>
  );
}

function RoleBadge({ role }: { role: string }) {
  const cls =
    role === "Administrador"
      ? "bg-primary-100 text-primary-800 border-primary-200"
      : role === "Operario"
        ? "bg-accent-100 text-accent-700 border-accent-200"
        : "bg-muted text-muted-foreground border-border";
  return (
    <span
      className={cn(
        "inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border whitespace-nowrap",
        cls,
      )}
    >
      {role}
    </span>
  );
}

// ── ProfileModal ───────────────────────────────────────────────────────────
interface ProfileDraft {
  nombre: string;
  correo: string;
  telefono: string;
  position: string;
  documento: string;
  company_direction: string;
  farm_name: string;
  nit: string;
  rol: string;
}

export function ProfileModal({
  onClose,
  onSave,
}: {
  onClose: () => void;
  onSave: (msg: string, kind?: "ok" | "error") => void;
}) {
  const [tab, setTab] = useState<"info" | "empresa" | "password">("info");
  const [planStatus, setPlanStatus] = useState<{
    plan: string;
    is_trial: boolean;
    trial_ends_at: string | null;
    trial_expired: boolean;
    days_remaining: number | null;
  } | null>(null);
  const [profile, setP] = useState<ProfileDraft>({
    nombre: "",
    correo: "",
    telefono: "",
    position: "",
    documento: "",
    company_direction: "",
    farm_name: "",
    nit: "",
    rol: "",
  });
  const [initialProfile, setInitialProfile] = useState<ProfileDraft | null>(
    null,
  );
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [avatarFile] = useState<File | null>(null);
  const [removingAvatar] = useState(false);
  const setF = (k: keyof ProfileDraft, v: string) =>
    setP((p) => ({ ...p, [k]: v }));

  const [pw, setPw] = useState({ current: "", next: "", confirm: "" });
  const [pwError, setPwE] = useState<string | null>(null);
  const [showPw, setShowPw] = useState(false);
  const setPwF = (k: keyof typeof pw, v: string) =>
    setPw((p) => ({ ...p, [k]: v }));

  const isAdmin = (() => {
    try {
      const t =
        localStorage.getItem("tc_access") ??
        sessionStorage.getItem("tc_access");
      if (!t) return false;
      return JSON.parse(atob(t.split(".")[1])).role === "admin";
    } catch {
      return false;
    }
  })();

  const canEditInfo = isAdmin;

  useEffect(() => {
    fetchWithAuth("/api/v1/facturacion/estado/")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) setPlanStatus(data);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    fetchWithAuth("/api/v1/auth/usuarios/perfil/")
      .then((r) => (r.ok ? r.json() : null))
      .then((u: BackendUser | null) => {
        if (!u) return;
        const mapped: ProfileDraft = {
          nombre: u.full_name ?? "",
          correo: u.email ?? "",
          telefono: u.phone ?? "",
          rol: ROLE_LABEL[u.role] ?? u.role ?? "",
          position: u.position ?? "",
          documento: u.documento ?? "",
          company_direction: u.company_direction ?? "",
          farm_name: u.farm_name ?? "",
          nit: u.nit ?? "",
        };
        setP(mapped);
        setInitialProfile({ ...mapped });
        setAvatarUrl(u.avatar ?? null);
      })
      .catch(() => {});
  }, []);

  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(profile.correo);
  const infoValid = profile.nombre.trim().length >= 2 && emailOk;
  const isDirty =
    initialProfile !== null &&
    (profile.nombre !== initialProfile.nombre ||
      profile.correo !== initialProfile.correo ||
      profile.telefono !== initialProfile.telefono ||
      profile.position !== initialProfile.position ||
      profile.documento !== initialProfile.documento ||
      profile.company_direction !== initialProfile.company_direction ||
      profile.farm_name !== initialProfile.farm_name ||
      profile.nit !== initialProfile.nit ||
      avatarFile !== null ||
      removingAvatar);

  const pwLong = pw.next.length >= 8;
  const pwNum = /\d/.test(pw.next);
  const pwUpper = /[A-Z]/.test(pw.next);
  const pwSymbol = /[^A-Za-z0-9]/.test(pw.next);
  const pwMatch = pw.next === pw.confirm && pw.confirm.length > 0;
  const pwValid =
    pw.current.length > 0 && pwLong && pwNum && pwUpper && pwSymbol && pwMatch;

  const tabCls = (active: boolean) =>
    cn(
      "px-4 py-2.5 text-sm font-semibold border-b-2 transition-colors duration-[120ms] cursor-pointer",
      active
        ? "border-primary text-primary"
        : "border-transparent text-muted-foreground hover:text-foreground",
    );

  const reqItem = (ok: boolean, label: string) => (
    <div className="flex items-center gap-1.5 text-xs">
      <Icon
        name={ok ? "check" : "x"}
        size={13}
        className={ok ? "text-success-500" : "text-muted-foreground/50"}
      />
      <span
        className={ok ? "text-success-foreground" : "text-muted-foreground"}
      >
        {label}
      </span>
    </div>
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center md:p-6 bg-primary-900/40"
      onClick={onClose}
    >
      <div
        className="bg-card shadow-xl w-full h-full md:rounded-xl md:max-w-[560px] md:h-auto md:max-h-[calc(100vh-48px)] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-5 border-b border-border shrink-0">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold text-foreground tracking-tight mb-1">
                Editar perfil
              </h2>
              <p className="text-sm text-muted-foreground">
                Actualiza tu información personal y credenciales.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-md inline-flex items-center justify-center text-muted-foreground hover:bg-muted hover:text-foreground transition-colors duration-[120ms] cursor-pointer shrink-0 mt-0.5"
            >
              <Icon name="x" size={16} />
            </button>
          </div>
          <div className="flex gap-0 mt-4 -mb-5 border-b border-border">
            <button
              type="button"
              className={tabCls(tab === "info")}
              onClick={() => setTab("info")}
            >
              Personal
            </button>
            <button
              type="button"
              className={tabCls(tab === "empresa")}
              onClick={() => setTab("empresa")}
            >
              Empresarial
            </button>
            <button
              type="button"
              className={tabCls(tab === "password")}
              onClick={() => setTab("password")}
            >
              Contraseña
            </button>
          </div>
        </div>

        {/* Tab: Información personal */}
        {tab === "info" && (
          <div
            key="info"
            className="flex flex-col flex-1 overflow-hidden animate-tc-fade-up"
          >
            <div className="px-6 py-5 overflow-y-auto flex-1">
              <div className="flex flex-col items-center gap-3 mb-6">
                {/* Avatar */}
                <div className="relative group">
                  {avatarUrl && !removingAvatar ? (
                    <img
                      src={
                        avatarUrl.startsWith("data:")
                          ? avatarUrl
                          : `/media/${avatarUrl}`
                      }
                      alt="Avatar"
                      className="w-20 h-20 rounded-full object-cover border-2 border-border"
                    />
                  ) : (
                    <div
                      className="w-20 h-20 rounded-full bg-primary-600 flex items-center
                                    justify-center text-2xl font-bold text-white select-none"
                    >
                      {initialsFrom(profile.nombre)}
                    </div>
                  )}
                </div>

                <div className="text-center">
                  <p className="font-semibold text-foreground text-sm">
                    {profile.nombre || "—"}
                  </p>
                  {profile.rol && <RoleBadge role={profile.rol} />}
                </div>
              </div>

              {planStatus && (
                <div className="mb-5 p-3.5 rounded-lg border border-border bg-muted">
                  <p
                    className="text-[11px] font-semibold uppercase tracking-[0.06em]
                               text-muted-foreground mb-2"
                  >
                    Plan actual
                  </p>
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div>
                      <span
                        className={cn(
                          "inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border",
                          planStatus.plan === "semilla" &&
                            "bg-success-100 text-success-foreground border-success-300",
                          planStatus.plan === "profesional" &&
                            "bg-primary-100 text-primary-800 border-primary-200",
                          planStatus.plan === "enterprise" &&
                            "bg-orange-100 text-orange-700 border-orange-300",
                        )}
                      >
                        {planStatus.plan.charAt(0).toUpperCase() +
                          planStatus.plan.slice(1)}
                      </span>
                      {planStatus.is_trial && (
                        <span className="ml-2 text-xs text-muted-foreground">
                          · Prueba gratuita
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-muted-foreground text-right flex flex-col items-end gap-1">
                      {planStatus.is_trial && planStatus.trial_ends_at && (
                        <span
                          className={
                            planStatus.days_remaining !== null &&
                            planStatus.days_remaining <= 7
                              ? "text-orange-600 font-semibold"
                              : ""
                          }
                        >
                          Vence el{" "}
                          {new Date(
                            planStatus.trial_ends_at,
                          ).toLocaleDateString("es-CO", {
                            day: "2-digit",
                            month: "long",
                            year: "numeric",
                          })}
                          {planStatus.days_remaining !== null &&
                            ` · ${planStatus.days_remaining} día${planStatus.days_remaining !== 1 ? "s" : ""}`}
                        </span>
                      )}
                      {!planStatus.is_trial && (
                        <span className="text-success-foreground font-medium">
                          Licencia activa
                        </span>
                      )}
                      {isAdmin && (planStatus.is_trial ||
                        planStatus.plan === "semilla") && (
                        <a
                          href="https://terracoreapp.co/#precios"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="relative text-xs font-medium text-accent cursor-pointer after:absolute after:bottom-0 after:left-0 after:h-px after:w-full after:bg-accent after:opacity-0 hover:after:opacity-100 after:transition-opacity after:duration-200"
                        >
                          Probar profesional
                        </a>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {!canEditInfo && (
                <div className="mb-4 flex items-center gap-2 text-xs text-muted-foreground bg-muted rounded-lg px-3 py-2.5">
                  <Icon name="lock" size={13} />
                  Solo el administrador puede modificar estos datos. Puedes actualizar tu documento de identidad.
                </div>
              )}

              <div className="grid grid-cols-2 gap-x-4 gap-y-3.5">
                <Field label="Nombre completo">
                  <input
                    className={cn(fldCls, !canEditInfo && "bg-muted text-muted-foreground cursor-not-allowed")}
                    placeholder="Tu nombre completo"
                    value={profile.nombre}
                    disabled={!canEditInfo}
                    readOnly={!canEditInfo}
                    onChange={(e) => canEditInfo && setF("nombre", e.target.value)}
                  />
                </Field>
                <Field label="Cargo">
                  <input
                    className={cn(fldCls, !canEditInfo && "bg-muted text-muted-foreground cursor-not-allowed")}
                    placeholder="Capataz, Veterinario"
                    value={profile.position}
                    disabled={!canEditInfo}
                    readOnly={!canEditInfo}
                    onChange={(e) => canEditInfo && setF("position", e.target.value)}
                  />
                </Field>
                <Field label="Correo electrónico">
                  <div className="flex flex-col gap-1">
                    <input
                      className={cn(
                        fldCls,
                        !canEditInfo && "bg-muted text-muted-foreground cursor-not-allowed",
                        canEditInfo && !emailOk && profile.correo.length > 0 && "border-destructive",
                      )}
                      type="email"
                      placeholder="correo@terracore.co"
                      value={profile.correo}
                      disabled={!canEditInfo}
                      readOnly={!canEditInfo}
                      onChange={(e) => canEditInfo && setF("correo", e.target.value)}
                    />
                    {canEditInfo && !emailOk && profile.correo.length > 0 && (
                      <span className="text-xs text-destructive-700">
                        Correo inválido.
                      </span>
                    )}
                  </div>
                </Field>
                <Field label="Teléfono">
                  <input
                    className={cn(fldCls, !canEditInfo && "bg-muted text-muted-foreground cursor-not-allowed")}
                    placeholder="+57 300 000 0000"
                    value={profile.telefono}
                    disabled={!canEditInfo}
                    readOnly={!canEditInfo}
                    onChange={(e) => canEditInfo && setF("telefono", e.target.value)}
                  />
                </Field>
                <Field label="Documento de identidad">
                  <input
                    className={fldCls}
                    placeholder="Ej. 1.032.000.000"
                    value={profile.documento}
                    onChange={(e) => setF("documento", e.target.value)}
                  />
                </Field>
                <Field label="Rol">
                  <input
                    className={cn(
                      fldCls,
                      "bg-muted text-muted-foreground cursor-not-allowed",
                    )}
                    value={profile.rol || "—"}
                    disabled
                    readOnly
                  />
                </Field>
              </div>
            </div>
            <div className="flex justify-end gap-2.5 px-6 py-3.5 border-t border-border bg-muted shrink-0">
              <Button variant="secondary" onClick={onClose}>
                Cancelar
              </Button>
              <Button
                variant="primary"
                disabled={canEditInfo ? (!profile.nombre.trim() || !isDirty) : profile.documento === initialProfile?.documento}
                onClick={async () => {
                  try {
                    if (canEditInfo) {
                      if (!infoValid) return;
                      if (avatarFile || removingAvatar) {
                        const fd = new FormData();
                        if (avatarFile) fd.append("avatar", avatarFile);
                        else fd.append("avatar", "");
                        await fetchWithAuth("/api/v1/auth/usuarios/perfil/", {
                          method: "PATCH",
                          body: fd,
                        });
                      }
                      await updateMe({
                        nombre: profile.nombre,
                        correo: profile.correo,
                        telefono: profile.telefono,
                        position: profile.position,
                        documento: profile.documento,
                      });
                    } else {
                      await updateMe({ documento: profile.documento });
                    }
                    onSave("Perfil actualizado correctamente");
                    onClose();
                  } catch (e) {
                    onSave(e instanceof Error ? e.message : String(e), "error");
                  }
                }}
              >
                Guardar cambios
              </Button>
            </div>
          </div>
        )}

        {/* Tab: Información empresarial */}
        {tab === "empresa" && (
          <div
            key="empresa"
            className="flex flex-col flex-1 overflow-hidden animate-tc-fade-up"
          >
            <div className="px-6 py-5 overflow-y-auto flex-1">
              {!isAdmin && (
                <div className="mb-4 flex items-center gap-2 text-xs text-muted-foreground bg-muted rounded-lg px-3 py-2.5">
                  <Icon name="lock" size={13} />
                  Solo el administrador puede editar esta información.
                </div>
              )}
              <div className="grid grid-cols-2 gap-x-4 gap-y-3.5">
                <div className="col-span-2">
                  <Field label="Nombre legal de empresa / finca">
                    <input
                      className={cn(
                        fldCls,
                        !isAdmin &&
                          "bg-muted text-muted-foreground cursor-not-allowed",
                      )}
                      placeholder="Nombre legal registrado"
                      value={profile.farm_name}
                      onChange={(e) =>
                        isAdmin && setF("farm_name", e.target.value)
                      }
                      disabled={!isAdmin}
                    />
                  </Field>
                </div>
                <Field label="NIT">
                  <input
                    className={cn(
                      fldCls,
                      !isAdmin &&
                        "bg-muted text-muted-foreground cursor-not-allowed",
                    )}
                    placeholder="Ej. 900.123.456-7"
                    value={profile.nit}
                    onChange={(e) => isAdmin && setF("nit", e.target.value)}
                    disabled={!isAdmin}
                  />
                </Field>
                <Field label="Dirección">
                  <input
                    className={cn(
                      fldCls,
                      !isAdmin &&
                        "bg-muted text-muted-foreground cursor-not-allowed",
                    )}
                    placeholder="Calle, ciudad"
                    value={profile.company_direction}
                    onChange={(e) =>
                      isAdmin && setF("company_direction", e.target.value)
                    }
                    disabled={!isAdmin}
                  />
                </Field>
              </div>
            </div>
            <div className="flex justify-end gap-2.5 px-6 py-3.5 border-t border-border bg-muted shrink-0">
              <Button variant="secondary" onClick={onClose}>
                Cancelar
              </Button>
              {isAdmin && (
                <Button
                  variant="primary"
                  disabled={!isDirty}
                  onClick={async () => {
                    try {
                      await updateMe({
                        company_direction: profile.company_direction,
                        farm_name: profile.farm_name,
                        nit: profile.nit,
                      });
                      onSave("Información empresarial actualizada");
                      onClose();
                    } catch (e) {
                      onSave(
                        e instanceof Error ? e.message : String(e),
                        "error",
                      );
                    }
                  }}
                >
                  Guardar cambios
                </Button>
              )}
            </div>
          </div>
        )}

        {/* Tab: Contraseña */}
        {tab === "password" && (
          <div
            key="password"
            className="flex flex-col flex-1 overflow-hidden animate-tc-fade-up"
          >
            <div className="px-6 py-5 overflow-y-auto flex-1 space-y-3.5">
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setShowPw((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
                >
                  <Icon name={showPw ? "eye-off" : "eye"} size={14} />
                  {showPw ? "Ocultar" : "Mostrar"} contraseñas
                </button>
              </div>
              <Field label="Contraseña actual">
                <input
                  className={fldCls}
                  type={showPw ? "text" : "password"}
                  placeholder="••••••••"
                  value={pw.current}
                  onChange={(e) => setPwF("current", e.target.value)}
                />
              </Field>
              <Field label="Nueva contraseña">
                <input
                  className={fldCls}
                  type={showPw ? "text" : "password"}
                  placeholder="••••••••"
                  value={pw.next}
                  onChange={(e) => setPwF("next", e.target.value)}
                />
              </Field>
              <Field label="Confirmar nueva contraseña">
                <div className="flex flex-col gap-1">
                  <input
                    className={cn(
                      fldCls,
                      pw.confirm.length > 0 && !pwMatch && "border-destructive",
                    )}
                    type={showPw ? "text" : "password"}
                    placeholder="••••••••"
                    value={pw.confirm}
                    onChange={(e) => setPwF("confirm", e.target.value)}
                  />
                  {pw.confirm.length > 0 && !pwMatch && (
                    <span className="text-xs text-destructive-700">
                      Las contraseñas no coinciden.
                    </span>
                  )}
                </div>
              </Field>
              <div className="bg-muted rounded-lg px-4 py-3 mt-1">
                <p className="text-xs font-semibold text-muted-foreground mb-2.5">
                  Tu contraseña debería tener:
                </p>
                <div className="grid grid-cols-2 gap-x-4 gap-y-1.5">
                  {reqItem(pwLong, "8 caracteres o más")}
                  {reqItem(pwNum, "Un número")}
                  {reqItem(pwUpper, "Una mayúscula")}
                  {reqItem(pwSymbol, "Un símbolo")}
                </div>
              </div>
              {pwError && (
                <p className="text-xs text-destructive-700">{pwError}</p>
              )}
            </div>
            <div className="flex justify-end gap-2.5 px-6 py-3.5 border-t border-border bg-muted shrink-0">
              <Button variant="secondary" onClick={onClose}>
                Cancelar
              </Button>
              <Button
                variant="primary"
                disabled={!pwValid}
                onClick={async () => {
                  if (!pwValid) return;
                  setPwE(null);
                  try {
                    await changePassword(pw.current, pw.next);
                    onSave("Contraseña actualizada");
                    onClose();
                  } catch (e) {
                    setPwE(e instanceof Error ? e.message : String(e));
                  }
                }}
              >
                Actualizar contraseña
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
