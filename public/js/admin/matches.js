const panel = document.getElementById("matchPanel");
const form = document.getElementById("matchForm");
const tableBody = document.getElementById("adminMatchTable");
const searchInput = document.getElementById("matchSearch");
const tournFilter = document.getElementById("matchTournFilter");

const mTournament = document.getElementById("mTournament");
const mTeamA = document.getElementById("mTeamA");
const mTeamB = document.getElementById("mTeamB");
const mReferee = document.getElementById("mReferee");
const mStatusWrap = document.getElementById("mStatusWrap");
const refLinkBanner = document.getElementById("refLinkBanner");
const generatedRefLink = document.getElementById("generatedRefLink");
const conflictWarning = document.getElementById("fixtureConflictWarning");

let tournaments = [];
let approvedTeams = [];
let referees = [];
let matches = [];
let editingId = null;

document.getElementById("newMatchBtn").addEventListener("click", () => {
    editingId = null;
    form.reset();
    mStatusWrap.hidden = true;
    document.getElementById("matchFormTitle").textContent = "Schedule Match Fixture";
    populateTeamsForTournament("");
    panel.hidden = false;
});

document.getElementById("cancelMatchBtn").addEventListener("click", () => {
    editingId = null;
    panel.hidden = true;
});

document.getElementById("copyGeneratedLinkBtn").addEventListener("click", async () => {
    const text = generatedRefLink.textContent;
    if (!text) return;
    await navigator.clipboard.writeText(text);
    window.sportify.toast("Referee score-entry link copied to clipboard!");
});

async function loadAll() {
    try {
        [tournaments, approvedTeams, referees, matches] = await Promise.all([
            window.sportify.api("/api/admin/tournaments"),
            window.sportify.api("/api/admin/teams"),
            window.sportify.api("/api/admin/referees"),
            window.sportify.api("/api/admin/matches")
        ]);

        mTournament.innerHTML = '<option value="">Select Tournament</option>';
        tournFilter.innerHTML = '<option value="">All Tournaments</option>';
        tournaments.forEach(t => {
            const opt = document.createElement("option");
            opt.value = t.tournament_id;
            opt.textContent = `${t.tournament_name} (${t.start_date} to ${t.end_date})`;
            mTournament.appendChild(opt);

            const fOpt = document.createElement("option");
            fOpt.value = t.tournament_id;
            fOpt.textContent = t.tournament_name;
            tournFilter.appendChild(fOpt);
        });

        mReferee.innerHTML = '<option value="">Select Referee</option>';
        referees.forEach(r => {
            const opt = document.createElement("option");
            opt.value = r.referee_id;
            opt.textContent = `${r.referee_name} (${r.expertise} · ${r.availability})`;
            mReferee.appendChild(opt);
        });

        renderMatches();
    } catch (err) {
        window.sportify.toast(err.message, "error");
    }
}

function populateTeamsForTournament(tid) {
    const id = Number(tid);
    const eligible = id ? approvedTeams.filter(t => t.tournament_id === id) : [];
    const fill = (sel, label) => {
        sel.innerHTML = `<option value="">${eligible.length ? label : "No approved teams in tournament"}</option>`;
        eligible.forEach(t => {
            const opt = document.createElement("option");
            opt.value = t.team_id;
            opt.textContent = t.team_name;
            sel.appendChild(opt);
        });
    };
    fill(mTeamA, "Select Team A");
    fill(mTeamB, "Select Team B");
}

mTournament.addEventListener("change", () => {
    populateTeamsForTournament(mTournament.value);
    const t = tournaments.find(x => x.tournament_id === Number(mTournament.value));
    if (t && !document.getElementById("mVenue").value) {
        document.getElementById("mVenue").value = t.venue;
    }
});

