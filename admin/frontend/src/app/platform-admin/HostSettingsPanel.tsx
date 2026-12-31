"use client";

import { useCallback, useEffect, useState } from "react";
import apiClient from "@/shared/lib/apiClient";
import { Button } from "@/shared/components/ui/Button";
import { Badge } from "@/shared/components/ui/Badge";
import { Field } from "@/shared/components/ui/Field";
import { Input, Textarea } from "@/shared/components/ui/Input";
import { InlineAlert } from "@/shared/components/ui/States";

interface Feature {
  id: string;
  key: string;
  name: string;
  description: string;
  priceCents: number;
  active: boolean;
  sortOrder: number;
}

interface Plan {
  id: string;
  key: string;
  name: string;
  description: string;
  priceCents: number;
  maxDurationHours: number;
  maxWaves: number;
  maxInstances: number;
  maxTeamSize: number;
  subdomainEnabled: boolean;
  badge: string;
  isPopular: boolean;
  active: boolean;
  sortOrder: number;
  includedFeatureIds: string[];
}

interface PaymentSettings {
  instructions: string;
  hasQr: boolean;
  qrUpdatedAt?: string | null;
}

interface HostSettings {
  plans: Plan[];
  features: Feature[];
  payment: PaymentSettings;
}

interface FeatureForm {
  id: string;
  key: string;
  name: string;
  description: string;
  priceRupees: string;
  active: boolean;
  sortOrder: string;
}

interface PlanForm {
  id: string;
  key: string;
  name: string;
  description: string;
  priceRupees: string;
  maxDurationHours: string;
  maxWaves: string;
  maxInstances: string;
  maxTeamSize: string;
  subdomainEnabled: boolean;
  badge: string;
  isPopular: boolean;
  active: boolean;
  sortOrder: string;
  includedFeatureIds: string[];
}

const emptyFeatureForm = (): FeatureForm => ({
  id: "",
  key: "",
  name: "",
  description: "",
  priceRupees: "0",
  active: true,
  sortOrder: "0",
});

const emptyPlanForm = (): PlanForm => ({
  id: "",
  key: "",
  name: "",
  description: "",
  priceRupees: "0",
  maxDurationHours: "24",
  maxWaves: "2",
  maxInstances: "10",
  maxTeamSize: "10",
  subdomainEnabled: false,
  badge: "",
  isPopular: false,
  active: true,
  sortOrder: "0",
  includedFeatureIds: [],
});

function formatINR(cents: number) {
  return `₹${(cents / 100).toLocaleString("en-IN")}`;
}

function featurePayload(form: FeatureForm) {
  return {
    key: form.key,
    name: form.name,
    description: form.description,
    priceCents: Math.round(Number(form.priceRupees || "0") * 100),
    active: form.active,
    sortOrder: Number(form.sortOrder || "0"),
  };
}

function planPayload(form: PlanForm) {
  return {
    key: form.key,
    name: form.name,
    description: form.description,
    priceCents: Math.round(Number(form.priceRupees || "0") * 100),
    maxDurationHours: Number(form.maxDurationHours || "1"),
    maxWaves: Number(form.maxWaves || "0"),
    maxInstances: Number(form.maxInstances || "0"),
    maxTeamSize: Number(form.maxTeamSize || "1"),
    subdomainEnabled: form.subdomainEnabled,
    badge: form.badge,
    isPopular: form.isPopular,
    active: form.active,
    sortOrder: Number(form.sortOrder || "0"),
    includedFeatureIds: form.includedFeatureIds,
  };
}

