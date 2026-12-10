const scoreForm = document.getElementById("scoreForm");
const scoreMatch = document.getElementById("scoreMatch");
const score1Input = document.getElementById("score1");
const score2Input = document.getElementById("score2");
const scoreTable = document.getElementById("scoreTable");
const scoreSearch = document.getElementById("scoreSearch");

let tournaments = [];
let teams = [];
let fixtures = [];
let scores = [];

// LOAD REFERENCE DATA & SCORES
async function loadScoreData() {
    const [
        { data: tData, error: tErr },
        { data: tmData, error: tmErr },
        { data: fData, error: fErr },
        { data: sData, error: sErr }
    ] = await Promise.all([
        supabaseClient.from("tournaments").select("id, name"),
        supabaseClient.from("teams").select("id, name"),
        supabaseClient.from("fixtures").select("*").order("match_date", { ascending: false }),
        supabaseClient.from("scores").select("*").order("id", { ascending: false })
    ]);

    const firstErr = tErr || tmErr || fErr || sErr;
    if (firstErr) {
        window.sportifyUI.showToast(firstErr.message, "error");
        return;
    }

    tournaments = tData || [];
    teams = tmData || [];
    fixtures = fData || [];
    scores = sData || [];

    populateMatchDropdown();
    applyScoreFilter();
}

function populateMatchDropdown() {
    const tMap = new Map(tournaments.map(t => [t.id, t.name]));
    const teamMap = new Map(teams.map(t => [t.id, t.name]));
    const scoredFixtureIds = new Set(scores.map(s => s.fixture_id));

    scoreMatch.innerHTML = '<option value="">Select a match</option>';

    if (fixtures.length === 0) {
        scoreMatch.innerHTML = '<option value="">No fixtures available — schedule one first</option>';
        return;
    }

    fixtures.forEach(f => {
        const t1 = teamMap.get(f.team1_id) || "Team 1";
        const t2 = teamMap.get(f.team2_id) || "Team 2";
        const tourn = tMap.get(f.tournament_id) || "Tournament";
        const dateStr = window.sportifyUI.formatDate(f.match_date);
        const tag = scoredFixtureIds.has(f.id) ? "Recorded" : "Pending";

        const opt = document.createElement("option");
        opt.value = f.id;
        opt.textContent = `[${tag}] ${tourn}: ${t1} vs ${t2} (${dateStr})`;
        scoreMatch.appendChild(opt);
    });
}

// When selecting a fixture that already has a score, prefill inputs for easy editing
scoreMatch.addEventListener("change", () => {
    const fixtureId = Number(scoreMatch.value);
    const existing = scores.find(s => s.fixture_id === fixtureId);
    if (existing) {
        score1Input.value = existing.team1_score;
        score2Input.value = existing.team2_score;
    } else {
        score1Input.value = "";
        score2Input.value = "";
    }
});

// DISPLAY SCORES TABLE
function displayScores(list) {
    scoreTable.innerHTML = "";

    if (list.length === 0) {
        scoreTable.innerHTML =
            '<tr><td colspan="6" class="empty-cell">No match results available.</td></tr>';
        return;
    }

    const fMap = new Map(fixtures.map(f => [f.id, f]));
    const teamMap = new Map(teams.map(t => [t.id, t.name]));
    const tMap = new Map(tournaments.map(t => [t.id, t.name]));

    list.forEach(score => {
        const f = fMap.get(score.fixture_id);
        const t1Name = f ? (teamMap.get(f.team1_id) || "Team 1") : "Team 1";
        const t2Name = f ? (teamMap.get(f.team2_id) || "Team 2") : "Team 2";
        const tournName = f ? (tMap.get(f.tournament_id) || "") : "";
        const winnerName = score.winner_id ? (teamMap.get(score.winner_id) || "-") : "Draw";

        const row = document.createElement("tr");

        const matchCell = document.createElement("td");
        matchCell.className = "cell-strong";
        const titleDiv = document.createElement("div");
        titleDiv.textContent = `${t1Name} vs ${t2Name}`;
        const subDiv = document.createElement("div");
        subDiv.className = "cell-sub";
        subDiv.textContent = tournName + (f?.match_date ? ` · ${window.sportifyUI.formatDate(f.match_date)}` : "");
        matchCell.append(titleDiv, subDiv);
        row.appendChild(matchCell);

        const s1Cell = document.createElement("td");
        s1Cell.className = "score-num";
        s1Cell.textContent = score.team1_score;
        row.appendChild(s1Cell);

        const s2Cell = document.createElement("td");
        s2Cell.className = "score-num";
        s2Cell.textContent = score.team2_score;
        row.appendChild(s2Cell);

        const winnerCell = document.createElement("td");
        if (score.winner_id) {
            const winBadge = document.createElement("span");
            winBadge.className = "winner-pill";
            winBadge.textContent = `🏆 ${winnerName}`;
            winnerCell.appendChild(winBadge);
        } else {
            winnerCell.appendChild(window.sportifyUI.statusBadge("Draw"));
        }
        row.appendChild(winnerCell);

        const statusCell = document.createElement("td");
        statusCell.appendChild(window.sportifyUI.statusBadge(f?.status || "Completed"));
        row.appendChild(statusCell);

        const actionCell = document.createElement("td");
        actionCell.className = "action-group";

        const editBtn = document.createElement("button");
        editBtn.type = "button";
        editBtn.textContent = "Edit";
        editBtn.className = "table-btn table-btn-edit";
        editBtn.addEventListener("click", () => {
            scoreMatch.value = score.fixture_id;
            score1Input.value = score.team1_score;
            score2Input.value = score.team2_score;
            scoreForm.scrollIntoView({ behavior: "smooth", block: "nearest" });
            score1Input.focus();
        });

        const deleteBtn = document.createElement("button");
        deleteBtn.type = "button";
        deleteBtn.textContent = "Delete";
        deleteBtn.className = "table-btn table-btn-delete";
        deleteBtn.addEventListener("click", () => deleteScore(score));

        actionCell.append(editBtn, deleteBtn);
        row.appendChild(actionCell);

        scoreTable.appendChild(row);
    });
}

