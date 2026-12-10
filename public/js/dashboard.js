async function loadDashboard() {
    const ok = await checkSession();
    if (!ok) return;

    const { data: { user }, error } = await supabaseClient.auth.getUser();
    if (!error && user) {
        const name = user.user_metadata?.full_name || user.email?.split("@")[0] || "Organizer";
        const nameEl = document.getElementById("userName");
        if (nameEl) nameEl.textContent = name;
    }

    await loadDashboardAnalytics();
}

async function loadDashboardAnalytics() {
    try {
        const [
            { data: tournaments, error: tErr },
            { data: teams, error: tmErr },
            { data: players, error: pErr },
            { data: fixtures, error: fErr },
            { data: scores, error: sErr }
        ] = await Promise.all([
            supabaseClient.from("tournaments").select("*").order("id", { ascending: false }),
            supabaseClient.from("teams").select("id, name, tournament_id"),
            supabaseClient.from("players").select("id, team_id"),
            supabaseClient.from("fixtures").select("*").order("match_date", { ascending: true }),
            supabaseClient.from("scores").select("*").order("id", { ascending: false })
        ]);

        const firstErr = tErr || tmErr || pErr || fErr || sErr;
        if (firstErr) {
            window.sportifyUI.showToast(firstErr.message, "error");
            return;
        }

        const tournamentList = tournaments || [];
        const teamList = teams || [];
        const playerList = players || [];
        const fixtureList = fixtures || [];
        const scoreList = scores || [];

        setText("statTournaments", tournamentList.length);
        setText("statTeams", teamList.length);
        setText("statPlayers", playerList.length);
        setText("statMatches", fixtureList.length);

        const activeTournaments = tournamentList.filter(t => (t.status || "").toLowerCase() !== "completed").length;
        setText("statTournamentsSub", `${activeTournaments} active or upcoming`);
        setText("statTeamsSub", `Across ${tournamentList.length} tournaments`);
        setText("statPlayersSub", `${teamList.length ? (playerList.length / teamList.length).toFixed(1) : "0"} avg per team`);
        setText("statMatchesSub", `${scoreList.length} completed · ${Math.max(fixtureList.length - scoreList.length, 0)} scheduled`);

        renderSportBreakdown(tournamentList);
        renderUpcomingFixtures(fixtureList, tournamentList, teamList);
        renderRecentResults(scoreList, fixtureList, teamList, tournamentList);
    } catch (err) {
        console.error("Dashboard load error:", err);
        window.sportifyUI.showToast("Failed to load live dashboard analytics.", "error");
    }
}

function setText(id, value) {
    const el = document.getElementById(id);
    if (el) el.textContent = value;
}

function renderSportBreakdown(tournaments) {
    const container = document.getElementById("sportBreakdown");
    if (!container) return;
    container.innerHTML = "";

    if (tournaments.length === 0) {
        container.innerHTML = '<p class="empty-note">Create your first tournament to see sport analytics.</p>';
        return;
    }

    const counts = new Map();
    tournaments.forEach(t => {
        const sport = t.sport || "Other";
        counts.set(sport, (counts.get(sport) || 0) + 1);
    });

    const total = tournaments.length;
    Array.from(counts.entries())
        .sort((a, b) => b[1] - a[1])
        .forEach(([sport, count]) => {
            const pct = Math.round((count / total) * 100);
            const item = document.createElement("div");
            item.className = "analytics-bar-row";

            const label = document.createElement("div");
            label.className = "analytics-bar-meta";
            const nameSpan = document.createElement("span");
            nameSpan.textContent = `${window.sportifyUI.sportIcon(sport)} ${sport}`;
            const countSpan = document.createElement("span");
            countSpan.textContent = `${count} (${pct}%)`;
            label.append(nameSpan, countSpan);

            const track = document.createElement("div");
            track.className = "analytics-bar-track";
            const fill = document.createElement("div");
            fill.className = "analytics-bar-fill";
            fill.style.width = `${pct}%`;
            track.appendChild(fill);

            item.append(label, track);
            container.appendChild(item);
        });
}

function renderUpcomingFixtures(fixtures, tournaments, teams) {
    const container = document.getElementById("upcomingMatchesList");
    if (!container) return;
    container.innerHTML = "";

    const tMap = new Map(tournaments.map(t => [t.id, t.name]));
    const teamMap = new Map(teams.map(t => [t.id, t.name]));

    const upcoming = fixtures
        .filter(f => (f.status || "Scheduled").toLowerCase() !== "completed")
        .slice(0, 4);

    if (upcoming.length === 0) {
        container.innerHTML = '<p class="empty-note">No upcoming fixtures scheduled yet.</p>';
        return;
    }

    upcoming.forEach(f => {
        const row = document.createElement("div");
        row.className = "feed-item";

        const main = document.createElement("div");
        main.className = "feed-main";
        const title = document.createElement("strong");
        title.textContent = `${teamMap.get(f.team1_id) || "Team 1"} vs ${teamMap.get(f.team2_id) || "Team 2"}`;
        const meta = document.createElement("span");
        meta.textContent = `${tMap.get(f.tournament_id) || "Tournament"} · ${window.sportifyUI.formatDate(f.match_date)} ${window.sportifyUI.formatTime(f.match_time)} · ${f.venue || ""}`;
        main.append(title, meta);

        row.append(main, window.sportifyUI.statusBadge(f.status || "Scheduled"));
        container.appendChild(row);
    });
}

function renderRecentResults(scores, fixtures, teams, tournaments) {
    const container = document.getElementById("recentResultsList");
    if (!container) return;
    container.innerHTML = "";

    const fMap = new Map(fixtures.map(f => [f.id, f]));
    const teamMap = new Map(teams.map(t => [t.id, t.name]));
    const tMap = new Map(tournaments.map(t => [t.id, t.name]));

    const recent = scores.slice(0, 4);
    if (recent.length === 0) {
        container.innerHTML = '<p class="empty-note">No match results recorded yet.</p>';
        return;
    }

    recent.forEach(s => {
        const f = fMap.get(s.fixture_id);
        const t1 = f ? (teamMap.get(f.team1_id) || "Team 1") : "Team 1";
        const t2 = f ? (teamMap.get(f.team2_id) || "Team 2") : "Team 2";
        const winner = s.winner_id ? (teamMap.get(s.winner_id) || "Winner") : "Draw";

        const row = document.createElement("div");
        row.className = "feed-item";

        const main = document.createElement("div");
        main.className = "feed-main";
        const title = document.createElement("strong");
        title.textContent = `${t1} ${s.team1_score} - ${s.team2_score} ${t2}`;
        const meta = document.createElement("span");
        meta.textContent = `${f ? (tMap.get(f.tournament_id) || "Tournament") : "Match"} · Winner: ${winner}`;
        main.append(title, meta);

        row.append(main, window.sportifyUI.statusBadge("Completed"));
        container.appendChild(row);
    });
}

loadDashboard();