export function HostSettingsPanel() {
  const [settings, setSettings] = useState<HostSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [featureForm, setFeatureForm] = useState<FeatureForm>(emptyFeatureForm);
  const [planForm, setPlanForm] = useState<PlanForm>(emptyPlanForm);
  const [instructions, setInstructions] = useState("");
  const [qrFile, setQrFile] = useState<File | null>(null);
  const [qrPreviewUrl, setQrPreviewUrl] = useState<string | null>(null);
  const [qrError, setQrError] = useState<string | null>(null);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.get("/api/admin/host-settings");
      const data: HostSettings = {
        plans: Array.isArray(res.data?.plans) ? res.data.plans : [],
        features: Array.isArray(res.data?.features) ? res.data.features : [],
        payment: res.data?.payment || { instructions: "", hasQr: false },
      };
      setSettings(data);
      setInstructions(data.payment?.instructions || "");
    } catch (err: any) {
      setError(err.response?.data?.message || err.message || "Failed to load host settings");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const runSave = async (fn: () => Promise<{ message?: string } | void>) => {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fn();
      if (res && res.message) setNotice(res.message);
      await loadSettings();
    } catch (err: any) {
      setError(err.response?.data?.message || err.message || "Failed to save settings");
    } finally {
      setSaving(false);
    }
  };

  const saveFeature = () =>
    runSave(async () => {
      const payload = featurePayload(featureForm);
      const res = featureForm.id
        ? await apiClient.put(`/api/admin/host-features/${featureForm.id}`, payload)
        : await apiClient.post("/api/admin/host-features", payload);
      setFeatureForm(emptyFeatureForm());
      return { message: res.data?.message || "Feature saved" };
    });

  const toggleFeature = (feature: Feature) =>
    runSave(async () => {
      const res = await apiClient.put(`/api/admin/host-features/${feature.id}`, {
        key: feature.key,
        name: feature.name,
        description: feature.description,
        priceCents: feature.priceCents,
        active: !feature.active,
        sortOrder: feature.sortOrder,
      });
      return { message: res.data?.message || "Feature updated" };
    });

  const savePlan = () =>
    runSave(async () => {
      const payload = planPayload(planForm);
      const res = planForm.id
        ? await apiClient.put(`/api/admin/host-plans/${planForm.id}`, payload)
        : await apiClient.post("/api/admin/host-plans", payload);
      setPlanForm(emptyPlanForm());
      return { message: res.data?.message || "Plan saved" };
    });

  const togglePlan = (plan: Plan) =>
    runSave(async () => {
      const res = await apiClient.put(`/api/admin/host-plans/${plan.id}`, {
        key: plan.key,
        name: plan.name,
        description: plan.description,
        priceCents: plan.priceCents,
        maxDurationHours: plan.maxDurationHours,
        maxWaves: plan.maxWaves,
        maxInstances: plan.maxInstances,
        maxTeamSize: plan.maxTeamSize,
        subdomainEnabled: plan.subdomainEnabled,
        badge: plan.badge,
        isPopular: plan.isPopular,
        active: !plan.active,
        sortOrder: plan.sortOrder,
        includedFeatureIds: plan.includedFeatureIds,
      });
      return { message: res.data?.message || "Plan updated" };
    });

  const savePayment = () =>
    runSave(async () => {
      const res = await apiClient.put("/api/admin/host-payment-settings", { instructions });
      return { message: res.data?.message || "Payment settings updated" };
    });

  const uploadQr = () =>
    runSave(async () => {
      if (!qrFile) throw new Error("Choose a PNG, JPEG or WebP QR image first");
      const formData = new FormData();
      formData.append("file", qrFile);
      const res = await apiClient.post("/api/admin/host-payment-qr", formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      setQrFile(null);
      return { message: res.data?.message || "Payment QR uploaded" };
    });

  // Load the configured QR through the authenticated admin endpoint (it is not publicly served).
  useEffect(() => {
    const hasQr = settings?.payment?.hasQr;
    if (!hasQr) {
      setQrPreviewUrl(null);
      return;
    }
    let cancelled = false;
    let objectUrl: string | null = null;
    apiClient
      .get("/api/admin/host-payment-qr", { responseType: "blob" })
      .then((res) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(res.data);
        setQrPreviewUrl(objectUrl);
        setQrError(null);
      })
      .catch(() => {
        if (!cancelled) {
          setQrPreviewUrl(null);
          setQrError("Could not load the configured QR image.");
        }
      });
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [settings?.payment?.hasQr, settings?.payment?.qrUpdatedAt]);

  return (
    <details className="rounded-lg border border-line bg-surface">
      <summary className="cursor-pointer list-none px-4 py-3 text-sm font-medium text-fg">
        Hosting plans, features & payment settings
        <span className="ml-2 text-xs font-normal text-fg-3">
          {settings ? `${settings.plans.length} plans · ${settings.features.length} features · ${settings.payment?.hasQr ? "QR configured" : "no QR"}` : "configuration"}
        </span>
      </summary>
      <div className="space-y-5 border-t border-line px-4 py-4">
        {notice && (
          <InlineAlert tone="ok" live action={<button type="button" onClick={() => setNotice(null)} className="text-xs underline">Dismiss</button>}>
            {notice}
          </InlineAlert>
        )}
        {error && <InlineAlert tone="bad" live>{error}</InlineAlert>}
        {loading && !settings ? (
          <p className="text-sm text-fg-2">Loading host settings…</p>
        ) : settings ? (
          <>
            <section className="space-y-3">
              <h3 className="text-sm font-semibold text-fg">Payment instructions & QR</h3>
              <Field label="Payment instructions" hint="Shown only to the host after approval.">
                <Textarea rows={4} value={instructions} onChange={(e) => setInstructions(e.target.value)} maxLength={4000} />
              </Field>
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="secondary" size="sm" onClick={savePayment} disabled={saving}>Save instructions</Button>
              </div>
              <div className="rounded-md border border-line bg-canvas p-3">
                <p className="text-sm font-medium text-fg">Payment QR</p>
                <p className="mt-0.5 text-xs text-fg-2">PNG, JPEG or WebP only. SVG/HTML is rejected. Stored privately, never in public static files.</p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => setQrFile(e.target.files?.[0] || null)}
                    className="text-xs text-fg-2"
                  />
                  <Button variant="secondary" size="sm" onClick={uploadQr} disabled={saving || !qrFile}>Upload QR</Button>
                </div>
                {qrError && <p className="mt-2 text-xs text-bad">{qrError}</p>}
                {qrPreviewUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={qrPreviewUrl} alt="Configured payment QR" className="mt-3 h-40 w-40 rounded border border-line bg-white object-contain p-2" />
                ) : (
                  <p className="mt-2 text-xs text-fg-3">{settings.payment?.hasQr ? "QR configured" : "No QR configured"}</p>
                )}
              </div>
            </section>

            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-fg">Features</h3>
                {featureForm.id && (
                  <Button variant="ghost" size="sm" onClick={() => setFeatureForm(emptyFeatureForm())}>Cancel edit</Button>
                )}
              </div>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
                <Field label="Name"><Input value={featureForm.name} onChange={(e) => setFeatureForm({ ...featureForm, name: e.target.value })} /></Field>
                <Field label="Key"><Input value={featureForm.key} onChange={(e) => setFeatureForm({ ...featureForm, key: e.target.value })} placeholder="auto from name" /></Field>
                <Field label="Price (₹)"><Input type="number" min={0} value={featureForm.priceRupees} onChange={(e) => setFeatureForm({ ...featureForm, priceRupees: e.target.value })} /></Field>
                <Field label="Sort order"><Input type="number" value={featureForm.sortOrder} onChange={(e) => setFeatureForm({ ...featureForm, sortOrder: e.target.value })} /></Field>
                <Field label="Description"><Input value={featureForm.description} onChange={(e) => setFeatureForm({ ...featureForm, description: e.target.value })} /></Field>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-2 text-sm text-fg-2">
                  <input type="checkbox" checked={featureForm.active} onChange={(e) => setFeatureForm({ ...featureForm, active: e.target.checked })} />
                  Active
                </label>
                <Button size="sm" onClick={saveFeature} disabled={saving}>{featureForm.id ? "Save feature" : "Add feature"}</Button>
              </div>
              <div className="overflow-x-auto rounded-md border border-line">
                <table className="w-full text-left text-sm">
                  <thead className="bg-canvas text-xs text-fg-3">
                    <tr>
                      <th className="px-3 py-2 font-medium">Feature</th>
                      <th className="px-3 py-2 font-medium">Key</th>
                      <th className="px-3 py-2 font-medium">Price</th>
                      <th className="px-3 py-2 font-medium">Status</th>
                      <th className="px-3 py-2 text-right font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {settings.features.map((feature) => (
                      <tr key={feature.id} className="border-t border-line">
                        <td className="px-3 py-2">
                          <p className="font-medium text-fg">{feature.name}</p>
                          <p className="text-xs text-fg-3">{feature.description || "—"}</p>
                        </td>
                        <td className="px-3 py-2 font-mono text-xs text-fg-2">{feature.key}</td>
                        <td className="px-3 py-2 font-mono tabular-nums">{formatINR(feature.priceCents)}</td>
                        <td className="px-3 py-2"><Badge tone={feature.active ? "ok" : "neutral"}>{feature.active ? "Active" : "Inactive"}</Badge></td>
                        <td className="px-3 py-2 text-right">
                          <div className="flex justify-end gap-1">
                            <Button variant="ghost" size="sm" onClick={() => setFeatureForm({
                              id: feature.id,
                              key: feature.key,
                              name: feature.name,
                              description: feature.description,
                              priceRupees: String(feature.priceCents / 100),
                              active: feature.active,
                              sortOrder: String(feature.sortOrder),
                            })}>Edit</Button>
                            <Button variant="secondary" size="sm" onClick={() => toggleFeature(feature)} disabled={saving}>
                              {feature.active ? "Deactivate" : "Activate"}
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-fg">Plans</h3>
                {planForm.id && (
                  <Button variant="ghost" size="sm" onClick={() => setPlanForm(emptyPlanForm())}>Cancel edit</Button>
                )}
              </div>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                <Field label="Name"><Input value={planForm.name} onChange={(e) => setPlanForm({ ...planForm, name: e.target.value })} /></Field>
                <Field label="Key"><Input value={planForm.key} onChange={(e) => setPlanForm({ ...planForm, key: e.target.value })} placeholder="auto from name" /></Field>
                <Field label="Price (₹)"><Input type="number" min={0} value={planForm.priceRupees} onChange={(e) => setPlanForm({ ...planForm, priceRupees: e.target.value })} /></Field>
                <Field label="Badge"><Input value={planForm.badge} onChange={(e) => setPlanForm({ ...planForm, badge: e.target.value })} /></Field>
                <Field label="Max duration (h)"><Input type="number" min={1} value={planForm.maxDurationHours} onChange={(e) => setPlanForm({ ...planForm, maxDurationHours: e.target.value })} /></Field>
                <Field label="Max waves"><Input type="number" min={0} value={planForm.maxWaves} onChange={(e) => setPlanForm({ ...planForm, maxWaves: e.target.value })} /></Field>
                <Field label="Max instances"><Input type="number" min={0} value={planForm.maxInstances} onChange={(e) => setPlanForm({ ...planForm, maxInstances: e.target.value })} /></Field>
                <Field label="Max team size"><Input type="number" min={1} value={planForm.maxTeamSize} onChange={(e) => setPlanForm({ ...planForm, maxTeamSize: e.target.value })} /></Field>
                <Field label="Sort order"><Input type="number" value={planForm.sortOrder} onChange={(e) => setPlanForm({ ...planForm, sortOrder: e.target.value })} /></Field>
                <Field label="Description" className="sm:col-span-2 lg:col-span-3"><Input value={planForm.description} onChange={(e) => setPlanForm({ ...planForm, description: e.target.value })} /></Field>
              </div>
              <div className="flex flex-wrap gap-3 text-sm text-fg-2">
                <label className="flex items-center gap-2"><input type="checkbox" checked={planForm.subdomainEnabled} onChange={(e) => setPlanForm({ ...planForm, subdomainEnabled: e.target.checked })} /> Custom subdomain</label>
                <label className="flex items-center gap-2"><input type="checkbox" checked={planForm.isPopular} onChange={(e) => setPlanForm({ ...planForm, isPopular: e.target.checked })} /> Popular</label>
                <label className="flex items-center gap-2"><input type="checkbox" checked={planForm.active} onChange={(e) => setPlanForm({ ...planForm, active: e.target.checked })} /> Active</label>
              </div>
              <div>
                <p className="text-xs font-medium text-fg-2">Included features</p>
                <div className="mt-1 flex flex-wrap gap-2">
                  {settings.features.map((feature) => {
                    const checked = planForm.includedFeatureIds.includes(feature.id);
                    return (
                      <label key={feature.id} className="flex items-center gap-1.5 rounded border border-line bg-canvas px-2 py-1 text-xs text-fg-2">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => setPlanForm({
                            ...planForm,
                            includedFeatureIds: e.target.checked
                              ? [...planForm.includedFeatureIds, feature.id]
                              : planForm.includedFeatureIds.filter((id) => id !== feature.id),
                          })}
                        />
                        {feature.name} {feature.active ? "" : "(inactive)"}
                      </label>
                    );
                  })}
                </div>
              </div>
              <Button size="sm" onClick={savePlan} disabled={saving}>{planForm.id ? "Save plan" : "Add plan"}</Button>
              <div className="overflow-x-auto rounded-md border border-line">
                <table className="w-full text-left text-sm">
                  <thead className="bg-canvas text-xs text-fg-3">
                    <tr>
                      <th className="px-3 py-2 font-medium">Plan</th>
                      <th className="px-3 py-2 font-medium">Price</th>
                      <th className="px-3 py-2 font-medium">Limits</th>
                      <th className="px-3 py-2 font-medium">Status</th>
                      <th className="px-3 py-2 text-right font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {settings.plans.map((plan) => (
                      <tr key={plan.id} className="border-t border-line">
                        <td className="px-3 py-2">
                          <p className="font-medium text-fg">{plan.name}</p>
                          <p className="font-mono text-xs text-fg-3">{plan.key}</p>
                        </td>
                        <td className="px-3 py-2 font-mono tabular-nums">{formatINR(plan.priceCents)}</td>
                        <td className="px-3 py-2 text-xs text-fg-2">
                          {plan.maxDurationHours}h · {plan.maxWaves} waves · {plan.maxInstances} instances · team {plan.maxTeamSize}
                        </td>
                        <td className="px-3 py-2"><Badge tone={plan.active ? "ok" : "neutral"}>{plan.active ? "Active" : "Inactive"}</Badge></td>
                        <td className="px-3 py-2 text-right">
                          <div className="flex justify-end gap-1">
                            <Button variant="ghost" size="sm" onClick={() => setPlanForm({
                              id: plan.id,
                              key: plan.key,
                              name: plan.name,
                              description: plan.description,
                              priceRupees: String(plan.priceCents / 100),
                              maxDurationHours: String(plan.maxDurationHours),
                              maxWaves: String(plan.maxWaves),
                              maxInstances: String(plan.maxInstances),
                              maxTeamSize: String(plan.maxTeamSize),
                              subdomainEnabled: plan.subdomainEnabled,
                              badge: plan.badge,
                              isPopular: plan.isPopular,
                              active: plan.active,
                              sortOrder: String(plan.sortOrder),
                              includedFeatureIds: plan.includedFeatureIds,
                            })}>Edit</Button>
                            <Button variant="secondary" size="sm" onClick={() => togglePlan(plan)} disabled={saving}>
                              {plan.active ? "Deactivate" : "Activate"}
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        ) : null}
      </div>
    </details>
  );
}
