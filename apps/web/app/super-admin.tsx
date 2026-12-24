"use client";
/** Super Admin workspace + AI Model Studio. Rendered only for super_admin
 * (page.tsx guards the section; backend independently enforces it —
 * platform_administrator must be denied by the API). All statistics and
 * job/model states come from live backend responses; panels degrade to
 * empty states on error instead of inventing numbers. */
import { useCallback, useEffect, useRef, useState } from "react";
import type { ApiClient } from "@chiya/api-client";
import type {
  ModelCard, RegisteredModel, Role, SuperAdminOverview, TrainingDataset,
  TrainingJob, User,
} from "@chiya/shared-types";
import { createTranslator } from "@chiya/i18n";

type T = ReturnType<typeof createTranslator>;
const show = (v: unknown) => (v === null || v === undefined || v === "" ? "—" : String(v));
const pick = (obj: Record<string, unknown> | null | undefined, keys: string[]) => {
  if (!obj) return undefined;
  for (const k of keys) if (obj[k] !== null && obj[k] !== undefined) return obj[k];
  const counts = obj.counts as Record<string, unknown> | undefined;
  if (counts) for (const k of keys) if (counts[k] != null) return counts[k];
  return undefined;
};
const ROLES: Role[] = ["farmer", "farm_manager", "agricultural_expert",
  "agricultural_administrator", "iot_administrator", "platform_administrator", "super_admin"];
const ARCHITECTURES = ["custom_cnn", "mobilenetv3", "efficientnet",
  "logistic_regression", "random_forest", "gradient_boosting"];
const TASK_TYPES = ["tea_leaf_disease", "pest_identification", "soil_nutrient",
  "soil_moisture_forecast", "yield_forecast", "sensor_anomaly", "disease_risk"];

