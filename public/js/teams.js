const addTeamBtn = document.getElementById("addTeamBtn");
const teamFormPanel = document.getElementById("teamFormPanel");
const teamForm = document.getElementById("teamForm");
const teamTable = document.getElementById("teamTable");
const teamSearch = document.getElementById("teamSearch");
const teamTournament = document.getElementById("teamTournament");
const teamTournamentFilter = document.getElementById("teamTournamentFilter");
const teamFormTitle = document.getElementById("teamFormTitle");
const cancelTeamEditBtn = document.getElementById("cancelTeamEdit");

let teams = [];
let editingTeamId = null;

// SHOW / RESET FORM
addTeamBtn.addEventListener("click", () => {
    if (!teamFormPanel.hidden && editingTeamId === null) {
        teamFormPanel.hidden = true;
        return;
    }
    resetTeamForm();
    teamFormPanel.hidden = false;
    document.getElementById("teamName").focus();
});

if (cancelTeamEditBtn) {
    cancelTeamEditBtn.addEventListener("click", () => {
        resetTeamForm();
        teamFormPanel.hidden = true;
    });
}

function resetTeamForm() {
    editingTeamId = null;
    teamForm.reset();
    if (teamFormTitle) teamFormTitle.textContent = "Register New Team";
    const submitBtn = teamForm.querySelector('button[type="submit"]');
    if (submitBtn) submitBtn.textContent = "Register Team";
    if (cancelTeamEditBtn) cancelTeamEditBtn.hidden = true;
}

