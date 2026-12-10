const addPlayerBtn = document.getElementById("addPlayerBtn");
const playerFormPanel = document.getElementById("playerFormPanel");
const playerForm = document.getElementById("playerForm");
const playerTable = document.getElementById("playerTable");
const playerSearch = document.getElementById("playerSearch");
const playerTeam = document.getElementById("playerTeam");
const playerTeamFilter = document.getElementById("playerTeamFilter");
const playerFormTitle = document.getElementById("playerFormTitle");
const cancelPlayerEditBtn = document.getElementById("cancelPlayerEdit");

let players = [];
let editingPlayerId = null;

// SHOW / RESET FORM
addPlayerBtn.addEventListener("click", () => {
    if (!playerFormPanel.hidden && editingPlayerId === null) {
        playerFormPanel.hidden = true;
        return;
    }
    resetPlayerForm();
    playerFormPanel.hidden = false;
    document.getElementById("playerName").focus();
});

if (cancelPlayerEditBtn) {
    cancelPlayerEditBtn.addEventListener("click", () => {
        resetPlayerForm();
        playerFormPanel.hidden = true;
    });
}

function resetPlayerForm() {
    editingPlayerId = null;
    playerForm.reset();
    if (playerFormTitle) playerFormTitle.textContent = "Add New Player";
    const submitBtn = playerForm.querySelector('button[type="submit"]');
    if (submitBtn) submitBtn.textContent = "Add Player";
    if (cancelPlayerEditBtn) cancelPlayerEditBtn.hidden = true;
}