export function SuperAdminSection(props: {
  t: T; api: ApiClient; currentUser: User | null;
  setError: (s: string) => void; setMessage: (s: string) => void;
  fail: (err: unknown) => void;
  fmtNum: (n: number) => string; fmtDate: (v?: string | null) => string;
  setConfirmAction: (a: { textKey: string; run: () => void } | null) => void;
}) {
  const { t, api, fail, fmtNum, fmtDate } = props;
  const [overview, setOverview] = useState<SuperAdminOverview | null>(null);
  const [aiOverview, setAiOverview] = useState<Record<string, unknown> | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [datasets, setDatasets] = useState<TrainingDataset[]>([]);
  const [jobs, setJobs] = useState<TrainingJob[]>([]);
  const [models, setModels] = useState<RegisteredModel[]>([]);
  const [card, setCard] = useState<ModelCard | null>(null);
  const [validation, setValidation] = useState<Record<string, unknown> | null>(null);
  const [ds, setDs] = useState({ name: "", crop: "tea", task_type: "tea_leaf_disease",
    source: "", licence: "", commercial_use: false });
  const [job, setJob] = useState({ dataset_id: "", architecture: "custom_cnn",
    task_type: "tea_leaf_disease", epochs: "10", batch_size: "32",
    learning_rate: "0.001", seed: "42" });
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const loadAll = useCallback(async () => {
    const settled = await Promise.allSettled([
      api.superAdminOverview(), api.superAdminAiOverview(), api.superAdminUsers(),
      api.listTrainingDatasets(), api.listTrainingJobs(), api.listRegisteredModels(),
    ]);
    const [ov, ai, us, dt, jb, md] = settled;
    if (ov.status === "fulfilled") setOverview(ov.value);
    if (ai.status === "fulfilled") setAiOverview(ai.value);
    if (us.status === "fulfilled") setUsers(us.value);
    if (dt.status === "fulfilled") setDatasets(dt.value);
    if (jb.status === "fulfilled") setJobs(jb.value);
    if (md.status === "fulfilled") setModels(md.value);
    if (settled.every((r) => r.status === "rejected")) fail((settled[0] as PromiseRejectedResult).reason);
  }, [api, fail]);

  useEffect(() => { void loadAll(); }, [loadAll]);

  // Poll while any training job is active; stop when none are.
  const hasActiveJob = jobs.some((j) =>
    ["queued", "validating", "preparing", "training", "evaluating", "running"].includes(String(j.status)));
  useEffect(() => {
    if (!hasActiveJob) return;
    pollRef.current = setInterval(() => {
      api.listTrainingJobs().then(setJobs).catch(() => undefined);
    }, 5000);
    return () => { if (pollRef.current) clearInterval(pollRef.current); };
  }, [api, hasActiveJob]);

  const act = async (fn: () => Promise<unknown>) => {
    props.setError("");
    try { await fn(); props.setMessage(t("common.success_saved")); void loadAll(); }
    catch (err) { fail(err); }
  };
  const field = (id: string, label: string, value: string,
    set: (v: string) => void, type = "text") => (
    <div className="field"><label htmlFor={id}>{label}</label>
      <input id={id} className="input" type={type} value={value}
        onChange={(e) => set(e.target.value)} /></div>
  );
  const select = (id: string, label: string, value: string,
    set: (v: string) => void, options: string[]) => (
    <div className="field"><label htmlFor={id}>{label}</label>
      <select id={id} className="input" value={value} onChange={(e) => set(e.target.value)}>
        {options.map((o) => <option key={o} value={o}>{o}</option>)}
      </select></div>
  );
  const stat = (labelKey: string, value: unknown) => (
    <div key={labelKey} className="card">
      <p className="muted text-sm">{t(labelKey)}</p>
      <p className="mt-1 text-3xl font-extrabold">
        {typeof value === "number" ? fmtNum(value) : show(value)}</p>
    </div>
  );
  const ov = (overview ?? {}) as Record<string, unknown>;
  const byRole = (ov.by_role ?? {}) as Record<string, unknown>;
  const roleCount = (role: string, keys: string[]) => pick(ov, keys) ?? byRole[role];
  const health = ov.system_health ?? ov.health;
  const recent = (ov.recent_activity ?? ov.recent_security_events ?? []) as Record<string, unknown>[];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-3xl font-extrabold">👑 {t("superadmin.title")}</h2>
        <p className="muted">{t("superadmin.intro")}</p>
        <button type="button" className="btn btn-soft mt-3" onClick={() => void loadAll()}>
          {t("common.refresh")}</button>
      </div>

      <section aria-label={t("superadmin.overview")}>
        <h3 className="text-xl font-bold">{t("superadmin.overview")}</h3>
        <div className="mt-3 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {stat("superadmin.total_users", pick(ov, ["total_users", "users"]))}
          {stat("role.farmer", roleCount("farmer", ["active_farmers", "farmers"]))}
          {stat("role.farm_manager", roleCount("farm_manager", ["farm_managers"]))}
          {stat("role.agricultural_expert", roleCount("agricultural_expert", ["agricultural_experts", "experts"]))}
          {stat("role.agricultural_administrator", roleCount("agricultural_administrator", ["agricultural_administrators"]))}
          {stat("role.iot_administrator", roleCount("iot_administrator", ["iot_administrators"]))}
          {stat("role.platform_administrator", roleCount("platform_administrator", ["platform_administrators"]))}
          {stat("role.super_admin", roleCount("super_admin", ["super_admins"]))}
          {stat("superadmin.active_farms", pick(ov, ["active_farms", "farms"]))}
          {stat("superadmin.plots", pick(ov, ["registered_plots", "plots"]))}
          {stat("superadmin.devices", pick(ov, ["registered_devices", "devices"]))}
          {stat("superadmin.online_devices", pick(ov, ["online_devices"]))}
          {stat("superadmin.offline_devices", pick(ov, ["offline_devices"]))}
          {stat("superadmin.diagnoses", pick(ov, ["ai_diagnoses", "diagnoses"]))}
          {stat("superadmin.datasets", pick(ov, ["datasets"]) ?? pick(aiOverview, ["datasets", "total_datasets"]))}
          {stat("superadmin.models", pick(ov, ["models"]) ?? pick(aiOverview, ["models", "available_models"]))}
          {stat("superadmin.active_training", pick(ov, ["active_training_jobs"]) ?? pick(aiOverview, ["active_training_jobs"]))}
        </div>
        <div className="card mt-4">
          <p>{t("superadmin.system_health")}: <span className="pill">
            {typeof health === "string" ? health : show((health as Record<string, unknown>)?.status)}</span></p>
          <h4 className="mt-4 font-bold">{t("superadmin.recent_activity")}</h4>
          {recent.length === 0 ? <p className="muted mt-2">{t("common.empty")}</p>
            : <ul className="mt-2 space-y-1">{recent.slice(0, 8).map((r, i) => (
              <li key={i}>{show(r.action ?? r.type)} — {show(r.summary ?? r.description)}
                {" "}<span className="muted text-sm">{fmtDate(r.created_at as string)}</span></li>))}</ul>}
        </div>
      </section>

      <section className="card" aria-label={t("superadmin.users_roles")}>
        <h3 className="text-xl font-bold">{t("superadmin.users_roles")}</h3>
        <p className="muted text-sm">{t("superadmin.only_super_admin")}</p>
        {users.length === 0 ? <p className="muted mt-3">{t("common.empty")}</p>
          : <ul className="mt-3 space-y-3">{users.map((u) => (
            <li key={u.id} className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">{u.first_name} {u.last_name}</span>
              <span className="muted">{u.email}</span>
              <span className="pill">{t(`role.${u.role}`)}</span>
              <span className={`pill ${u.is_active === false ? "pill-danger" : ""}`}>
                {u.is_active === false ? t("superadmin.suspended") : t("superadmin.active")}</span>
              <label className="sr-only" htmlFor={`role-${u.id}`}>{t("superadmin.change_role")}</label>
              <select id={`role-${u.id}`} className="input" style={{ width: "auto" }} value={u.role}
                onChange={(e) => void act(() => api.superAdminUpdateUserRole(u.id, e.target.value as Role))}>
                {ROLES.map((r) => <option key={r} value={r}>{t(`role.${r}`)}</option>)}
              </select>
              {u.id !== props.currentUser?.id && (
                <button type="button" className="btn btn-soft"
                  onClick={() => void act(() => api.superAdminSetUserActive(u.id, u.is_active === false))}>
                  {u.is_active === false ? t("superadmin.activate") : t("superadmin.suspend")}
                </button>)}
            </li>))}</ul>}
      </section>

      <section aria-label={t("superadmin.model_studio")}>
        <h3 className="text-2xl font-extrabold">🧠 {t("superadmin.model_studio")}</h3>

        <div className="card mt-4">
          <h4 className="text-lg font-bold">{t("superadmin.datasets")}</h4>
          <form className="mt-3 grid gap-3 sm:grid-cols-3" onSubmit={(e) => {
            e.preventDefault();
            void act(() => api.createTrainingDataset({
              name: ds.name, crop: ds.crop, task_type: ds.task_type,
              source: ds.source || undefined, licence: ds.licence || undefined,
              license: ds.licence || undefined, commercial_use: ds.commercial_use,
            }));
          }}>
            {field("ds-name", t("superadmin.dataset_name"), ds.name, (v) => setDs({ ...ds, name: v }))}
            {field("ds-crop", t("superadmin.crop"), ds.crop, (v) => setDs({ ...ds, crop: v }))}
            {select("ds-task", t("superadmin.task_type"), ds.task_type,
              (v) => setDs({ ...ds, task_type: v }), TASK_TYPES)}
            {field("ds-source", t("superadmin.source"), ds.source, (v) => setDs({ ...ds, source: v }))}
            {field("ds-licence", t("superadmin.licence"), ds.licence, (v) => setDs({ ...ds, licence: v }))}
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={ds.commercial_use}
                onChange={(e) => setDs({ ...ds, commercial_use: e.target.checked })} />
              {t("superadmin.commercial_use")}</label>
            <button type="submit" className="btn">{t("superadmin.register_dataset")}</button>
            <label className="btn btn-soft">{t("superadmin.upload_dataset")}
              <input type="file" className="sr-only" accept=".zip,.csv,.json,.jsonl,.parquet"
                onChange={(e) => { const f = e.target.files?.[0]; if (!f) return;
                  void act(() => api.uploadTrainingDataset(f, {
                    name: ds.name, crop: ds.crop, task_type: ds.task_type,
                    source: ds.source, licence: ds.licence })); }} />
            </label>
          </form>
          {datasets.length === 0 ? <p className="muted mt-3">{t("common.empty")}</p>
            : <ul className="mt-3 space-y-2">{datasets.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">{show(d.name)}</span>
                <span className="pill">{show(d.task_type)}</span>
                <span>{show(d.crop)}</span>
                <span>{t("superadmin.version")} {show(d.version)}</span>
                <span>{t("superadmin.samples")}: {show(d.sample_count ?? d.num_samples)}</span>
                <span>{t("superadmin.classes")}: {show(d.class_count ?? d.num_classes)}</span>
                <span className="muted">{show(d.licence ?? d.license)}</span>
                <span className="pill pill-warn">{show(d.validation_status ?? d.status)}</span>
                <button type="button" className="btn btn-soft" onClick={async () => {
                  try { setValidation(await api.validateTrainingDataset(d.id)); void loadAll(); }
                  catch (err) { fail(err); }
                }}>{t("superadmin.validate")}</button>
              </li>))}</ul>}
          {validation && <pre className="mt-3 overflow-x-auto text-sm">
            {JSON.stringify(validation, null, 2)}</pre>}
        </div>

        <div className="card mt-4">
          <h4 className="text-lg font-bold">{t("superadmin.training_jobs")}</h4>
          <form className="mt-3 grid gap-3 sm:grid-cols-4" onSubmit={(e) => {
            e.preventDefault();
            void act(() => api.createTrainingJob({
              dataset_id: job.dataset_id || datasets[0]?.id,
              architecture: job.architecture, task_type: job.task_type,
              epochs: Number(job.epochs), batch_size: Number(job.batch_size),
              learning_rate: Number(job.learning_rate), seed: Number(job.seed),
              random_seed: Number(job.seed),
            }));
          }}>
            <div className="field"><label htmlFor="job-dataset">{t("superadmin.datasets")}</label>
              <select id="job-dataset" className="input" value={job.dataset_id}
                onChange={(e) => setJob({ ...job, dataset_id: e.target.value })}>
                <option value="">{t("common.select")}</option>
                {datasets.map((d) => <option key={d.id} value={d.id}>{show(d.name)}</option>)}
              </select></div>
            {select("job-arch", t("superadmin.architecture"), job.architecture,
              (v) => setJob({ ...job, architecture: v }), ARCHITECTURES)}
            {select("job-task", t("superadmin.task_type"), job.task_type,
              (v) => setJob({ ...job, task_type: v }), TASK_TYPES)}
            {field("job-epochs", t("superadmin.epochs"), job.epochs, (v) => setJob({ ...job, epochs: v }), "number")}
            {field("job-batch", t("superadmin.batch_size"), job.batch_size, (v) => setJob({ ...job, batch_size: v }), "number")}
            {field("job-lr", t("superadmin.learning_rate"), job.learning_rate, (v) => setJob({ ...job, learning_rate: v }), "number")}
            {field("job-seed", t("superadmin.seed"), job.seed, (v) => setJob({ ...job, seed: v }), "number")}
            <button type="submit" className="btn">{t("superadmin.start_training")}</button>
          </form>
          {jobs.length === 0 ? <p className="muted mt-3">{t("common.empty")}</p>
            : <ul className="mt-3 space-y-3">{jobs.map((j) => {
              const pct = j.progress != null
                ? Math.round(j.progress <= 1 ? j.progress * 100 : j.progress) : null;
              return (
              <li key={j.id}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold">{show(j.architecture)}</span>
                  <span className="pill">{show(j.task_type)}</span>
                  <span className={`pill ${j.status === "failed" ? "pill-danger"
                    : j.status === "completed" ? "" : "pill-warn"}`}>{show(j.status)}</span>
                  {j.current_epoch != null && <span>{t("superadmin.epochs")}: {j.current_epoch}
                    {j.epochs != null ? `/${j.epochs}` : ""}</span>}
                  {(j.training_loss ?? j.loss) != null &&
                    <span>loss {show(j.training_loss ?? j.loss)}</span>}
                  <span className="muted text-sm">{fmtDate(j.created_at)}</span>
                  {["queued", "validating", "preparing", "training", "evaluating", "running"]
                    .includes(String(j.status)) && (
                    <button type="button" className="btn btn-soft"
                      onClick={() => void act(() => api.cancelTrainingJob(j.id))}>
                      {t("superadmin.cancel_job")}</button>)}
                  {j.status === "failed" && (
                    <button type="button" className="btn btn-soft"
                      onClick={() => void act(() => api.retryTrainingJob(j.id))}>
                      {t("superadmin.retry_job")}</button>)}
                </div>
                {pct != null && (
                  <div className="mt-1" role="progressbar" aria-valuenow={pct}
                    aria-valuemin={0} aria-valuemax={100} aria-label={t("superadmin.progress")}>
                    <div style={{ height: 8, borderRadius: 999, background: "var(--line)" }}>
                      <div style={{ height: 8, borderRadius: 999, width: `${pct}%`,
                        background: "var(--primary, #1e7a3a)" }} />
                    </div><span className="muted text-sm">{pct}%</span>
                  </div>)}
                {(j.failure_reason ?? j.error) &&
                  <p className="error-text">{show(j.failure_reason ?? j.error)}</p>}
                {j.logs != null && <details className="mt-1">
                  <summary>{t("superadmin.logs")}</summary>
                  <pre className="overflow-x-auto text-sm">
                    {Array.isArray(j.logs) ? j.logs.join("\n") : String(j.logs)}</pre>
                </details>}
              </li>); })}</ul>}
        </div>

        <div className="card mt-4">
          <h4 className="text-lg font-bold">{t("superadmin.models")}</h4>
          {models.length === 0 ? <p className="muted mt-3">{t("common.empty")}</p>
            : <ul className="mt-3 space-y-3">{models.map((m) => (
              <li key={m.id}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold">{show(m.name)}</span>
                  <span className="pill">{show(m.task_type ?? m.task)}</span>
                  <span>{show(m.architecture)}</span>
                  <span>{t("superadmin.version")} {show(m.version)}</span>
                  <span className="pill pill-warn">
                    {show(m.deployment_status ?? m.approval_status ?? m.status)}</span>
                  <span className="muted">{show(m.licence ?? m.license)}</span>
                </div>
                {m.metrics != null && <p className="muted mt-1 text-sm">
                  {t("superadmin.metrics")}: {JSON.stringify(m.metrics)}</p>}
                <div className="mt-2 flex flex-wrap gap-2">
                  <button type="button" className="btn btn-soft"
                    onClick={() => void act(() => api.approveModel(m.id))}>{t("superadmin.approve")}</button>
                  <button type="button" className="btn btn-soft"
                    onClick={() => void act(() => api.rejectModel(m.id))}>{t("superadmin.reject")}</button>
                  <button type="button" className="btn btn-soft"
                    onClick={() => void act(() => api.deployModel(m.id, "staging"))}>
                    {t("superadmin.deploy_staging")}</button>
                  <button type="button" className="btn"
                    onClick={() => props.setConfirmAction({
                      textKey: "superadmin.confirm_production",
                      run: () => void act(() => api.deployModel(m.id, "production")),
                    })}>{t("superadmin.deploy_production")}</button>
                  <button type="button" className="btn btn-soft"
                    onClick={() => void act(() => api.rollbackModel(m.id))}>{t("superadmin.rollback")}</button>
                  <button type="button" className="btn btn-soft"
                    onClick={() => void act(() => api.archiveModel(m.id))}>{t("superadmin.archive")}</button>
                  <button type="button" className="btn btn-soft" onClick={async () => {
                    try { setCard(await api.modelCard(m.id)); }
                    catch {
                      setCard(typeof m.model_card === "object" && m.model_card
                        ? (m.model_card as ModelCard)
                        : { name: m.name, metrics: m.metrics ?? undefined,
                            limitations: m.limitations ?? undefined,
                            licence: m.licence ?? m.license ?? undefined });
                    }
                  }}>{t("superadmin.model_card")}</button>
                </div>
              </li>))}</ul>}
          {card && (
            <div className="mt-4" aria-label={t("superadmin.model_card")}>
              <h5 className="font-bold">{t("superadmin.model_card")}: {show(card.name)}</h5>
              <ul className="mt-2 space-y-1">
                <li>{t("superadmin.intended_use")}: {show(card.intended_use)}</li>
                <li>{t("superadmin.classes")}: {show(card.supported_classes?.join(", "))}</li>
                <li>{t("superadmin.licence")}: {show(card.licence ?? card.license)}</li>
                <li>{t("superadmin.metrics")}: {card.metrics ? JSON.stringify(card.metrics) : "—"}</li>
                <li>{t("superadmin.limitations")}: {Array.isArray(card.limitations)
                  ? card.limitations.join("; ") : show(card.limitations)}</li>
                <li>{t("common.status")}: {show(card.deployment_status)}</li>
              </ul>
              <button type="button" className="btn btn-soft mt-2" onClick={() => setCard(null)}>
                {t("common.close")}</button>
            </div>)}
        </div>
      </section>
    </div>
  );
}