// SAVE OR UPDATE SCORE
scoreForm.addEventListener("submit", async (e) => {
    e.preventDefault();

    const fixture_id = Number(scoreMatch.value);
    const team1_score = Number(score1Input.value);
    const team2_score = Number(score2Input.value);

    if (!fixture_id) {
        window.sportifyUI.showToast("Please select a match fixture.", "error");
        return;
    }

    if (Number.isNaN(team1_score) || Number.isNaN(team2_score) || team1_score < 0 || team2_score < 0) {
        window.sportifyUI.showToast("Scores must be 0 or greater.", "error");
        return;
    }

    const fixture = fixtures.find(f => f.id === fixture_id);
    if (!fixture) {
        window.sportifyUI.showToast("Selected fixture could not be found.", "error");
        return;
    }

    let winner_id = null;
    if (team1_score > team2_score) winner_id = fixture.team1_id;
    else if (team2_score > team1_score) winner_id = fixture.team2_id;

    const existing = scores.find(s => s.fixture_id === fixture_id);
    let error;

    if (existing) {
        ({ error } = await supabaseClient
            .from("scores")
            .update({ team1_score, team2_score, winner_id })
            .eq("id", existing.id));
    } else {
        ({ error } = await supabaseClient
            .from("scores")
            .insert([{ fixture_id, team1_score, team2_score, winner_id }]));
    }

    if (error) {
        window.sportifyUI.showToast(error.message, "error");
        return;
    }

    // Mark fixture as Completed
    const { error: fErr } = await supabaseClient
        .from("fixtures")
        .update({ status: "Completed" })
        .eq("id", fixture_id);

    if (fErr) {
        window.sportifyUI.showToast("Score saved, but fixture status update failed: " + fErr.message, "error");
    } else {
        window.sportifyUI.showToast(existing ? "Match score updated!" : "Match result recorded!");
    }

    scoreForm.reset();
    await loadScoreData();
});

// DELETE SCORE
async function deleteScore(score) {
    if (!confirm("Delete this match score? The fixture status will return to Scheduled.")) {
        return;
    }

    const { error } = await supabaseClient
        .from("scores")
        .delete()
        .eq("id", score.id);

    if (error) {
        window.sportifyUI.showToast(error.message, "error");
        return;
    }

    if (score.fixture_id) {
        await supabaseClient
            .from("fixtures")
            .update({ status: "Scheduled" })
            .eq("id", score.fixture_id);
    }

    window.sportifyUI.showToast("Score deleted and fixture reset to Scheduled.");
    await loadScoreData();
}

// SEARCH SCORES
function applyScoreFilter() {
    const search = scoreSearch ? (scoreSearch.value || "").toLowerCase() : "";
    if (!search) {
        displayScores(scores);
        return;
    }

    const fMap = new Map(fixtures.map(f => [f.id, f]));
    const teamMap = new Map(teams.map(t => [t.id, t.name]));
    const tMap = new Map(tournaments.map(t => [t.id, t.name]));

    const filtered = scores.filter(s => {
        const f = fMap.get(s.fixture_id);
        const t1 = f ? (teamMap.get(f.team1_id) || "").toLowerCase() : "";
        const t2 = f ? (teamMap.get(f.team2_id) || "").toLowerCase() : "";
        const tourn = f ? (tMap.get(f.tournament_id) || "").toLowerCase() : "";
        return t1.includes(search) || t2.includes(search) || tourn.includes(search);
    });

    displayScores(filtered);
}

if (scoreSearch) {
    scoreSearch.addEventListener("input", applyScoreFilter);
}

// INITIALIZE
async function initializePage() {
    if (await checkSession()) {
        await loadScoreData();
    }
}

initializePage();
