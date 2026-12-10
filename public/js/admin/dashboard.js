document.addEventListener("DOMContentLoaded", async () => {
    const admin = await window.requireAdminSession();
    if (!admin) return;

    try {
        const data = await window.sportify.api("/api/admin/dashboard");
        const s = data.summary;

        document.getElementById("sumTournaments").textContent = s.total_tournaments;
        document.getElementById("sumApprovedTeams").textContent = s.approved_teams;
        document.getElementById("sumPendingRegs").textContent = s.pending_registrations;
        document.getElementById("sumReferees").textContent = s.total_referees;
        document.getElementById("sumTotalMatches").textContent = s.total_matches;
        document.getElementById("sumUpcomingMatches").textContent = s.upcoming_matches;
        document.getElementById("sumCompletedMatches").textContent = s.completed_matches;

        renderRegs(data.recentRegistrations || []);
        renderUpcoming(data.upcomingMatches || []);
        renderResults(data.recentResults || []);
    } catch (err) {
        window.sportify.toast(err.message, "error");
    }
});

function renderRegs(list) {
    const el = document.getElementById("dashRecentRegs");
    el.innerHTML = "";
    if (list.length === 0) {
        el.innerHTML = `<p class="empty-note">No team registrations yet.</p>`;
        return;
    }
    list.forEach(r => {
        const item = document.createElement("div");
        item.className = "feed-item";
        const main = document.createElement("div");
        main.className = "feed-main";
        const strong = document.createElement("strong");
        strong.textContent = `${r.team_name} (${r.reference_number})`;
        const span = document.createElement("span");
        span.textContent = `${r.tournament_name} · Capt: ${r.captain_name}`;
        main.append(strong, span);
        item.append(main, window.sportify.badge(r.status));
        el.appendChild(item);
    });
}

function renderUpcoming(list) {
    const el = document.getElementById("dashUpcomingMatches");
    el.innerHTML = "";
    if (list.length === 0) {
        el.innerHTML = `<p class="empty-note">No upcoming fixtures scheduled.</p>`;
        return;
    }
    list.forEach(m => {
        const item = document.createElement("div");
        item.className = "feed-item";
        const main = document.createElement("div");
        main.className = "feed-main";
        const strong = document.createElement("strong");
        strong.textContent = `${m.team_a_name} vs ${m.team_b_name}`;
        const span = document.createElement("span");
        span.textContent = `${m.tournament_name} · ${window.sportify.formatDate(m.match_date)} ${window.sportify.formatTime(m.match_time)}`;
        main.append(strong, span);
        item.append(main, window.sportify.badge(m.status));
        el.appendChild(item);
    });
}

function renderResults(list) {
    const el = document.getElementById("dashRecentResults");
    el.innerHTML = "";
    if (list.length === 0) {
        el.innerHTML = `<p class="empty-note">No results submitted yet.</p>`;
        return;
    }
    list.forEach(m => {
        const item = document.createElement("div");
        item.className = "feed-item";
        const main = document.createElement("div");
        main.className = "feed-main";
        const strong = document.createElement("strong");
        strong.textContent = `${m.team_a_name} ${m.team_a_score} – ${m.team_b_score} ${m.team_b_name}`;
        const span = document.createElement("span");
        span.textContent = `${m.tournament_name} · ${m.result || "Completed"}`;
        main.append(strong, span);
        item.append(main, window.sportify.badge("Completed"));
        el.appendChild(item);
    });
}
