document.addEventListener("DOMContentLoaded", async () => {
    const params = new URLSearchParams(window.location.search);
    const id = Number(params.get("id"));
    if (!id) {
        document.getElementById("detailTitle").textContent = "Tournament Not Found";
        document.getElementById("detailDescription").textContent = "Please choose a tournament from the directory.";
        return;
    }

    try {
        const data = await window.sportify.api(`/api/public/tournaments/${id}`);
        renderOverview(data.tournament);
        renderStandings(data.standings || []);
        renderUpcoming(data.upcoming_matches || []);
        renderCompleted(data.completed_matches || []);
        renderTeams(data.teams || []);
    } catch (err) {
        document.getElementById("detailTitle").textContent = "Unable to Load Tournament";
        document.getElementById("detailDescription").textContent = err.message;
    }
});

function renderOverview(t) {
    document.title = `${t.tournament_name} | Sportify`;
    document.getElementById("detailSport").textContent = `${window.sportify.sportIcon(t.sport)} ${t.sport} · ${t.format}`;
    document.getElementById("detailTitle").textContent = t.tournament_name;
    document.getElementById("detailDescription").textContent = t.description || `Official ${t.sport} tournament at ${t.venue}.`;

    document.getElementById("detailDates").textContent =
        `${window.sportify.formatDate(t.start_date)} – ${window.sportify.formatDate(t.end_date)}`;
    document.getElementById("detailDeadline").textContent =
        `Registration deadline: ${window.sportify.formatDate(t.registration_deadline)}`;
    document.getElementById("detailVenue").textContent = t.venue;
    document.getElementById("detailFormat").textContent = `Format: ${t.format}`;
    document.getElementById("detailTeamsCount").textContent = `${t.approved_teams_count} / ${t.max_teams}`;
    document.getElementById("detailPlayerRules").textContent = `Players per team: ${t.min_players} – ${t.max_players}`;
    document.getElementById("detailPointsRule").textContent =
        `Win: ${t.win_points} · Draw: ${t.draw_points} · Loss: ${t.loss_points}`;

    const statusHolder = document.getElementById("detailStatusBadge");
    statusHolder.innerHTML = "";
    statusHolder.appendChild(window.sportify.badge(t.status));

    const regAction = document.getElementById("detailRegAction");
    regAction.innerHTML = "";
    if (t.registration_open) {
        const btn = document.createElement("a");
        btn.href = `/register-team.html?tournament_id=${t.tournament_id}`;
        btn.className = "primary-btn";
        btn.textContent = "Register Your Team ↗";
        regAction.appendChild(btn);
    } else {
        const closedBadge = document.createElement("span");
        closedBadge.className = "status-badge status-danger";
        closedBadge.textContent = "Registration Closed";
        regAction.appendChild(closedBadge);
    }
}

function renderStandings(standings) {
    const tbody = document.getElementById("detailStandingsBody");
    tbody.innerHTML = "";
    if (standings.length === 0) {
        tbody.innerHTML = `<tr><td colspan="7" class="empty-cell">No approved teams or standings available yet.</td></tr>`;
        return;
    }

    standings.forEach(row => {
        const tr = document.createElement("tr");
        if (row.position === 1 && row.played > 0) tr.className = "rank-top-row";

        tr.innerHTML = `
            <td><span class="rank-badge rank-${row.position <= 3 ? row.position : "other"}">${row.position}</span></td>
            <td class="cell-strong">${window.sportify.esc(row.team_name)}</td>
            <td>${row.played}</td>
            <td>${row.won}</td>
            <td>${row.drawn}</td>
            <td>${row.lost}</td>
            <td><span class="points-pill">${row.points}</span></td>
        `;
        tbody.appendChild(tr);
    });
}

function renderUpcoming(matches) {
    const box = document.getElementById("detailUpcomingMatches");
    box.innerHTML = "";
    if (matches.length === 0) {
        box.innerHTML = `<p class="empty-note">No upcoming matches scheduled yet.</p>`;
        return;
    }

    matches.forEach(m => {
        const item = document.createElement("div");
        item.className = "feed-item";

        const main = document.createElement("div");
        main.className = "feed-main";
        const strong = document.createElement("strong");
        strong.textContent = `${m.match_number}: ${m.team_a_name} vs ${m.team_b_name}`;
        const span = document.createElement("span");
        span.textContent = `${window.sportify.formatDate(m.match_date)} | ${window.sportify.formatTime(m.match_time)} | ${m.venue}`;
        main.append(strong, span);

        item.append(main, window.sportify.badge(m.status));
        box.appendChild(item);
    });
}

function renderCompleted(matches) {
    const box = document.getElementById("detailCompletedMatches");
    box.innerHTML = "";
    if (matches.length === 0) {
        box.innerHTML = `<p class="empty-note">No completed match results yet.</p>`;
        return;
    }

    matches.forEach(m => {
        const item = document.createElement("div");
        item.className = "feed-item";

        const main = document.createElement("div");
        main.className = "feed-main";
        const strong = document.createElement("strong");
        strong.textContent = `${m.match_number}: ${m.team_a_name} ${m.team_a_score} – ${m.team_b_score} ${m.team_b_name}`;
        const span = document.createElement("span");
        span.textContent = `Result: ${m.result || "Completed"} · ${window.sportify.formatDate(m.match_date)}`;
        main.append(strong, span);

        item.append(main, window.sportify.badge("Completed"));
        box.appendChild(item);
    });
}

function renderTeams(teams) {
    const grid = document.getElementById("detailTeamsGrid");
    grid.innerHTML = "";
    if (teams.length === 0) {
        grid.innerHTML = `<div class="management-card"><p class="empty-note">No approved teams yet.</p></div>`;
        return;
    }

    teams.forEach(team => {
        const card = document.createElement("article");
        card.className = "management-card";

        const top = document.createElement("div");
        top.className = "card-top-row";
        const h3 = document.createElement("h3");
        h3.textContent = team.team_name;
        const count = document.createElement("span");
        count.className = "status-badge status-success";
        count.textContent = `${team.player_count} Players`;
        top.append(h3, count);

        const list = document.createElement("ul");
        list.className = "public-roster-list";
        team.players.forEach(p => {
            const li = document.createElement("li");
            li.textContent = p.player_identifier
                ? `${p.player_name} (${p.player_identifier})`
                : p.player_name;
            list.appendChild(li);
        });

        card.append(top, list);
        grid.appendChild(card);
    });
}
