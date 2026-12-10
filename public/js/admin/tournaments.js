const panel = document.getElementById("adminTournPanel");
const form = document.getElementById("adminTournForm");
const tableBody = document.getElementById("adminTournTable");
const searchInput = document.getElementById("adminTournSearch");

let list = [];
let editingId = null;

document.getElementById("newTournamentBtn").addEventListener("click", () => {
    editingId = null;
    form.reset();
    document.getElementById("tFormat").value = "League";
    document.getElementById("tMaxTeams").value = 8;
    document.getElementById("tMinPlayers").value = 3;
    document.getElementById("tMaxPlayers").value = 15;
    document.getElementById("tWinPts").value = 3;
    document.getElementById("tDrawPts").value = 1;
    document.getElementById("tLossPts").value = 0;
    document.getElementById("adminTournFormTitle").textContent = "Create Tournament";
    panel.hidden = false;
});

document.getElementById("cancelTournBtn").addEventListener("click", () => {
    editingId = null;
    panel.hidden = true;
});

async function loadTournaments() {
    try {
        list = await window.sportify.api("/api/admin/tournaments");
        renderTable();
    } catch (err) {
        window.sportify.toast(err.message, "error");
    }
}

function renderTable() {
    const q = (searchInput.value || "").toLowerCase();
    const filtered = list.filter(t =>
        t.tournament_name.toLowerCase().includes(q) ||
        t.sport.toLowerCase().includes(q) ||
        t.venue.toLowerCase().includes(q)
    );

    tableBody.innerHTML = "";
    if (filtered.length === 0) {
        tableBody.innerHTML = `<tr><td colspan="6" class="empty-cell">No tournaments found.</td></tr>`;
        return;
    }

    filtered.forEach(t => {
        const tr = document.createElement("tr");

        const tdName = document.createElement("td");
        tdName.innerHTML = `<div class="cell-strong">${window.sportify.esc(t.tournament_name)}</div>
            <div class="cell-sub">${window.sportify.sportIcon(t.sport)} ${window.sportify.esc(t.sport)} · ${window.sportify.esc(t.format)}</div>`;

        const tdDates = document.createElement("td");
        tdDates.innerHTML = `<div>${window.sportify.formatDate(t.start_date)} – ${window.sportify.formatDate(t.end_date)}</div>
            <div class="cell-sub">${window.sportify.esc(t.venue)} · Deadline: ${window.sportify.formatDate(t.registration_deadline)}</div>`;

        const tdLimits = document.createElement("td");
        tdLimits.innerHTML = `<div>${t.approved_teams || 0} / ${t.max_teams} teams (${t.pending_registrations || 0} pending)</div>
            <div class="cell-sub">Roster: ${t.min_players}–${t.max_players} players</div>`;

        const tdStatus = document.createElement("td");
        tdStatus.appendChild(window.sportify.badge(t.status));

        const tdPub = document.createElement("td");
        const pubBtn = document.createElement("button");
        pubBtn.type = "button";
        pubBtn.className = `table-btn ${t.is_published ? "table-btn-edit" : "table-btn-neutral"}`;
        pubBtn.textContent = t.is_published ? "Published" : "Draft";
        pubBtn.addEventListener("click", () => togglePublish(t));
        tdPub.appendChild(pubBtn);

        const tdActions = document.createElement("td");
        tdActions.className = "action-group";

        const editBtn = document.createElement("button");
        editBtn.type = "button";
        editBtn.className = "table-btn table-btn-edit";
        editBtn.textContent = "Edit";
        editBtn.addEventListener("click", () => openEdit(t));

        const regBtn = document.createElement("button");
        regBtn.type = "button";
        regBtn.className = "table-btn table-btn-neutral";
        regBtn.textContent = t.status === "Registration Open" ? "Close Reg" : "Open Reg";
        regBtn.addEventListener("click", () => toggleRegistration(t));

        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "table-btn table-btn-delete";
        delBtn.textContent = "Delete";
        delBtn.addEventListener("click", () => deleteTournament(t));

        tdActions.append(editBtn, regBtn, delBtn);
        tr.append(tdName, tdDates, tdLimits, tdStatus, tdPub, tdActions);
        tableBody.appendChild(tr);
    });
}

