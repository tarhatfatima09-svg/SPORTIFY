const addFixtureBtn = document.getElementById("addFixtureBtn");
const fixtureFormPanel = document.getElementById("fixtureFormPanel");
const fixtureForm = document.getElementById("fixtureForm");
const fixtureTable = document.getElementById("fixtureTable");
const fixtureSearch = document.getElementById("fixtureSearch");
const fixtureTournament = document.getElementById("fixtureTournament");
const fixtureTournamentFilter = document.getElementById("fixtureTournamentFilter");
const team1Select = document.getElementById("team1");
const team2Select = document.getElementById("team2");
const fixtureFormTitle = document.getElementById("fixtureFormTitle");
const cancelFixtureEditBtn = document.getElementById("cancelFixtureEdit");

let allTournaments = [];
let allTeams = [];
let fixtures = [];
let editingFixtureId = null;

// SHOW / RESET FORM
addFixtureBtn.addEventListener("click", () => {
    if (!fixtureFormPanel.hidden && editingFixtureId === null) {
        fixtureFormPanel.hidden = true;
        return;
    }
    resetFixtureForm();
    fixtureFormPanel.hidden = false;
    fixtureTournament.focus();
});

if (cancelFixtureEditBtn) {
    cancelFixtureEditBtn.addEventListener("click", () => {
        resetFixtureForm();
        fixtureFormPanel.hidden = true;
    });
}

function resetFixtureForm() {
    editingFixtureId = null;
    fixtureForm.reset();
    const statusEl = document.getElementById("fixtureStatus");
    if (statusEl) statusEl.value = "Scheduled";
    populateTeamSelectsForTournament("");
    if (fixtureFormTitle) fixtureFormTitle.textContent = "Schedule New Match";
    const submitBtn = fixtureForm.querySelector('button[type="submit"]');
    if (submitBtn) submitBtn.textContent = "Save Fixture";
    if (cancelFixtureEditBtn) cancelFixtureEditBtn.hidden = true;
}