function startEditPlayer(player) {
    editingPlayerId = player.id;
    document.getElementById("playerName").value = player.name || "";
    playerTeam.value = player.team_id || "";
    document.getElementById("jerseyNumber").value = player.jersey_number || "";
    document.getElementById("playerRole").value = player.player_role || "";

    if (playerFormTitle) playerFormTitle.textContent = "Edit Player";
    const submitBtn = playerForm.querySelector('button[type="submit"]');
    if (submitBtn) submitBtn.textContent = "Update Player";
    if (cancelPlayerEditBtn) cancelPlayerEditBtn.hidden = false;

    playerFormPanel.hidden = false;
    playerFormPanel.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

// LOAD TEAMS DROPDOWN
async function loadTeamOptions() {
    const { data, error } = await supabaseClient
        .from("teams")
        .select("id, name, tournaments(name)")
        .order("name");

    if (error) {
        window.sportifyUI.showToast(error.message, "error");
        return;
    }

    const list = data || [];
    playerTeam.innerHTML = '<option value="">Select Team</option>';

    if (playerTeamFilter) {
        playerTeamFilter.innerHTML = '<option value="">All Teams</option>';
    }

    if (list.length === 0) {
        playerTeam.innerHTML = '<option value="">No teams available</option>';
        return;
    }

    list.forEach(team => {
        const label = team.tournaments?.name
            ? `${team.name} (${team.tournaments.name})`
            : team.name;

        const option = document.createElement("option");
        option.value = team.id;
        option.textContent = label;
        playerTeam.appendChild(option);

        if (playerTeamFilter) {
            const fOpt = document.createElement("option");
            fOpt.value = team.id;
            fOpt.textContent = team.name;
            playerTeamFilter.appendChild(fOpt);
        }
    });
}

// LOAD PLAYERS
async function loadPlayers() {
    const { data, error } = await supabaseClient
        .from("players")
        .select("*, teams(name)")
        .order("id", { ascending: false });

    if (error) {
        window.sportifyUI.showToast(error.message, "error");
        return;
    }

    players = data || [];
    applyPlayerFilters();
}

// DISPLAY PLAYERS
function displayPlayers(list) {
    playerTable.innerHTML = "";

    if (list.length === 0) {
        playerTable.innerHTML =
            '<tr><td colspan="5" class="empty-cell">No players added yet.</td></tr>';
        return;
    }

    list.forEach(player => {
        const row = document.createElement("tr");

        const nameCell = document.createElement("td");
        nameCell.className = "cell-strong";
        nameCell.textContent = player.name || "-";
        row.appendChild(nameCell);

        const teamCell = document.createElement("td");
        teamCell.textContent = player.teams?.name || "-";
        row.appendChild(teamCell);

        const jerseyCell = document.createElement("td");
        const jerseyBadge = document.createElement("span");
        jerseyBadge.className = "jersey-pill";
        jerseyBadge.textContent = player.jersey_number ? `#${player.jersey_number}` : "-";
        jerseyCell.appendChild(jerseyBadge);
        row.appendChild(jerseyCell);

        const roleCell = document.createElement("td");
        roleCell.textContent = player.player_role || "-";
        row.appendChild(roleCell);

        const actionCell = document.createElement("td");
        actionCell.className = "action-group";

        const editBtn = document.createElement("button");
        editBtn.type = "button";
        editBtn.textContent = "Edit";
        editBtn.className = "table-btn table-btn-edit";
        editBtn.addEventListener("click", () => startEditPlayer(player));

        const deleteBtn = document.createElement("button");
        deleteBtn.type = "button";
        deleteBtn.textContent = "Delete";
        deleteBtn.className = "table-btn table-btn-delete";
        deleteBtn.addEventListener("click", () => deletePlayer(player.id));

        actionCell.append(editBtn, deleteBtn);
        row.appendChild(actionCell);

        playerTable.appendChild(row);
    });
}

// ADD OR UPDATE PLAYER
playerForm.addEventListener("submit", async (e) => {
    e.preventDefault();

    const name = document.getElementById("playerName").value.trim();
    const team_id = Number(playerTeam.value);
    const jersey_number = Number(document.getElementById("jerseyNumber").value);
    const player_role = document.getElementById("playerRole").value.trim();

    if (!name || !team_id) {
        window.sportifyUI.showToast("Please enter player name and select a team.", "error");
        return;
    }

    if (!Number.isInteger(jersey_number) || jersey_number < 1) {
        window.sportifyUI.showToast("Jersey number must be a positive whole number.", "error");
        return;
    }

    const duplicateJersey = players.some(
        p => p.team_id === team_id && p.jersey_number === jersey_number && p.id !== editingPlayerId
    );
    if (duplicateJersey) {
        window.sportifyUI.showToast(`Jersey #${jersey_number} is already assigned on this team.`, "error");
        return;
    }

    const payload = { name, team_id, jersey_number, player_role };

    let error;
    if (editingPlayerId !== null) {
        ({ error } = await supabaseClient
            .from("players")
            .update(payload)
            .eq("id", editingPlayerId));
    } else {
        ({ error } = await supabaseClient
            .from("players")
            .insert([payload]));
    }

    if (error) {
        window.sportifyUI.showToast(error.message, "error");
        return;
    }

    window.sportifyUI.showToast(
        editingPlayerId !== null ? "Player updated successfully!" : "Player added successfully!"
    );

    resetPlayerForm();
    playerFormPanel.hidden = true;
    await loadPlayers();
});

// DELETE PLAYER
async function deletePlayer(id) {
    if (!confirm("Are you sure you want to delete this player?")) {
        return;
    }

    const { error } = await supabaseClient
        .from("players")
        .delete()
        .eq("id", id);

    if (error) {
        window.sportifyUI.showToast(error.message, "error");
        return;
    }

    window.sportifyUI.showToast("Player deleted successfully!");
    await loadPlayers();
}

// SEARCH & FILTER PLAYERS
function applyPlayerFilters() {
    const search = (playerSearch.value || "").toLowerCase();
    const teamFilter = playerTeamFilter ? Number(playerTeamFilter.value) : 0;

    const filtered = players.filter(player => {
        const matchesSearch =
            (player.name || "").toLowerCase().includes(search) ||
            (player.teams?.name || "").toLowerCase().includes(search) ||
            (player.player_role || "").toLowerCase().includes(search) ||
            String(player.jersey_number || "").includes(search);
        const matchesTeam = !teamFilter || player.team_id === teamFilter;
        return matchesSearch && matchesTeam;
    });

    displayPlayers(filtered);
}

playerSearch.addEventListener("input", applyPlayerFilters);
if (playerTeamFilter) {
    playerTeamFilter.addEventListener("change", applyPlayerFilters);
}

// INITIALIZE
async function initializePage() {
    if (await checkSession()) {
        await loadTeamOptions();
        await loadPlayers();
    }
}

initializePage();
