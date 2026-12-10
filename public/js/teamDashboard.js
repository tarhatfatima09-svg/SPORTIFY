const playerPanel = document.getElementById("tlPlayerPanel");
const playerForm = document.getElementById("tlPlayerForm");
const playersTable = document.getElementById("tlPlayersTable");
const addPlayerBtn = document.getElementById("tlAddPlayerBtn");

let portalData = null;

document.getElementById("tlCancelPlayerBtn").addEventListener("click", () => {
    playerPanel.hidden = true;
});

addPlayerBtn.addEventListener("click", () => {
    document.getElementById("tlPlayerPanelTitle").textContent = "Add Player to Roster";
    document.getElementById("tlEditPlayerId").value = "";
    document.getElementById("tlPlayerName").value = "";
    document.getElementById("tlPlayerIdent").value = "";
    playerPanel.hidden = false;
});

async function loadTeamPortal() {
    const session = await window.requireTeamSession();
    if (!session) return;

    try {
        portalData = await window.sportify.api("/api/team/portal");
        renderPortal(portalData);
    } catch (err) {
        window.sportify.toast(err.message, "error");
    }
}

function renderPortal(data) {
    const { registration, tournament, team, players, matches, standings } = data;

    document.getElementById("teamCaptainBadge").textContent = `${team.captain_name} (${team.team_name})`;
    document.getElementById("tlTournamentLabel").textContent =
        `${window.sportify.sportIcon(tournament.sport)} ${tournament.sport} · ${tournament.tournament_name}`;
    document.getElementById("tlTeamName").textContent = team.team_name;
    document.getElementById("tlMetaSubtitle").textContent =
        `${tournament.venue} · ${window.sportify.formatDate(tournament.start_date)} – ${window.sportify.formatDate(tournament.end_date)}`;

    const statusStrip = document.getElementById("tlStatusStrip");
    statusStrip.innerHTML = "";
    statusStrip.appendChild(window.sportify.badge(registration.status));

    const rejAlert = document.getElementById("tlRejectionAlert");
    if (registration.status === "Rejected") {
        rejAlert.textContent = registration.rejection_reason
            ? `Registration Rejected: ${registration.rejection_reason}`
            : "This registration was rejected by the tournament administrator.";
        rejAlert.hidden = false;
        addPlayerBtn.hidden = true;
    } else {
        rejAlert.hidden = true;
        addPlayerBtn.hidden = false;
    }

    document.getElementById("tlRefNum").textContent = registration.reference_number;
    document.getElementById("tlRegDate").textContent = `Submitted: ${window.sportify.formatDate(registration.registration_date)}`;
    document.getElementById("tlPlayerCount").textContent = players.length;
    document.getElementById("tlRosterLimits").textContent = `Allowed: ${tournament.min_players}–${tournament.max_players} players`;

    const upcomingCount = matches.filter(m => m.status === "Scheduled").length;
    const completedCount = matches.filter(m => m.status === "Completed").length;
    document.getElementById("tlUpcomingCount").textContent = upcomingCount;
    document.getElementById("tlCompletedCount").textContent = `${completedCount} completed`;

    const myStanding = standings.find(s => s.team_id === team.team_id);
    document.getElementById("tlRankPos").textContent = myStanding ? `#${myStanding.position}` : "-";
    document.getElementById("tlRankPts").textContent = myStanding ? `${myStanding.points} points (${myStanding.won}W-${myStanding.drawn}D-${myStanding.lost}L)` : "Pending approval";

    document.getElementById("tlPublicTournamentLink").href = `/tournament-details.html?id=${tournament.tournament_id}`;

    renderPlayers(players, registration.status === "Rejected");
    renderMatches(matches);
    renderStandings(standings, team.team_id);
}

