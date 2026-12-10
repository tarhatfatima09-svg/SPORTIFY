const conflictRows = document.getElementById("conflictRows");
const athleteRows = document.getElementById("athleteRows");
const statusNode = document.getElementById("athleteSummary");
const errorNode = document.getElementById("athleteError");
let athleteDemoMode = false;
const escapeHtml = value => String(value ?? "-").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const matchText = (teams, tournament, date, time, venue) => `${teams || "-"} · ${tournament || "-"} · ${date || "-"} ${String(time || "").slice(0,5)} · ${venue || "-"}`;

async function loadAthletes() {
    errorNode.hidden = true;
    conflictRows.innerHTML = '<tr><td colspan="6" class="empty-cell">Loading conflicts…</td></tr>';
    athleteRows.innerHTML = '<tr><td colspan="6" class="empty-cell">Loading athletes…</td></tr>';
    try {
        const endpoint = athleteDemoMode
            ? `/api/admin/demo/athletes/conflicts?min_recovery_minutes=${Number(document.getElementById("minRecovery").value || 720)}`
            : "/api/admin/athletes/conflicts";
        const data = await window.sportify.api(endpoint);
        document.getElementById("minRecovery").value = data.min_recovery_minutes;
        statusNode.textContent = `${athleteDemoMode ? "Hypothetical dataset · " : ""}${data.total_scheduled_matches} scheduled matches · ${data.total_athletes} athletes · ${data.conflicts.length} conflict${data.conflicts.length === 1 ? "" : "s"}`;
        conflictRows.innerHTML = data.conflicts.length ? data.conflicts.map(c => `<tr><td><strong>${escapeHtml(c.athlete_name)}</strong><br><small>${escapeHtml(c.athlete_code)} · ${escapeHtml(c.athlete_data_source || "LIVE")}</small></td><td>${escapeHtml(c.team_name)}<br><small>${escapeHtml(c.sport)}</small></td><td><small>${escapeHtml(c.match_data_source || "LIVE")}</small><br>${escapeHtml(matchText(c.match_teams, c.tournament_name, c.match_date, c.match_time, c.venue))}</td><td><small>${escapeHtml(c.conflicting_match_data_source || "LIVE")}</small><br>${escapeHtml(matchText(c.conflicting_match_teams, c.conflicting_tournament_name, c.conflicting_match_date, c.conflicting_match_time, c.conflicting_venue))}</td><td><span class="status-badge status-warning">${escapeHtml(c.conflict_type)}</span></td><td>${escapeHtml(c.recommended_action)}</td></tr>`).join("") : '<tr><td colspan="6" class="empty-cell">No athlete clashes found in scheduled fixtures.</td></tr>';
        const memberships = data.athletes.flatMap(a => a.memberships.map(m => `<tr><td>${escapeHtml(a.full_name)}</td><td>${escapeHtml(a.athlete_code)}</td><td>${escapeHtml(m.team_name)}</td><td>${escapeHtml(m.sport)}</td><td>${escapeHtml(m.tournament_name)}</td><td>${escapeHtml(m.data_source || a.data_source || "LIVE")}</td></tr>`));
        athleteRows.innerHTML = memberships.length ? memberships.join("") : '<tr><td colspan="6" class="empty-cell">No athlete roster records yet.</td></tr>';
    } catch (e) {
        statusNode.textContent = "The availability scan could not be loaded.";
        conflictRows.innerHTML = '<tr><td colspan="6" class="empty-cell">Could not load conflicts.</td></tr>';
        athleteRows.innerHTML = '<tr><td colspan="6" class="empty-cell">Could not load athletes.</td></tr>';
        errorNode.textContent = e.message;
        errorNode.hidden = false;
    }
}

document.getElementById("refreshAthletes").addEventListener("click", loadAthletes);
document.getElementById("toggleAthleteDemo").addEventListener("click", async () => {
    athleteDemoMode = !athleteDemoMode;
    document.getElementById("athleteDemoNotice").hidden = !athleteDemoMode;
    document.getElementById("toggleAthleteDemo").textContent = athleteDemoMode ? "Return to live data" : "Load hypothetical dataset demo";
    await loadAthletes();
});
document.getElementById("recoverySettingsForm").addEventListener("submit", async e => {
    e.preventDefault();
    try {
        if (athleteDemoMode) {
            window.sportify.toast("Demo recovery interval updated locally for this view.");
            await loadAthletes();
            return;
        }
        const result = await window.sportify.api("/api/admin/athletes/settings", { method: "PUT", body: JSON.stringify({ min_recovery_minutes: Number(document.getElementById("minRecovery").value) }) });
        window.sportify.toast(result.message);
        await loadAthletes();
    } catch (err) { window.sportify.toast(err.message, "error"); }
});
(async () => { if (await window.requireAdminSession()) await loadAthletes(); })();