function startEditFixture(fixture) {
    editingFixtureId = fixture.id;
    fixtureTournament.value = fixture.tournament_id || "";
    populateTeamSelectsForTournament(fixture.tournament_id);
    team1Select.value = fixture.team1_id || "";
    team2Select.value = fixture.team2_id || "";
    document.getElementById("matchDate").value = fixture.match_date || "";
    document.getElementById("matchTime").value = (fixture.match_time || "").slice(0, 5);
    document.getElementById("matchVenue").value = fixture.venue || "";
    const statusEl = document.getElementById("fixtureStatus");
    if (statusEl) statusEl.value = fixture.status || "Scheduled";

    if (fixtureFormTitle) fixtureFormTitle.textContent = "Edit Match Fixture";
    const submitBtn = fixtureForm.querySelector('button[type="submit"]');
    if (submitBtn) submitBtn.textContent = "Update Fixture";
    if (cancelFixtureEditBtn) cancelFixtureEditBtn.hidden = false;

    fixtureFormPanel.hidden = false;
    fixtureFormPanel.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

// LOAD TOURNAMENTS & TEAMS
async function loadReferenceData() {
    const [{ data: tData, error: tErr }, { data: tmData, error: tmErr }] = await Promise.all([
        supabaseClient.from("tournaments").select("id, name, sport").order("name"),
        supabaseClient.from("teams").select("id, name, tournament_id").order("name")
    ]);

    if (tErr || tmErr) {
        window.sportifyUI.showToast((tErr || tmErr).message, "error");
        return;
    }

    allTournaments = tData || [];
    allTeams = tmData || [];

    fixtureTournament.innerHTML = '<option value="">Select Tournament</option>';
    if (fixtureTournamentFilter) {
        fixtureTournamentFilter.innerHTML = '<option value="">All Tournaments</option>';
    }

    allTournaments.forEach(t => {
        const opt = document.createElement("option");
        opt.value = t.id;
        opt.textContent = `${t.name} (${t.sport || "Sport"})`;
        fixtureTournament.appendChild(opt);

        if (fixtureTournamentFilter) {
            const fOpt = document.createElement("option");
            fOpt.value = t.id;
            fOpt.textContent = t.name;
            fixtureTournamentFilter.appendChild(fOpt);
        }
    });

    populateTeamSelectsForTournament(fixtureTournament.value);
}

function populateTeamSelectsForTournament(tournamentId) {
    const tid = Number(tournamentId);
    const filteredTeams = tid
        ? allTeams.filter(team => team.tournament_id === tid)
        : allTeams;

    const fillSelect = (selectEl, placeholder) => {
        selectEl.innerHTML = "";
        const defaultOpt = document.createElement("option");
        defaultOpt.value = "";
        defaultOpt.textContent = filteredTeams.length === 0 && tid
            ? "No teams registered in this tournament"
            : placeholder;
        selectEl.appendChild(defaultOpt);

        filteredTeams.forEach(team => {
            const opt = document.createElement("option");
            opt.value = team.id;
            opt.textContent = team.name;
            selectEl.appendChild(opt);
        });
    };

    fillSelect(team1Select, "Select Team 1");
    fillSelect(team2Select, "Select Team 2");
}

fixtureTournament.addEventListener("change", () => {
    populateTeamSelectsForTournament(fixtureTournament.value);
});

// LOAD FIXTURES
async function loadFixtures() {
    const { data, error } = await supabaseClient
        .from("fixtures")
        .select("*")
        .order("match_date", { ascending: true })
        .order("match_time", { ascending: true });

    if (error) {
        window.sportifyUI.showToast(error.message, "error");
        return;
    }

    fixtures = data || [];
    applyFixtureFilters();
}

// DISPLAY FIXTURES
function displayFixtures(list) {
    fixtureTable.innerHTML = "";

    if (list.length === 0) {
        fixtureTable.innerHTML =
            '<tr><td colspan="7" class="empty-cell">No fixtures scheduled yet.</td></tr>';
        return;
    }

    const tMap = new Map(allTournaments.map(t => [t.id, t]));
    const teamMap = new Map(allTeams.map(t => [t.id, t.name]));

    list.forEach(fixture => {
        const row = document.createElement("tr");

        const tournCell = document.createElement("td");
        tournCell.textContent = tMap.get(fixture.tournament_id)?.name || "-";
        row.appendChild(tournCell);

        const t1Cell = document.createElement("td");
        t1Cell.className = "cell-strong";
        t1Cell.textContent = teamMap.get(fixture.team1_id) || "-";
        row.appendChild(t1Cell);

        const t2Cell = document.createElement("td");
        t2Cell.className = "cell-strong";
        t2Cell.textContent = teamMap.get(fixture.team2_id) || "-";
        row.appendChild(t2Cell);

        const dateCell = document.createElement("td");
        const formattedDate = window.sportifyUI.formatDate(fixture.match_date);
        const formattedTime = window.sportifyUI.formatTime(fixture.match_time);
        dateCell.textContent = formattedTime ? `${formattedDate} · ${formattedTime}` : formattedDate;
        row.appendChild(dateCell);

        const venueCell = document.createElement("td");
        venueCell.textContent = fixture.venue || "-";
        row.appendChild(venueCell);

        const statusCell = document.createElement("td");
        statusCell.appendChild(window.sportifyUI.statusBadge(fixture.status || "Scheduled"));
        row.appendChild(statusCell);

        const actionCell = document.createElement("td");
        actionCell.className = "action-group";

        const editBtn = document.createElement("button");
        editBtn.type = "button";
        editBtn.textContent = "Edit";
        editBtn.className = "table-btn table-btn-edit";
        editBtn.addEventListener("click", () => startEditFixture(fixture));

        const deleteBtn = document.createElement("button");
        deleteBtn.type = "button";
        deleteBtn.textContent = "Delete";
        deleteBtn.className = "table-btn table-btn-delete";
        deleteBtn.addEventListener("click", () => deleteFixture(fixture.id));

        actionCell.append(editBtn, deleteBtn);
        row.appendChild(actionCell);

        fixtureTable.appendChild(row);
    });
}

// CREATE OR UPDATE FIXTURE
fixtureForm.addEventListener("submit", async (e) => {
    e.preventDefault();

    const tournament_id = Number(fixtureTournament.value);
    const team1_id = Number(team1Select.value);
    const team2_id = Number(team2Select.value);
    const match_date = document.getElementById("matchDate").value;
    const match_time = document.getElementById("matchTime").value;
    const venue = document.getElementById("matchVenue").value.trim();
    const statusEl = document.getElementById("fixtureStatus");
    const status = statusEl ? statusEl.value : "Scheduled";

    if (!tournament_id || !team1_id || !team2_id || !match_date || !match_time || !venue) {
        window.sportifyUI.showToast("Please complete all fixture fields.", "error");
        return;
    }

    if (team1_id === team2_id) {
        window.sportifyUI.showToast("Team 1 and Team 2 must be different teams.", "error");
        return;
    }

    const payload = {
        tournament_id,
        team1_id,
        team2_id,
        match_date,
        match_time,
        venue,
        status
    };

    let error;
    if (editingFixtureId !== null) {
        ({ error } = await supabaseClient
            .from("fixtures")
            .update(payload)
            .eq("id", editingFixtureId));
    } else {
        ({ error } = await supabaseClient
            .from("fixtures")
            .insert([payload]));
    }

    if (error) {
        window.sportifyUI.showToast(error.message, "error");
        return;
    }

    window.sportifyUI.showToast(
        editingFixtureId !== null ? "Fixture updated successfully!" : "Match scheduled successfully!"
    );

    resetFixtureForm();
    fixtureFormPanel.hidden = true;
    await loadFixtures();
});

// DELETE FIXTURE
async function deleteFixture(id) {
    if (!confirm("Delete this fixture? Any recorded score for this match will also be removed.")) {
        return;
    }

    const { error } = await supabaseClient
        .from("fixtures")
        .delete()
        .eq("id", id);

    if (error) {
        window.sportifyUI.showToast(error.message, "error");
        return;
    }

    window.sportifyUI.showToast("Fixture deleted successfully!");
    await loadFixtures();
}

// SEARCH & FILTER FIXTURES
function applyFixtureFilters() {
    const search = (fixtureSearch.value || "").toLowerCase();
    const tournFilter = fixtureTournamentFilter ? Number(fixtureTournamentFilter.value) : 0;

    const tMap = new Map(allTournaments.map(t => [t.id, t.name]));
    const teamMap = new Map(allTeams.map(t => [t.id, t.name]));

    const filtered = fixtures.filter(f => {
        const tName = (tMap.get(f.tournament_id) || "").toLowerCase();
        const t1 = (teamMap.get(f.team1_id) || "").toLowerCase();
        const t2 = (teamMap.get(f.team2_id) || "").toLowerCase();
        const venue = (f.venue || "").toLowerCase();
        const status = (f.status || "").toLowerCase();

        const matchesSearch =
            tName.includes(search) ||
            t1.includes(search) ||
            t2.includes(search) ||
            venue.includes(search) ||
            status.includes(search);

        const matchesTourn = !tournFilter || f.tournament_id === tournFilter;
        return matchesSearch && matchesTourn;
    });

    displayFixtures(filtered);
}

fixtureSearch.addEventListener("input", applyFixtureFilters);
if (fixtureTournamentFilter) {
    fixtureTournamentFilter.addEventListener("change", applyFixtureFilters);
}

// INITIALIZE
async function initializePage() {
    if (await checkSession()) {
        await loadReferenceData();
        await loadFixtures();
    }
}

initializePage();