function renderPlayers(players, isRejected) {
    playersTable.innerHTML = "";
    if (players.length === 0) {
        playersTable.innerHTML = `<tr><td colspan="4" class="empty-cell">No players in roster yet.</td></tr>`;
        return;
    }

    players.forEach((p, idx) => {
        const tr = document.createElement("tr");
        tr.innerHTML = `
            <td>${idx + 1}</td>
            <td class="cell-strong">${window.sportify.esc(p.player_name)}</td>
            <td>${window.sportify.esc(p.player_identifier || "-")}</td>
        `;

        const tdAct = document.createElement("td");
        tdAct.className = "action-group";
        if (!isRejected) {
            const editBtn = document.createElement("button");
            editBtn.type = "button";
            editBtn.className = "table-btn table-btn-edit";
            editBtn.textContent = "Edit";
            editBtn.addEventListener("click", () => {
                document.getElementById("tlPlayerPanelTitle").textContent = "Edit Player";
                document.getElementById("tlEditPlayerId").value = p.player_id;
                document.getElementById("tlPlayerName").value = p.player_name;
                document.getElementById("tlPlayerIdent").value = p.player_identifier || "";
                playerPanel.hidden = false;
            });

            const delBtn = document.createElement("button");
            delBtn.type = "button";
            delBtn.className = "table-btn table-btn-delete";
            delBtn.textContent = "Remove";
            delBtn.addEventListener("click", () => removePlayer(p.player_id, p.player_name));

            tdAct.append(editBtn, delBtn);
        } else {
            tdAct.textContent = "-";
        }
        tr.appendChild(tdAct);
        playersTable.appendChild(tr);
    });
}

async function removePlayer(id, name) {
    if (!confirm(`Remove "${name}" from your team roster?`)) return;
    try {
        await window.sportify.api(`/api/team/players/${id}`, { method: "DELETE" });
        window.sportify.toast("Player removed.");
        await loadTeamPortal();
    } catch (err) {
        window.sportify.toast(err.message, "error");
    }
}

playerForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const editId = document.getElementById("tlEditPlayerId").value;
    const payload = {
        player_name: document.getElementById("tlPlayerName").value.trim(),
        player_identifier: document.getElementById("tlPlayerIdent").value.trim()
    };

    try {
        if (editId) {
            await window.sportify.api(`/api/team/players/${editId}`, {
                method: "PUT",
                body: JSON.stringify(payload)
            });
            window.sportify.toast("Player updated.");
        } else {
            await window.sportify.api("/api/team/players", {
                method: "POST",
                body: JSON.stringify(payload)
            });
            window.sportify.toast("Player added to roster.");
        }
        playerPanel.hidden = true;
        await loadTeamPortal();
    } catch (err) {
        window.sportify.toast(err.message, "error");
    }
});

function renderMatches(matches) {
    const box = document.getElementById("tlMatchesList");
    box.innerHTML = "";
    if (matches.length === 0) {
        box.innerHTML = `<p class="empty-note">No matches scheduled for your team yet.</p>`;
        return;
    }

    matches.forEach(m => {
        const item = document.createElement("div");
        item.className = "feed-item";

        const main = document.createElement("div");
        main.className = "feed-main";
        const title = document.createElement("strong");
        title.textContent = m.status === "Completed"
            ? `${m.match_number}: ${m.team_a_name} ${m.team_a_score} – ${m.team_b_score} ${m.team_b_name}`
            : `${m.match_number}: ${m.team_a_name} vs ${m.team_b_name}`;
        const meta = document.createElement("span");
        meta.textContent = m.status === "Completed"
            ? `Result: ${m.result} · ${window.sportify.formatDate(m.match_date)}`
            : `${window.sportify.formatDate(m.match_date)} · ${window.sportify.formatTime(m.match_time)} · ${m.venue} · Ref: ${m.referee_name}`;
        main.append(title, meta);

        item.append(main, window.sportify.badge(m.status));
        box.appendChild(item);
    });
}

function renderStandings(standings, myTeamId) {
    const tbody = document.getElementById("tlStandingsTable");
    tbody.innerHTML = "";
    if (standings.length === 0) {
        tbody.innerHTML = `<tr><td colspan="7" class="empty-cell">Standings available once approved.</td></tr>`;
        return;
    }

    standings.forEach(r => {
        const tr = document.createElement("tr");
        if (r.team_id === myTeamId) tr.className = "rank-top-row";
        tr.innerHTML = `
            <td><span class="rank-badge rank-${r.position <= 3 ? r.position : "other"}">${r.position}</span></td>
            <td class="cell-strong">${window.sportify.esc(r.team_name)}${r.team_id === myTeamId ? " ★" : ""}</td>
            <td>${r.played}</td>
            <td>${r.won}</td>
            <td>${r.drawn}</td>
            <td>${r.lost}</td>
            <td><span class="points-pill">${r.points}</span></td>
        `;
        tbody.appendChild(tr);
    });
}

loadTeamPortal();
