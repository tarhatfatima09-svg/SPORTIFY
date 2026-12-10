let options = { matches: [], venues: [], referees: [], teams: [] };
let currentIncident = null;
let plans = [];
let selectedPlan = null;
let demoMode = false;
const typeSelect = document.getElementById("incidentType");
const statusBox = document.getElementById("recoveryMessage");
const esc = v => String(v ?? "-").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fill = (id, first, rows, value, text) => { const el = document.getElementById(id); el.innerHTML = `<option value="">${first}</option>` + rows.map(row => `<option value="${esc(row[value])}">${esc(text(row))}</option>`).join(""); };
async function loadAudits() {
    const body = document.getElementById("recoveryAuditRows");
    try { const rows = await window.sportify.api("/api/admin/recovery/audits"); body.innerHTML = rows.length ? rows.map(a => `<tr><td>${esc(new Date(a.applied_at).toLocaleString())}</td><td>${esc(a.admin_username)}</td><td>${esc(a.incident_type.replaceAll("_", " "))}<br><small>${esc(a.incident_summary)}</small></td><td>${esc(a.selected_plan_label)}</td><td>${esc((a.changed_fixtures || []).map(c => `${c.teams}: ${c.original.match_date} → ${c.proposed.match_date} (${c.proposed.status})`).join("; "))}</td></tr>`).join("") : '<tr><td colspan="5" class="empty-cell">No recovery plans have been applied.</td></tr>'; }
    catch (e) { body.innerHTML = `<tr><td colspan="5" class="empty-cell">${esc(e.message)}</td></tr>`; }
}
function showIncidentFields() { document.querySelectorAll(".incident-field").forEach(el => { const visible = el.dataset.for === typeSelect.value; el.hidden = !visible; const input = el.querySelector("input,select"); input.required = visible; }); }
function getIncident() {
    const type = typeSelect.value;
    const incident = { type, reason: document.getElementById("incidentReason").value.trim() };
    if (type === "venue_unavailable") Object.assign(incident, { venue: document.getElementById("incidentVenue").value, date: document.getElementById("incidentDate").value, time: document.getElementById("incidentTime").value, duration_minutes: Number(document.getElementById("incidentDuration").value) });
    if (type === "referee_unavailable") incident.referee_id = Number(document.getElementById("incidentReferee").value);
    if (type === "referee_unavailable") Object.assign(incident, { date: document.getElementById("refereeDate").value, time: document.getElementById("refereeTime").value, duration_minutes: Number(document.getElementById("refereeDuration").value) });
    if (type === "match_delayed") Object.assign(incident, { match_id: Number(document.getElementById("incidentMatch").value), delay_minutes: Number(document.getElementById("delayMinutes").value) });
    if (type === "team_withdrawn") incident.team_id = Number(document.getElementById("incidentTeam").value);
    return incident;
}
function renderPlans() {
    const section = document.getElementById("planSection");
    section.hidden = false;
    if (!plans.length) { document.getElementById("planSummary").textContent = "No valid recovery plan was found."; document.getElementById("planCards").innerHTML = `<div class="alert-box">${esc(window.recoveryExplanation || "No feasible schedule satisfies the current constraints.")}</div>`; return; }
    document.getElementById("planSummary").textContent = `${demoMode ? "Hypothetical dataset · read-only · " : ""}${plans.length} valid option${plans.length === 1 ? "" : "s"} · ${plans[0].affected_matches} affected · projected completion ${plans[0].projected_completion || "unchanged"}. Choose an option to preview all changes.`;
    document.getElementById("planCards").innerHTML = plans.map((plan, i) => `<article class="recovery-card"><div class="recovery-card-head"><div><span class="eyebrow">${esc(plan.label)}</span><h3>${plan.rescheduled_matches} rescheduled · ${plan.affected_matches} affected</h3></div><button type="button" class="secondary-btn preview-plan" data-index="${i}">Preview changes</button></div><div class="plan-details" id="planDetails${i}" hidden><div class="table-wrapper"><table><thead><tr><th>Fixture</th><th>Original</th><th>Proposed</th></tr></thead><tbody>${plan.changes.map(change => `<tr><td>${esc(change.teams)}</td><td>${esc(change.original.match_date)} ${esc(change.original.match_time)}<br>${esc(change.original.venue)}<br>Ref: ${esc(change.original.referee_name || "unchanged")}</td><td>${esc(change.proposed.match_date)} ${esc(change.proposed.match_time)}<br>${esc(change.proposed.venue)}<br>Ref: ${esc(change.proposed.referee_name || "unchanged")}<br><strong>${esc(change.proposed.status)}</strong>${change.proposed.status === "Scheduled" ? `<br>Rest after: team ${change.proposed.team_rest_minutes ?? "no other match"} min · athlete ${change.proposed.athlete_rest_minutes ?? "no other match"} min · referee ${change.proposed.referee_rest_minutes ?? "no other match"} min` : ""}</td></tr>`).join("")}</tbody></table></div><p>Projected tournament completion: <strong>${esc(plan.projected_completion || "unchanged")}</strong></p>${demoMode ? "<p>This hypothetical preview cannot be applied to the live schedule.</p>" : `<button type="button" class="primary-btn approve-plan" data-index="${i}">Approve and apply this option</button>`}</div></article>`).join("");
    document.querySelectorAll(".preview-plan").forEach(btn => btn.addEventListener("click", () => { const details = document.getElementById(`planDetails${btn.dataset.index}`); details.hidden = !details.hidden; btn.textContent = details.hidden ? "Preview changes" : "Hide preview"; }));
    document.querySelectorAll(".approve-plan").forEach(btn => btn.addEventListener("click", async () => {
        const plan = plans[Number(btn.dataset.index)];
        const detail = plan.changes.map(c => `${c.teams}: ${c.original.match_date} ${c.original.match_time} → ${c.proposed.match_date} ${c.proposed.match_time} (${c.proposed.status})`).join("\n");
        if (!confirm(`Apply ${plan.label}? This will update ${plan.changes.length} fixture(s) and write an audit record.\n\n${detail}`)) return;
        btn.disabled = true;
        try { const result = await window.sportify.api("/api/admin/recovery/apply", { method: "POST", body: JSON.stringify({ incident: currentIncident, plan }) }); statusBox.className = "recovery-success"; statusBox.textContent = `${result.message} ${result.updated_matches || plan.changes.length} fixture(s) updated. Audit ${result.audit_id ? `#${result.audit_id}` : "saved"}.`; statusBox.hidden = false; document.getElementById("planSection").hidden = true; await loadAudits(); }
        catch (e) { statusBox.className = "alert-box"; statusBox.textContent = e.message; statusBox.hidden = false; btn.disabled = false; }
    }));
}
typeSelect.addEventListener("change", showIncidentFields);
async function loadLiveOptions() {
    options = await window.sportify.api("/api/admin/recovery/options");
    fill("incidentVenue", "Select venue", options.venues.map(v => ({ venue: v })), "venue", x => x.venue);
    fill("incidentReferee", "Select referee", options.referees, "id", r => `${r.name} · ${r.expertise} · ${r.availability}`);
    fill("incidentMatch", "Select scheduled match", options.matches, "match_id", m => `${m.teams} · ${m.tournament_name} · ${m.match_date} ${m.match_time}`);
    fill("incidentTeam", "Select team", options.teams, "id", t => t.name);
}
document.getElementById("toggleRecoveryDemo").addEventListener("click", async () => {
    demoMode = !demoMode;
    document.getElementById("recoveryDemoNotice").hidden = !demoMode;
    document.getElementById("demoScenarioPanel").hidden = !demoMode;
    document.getElementById("liveIncidentPanel").hidden = demoMode;
    document.getElementById("auditPanel").hidden = demoMode;
    document.getElementById("toggleRecoveryDemo").textContent = demoMode ? "Return to live simulator" : "Load hypothetical dataset demo";
    document.getElementById("planSection").hidden = true;
    statusBox.hidden = true;
    if (demoMode) {
        try {
            const result = await window.sportify.api("/api/admin/demo/recovery/scenarios");
            const select = document.getElementById("demoScenario");
            select.innerHTML = `<option value="">Choose dataset incident</option>` + result.scenarios.map(s => `<option value="${esc(s.scenario_id)}">${esc(s.scenario_id)} · ${esc(s.incident_type)} · ${esc(s.affected_entity_name)}</option>`).join("");
            select.onchange = () => { const scenario = result.scenarios.find(s => s.scenario_id === select.value); document.getElementById("demoScenarioDescription").textContent = scenario ? `${scenario.description} · ${scenario.incident_date} ${scenario.incident_time}` : ""; };
        } catch (e) { statusBox.className = "alert-box"; statusBox.textContent = e.message; statusBox.hidden = false; }
    } else {
        await loadAudits();
        try { await loadLiveOptions(); } catch (e) { statusBox.textContent = e.message; statusBox.hidden = false; }
    }
});
document.getElementById("runDemoScenario").addEventListener("click", async () => {
    const scenarioId = document.getElementById("demoScenario").value;
    if (!scenarioId) { statusBox.className = "alert-box"; statusBox.textContent = "Choose a hypothetical incident scenario."; statusBox.hidden = false; return; }
    statusBox.hidden = true;
    try {
        const result = await window.sportify.api("/api/admin/demo/recovery/plans", { method: "POST", body: JSON.stringify({ scenario_id: scenarioId, min_recovery_minutes: 720 }) });
        plans = result.plans || [];
        window.recoveryExplanation = result.explanation;
        renderPlans();
    } catch (e) { statusBox.className = "alert-box"; statusBox.textContent = e.message; statusBox.hidden = false; }
});
document.getElementById("incidentForm").addEventListener("submit", async e => {
    e.preventDefault(); const button = document.getElementById("generatePlans"); button.disabled = true; button.textContent = "Checking constraints…"; statusBox.hidden = true;
    try { currentIncident = getIncident(); const result = await window.sportify.api("/api/admin/recovery/plans", { method: "POST", body: JSON.stringify({ incident: currentIncident }) }); plans = result.plans || []; window.recoveryExplanation = result.explanation; selectedPlan = null; renderPlans(); }
    catch (err) { statusBox.className = "alert-box"; statusBox.textContent = err.message; statusBox.hidden = false; document.getElementById("planSection").hidden = true; }
    finally { button.disabled = false; button.textContent = "Generate recovery plans"; }
});
(async () => {
    if (!(await window.requireAdminSession())) return;
    await loadAudits();
    try { await loadLiveOptions(); } catch (e) { statusBox.textContent = e.message; statusBox.hidden = false; }
})();
