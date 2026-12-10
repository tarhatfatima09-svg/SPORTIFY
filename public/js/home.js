document.addEventListener("DOMContentLoaded", async () => {
    const tGrid = document.getElementById("homeTournamentsGrid");
    const upList = document.getElementById("homeUpcomingMatches");
    const resList = document.getElementById("homeRecentResults");

    try {
        const data = await window.sportify.api("/api/public/home");
        renderTournaments(tGrid, data.tournaments || []);
        renderUpcoming(upList, data.upcomingMatches || []);
        renderResults(resList, data.recentResults || []);
    } catch (err) {
        tGrid.innerHTML = `<div class="management-card"><p class="empty-note">${window.sportify.esc(err.message)}</p></div>`;
        upList.innerHTML = `<p class="empty-note">Unable to load upcoming matches.</p>`;
        resList.innerHTML = `<p class="empty-note">Unable to load match results.</p>`;
    }
});

function renderTournaments(container, list) {
    container.innerHTML = "";
    if (list.length === 0) {
        container.innerHTML = `<div class="management-card"><p class="empty-note">No published tournaments available yet.</p></div>`;
        return;
    }

    list.forEach(t => {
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

        const meta = document.createElement("p");
        meta.textContent = `${window.sportify.formatDate(t.start_date)} – ${window.sportify.formatDate(t.end_date)} · ${t.venue}`;

        const teamsInfo = document.createElement("div");
        teamsInfo.className = "card-meta-line";
        teamsInfo.textContent = `Participating Teams: ${t.approved_teams || 0}`;

        const actions = document.createElement("div");
        actions.className = "card-actions-row";
        const detailsLink = document.createElement("a");
        detailsLink.href = `/tournament-details.html?id=${t.tournament_id}`;
        detailsLink.textContent = "View Details →";
        actions.appendChild(detailsLink);

        card.append(top, title, meta, teamsInfo, actions);
        container.appendChild(card);
    });
}

function renderUpcoming(container, list) {
    container.innerHTML = "";
    if (list.length === 0) {
        container.innerHTML = `<p class="empty-note">No upcoming matches scheduled yet.</p>`;
        return;
    }

    list.forEach(m => {
        const item = document.createElement("a");
        item.href = `/tournament-details.html?id=${m.tournament_id}`;
        item.className = "feed-item";

        const main = document.createElement("div");
        main.className = "feed-main";
        const strong = document.createElement("strong");
        strong.textContent = `${m.team_a_name} vs ${m.team_b_name}`;
        const span = document.createElement("span");
        span.textContent = `${m.tournament_name} · ${window.sportify.formatDate(m.match_date)} | ${window.sportify.formatTime(m.match_time)} | ${m.venue}`;
        main.append(strong, span);

        item.append(main, window.sportify.badge(m.status));
        container.appendChild(item);
    });
}

function renderResults(container, list) {
    container.innerHTML = "";
    if (list.length === 0) {
        container.innerHTML = `<p class="empty-note">No completed match results yet.</p>`;
        return;
    }

    list.forEach(m => {
        const item = document.createElement("a");
        item.href = `/tournament-details.html?id=${m.tournament_id}`;
        item.className = "feed-item";

        const main = document.createElement("div");
        main.className = "feed-main";
        const strong = document.createElement("strong");
        strong.textContent = `${m.team_a_name} ${m.team_a_score} – ${m.team_b_score} ${m.team_b_name}`;
        const span = document.createElement("span");
        span.textContent = `${m.tournament_name} · Result: ${m.result || "Completed"}`;
        main.append(strong, span);

        item.append(main, window.sportify.badge("Completed"));
        container.appendChild(item);
    });
}
