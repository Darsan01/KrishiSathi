"use client";
/** Advanced agricultural intelligence panels. Honest states only:
 * satellite not-configured, disease risk != diagnosis, irrigation
 * recommendation-only by default, no invented yield forecast. */
import { useCallback, useEffect, useState } from "react";
import type { ApiClient } from "@chiya/api-client";
import type {
  DiseaseRisk, Farm, GisSummary, IrrigationRecord, IrrigationRecommendation,
  Plot, RelayStatus, SatelliteObservation, SatelliteStatus, SatelliteTrend,
  SoilLabCompare, SoilLabReport, YieldAnalytics,
} from "@chiya/shared-types";
import { createTranslator } from "@chiya/i18n";

type T = ReturnType<typeof createTranslator>;
type Fail = (err: unknown) => void;
const num = (v: string) => (v.trim() === "" ? undefined : Number(v));
const show = (v: unknown) => (v === null || v === undefined || v === "" ? "—" : String(v));

export function AdvancedSection(props: {
  t: T; api: ApiClient; farms: Farm[]; plots: Plot[];
  selectedFarmId: string; setSelectedFarmId: (s: string) => void;
  setError: (s: string) => void; setMessage: (s: string) => void; fail: Fail;
  fmtNum: (n: number) => string; fmtDate: (v?: string | null) => string;
}) {
  const { t, api, farms, plots, fail, fmtNum, fmtDate } = props;
  const farmPlots = plots.filter((p) => !props.selectedFarmId || p.farm_id === props.selectedFarmId);
  const [plotId, setPlotId] = useState("");
  const [labReports, setLabReports] = useState<SoilLabReport[]>([]);
  const [labCompare, setLabCompare] = useState<SoilLabCompare | null>(null);
  const [lab, setLab] = useState({ lab_name: "", sample_date: "", depth_cm: "", ph: "", organic_matter_percent: "", nitrogen: "", phosphorus: "", potassium: "", ec: "" });
  const [geojson, setGeojson] = useState("");
  const [gis, setGis] = useState<GisSummary | null>(null);
  const [satStatus, setSatStatus] = useState<SatelliteStatus | null>(null);
  const [observations, setObservations] = useState<SatelliteObservation[]>([]);
  const [trend, setTrend] = useState<SatelliteTrend | null>(null);
  const [obs, setObs] = useState({ observed_at: "", ndvi: "", ndmi: "", cloud_cover_percent: "" });
  const [risk, setRisk] = useState<DiseaseRisk | null>(null);
  const [irrRec, setIrrRec] = useState<IrrigationRecommendation | null>(null);
  const [irrRecords, setIrrRecords] = useState<IrrigationRecord[]>([]);
  const [relay, setRelay] = useState<RelayStatus | null>(null);
  const [irr, setIrr] = useState({ date: "", water_litres: "", duration_minutes: "", method: "" });
  const [yieldData, setYieldData] = useState<YieldAnalytics | null>(null);

  const loadAll = useCallback(async () => {
    const pid = plotId || undefined;
    const jobs: [Promise<unknown>, (v: never) => void][] = [
      [api.listSoilLabReports(pid), setLabReports],
      [api.satelliteStatus(), setSatStatus],
      [api.listSatelliteObservations(pid), setObservations],
      [api.listIrrigationRecords(pid), setIrrRecords],
      [api.relayStatus(pid), setRelay],
      [api.yieldAnalytics(props.selectedFarmId || undefined), setYieldData],
    ];
    if (props.selectedFarmId) jobs.push([api.gisFarm(props.selectedFarmId), setGis]);
    if (plotId) {
      jobs.push([api.satelliteTrend(plotId), setTrend]);
      jobs.push([api.diseaseRisk(plotId), setRisk]);
      jobs.push([api.irrigationRecommendation(plotId), setIrrRec]);
    }
    // Each panel fails independently; one missing endpoint must not blank the rest.
    await Promise.allSettled(jobs.map(async ([p, set]) => set((await p) as never)));
  }, [api, plotId, props.selectedFarmId]);

  useEffect(() => { void loadAll(); }, [loadAll]);

  const parseGeo = () => {
    try { return JSON.parse(geojson) as unknown; }
    catch { props.setError(t("advanced.invalid_geojson")); return null; }
  };
  const field = (id: string, label: string, value: string, set: (v: string) => void, type = "text") => (
    <div className="field"><label htmlFor={id}>{label}</label>
      <input id={id} className="input" type={type} value={value} onChange={(e) => set(e.target.value)} /></div>
  );
  const satConfigured = Boolean(satStatus?.configured) || satStatus?.status === "configured"
    || satStatus?.status === "ok" || observations.length > 0;
  const completeness = risk?.completeness ?? risk?.data_completeness;

  return (
    <div className="space-y-6">
      <div><h2 className="text-3xl font-extrabold">{t("advanced.title")}</h2>
        <p className="muted">{t("advanced.intro")}</p></div>
      <div className="card grid gap-4 sm:grid-cols-3">
        <div className="field"><label htmlFor="adv-farm">{t("farm.select_farm")}</label>
          <select id="adv-farm" className="input" value={props.selectedFarmId}
            onChange={(e) => props.setSelectedFarmId(e.target.value)}>
            <option value="">{t("common.select")}</option>
            {farms.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
          </select></div>
        <div className="field"><label htmlFor="adv-plot">{t("advanced.select_plot")}</label>
          <select id="adv-plot" className="input" value={plotId} onChange={(e) => setPlotId(e.target.value)}>
            <option value="">{t("common.select")}</option>
            {farmPlots.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select></div>
        <div className="flex items-end"><button type="button" className="btn" onClick={() => void loadAll()}>
          {t("common.refresh")}</button></div>
      </div>

      <section className="card" aria-label={t("advanced.soil_lab")}>
        <h3 className="text-xl font-bold">{t("advanced.soil_lab")}</h3>
        <p className="muted text-sm">{t("advanced.lab_source_note")}</p>
        <form className="mt-3 grid gap-3 sm:grid-cols-3" onSubmit={async (e) => {
          e.preventDefault(); props.setError("");
          try {
            await api.createSoilLabReport({
              plot_id: plotId || undefined, farm_id: props.selectedFarmId || undefined,
              laboratory_name: lab.lab_name || undefined, lab_name: lab.lab_name || undefined,
              sampled_at: lab.sample_date || undefined, sampling_date: lab.sample_date || undefined,
              depth_cm: num(lab.depth_cm), ph: num(lab.ph),
              organic_matter_percent: num(lab.organic_matter_percent),
              nitrogen: num(lab.nitrogen), phosphorus: num(lab.phosphorus),
              potassium: num(lab.potassium), ec: num(lab.ec),
              source: "laboratory", measurement_source: "laboratory",
            });
            props.setMessage(t("common.success_saved")); void loadAll();
          } catch (err) { fail(err); }
        }}>
          {field("lab-name", t("advanced.lab_name"), lab.lab_name, (v) => setLab({ ...lab, lab_name: v }))}
          {field("lab-date", t("advanced.sample_date"), lab.sample_date, (v) => setLab({ ...lab, sample_date: v }), "date")}
          {field("lab-depth", t("advanced.depth_cm"), lab.depth_cm, (v) => setLab({ ...lab, depth_cm: v }), "number")}
          {field("lab-ph", "pH", lab.ph, (v) => setLab({ ...lab, ph: v }), "number")}
          {field("lab-om", "OM %", lab.organic_matter_percent, (v) => setLab({ ...lab, organic_matter_percent: v }), "number")}
          {field("lab-n", "N", lab.nitrogen, (v) => setLab({ ...lab, nitrogen: v }), "number")}
          {field("lab-p", "P", lab.phosphorus, (v) => setLab({ ...lab, phosphorus: v }), "number")}
          {field("lab-k", "K", lab.potassium, (v) => setLab({ ...lab, potassium: v }), "number")}
          {field("lab-ec", "EC", lab.ec, (v) => setLab({ ...lab, ec: v }), "number")}
          <button type="submit" className="btn">{t("common.save")}</button>
        </form>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <label className="btn btn-soft">{t("advanced.lab_upload")}
            <input type="file" className="sr-only" accept=".pdf,.jpg,.jpeg,.png,.csv"
              onChange={async (e) => { const f = e.target.files?.[0]; if (!f) return;
                try { await api.uploadSoilLabReport(f, plotId || undefined);
                  props.setMessage(t("common.success_saved")); void loadAll(); } catch (err) { fail(err); } }} />
          </label>
          <button type="button" className="btn btn-soft" disabled={!plotId} onClick={async () => {
            try { setLabCompare(await api.soilLabCompare(plotId)); } catch (err) { fail(err); }
          }}>{t("advanced.lab_compare")}</button>
        </div>
        {labReports.length === 0 ? <p className="muted mt-3">{t("common.empty")}</p>
          : <ul className="mt-3 space-y-2">{labReports.map((r) => (
            <li key={r.id} className="flex flex-wrap gap-2">
              <span className="font-semibold">{show(r.laboratory_name ?? r.lab_name)}</span>
              <span>{fmtDate(r.sampled_at ?? r.sampling_date ?? r.sample_date)}</span>
              <span>pH {show(r.ph)}</span><span>OM {show(r.organic_matter_percent)}%</span>
              <span className="pill">{show(r.measurement_source ?? r.source ?? "laboratory")}</span>
            </li>))}</ul>}
        {labCompare && <pre className="mt-3 overflow-x-auto text-sm">{JSON.stringify(labCompare, null, 2)}</pre>}
      </section>

      <section className="card" aria-label={t("advanced.gis")}>
        <h3 className="text-xl font-bold">{t("advanced.gis")}</h3>
        <div className="field mt-3"><label htmlFor="adv-geojson">{t("advanced.geojson")}</label>
          <textarea id="adv-geojson" className="input" rows={4} value={geojson}
            placeholder='{"type":"Polygon","coordinates":[[[85.3,27.7],[85.31,27.7],[85.31,27.71],[85.3,27.7]]]}'
            onChange={(e) => setGeojson(e.target.value)} /></div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" className="btn" disabled={!props.selectedFarmId} onClick={async () => {
            const g = parseGeo(); if (!g) return;
            try { setGis(await api.saveFarmBoundary(props.selectedFarmId, g));
              props.setMessage(t("common.success_saved")); } catch (err) { fail(err); }
          }}>{t("advanced.save_farm_boundary")}</button>
          <button type="button" className="btn btn-soft" disabled={!plotId} onClick={async () => {
            const g = parseGeo(); if (!g) return;
            try { await api.savePlotBoundary(plotId, g);
              props.setMessage(t("common.success_saved")); void loadAll(); } catch (err) { fail(err); }
          }}>{t("advanced.save_plot_boundary")}</button>
        </div>
        <h4 className="mt-4 font-bold">{t("advanced.gis_summary")}</h4>
        {gis ? <ul className="mt-2 space-y-1">
          <li>{t("advanced.area_ha")}: {gis.area_ha != null ? fmtNum(gis.area_ha) : "—"}</li>
          <li>{t("common.status")}: {show(gis.source)} {gis.resolution ? `(${gis.resolution})` : ""}</li>
          {(gis.plots ?? []).map((p, i) => <li key={i}>{show(p.name)} — {show(p.area_ha)} ha</li>)}
        </ul> : <p className="muted mt-2">{t("common.empty")}</p>}
      </section>

      <section className="card" aria-label={t("advanced.satellite")}>
        <h3 className="text-xl font-bold">{t("advanced.satellite")}</h3>
        <p className="muted text-sm">{t("advanced.satellite_note")}</p>
        {!satConfigured && <p className="mt-2"><span className="pill pill-warn">{t("advanced.not_configured")}</span></p>}
        {observations.length === 0 ? <p className="muted mt-3">{t("common.empty")}</p>
          : <ul className="mt-3 space-y-2">{observations.map((o) => (
            <li key={o.id} className="flex flex-wrap gap-2">
              <span>{fmtDate(o.observed_at ?? o.observation_date)}</span>
              <span>NDVI {show(o.ndvi)}</span><span>NDMI {show(o.ndmi)}</span>
              <span>{t("advanced.cloud_cover")}: {show(o.cloud_cover_percent ?? o.cloud_coverage)}</span>
              <span className="muted">{show(o.source)}</span>
            </li>))}</ul>}
        {trend && <p className="mt-3">{t("advanced.trend")}: {show(trend.trend)}
          {" "}({(trend.observations ?? trend.points ?? []).length})</p>}
        <form className="mt-3 grid gap-3 sm:grid-cols-4" onSubmit={async (e) => {
          e.preventDefault();
          try {
            await api.importSatelliteObservation({
              plot_id: plotId || undefined, observed_at: obs.observed_at || undefined,
              ndvi: num(obs.ndvi), ndmi: num(obs.ndmi),
              cloud_cover_percent: num(obs.cloud_cover_percent), source: "manual_import",
            });
            props.setMessage(t("common.success_saved")); void loadAll();
          } catch (err) { fail(err); }
        }}>
          {field("obs-date", t("advanced.observed_at"), obs.observed_at, (v) => setObs({ ...obs, observed_at: v }), "date")}
          {field("obs-ndvi", "NDVI", obs.ndvi, (v) => setObs({ ...obs, ndvi: v }), "number")}
          {field("obs-ndmi", "NDMI", obs.ndmi, (v) => setObs({ ...obs, ndmi: v }), "number")}
          {field("obs-cloud", t("advanced.cloud_cover"), obs.cloud_cover_percent, (v) => setObs({ ...obs, cloud_cover_percent: v }), "number")}
          <button type="submit" className="btn">{t("advanced.import_observation")}</button>
        </form>
      </section>

      <section className="card" aria-label={t("advanced.disease_risk")}>
        <h3 className="text-xl font-bold">{t("advanced.disease_risk")}</h3>
        {risk ? <div className="mt-2 space-y-2">
          <p>{t("advanced.risk_level")}: <span className="pill pill-warn">
            {show(risk.risk_level ?? risk.level)}</span></p>
          <p>{t("advanced.completeness")}: {completeness != null
            ? `${fmtNum(completeness <= 1 ? completeness * 100 : completeness)}%` : "—"}</p>
          {(risk.explanation || risk.explanation_key) &&
            <p>{risk.explanation_key ? t(risk.explanation_key) : risk.explanation}</p>}
          {(risk.recommendation || risk.recommendation_key) &&
            <p>{risk.recommendation_key ? t(risk.recommendation_key) : risk.recommendation}</p>}
        </div> : <p className="muted mt-2">{t("common.empty")}</p>}
        <p className="muted mt-3 text-sm">{t("advanced.risk_disclaimer")}</p>
      </section>

      <section className="card" aria-label={t("advanced.irrigation")}>
        <h3 className="text-xl font-bold">{t("advanced.irrigation")}</h3>
        <p className="muted text-sm">{t("advanced.recommendation_only")}</p>
        {irrRec && <p className="mt-2">{irrRec.message_key ? t(irrRec.message_key)
          : show(irrRec.recommendation)}</p>}
        <form className="mt-3 grid gap-3 sm:grid-cols-4" onSubmit={async (e) => {
          e.preventDefault();
          try {
            await api.createIrrigationRecord({
              plot_id: plotId || undefined, farm_id: props.selectedFarmId || undefined,
              date: irr.date || undefined, started_at: irr.date || undefined,
              water_litres: num(irr.water_litres), duration_minutes: num(irr.duration_minutes),
              method: irr.method || undefined,
            });
            props.setMessage(t("common.success_saved")); void loadAll();
          } catch (err) { fail(err); }
        }}>
          {field("irr-date", t("common.date"), irr.date, (v) => setIrr({ ...irr, date: v }), "date")}
          {field("irr-water", t("advanced.water_litres"), irr.water_litres, (v) => setIrr({ ...irr, water_litres: v }), "number")}
          {field("irr-duration", t("advanced.duration_minutes"), irr.duration_minutes, (v) => setIrr({ ...irr, duration_minutes: v }), "number")}
          {field("irr-method", t("common.name"), irr.method, (v) => setIrr({ ...irr, method: v }))}
          <button type="submit" className="btn">{t("advanced.add_record")}</button>
        </form>
        {irrRecords.length === 0 ? <p className="muted mt-3">{t("common.empty")}</p>
          : <ul className="mt-3 space-y-2">{irrRecords.map((r) => (
            <li key={r.id} className="flex flex-wrap gap-2">
              <span>{fmtDate(r.started_at ?? r.date ?? r.created_at)}</span>
              <span>{show(r.water_litres ?? r.water_volume_litres)} L</span>
              <span>{show(r.duration_minutes)} min</span><span>{show(r.method)}</span>
            </li>))}</ul>}
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <span>{t("advanced.relay_status")}: <span className="pill">
            {show(relay?.status ?? relay?.state ?? relay?.mode)}</span></span>
          <button type="button" className="btn btn-danger" onClick={async () => {
            try { setRelay(await api.relayEmergencyStop(plotId || undefined));
              props.setMessage(t("common.success_saved")); } catch (err) { fail(err); }
          }}>{t("advanced.emergency_stop")}</button>
        </div>
      </section>

      <section className="card" aria-label={t("advanced.yield")}>
        <h3 className="text-xl font-bold">{t("advanced.yield")}</h3>
        {yieldData ? <div className="mt-3 grid gap-4 sm:grid-cols-4">
          {([
            ["advanced.total_kg", yieldData.total_kg],
            ["advanced.revenue", yieldData.total_revenue ?? yieldData.revenue],
            ["advanced.costs", yieldData.total_cost ?? yieldData.costs],
            ["advanced.profit", yieldData.profit],
          ] as [string, number | null | undefined][]).map(([key, value]) => (
            <div key={key}><p className="muted text-sm">{t(key)}</p>
              <p className="text-2xl font-extrabold">{value != null ? fmtNum(value) : "—"}</p></div>
          ))}
        </div> : <p className="muted mt-2">{t("common.empty")}</p>}
        <p className="mt-3">{t("advanced.forecast")}: {yieldData?.forecast_status
          && yieldData.forecast_status !== "insufficient_data"
          ? show(yieldData.forecast_status) : t("advanced.forecast_insufficient")}</p>
      </section>
    </div>
  );
}
