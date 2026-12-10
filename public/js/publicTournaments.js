const grid = document.getElementById("publicTournamentsGrid");
const searchInput = document.getElementById("publicTournamentSearch");
const sportFilter = document.getElementById("publicSportFilter");
const statusFilter = document.getElementById("publicStatusFilter");

let publishedList = [];

async function loadPublicTournaments() {
    try {
        publishedList = await window.sportify.api("/api/public/tournaments");
        renderFiltered();
    } catch (err) {
        grid.innerHTML = `<div class="management-card"><p class="empty-note">${window.sportify.esc(err.message)}</p></div>`;
    }
}

function renderFiltered() {
    const q = (searchInput.value || "").toLowerCase();
    const sport = sportFilter.value;
    const status = statusFilter.value;

    const filtered = publishedList.filter(t => {
        const matchSearch =
            t.tournament_name.toLowerCase().includes(q) ||
            t.sport.toLowerCase().includes(q) ||
            t.venue.toLowerCase().includes(q);
        const matchSport = !sport || t.sport === sport;
        const matchStatus = !status || t.status === status;
        return matchSearch && matchSport && matchStatus;
    });

    grid.innerHTML = "";
    if (filtered.length === 0) {
        grid.innerHTML = `<div class="management-card"><p class="empty-note">No published tournaments match your filter.</p></div>`;
        return;
    }

    filtered.forEach(t => {
        const card = document.createElement("article");
        card.className = "management-card tournament-public-card";

        const top = document.createElement("div");
        top.className = "card-top-row";
        const sportTag = document.createElement("span");
        sportTag.className = "sport-pill";
        sportTag.textContent = `${window.sportify.sportIcon(t.sport)} ${t.sport}`;
        top.append(sportTag, window.sportify.badge(t.status));

        const title = document.createElement("h3");
        title.textContent = t.tournament_name;

        const desc = document.createElement("p");
        desc.textContent = t.description || `${t.format} tournament held at ${t.venue}.`;

        const meta = document.createElement("div");
        meta.className = "card-meta-list";
        meta.innerHTML = `
            <div><strong>Dates:</strong> ${window.sportify.formatDate(t.start_date)} – ${window.sportify.formatDate(t.end_date)}</div>
            <div><strong>Venue:</strong> ${window.sportify.esc(t.venue)}</div>
            <div><strong>Teams:</strong> ${t.approved_teams || 0} / ${t.max_teams}</div>
        `;

        const actions = document.createElement("div");
        actions.className = "card-actions-row";
        const detailsBtn = document.createElement("a");
        detailsBtn.href = `/tournament-details.html?id=${t.tournament_id}`;
        detailsBtn.className = "primary-btn btn-sm";
        detailsBtn.textContent = "View Details →";
        actions.appendChild(detailsBtn);

        card.append(top, title, desc, meta, actions);
        grid.appendChild(card);
    });
}

searchInput.addEventListener("input", renderFiltered);
sportFilter.addEventListener("change", renderFiltered);
statusFilter.addEventListener("change", renderFiltered);

loadPublicTournaments();
