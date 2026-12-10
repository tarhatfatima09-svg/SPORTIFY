const rankingTournament = document.getElementById("rankingTournament");
const rankingTable = document.getElementById("rankingTable");
const rankingSummary = document.getElementById("rankingSummary");

let tournamentsList = [];

async function loadRankingTournaments() {
    const { data, error } = await supabaseClient
        .from("tournaments")
        .select("id, name, sport, status")
        .order("id", { ascending: false });

    if (error) {
        window.sportifyUI.showToast(error.message, "error");
        return;
    }

    tournamentsList = data || [];
    rankingTournament.innerHTML = '<option value="">Select Tournament</option>';

    if (tournamentsList.length === 0) {
        rankingTournament.innerHTML = '<option value="">No tournaments available</option>';
        rankingTable.innerHTML =
            '<tr><td colspan="7" class="empty-cell">Create a tournament and record scores to generate standings.</td></tr>';
        return;
    }

    tournamentsList.forEach(t => {
        const opt = document.createElement("option");
        opt.value = t.id;
        opt.textContent = `${t.name} (${t.sport || "Sport"})`;
        rankingTournament.appendChild(opt);
    });

    // Automatically select the first tournament for immediate analytics visibility
    rankingTournament.value = tournamentsList[0].id;
    await calculateStandings(tournamentsList[0].id);
}

async function calculateStandings(tournamentId) {
    if (!tournamentId) {
        rankingTable.innerHTML =
            '<tr><td colspan="7" class="empty-cell">Select a tournament to view standings.</td></tr>';
        if (rankingSummary) rankingSummary.hidden = true;
        return;
    }

    const tid = Number(tournamentId);
    const [
        { data: teams, error: tmErr },
        { data: fixtures, error: fErr },
        { data: scores, error: sErr }
    ] = await Promise.all([
        supabaseClient.from("teams").select("id, name, coach_name").eq("tournament_id", tid),
        supabaseClient.from("fixtures").select("id, team1_id, team2_id, status").eq("tournament_id", tid),
        supabaseClient.from("scores").select("fixture_id, team1_score, team2_score, winner_id")
    ]);

    const firstErr = tmErr || fErr || sErr;
    if (firstErr) {
        window.sportifyUI.showToast(firstErr.message, "error");
        return;
    }

    const teamList = teams || [];
    const fixtureList = fixtures || [];
    const scoreList = scores || [];

    if (teamList.length === 0) {
        rankingTable.innerHTML =
            '<tr><td colspan="7" class="empty-cell">No teams registered in this tournament yet.</td></tr>';
        if (rankingSummary) rankingSummary.hidden = true;
        return;
    }

    const standingsMap = new Map();
    teamList.forEach(team => {
        standingsMap.set(team.id, {
            id: team.id,
            name: team.name,
            played: 0,
            won: 0,
            lost: 0,
            drawn: 0,
            scored: 0,
            conceded: 0,
            points: 0
        });
    });

    const fixtureMap = new Map(fixtureList.map(f => [f.id, f]));
    let completedCount = 0;

    scoreList.forEach(score => {
        const fixture = fixtureMap.get(score.fixture_id);
        if (!fixture) return;

        const t1 = standingsMap.get(fixture.team1_id);
        const t2 = standingsMap.get(fixture.team2_id);
        if (!t1 || !t2) return;

        completedCount += 1;
        const s1 = Number(score.team1_score) || 0;
        const s2 = Number(score.team2_score) || 0;

        t1.played += 1;
        t2.played += 1;
        t1.scored += s1;
        t1.conceded += s2;
        t2.scored += s2;
        t2.conceded += s1;

        if (s1 > s2) {
            t1.won += 1;
            t1.points += 3;
            t2.lost += 1;
        } else if (s2 > s1) {
            t2.won += 1;
            t2.points += 3;
            t1.lost += 1;
        } else {
            t1.drawn += 1;
            t2.drawn += 1;
            t1.points += 1;
            t2.points += 1;
        }
    });

    const sorted = Array.from(standingsMap.values()).sort((a, b) => {
        const diffA = a.scored - a.conceded;
        const diffB = b.scored - b.conceded;
        return (
            b.points - a.points ||
            diffB - diffA ||
            b.won - a.won ||
            b.scored - a.scored ||
            a.name.localeCompare(b.name)
        );
    });

    renderRankingSummary(sorted, completedCount, fixtureList.length);
    renderRankingTable(sorted);
}

function renderRankingSummary(sorted, completedCount, totalFixtures) {
    if (!rankingSummary) return;
    rankingSummary.hidden = false;

    const leader = sorted[0];
    const leaderText = leader && leader.played > 0 ? `${leader.name} (${leader.points} pts)` : "TBD";

    const leaderEl = document.getElementById("rankLeader");
    const teamsEl = document.getElementById("rankTotalTeams");
    const matchesEl = document.getElementById("rankMatchesPlayed");

    if (leaderEl) leaderEl.textContent = leaderText;
    if (teamsEl) teamsEl.textContent = sorted.length;
    if (matchesEl) matchesEl.textContent = `${completedCount} / ${totalFixtures}`;
}

function renderRankingTable(list) {
    rankingTable.innerHTML = "";

    list.forEach((team, idx) => {
        const rank = idx + 1;
        const row = document.createElement("tr");
        if (rank === 1 && team.played > 0) row.className = "rank-top-row";

        const rankCell = document.createElement("td");
        const rankBadge = document.createElement("span");
        rankBadge.className = `rank-badge rank-${rank <= 3 ? rank : "other"}`;
        rankBadge.textContent = `#${rank}`;
        rankCell.appendChild(rankBadge);
        row.appendChild(rankCell);

        const teamCell = document.createElement("td");
        teamCell.className = "cell-strong";
        teamCell.textContent = team.name;
        row.appendChild(teamCell);

        [team.played, team.won, team.lost, team.drawn].forEach(val => {
            const cell = document.createElement("td");
            cell.textContent = val;
            row.appendChild(cell);
        });

        const pointsCell = document.createElement("td");
        const ptsBadge = document.createElement("span");
        ptsBadge.className = "points-pill";
        ptsBadge.textContent = team.points;
        pointsCell.appendChild(ptsBadge);
        row.appendChild(pointsCell);

        rankingTable.appendChild(row);
    });
}

rankingTournament.addEventListener("change", () => {
    calculateStandings(rankingTournament.value);
});

async function initializePage() {
    if (await checkSession()) {
        await loadRankingTournaments();
    }
}

initializePage();
