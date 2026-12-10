const tableBody = document.getElementById("adminRegTable");
const searchInput = document.getElementById("regSearch");
const statusFilter = document.getElementById("regStatusFilter");
const detailPanel = document.getElementById("regDetailPanel");
const detailBody = document.getElementById("regDetailBody");

let registrations = [];
let activeRegId = null;

async function loadRegistrations() {
    try {
        registrations = await window.sportify.api("/api/admin/registrations");
        renderTable();
    } catch (err) {
        window.sportify.toast(err.message, "error");
    }
}

function renderTable() {
    const q = (searchInput.value || "").toLowerCase();
    const st = statusFilter.value;
    const filtered = registrations.filter(r => {
        const matchQ =
            r.reference_number.toLowerCase().includes(q) ||
            r.team_name.toLowerCase().includes(q) ||
            r.captain_name.toLowerCase().includes(q) ||
            r.tournament_name.toLowerCase().includes(q);
        const matchSt = !st || r.status === st;
        return matchQ && matchSt;
    });

    tableBody.innerHTML = "";
    if (filtered.length === 0) {
        tableBody.innerHTML = `<tr><td colspan="7" class="empty-cell">No registrations found.</td></tr>`;
        return;
    }

    filtered.forEach(r => {
        const tr = document.createElement("tr");

        const tdRef = document.createElement("td");
        tdRef.className = "cell-strong";
        tdRef.textContent = r.reference_number;

        const tdTourn = document.createElement("td");
        tdTourn.textContent = r.tournament_name;

        const tdTeam = document.createElement("td");
        tdTeam.innerHTML = `<div class="cell-strong">${window.sportify.esc(r.team_name)}</div>
            <div class="cell-sub">${r.player_count || 0} players</div>`;

        const tdCap = document.createElement("td");
        tdCap.textContent = r.captain_name;

        const tdDate = document.createElement("td");
        tdDate.textContent = window.sportify.formatDate(r.registration_date);

        const tdStatus = document.createElement("td");
        tdStatus.appendChild(window.sportify.badge(r.status));
        if (r.rejection_reason) {
            const sub = document.createElement("div");
            sub.className = "cell-sub";
            sub.textContent = r.rejection_reason;
            tdStatus.appendChild(sub);
        }

        const tdActions = document.createElement("td");
        tdActions.className = "action-group";

        const viewBtn = document.createElement("button");
        viewBtn.type = "button";
        viewBtn.className = "table-btn table-btn-neutral";
        viewBtn.textContent = "View Details";
        viewBtn.addEventListener("click", () => viewDetails(r.registration_id));
        tdActions.appendChild(viewBtn);

        if (r.status !== "Approved") {
            const appBtn = document.createElement("button");
            appBtn.type = "button";
            appBtn.className = "table-btn table-btn-edit";
            appBtn.textContent = "Approve";
            appBtn.addEventListener("click", () => approveReg(r.registration_id));
            tdActions.appendChild(appBtn);
        }

        if (r.status !== "Rejected") {
            const rejBtn = document.createElement("button");
            rejBtn.type = "button";
            rejBtn.className = "table-btn table-btn-delete";
            rejBtn.textContent = "Reject";
            rejBtn.addEventListener("click", () => rejectReg(r.registration_id));
            tdActions.appendChild(rejBtn);
        }

        tr.append(tdRef, tdTourn, tdTeam, tdCap, tdDate, tdStatus, tdActions);
        tableBody.appendChild(tr);
    });
}

async function viewDetails(id) {
    try {
        const d = await window.sportify.api(`/api/admin/registrations/${id}`);
        activeRegId = id;
        document.getElementById("regDetailHeading").textContent = `${d.reference_number} — ${d.team_name}`;
        const playersHtml = (d.players || [])
            .map(p => `<li>${window.sportify.esc(p.player_name)}${p.player_identifier ? ` (${window.sportify.esc(p.player_identifier)})` : ""}</li>`)
            .join("");

        detailBody.innerHTML = `
            <div class="detail-kv-grid">
                <div><strong>Tournament:</strong> ${window.sportify.esc(d.tournament_name)} (${window.sportify.esc(d.sport)})</div>
                <div><strong>Status:</strong> ${window.sportify.esc(d.status)}</div>
                <div><strong>Captain:</strong> ${window.sportify.esc(d.captain_name)}</div>
                <div><strong>Phone:</strong> ${window.sportify.esc(d.captain_phone)}</div>
                <div><strong>Email:</strong> ${window.sportify.esc(d.captain_email)}</div>
                <div><strong>Roster Count:</strong> ${(d.players || []).length} (Allowed: ${d.min_players}–${d.max_players})</div>
            </div>
            <div class="detail-players-box">
                <strong>Submitted Players:</strong>
                <ul class="public-roster-list">${playersHtml}</ul>
            </div>
        `;
        detailPanel.hidden = false;
        detailPanel.scrollIntoView({ behavior: "smooth", block: "nearest" });
    } catch (err) {
        window.sportify.toast(err.message, "error");
    }
}

async function approveReg(id) {
    try {
        await window.sportify.api(`/api/admin/registrations/${id}/approve`, { method: "PATCH" });
        window.sportify.toast("Registration approved! Team is now eligible for fixtures.");
        detailPanel.hidden = true;
        await loadRegistrations();
    } catch (err) {
        window.sportify.toast(err.message, "error");
    }
}

async function rejectReg(id) {
    const reason = prompt("Optional rejection reason (leave blank if none):", "");
    if (reason === null) return;
    try {
        await window.sportify.api(`/api/admin/registrations/${id}/reject`, {
            method: "PATCH",
            body: JSON.stringify({ rejection_reason: reason })
        });
        window.sportify.toast("Registration rejected.");
        detailPanel.hidden = true;
        await loadRegistrations();
    } catch (err) {
        window.sportify.toast(err.message, "error");
    }
}

document.getElementById("detailApproveBtn").addEventListener("click", () => activeRegId && approveReg(activeRegId));
document.getElementById("detailRejectBtn").addEventListener("click", () => activeRegId && rejectReg(activeRegId));
document.getElementById("closeRegDetailBtn").addEventListener("click", () => { detailPanel.hidden = true; });
searchInput.addEventListener("input", renderTable);
statusFilter.addEventListener("change", renderTable);

(async () => {
    if (await window.requireAdminSession()) await loadRegistrations();
})();
