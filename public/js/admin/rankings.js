const tournSelect = document.getElementById("adminRankTournSelect");
const tableBody = document.getElementById("adminRankTable");

async function loadTournamentList() {
    try {
        const list = await window.sportify.api("/api/admin/tournaments");
        tournSelect.innerHTML = '<option value="">Select Tournament</option>';
        list.forEach(t => {
            const opt = document.createElement("option");
            opt.value = t.tournament_id;
            opt.textContent = `${t.tournament_name} (${t.sport})`;
            tournSelect.appendChild(opt);
        });

        if (list.length > 0) {
            tournSelect.value = list[0].tournament_id;
            await loadStandings(list[0].tournament_id);
        }
    } catch (err) {
        window.sportify.toast(err.message, "error");
    }
}

async function loadStandings(tournamentId) {
    if (!tournamentId) {
        tableBody.innerHTML = `<tr><td colspan="7" class="empty-cell">Select a tournament to view calculated standings.</td></tr>`;
        return;
    }

    try {
        const data = await window.sportify.api(`/api/admin/rankings?tournament_id=${tournamentId}`);
        const rows = data.standings || [];
        tableBody.innerHTML = "";
        if (rows.length === 0) {
            tableBody.innerHTML = `<tr><td colspan="7" class="empty-cell">No approved teams in this tournament yet.</td></tr>`;
            return;
        }

        rows.forEach(r => {
            const tr = document.createElement("tr");
            if (r.position === 1 && r.played > 0) tr.className = "rank-top-row";
            tr.innerHTML = `
                <td><span class="rank-badge rank-${r.position <= 3 ? r.position : "other"}">${r.position}</span></td>
                <td class="cell-strong">${window.sportify.esc(r.team_name)}</td>
                <td>${r.played}</td>
                <td>${r.won}</td>
                <td>${r.drawn}</td>
                <td>${r.lost}</td>
                <td><span class="points-pill">${r.points}</span></td>
            `;
            tableBody.appendChild(tr);
        });
    } catch (err) {
        window.sportify.toast(err.message, "error");
    }
}

tournSelect.addEventListener("change", () => loadStandings(tournSelect.value));

(async () => {
    if (await window.requireAdminSession()) await loadTournamentList();
})();