let conflictCheckTimer;
async function checkFixtureWarnings() {
    if (!mTournament.value || !mTeamA.value || !mTeamB.value || !mReferee.value || !document.getElementById("mDate").value || !document.getElementById("mTime").value || !document.getElementById("mVenue").value.trim()) {
        conflictWarning.hidden = true;
        return;
    }
    clearTimeout(conflictCheckTimer);
    conflictCheckTimer = setTimeout(async () => {
        conflictWarning.hidden = false;
        conflictWarning.textContent = "Checking team, referee, venue, and cross-tournament athlete availability…";
        try {
            const result = await window.sportify.api("/api/admin/matches/check-conflicts", { method: "POST", body: JSON.stringify({ tournament_id: Number(mTournament.value), team_a_id: Number(mTeamA.value), team_b_id: Number(mTeamB.value), referee_id: Number(mReferee.value), match_date: document.getElementById("mDate").value, match_time: document.getElementById("mTime").value, venue: document.getElementById("mVenue").value.trim(), match_id: editingId }) });
            const warnings = [...(result.conflicts || []).map(c => `${c.athlete_name} (${c.athlete_code}): ${c.conflict_type} with ${c.conflicting_match_teams}, ${c.conflicting_tournament_name}, ${c.conflicting_match_date} ${c.conflicting_match_time}. ${c.recommended_action}`), ...(result.schedule_error ? [result.schedule_error] : [])];
            conflictWarning.textContent = warnings.length ? warnings.join(" ") : `No conflicts found. Athlete recovery minimum: ${result.min_recovery_minutes} minutes.`;
            conflictWarning.className = warnings.length ? "alert-box" : "recovery-success";
        } catch (err) { conflictWarning.textContent = err.message; conflictWarning.className = "alert-box"; }
    }, 350);
}
[mTournament, mTeamA, mTeamB, mReferee, document.getElementById("mDate"), document.getElementById("mTime"), document.getElementById("mVenue")].forEach(el => el.addEventListener("change", checkFixtureWarnings));

function renderMatches() {
    const q = (searchInput.value || "").toLowerCase();
    const tid = Number(tournFilter.value);

    const filtered = matches.filter(m => {
        const matchQ =
            m.team_a_name.toLowerCase().includes(q) ||
            m.team_b_name.toLowerCase().includes(q) ||
            m.venue.toLowerCase().includes(q) ||
            m.referee_name.toLowerCase().includes(q) ||
            m.tournament_name.toLowerCase().includes(q);
        const matchT = !tid || m.tournament_id === tid;
        return matchQ && matchT;
    });

    tableBody.innerHTML = "";
    if (filtered.length === 0) {
        tableBody.innerHTML = `<tr><td colspan="7" class="empty-cell">No matches scheduled yet.</td></tr>`;
        return;
    }

    filtered.forEach(m => {
        const tr = document.createElement("tr");

        const tdNum = document.createElement("td");
        tdNum.className = "cell-strong";
        tdNum.textContent = m.match_number;

        const tdTourn = document.createElement("td");
        tdTourn.textContent = m.tournament_name;

        const tdTeams = document.createElement("td");
        tdTeams.className = "cell-strong";
        tdTeams.textContent = `${m.team_a_name} vs ${m.team_b_name}`;

        const tdSched = document.createElement("td");
        tdSched.innerHTML = `<div>${window.sportify.formatDate(m.match_date)} · ${window.sportify.formatTime(m.match_time)}</div>
            <div class="cell-sub">${window.sportify.esc(m.venue)}</div>`;

        const tdRef = document.createElement("td");
        tdRef.textContent = m.referee_name;

        const tdStatus = document.createElement("td");
        tdStatus.appendChild(window.sportify.badge(m.status));

        const tdActions = document.createElement("td");
        tdActions.className = "action-group";

        if (m.status !== "Completed") {
            const editBtn = document.createElement("button");
            editBtn.type = "button";
            editBtn.className = "table-btn table-btn-edit";
            editBtn.textContent = "Edit";
            editBtn.addEventListener("click", () => openEdit(m));
            tdActions.appendChild(editBtn);

            if (m.status === "Scheduled") {
                const linkBtn = document.createElement("button");
                linkBtn.type = "button";
                linkBtn.className = "table-btn table-btn-neutral";
                linkBtn.textContent = "Copy Link";
                linkBtn.addEventListener("click", () => getAndCopyLink(m.match_id));
                tdActions.appendChild(linkBtn);
            }

            const delBtn = document.createElement("button");
            delBtn.type = "button";
            delBtn.className = "table-btn table-btn-delete";
            delBtn.textContent = "Delete";
            delBtn.addEventListener("click", () => deleteMatch(m.match_id));
            tdActions.appendChild(delBtn);
        } else {
            const doneText = document.createElement("span");
            doneText.className = "cell-sub";
            doneText.textContent = m.result || "Completed";
            tdActions.appendChild(doneText);
        }

        tr.append(tdNum, tdTourn, tdTeams, tdSched, tdRef, tdStatus, tdActions);
        tableBody.appendChild(tr);
    });
}

