const teamsGrid = document.getElementById("approvedTeamsGrid");
const searchInput = document.getElementById("teamRosterSearch");
const playerPanel = document.getElementById("playerEditPanel");
const playerForm = document.getElementById("adminPlayerForm");

let teamsData = [];

async function loadApprovedTeams() {
    try {
        teamsData = await window.sportify.api("/api/admin/teams");
        renderTeams();
    } catch (err) {
        window.sportify.toast(err.message, "error");
    }
}

function renderTeams() {
    const q = (searchInput.value || "").toLowerCase();
    const filtered = teamsData.filter(t =>
        t.team_name.toLowerCase().includes(q) ||
        t.tournament_name.toLowerCase().includes(q) ||
        t.captain_name.toLowerCase().includes(q) ||
        t.players.some(p => p.player_name.toLowerCase().includes(q))
    );

    teamsGrid.innerHTML = "";
    if (filtered.length === 0) {
        teamsGrid.innerHTML = `<div class="management-card"><p class="empty-note">No approved teams found.</p></div>`;
        return;
    }

    filtered.forEach(team => {
        const card = document.createElement("article");
        card.className = "management-card";

        const header = document.createElement("div");
        header.className = "card-top-row";
        header.innerHTML = `
            <div>
                <h3>${window.sportify.esc(team.team_name)}</h3>
                <div class="cell-sub">${window.sportify.esc(team.tournament_name)} · Ref: ${window.sportify.esc(team.reference_number)}</div>
            </div>
        `;
        const addBtn = document.createElement("button");
        addBtn.type = "button";
        addBtn.className = "table-btn table-btn-edit";
        addBtn.textContent = "+ Add Player";
        addBtn.addEventListener("click", () => openAddPlayer(team));
        header.appendChild(addBtn);

        const capMeta = document.createElement("div");
        capMeta.className = "team-captain-meta";
        capMeta.textContent = `Captain: ${team.captain_name} · ${team.captain_phone} · ${team.captain_email} (Roster: ${team.players.length}/${team.max_players})`;

        const list = document.createElement("div");
        list.className = "roster-admin-list";

        team.players.forEach(p => {
            const row = document.createElement("div");
            row.className = "roster-admin-row";

            const label = document.createElement("span");
            label.textContent = p.player_identifier
                ? `${p.player_name} (${p.player_identifier})`
                : p.player_name;

            const btns = document.createElement("div");
            btns.className = "action-group";

            const editBtn = document.createElement("button");
            editBtn.type = "button";
            editBtn.className = "table-btn table-btn-edit";
            editBtn.textContent = "Edit";
            editBtn.addEventListener("click", () => openEditPlayer(team, p));

            const delBtn = document.createElement("button");
            delBtn.type = "button";
            delBtn.className = "table-btn table-btn-delete";
            delBtn.textContent = "Remove";
            delBtn.addEventListener("click", () => removePlayer(p.player_id, p.player_name));

            btns.append(editBtn, delBtn);
            row.append(label, btns);
            list.appendChild(row);
        });

        card.append(header, capMeta, list);
        teamsGrid.appendChild(card);
    });
}

function openAddPlayer(team) {
    document.getElementById("playerPanelTitle").textContent = `Add Player to ${team.team_name}`;
    document.getElementById("pTeamId").value = team.team_id;
    document.getElementById("pEditId").value = "";
    document.getElementById("pName").value = "";
    document.getElementById("pIdentifier").value = "";
    playerPanel.hidden = false;
    playerPanel.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function openEditPlayer(team, player) {
    document.getElementById("playerPanelTitle").textContent = `Edit Player (${team.team_name})`;
    document.getElementById("pTeamId").value = team.team_id;
    document.getElementById("pEditId").value = player.player_id;
    document.getElementById("pName").value = player.player_name;
    document.getElementById("pIdentifier").value = player.player_identifier || "";
    playerPanel.hidden = false;
    playerPanel.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

async function removePlayer(playerId, name) {
    if (!confirm(`Remove player "${name}"?`)) return;
    try {
        await window.sportify.api(`/api/admin/players/${playerId}`, { method: "DELETE" });
        window.sportify.toast("Player removed.");
        await loadApprovedTeams();
    } catch (err) {
        window.sportify.toast(err.message, "error");
    }
}

document.getElementById("cancelPlayerPanelBtn").addEventListener("click", () => {
    playerPanel.hidden = true;
});

playerForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const editId = document.getElementById("pEditId").value;
    const payload = {
        team_id: Number(document.getElementById("pTeamId").value),
        player_name: document.getElementById("pName").value.trim(),
        player_identifier: document.getElementById("pIdentifier").value.trim()
    };

    try {
        if (editId) {
            await window.sportify.api(`/api/admin/players/${editId}`, {
                method: "PUT",
                body: JSON.stringify(payload)
            });
            window.sportify.toast("Player updated.");
        } else {
            await window.sportify.api("/api/admin/players", {
                method: "POST",
                body: JSON.stringify(payload)
            });
            window.sportify.toast("Player added.");
        }
        playerPanel.hidden = true;
        await loadApprovedTeams();
    } catch (err) {
        window.sportify.toast(err.message, "error");
    }
});

searchInput.addEventListener("input", renderTeams);

(async () => {
    if (await window.requireAdminSession()) await loadApprovedTeams();
})();