function startEditTeam(team) {
    editingTeamId = team.id;
    document.getElementById("teamName").value = team.name || "";
    teamTournament.value = team.tournament_id || "";
    document.getElementById("coachName").value = team.coach_name || "";
    document.getElementById("teamEmail").value = team.email || "";

    if (teamFormTitle) teamFormTitle.textContent = "Edit Team";
    const submitBtn = teamForm.querySelector('button[type="submit"]');
    if (submitBtn) submitBtn.textContent = "Update Team";
    if (cancelTeamEditBtn) cancelTeamEditBtn.hidden = false;

    teamFormPanel.hidden = false;
    teamFormPanel.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

// LOAD TOURNAMENTS DROPDOWN
async function loadTournamentOptions() {
    const { data, error } = await supabaseClient
        .from("tournaments")
        .select("id, name, sport")
        .order("name");

    if (error) {
        window.sportifyUI.showToast("Could not load tournaments: " + error.message, "error");
        return;
    }

    const list = data || [];
    teamTournament.innerHTML = '<option value="">Select Tournament</option>';

    if (teamTournamentFilter) {
        teamTournamentFilter.innerHTML = '<option value="">All Tournaments</option>';
    }

    if (list.length === 0) {
        teamTournament.innerHTML = '<option value="">No tournaments available</option>';
        return;
    }

    list.forEach(tournament => {
        const label = `${tournament.name} (${tournament.sport || "Sport"})`;

        const option = document.createElement("option");
        option.value = tournament.id;
        option.textContent = label;
        teamTournament.appendChild(option);

        if (teamTournamentFilter) {
            const fOpt = document.createElement("option");
            fOpt.value = tournament.id;
            fOpt.textContent = tournament.name;
            teamTournamentFilter.appendChild(fOpt);
        }
    });
}

// LOAD TEAMS
async function loadTeams() {
    const { data, error } = await supabaseClient
        .from("teams")
        .select("*, tournaments(name)")
        .order("id", { ascending: false });

    if (error) {
        window.sportifyUI.showToast(error.message, "error");
        return;
    }

    teams = data || [];
    applyTeamFilters();
}

// DISPLAY TEAMS
function displayTeams(list) {
    teamTable.innerHTML = "";

    if (list.length === 0) {
        teamTable.innerHTML =
            '<tr><td colspan="5" class="empty-cell">No teams registered yet.</td></tr>';
        return;
    }

    list.forEach(team => {
        const row = document.createElement("tr");

        const nameCell = document.createElement("td");
        nameCell.className = "cell-strong";
        nameCell.textContent = team.name || "-";
        row.appendChild(nameCell);

        const tournCell = document.createElement("td");
        tournCell.textContent = team.tournaments?.name || "-";
        row.appendChild(tournCell);

        const coachCell = document.createElement("td");
        coachCell.textContent = team.coach_name || "-";
        row.appendChild(coachCell);

        const emailCell = document.createElement("td");
        emailCell.textContent = team.email || "-";
        row.appendChild(emailCell);

        const actionCell = document.createElement("td");
        actionCell.className = "action-group";

        const editBtn = document.createElement("button");
        editBtn.type = "button";
        editBtn.textContent = "Edit";
        editBtn.className = "table-btn table-btn-edit";
        editBtn.addEventListener("click", () => startEditTeam(team));

        const deleteBtn = document.createElement("button");
        deleteBtn.type = "button";
        deleteBtn.textContent = "Delete";
        deleteBtn.className = "table-btn table-btn-delete";
        deleteBtn.addEventListener("click", () => deleteTeam(team.id));

        actionCell.append(editBtn, deleteBtn);
        row.appendChild(actionCell);

        teamTable.appendChild(row);
    });
}

// REGISTER OR UPDATE TEAM
teamForm.addEventListener("submit", async (e) => {
    e.preventDefault();

    const name = document.getElementById("teamName").value.trim();
    const tournament_id = Number(teamTournament.value);
    const coach_name = document.getElementById("coachName").value.trim();
    const email = document.getElementById("teamEmail").value.trim();

    if (!name || !tournament_id || !coach_name || !email) {
        window.sportifyUI.showToast("Please complete all team fields.", "error");
        return;
    }

    const payload = { name, tournament_id, coach_name, email };

    let error;
    if (editingTeamId !== null) {
        ({ error } = await supabaseClient
            .from("teams")
            .update(payload)
            .eq("id", editingTeamId));
    } else {
        ({ error } = await supabaseClient
            .from("teams")
            .insert([payload]));
    }

    if (error) {
        window.sportifyUI.showToast(error.message, "error");
        return;
    }

    window.sportifyUI.showToast(
        editingTeamId !== null ? "Team updated successfully!" : "Team registered successfully!"
    );

    resetTeamForm();
    teamFormPanel.hidden = true;
    await loadTeams();
});

// DELETE TEAM
async function deleteTeam(id) {
    if (!confirm("Delete this team? Players and fixtures linked to it may also be removed.")) {
        return;
    }

    const { error } = await supabaseClient
        .from("teams")
        .delete()
        .eq("id", id);

    if (error) {
        window.sportifyUI.showToast(error.message, "error");
        return;
    }

    window.sportifyUI.showToast("Team deleted successfully!");
    await loadTeams();
}

// SEARCH & FILTER TEAMS
function applyTeamFilters() {
    const search = (teamSearch.value || "").toLowerCase();
    const tournamentFilter = teamTournamentFilter ? Number(teamTournamentFilter.value) : 0;

    const filtered = teams.filter(team => {
        const matchesSearch =
            (team.name || "").toLowerCase().includes(search) ||
            (team.tournaments?.name || "").toLowerCase().includes(search) ||
            (team.coach_name || "").toLowerCase().includes(search) ||
            (team.email || "").toLowerCase().includes(search);
        const matchesTournament = !tournamentFilter || team.tournament_id === tournamentFilter;
        return matchesSearch && matchesTournament;
    });

    displayTeams(filtered);
}

teamSearch.addEventListener("input", applyTeamFilters);
if (teamTournamentFilter) {
    teamTournamentFilter.addEventListener("change", applyTeamFilters);
}

// INITIALIZE
async function initializePage() {
    if (await checkSession()) {
        await loadTournamentOptions();
        await loadTeams();
    }
}

initializePage();