function openEdit(m) {
    editingId = m.match_id;
    document.getElementById("matchFormTitle").textContent = `Edit ${m.match_number}`;
    mTournament.value = m.tournament_id;
    populateTeamsForTournament(m.tournament_id);
    mTeamA.value = m.team_a_id;
    mTeamB.value = m.team_b_id;
    mReferee.value = m.referee_id;
    document.getElementById("mDate").value = String(m.match_date).slice(0, 10);
    document.getElementById("mTime").value = String(m.match_time).slice(0, 5);
    document.getElementById("mVenue").value = m.venue;
    document.getElementById("mStatus").value = m.status;
    mStatusWrap.hidden = false;
    panel.hidden = false;
    panel.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

async function getAndCopyLink(matchId) {
    try {
        const res = await window.sportify.api(`/api/admin/matches/${matchId}/regenerate-link`, {
            method: "POST"
        });
        const fullUrl = `${window.location.origin}${res.referee_link}`;
        generatedRefLink.textContent = fullUrl;
        refLinkBanner.hidden = false;
        await navigator.clipboard.writeText(fullUrl).catch(() => {});
        window.sportify.toast("Fresh single-use referee link generated and copied!");
    } catch (err) {
        window.sportify.toast(err.message, "error");
    }
}

async function deleteMatch(matchId) {
    if (!confirm("Delete this scheduled match?")) return;
    try {
        await window.sportify.api(`/api/admin/matches/${matchId}`, { method: "DELETE" });
        window.sportify.toast("Match deleted.");
        await loadAll();
    } catch (err) {
        window.sportify.toast(err.message, "error");
    }
}

form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const payload = {
        tournament_id: Number(mTournament.value),
        team_a_id: Number(mTeamA.value),
        team_b_id: Number(mTeamB.value),
        referee_id: Number(mReferee.value),
        match_date: document.getElementById("mDate").value,
        match_time: document.getElementById("mTime").value,
        venue: document.getElementById("mVenue").value.trim(),
        status: document.getElementById("mStatus").value || "Scheduled"
    };

    try {
        if (editingId) {
            await window.sportify.api(`/api/admin/matches/${editingId}`, {
                method: "PUT",
                body: JSON.stringify(payload)
            });
            window.sportify.toast("Match fixture updated.");
        } else {
            const res = await window.sportify.api("/api/admin/matches", {
                method: "POST",
                body: JSON.stringify(payload)
            });
            const fullUrl = `${window.location.origin}${res.referee_link}`;
            generatedRefLink.textContent = fullUrl;
            refLinkBanner.hidden = false;
            window.sportify.toast("Fixture scheduled & referee link generated!");
        }
        panel.hidden = true;
        editingId = null;
        await loadAll();
    } catch (err) {
        window.sportify.toast(err.message, "error");
    }
});

searchInput.addEventListener("input", renderMatches);
tournFilter.addEventListener("change", renderMatches);

(async () => {
    if (await window.requireAdminSession()) await loadAll();
})();
