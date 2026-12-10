const tableBody = document.getElementById("adminScoresTable");
const scorePanel = document.getElementById("adminScorePanel");
const scoreForm = document.getElementById("adminScoreForm");

async function loadScores() {
    try {
        const list = await window.sportify.api("/api/admin/scores");
        renderTable(list);
    } catch (err) {
        window.sportify.toast(err.message, "error");
    }
}

function renderTable(list) {
    tableBody.innerHTML = "";
    if (list.length === 0) {
        tableBody.innerHTML = `<tr><td colspan="10" class="empty-cell">No matches scheduled yet.</td></tr>`;
        return;
    }

    list.forEach(m => {
        const tr = document.createElement("tr");
        const scoreText = (m.team_a_score !== null && m.team_b_score !== null)
            ? `${m.team_a_score} – ${m.team_b_score}`
            : "-";

        tr.innerHTML = `
            <td class="cell-strong">${window.sportify.esc(m.match_number)}</td>
            <td>${window.sportify.esc(m.tournament_name)}</td>
            <td class="cell-strong">${window.sportify.esc(m.team_a_name)}</td>
            <td class="cell-strong">${window.sportify.esc(m.team_b_name)}</td>
            <td>${window.sportify.formatDate(m.match_date)}</td>
            <td>${window.sportify.esc(m.referee_name)}</td>
            <td class="score-num">${scoreText}</td>
            <td>${window.sportify.esc(m.result || "-")}</td>
        `;

        const tdStatus = document.createElement("td");
        tdStatus.appendChild(window.sportify.badge(m.status));
        tr.appendChild(tdStatus);

        const tdAct = document.createElement("td");
        if (m.status !== "Cancelled") {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "table-btn table-btn-edit";
            btn.textContent = m.status === "Completed" ? "Correct Score" : "Enter Score";
            btn.addEventListener("click", () => openScoreEditor(m));
            tdAct.appendChild(btn);
        } else {
            tdAct.textContent = "-";
        }
        tr.appendChild(tdAct);

        tableBody.appendChild(tr);
    });
}

function openScoreEditor(m) {
    document.getElementById("scorePanelTitle").textContent = `${m.match_number}: ${m.team_a_name} vs ${m.team_b_name}`;
    document.getElementById("sMatchId").value = m.match_id;
    document.getElementById("sLabelA").textContent = `${m.team_a_name} Score`;
    document.getElementById("sLabelB").textContent = `${m.team_b_name} Score`;
    document.getElementById("sTeamA").value = m.team_a_score ?? 0;
    document.getElementById("sTeamB").value = m.team_b_score ?? 0;
    scorePanel.hidden = false;
    scorePanel.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

document.getElementById("cancelScoreBtn").addEventListener("click", () => {
    scorePanel.hidden = true;
});

scoreForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const matchId = document.getElementById("sMatchId").value;
    const team_a_score = Number(document.getElementById("sTeamA").value);
    const team_b_score = Number(document.getElementById("sTeamB").value);

    try {
        await window.sportify.api(`/api/admin/scores/${matchId}`, {
            method: "PUT",
            body: JSON.stringify({ team_a_score, team_b_score })
        });
        window.sportify.toast("Score updated and tournament standings recalculated!");
        scorePanel.hidden = true;
        await loadScores();
    } catch (err) {
        window.sportify.toast(err.message, "error");
    }
});

(async () => {
    if (await window.requireAdminSession()) await loadScores();
})();