function openEdit(t) {
    editingId = t.tournament_id;
    document.getElementById("adminTournFormTitle").textContent = `Edit: ${t.tournament_name}`;
    document.getElementById("tName").value = t.tournament_name;
    document.getElementById("tSport").value = t.sport;
    document.getElementById("tDesc").value = t.description || "";
    document.getElementById("tStart").value = String(t.start_date).slice(0, 10);
    document.getElementById("tEnd").value = String(t.end_date).slice(0, 10);
    document.getElementById("tVenue").value = t.venue;
    document.getElementById("tDeadline").value = String(t.registration_deadline).slice(0, 10);
    document.getElementById("tMaxTeams").value = t.max_teams;
    document.getElementById("tFormat").value = t.format;
    document.getElementById("tMinPlayers").value = t.min_players;
    document.getElementById("tMaxPlayers").value = t.max_players;
    document.getElementById("tWinPts").value = t.win_points;
    document.getElementById("tDrawPts").value = t.draw_points;
    document.getElementById("tLossPts").value = t.loss_points;
    document.getElementById("tStatus").value = t.status;
    document.getElementById("tPublished").checked = Boolean(t.is_published);
    panel.hidden = false;
    panel.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

async function togglePublish(t) {
    try {
        await window.sportify.api(`/api/admin/tournaments/${t.tournament_id}/publish`, {
            method: "PATCH",
            body: JSON.stringify({ is_published: !t.is_published })
        });
        window.sportify.toast(t.is_published ? "Tournament unpublished." : "Tournament published to public site!");
        await loadTournaments();
    } catch (err) {
        window.sportify.toast(err.message, "error");
    }
}

async function toggleRegistration(t) {
    const nextStatus = t.status === "Registration Open" ? "Registration Closed" : "Registration Open";
    try {
        await window.sportify.api(`/api/admin/tournaments/${t.tournament_id}/status`, {
            method: "PATCH",
            body: JSON.stringify({ status: nextStatus })
        });
        window.sportify.toast(`Status updated to ${nextStatus}.`);
        await loadTournaments();
    } catch (err) {
        window.sportify.toast(err.message, "error");
    }
}

async function deleteTournament(t) {
    if (!confirm(`Delete "${t.tournament_name}"?`)) return;
    try {
        await window.sportify.api(`/api/admin/tournaments/${t.tournament_id}`, { method: "DELETE" });
        window.sportify.toast("Tournament deleted.");
        await loadTournaments();
    } catch (err) {
        window.sportify.toast(err.message, "error");
    }
}

form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const payload = {
        tournament_name: document.getElementById("tName").value.trim(),
        sport: document.getElementById("tSport").value,
        description: document.getElementById("tDesc").value.trim(),
        start_date: document.getElementById("tStart").value,
        end_date: document.getElementById("tEnd").value,
        venue: document.getElementById("tVenue").value.trim(),
        registration_deadline: document.getElementById("tDeadline").value,
        max_teams: Number(document.getElementById("tMaxTeams").value),
        format: document.getElementById("tFormat").value.trim(),
        min_players: Number(document.getElementById("tMinPlayers").value),
        max_players: Number(document.getElementById("tMaxPlayers").value),
        win_points: Number(document.getElementById("tWinPts").value),
        draw_points: Number(document.getElementById("tDrawPts").value),
        loss_points: Number(document.getElementById("tLossPts").value),
        status: document.getElementById("tStatus").value,
        is_published: document.getElementById("tPublished").checked
    };

    try {
        if (editingId) {
            await window.sportify.api(`/api/admin/tournaments/${editingId}`, {
                method: "PUT",
                body: JSON.stringify(payload)
            });
            window.sportify.toast("Tournament updated!");
        } else {
            await window.sportify.api("/api/admin/tournaments", {
                method: "POST",
                body: JSON.stringify(payload)
            });
            window.sportify.toast("Tournament created!");
        }
        panel.hidden = true;
        editingId = null;
        await loadTournaments();
    } catch (err) {
        window.sportify.toast(err.message, "error");
    }
});

searchInput.addEventListener("input", renderTable);

(async () => {
    if (await window.requireAdminSession()) await loadTournaments();
})();
