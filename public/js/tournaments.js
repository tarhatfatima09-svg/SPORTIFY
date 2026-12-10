const addTournamentBtn = document.getElementById("addTournamentBtn");
const tournamentFormPanel = document.getElementById("tournamentFormPanel");
const tournamentForm = document.getElementById("tournamentForm");
const tournamentTable = document.getElementById("tournamentTable");
const tournamentSearch = document.getElementById("tournamentSearch");
const tournamentSportFilter = document.getElementById("tournamentSportFilter");
const tournamentFormTitle = document.getElementById("tournamentFormTitle");
const cancelTournamentEditBtn = document.getElementById("cancelTournamentEdit");

let tournaments = [];
let editingTournamentId = null;

// SHOW / RESET FORM
addTournamentBtn.addEventListener("click", () => {
    if (!tournamentFormPanel.hidden && editingTournamentId === null) {
        tournamentFormPanel.hidden = true;
        return;
    }
    resetTournamentForm();
    tournamentFormPanel.hidden = false;
    document.getElementById("tournamentName").focus();
});

if (cancelTournamentEditBtn) {
    cancelTournamentEditBtn.addEventListener("click", () => {
        resetTournamentForm();
        tournamentFormPanel.hidden = true;
    });
}

function resetTournamentForm() {
    editingTournamentId = null;
    tournamentForm.reset();
    const statusEl = document.getElementById("tournamentStatus");
    if (statusEl) statusEl.value = "Upcoming";
    if (tournamentFormTitle) tournamentFormTitle.textContent = "Create Tournament";
    const submitBtn = tournamentForm.querySelector('button[type="submit"]');
    if (submitBtn) submitBtn.textContent = "Save Tournament";
    if (cancelTournamentEditBtn) cancelTournamentEditBtn.hidden = true;
}

function startEditTournament(tournament) {
    editingTournamentId = tournament.id;
    document.getElementById("tournamentName").value = tournament.name || "";
    document.getElementById("sport").value = tournament.sport || "";
    document.getElementById("startDate").value = tournament.start_date || "";
    document.getElementById("endDate").value = tournament.end_date || "";
    document.getElementById("location").value = tournament.location || "";
    const statusEl = document.getElementById("tournamentStatus");
    if (statusEl) statusEl.value = tournament.status || "Upcoming";

    if (tournamentFormTitle) tournamentFormTitle.textContent = "Edit Tournament";
    const submitBtn = tournamentForm.querySelector('button[type="submit"]');
    if (submitBtn) submitBtn.textContent = "Update Tournament";
    if (cancelTournamentEditBtn) cancelTournamentEditBtn.hidden = false;

    tournamentFormPanel.hidden = false;
    tournamentFormPanel.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

// LOAD TOURNAMENTS
async function loadTournaments() {
    const { data, error } = await supabaseClient
        .from("tournaments")
        .select("*")
        .order("id", { ascending: false });

    if (error) {
        window.sportifyUI.showToast(error.message, "error");
        return;
    }

    tournaments = data || [];
    applyTournamentFilters();
}

// DISPLAY TOURNAMENTS
function displayTournaments(list) {
    tournamentTable.innerHTML = "";

    if (list.length === 0) {
        tournamentTable.innerHTML =
            '<tr><td colspan="6" class="empty-cell">No tournaments found.</td></tr>';
        return;
    }

    list.forEach(tournament => {
        const row = document.createElement("tr");

        const nameCell = document.createElement("td");
        nameCell.className = "cell-strong";
        nameCell.textContent = tournament.name || "-";
        row.appendChild(nameCell);

        const sportCell = document.createElement("td");
        sportCell.textContent = `${window.sportifyUI.sportIcon(tournament.sport)} ${tournament.sport || "-"}`;
        row.appendChild(sportCell);

        const dateCell = document.createElement("td");
        const startText = window.sportifyUI.formatDate(tournament.start_date);
        const endText = tournament.end_date ? ` – ${window.sportifyUI.formatDate(tournament.end_date)}` : "";
        dateCell.textContent = `${startText}${endText}`;
        row.appendChild(dateCell);

        const locCell = document.createElement("td");
        locCell.textContent = tournament.location || "-";
        row.appendChild(locCell);

        const statusCell = document.createElement("td");
        statusCell.appendChild(window.sportifyUI.statusBadge(tournament.status || "Upcoming"));
        row.appendChild(statusCell);

        const actionCell = document.createElement("td");
        actionCell.className = "action-group";

        const editBtn = document.createElement("button");
        editBtn.type = "button";
        editBtn.textContent = "Edit";
        editBtn.className = "table-btn table-btn-edit";
        editBtn.addEventListener("click", () => startEditTournament(tournament));

        const deleteBtn = document.createElement("button");
        deleteBtn.type = "button";
        deleteBtn.textContent = "Delete";
        deleteBtn.className = "table-btn table-btn-delete";
        deleteBtn.addEventListener("click", () => deleteTournament(tournament.id));

        actionCell.append(editBtn, deleteBtn);
        row.appendChild(actionCell);

        tournamentTable.appendChild(row);
    });
}

// CREATE OR UPDATE TOURNAMENT
tournamentForm.addEventListener("submit", async (e) => {
    e.preventDefault();

    const name = document.getElementById("tournamentName").value.trim();
    const sport = document.getElementById("sport").value;
    const start_date = document.getElementById("startDate").value;
    const end_date = document.getElementById("endDate").value;
    const location = document.getElementById("location").value.trim();
    const statusEl = document.getElementById("tournamentStatus");
    const status = statusEl ? statusEl.value : "Upcoming";

    if (!name || !sport || !start_date || !end_date || !location) {
        window.sportifyUI.showToast("Please complete all tournament fields.", "error");
        return;
    }

    if (end_date < start_date) {
        window.sportifyUI.showToast("End date cannot be before start date.", "error");
        return;
    }

    const payload = { name, sport, start_date, end_date, location, status };

    let error;
    if (editingTournamentId !== null) {
        ({ error } = await supabaseClient
            .from("tournaments")
            .update(payload)
            .eq("id", editingTournamentId));
    } else {
        ({ error } = await supabaseClient
            .from("tournaments")
            .insert([payload]));
    }

    if (error) {
        window.sportifyUI.showToast(error.message, "error");
        return;
    }

    window.sportifyUI.showToast(
        editingTournamentId !== null
            ? "Tournament updated successfully!"
            : "Tournament created successfully!"
    );

    resetTournamentForm();
    tournamentFormPanel.hidden = true;
    await loadTournaments();
});

// DELETE TOURNAMENT
async function deleteTournament(id) {
    if (!confirm("Delete this tournament? Related teams and fixtures will also be removed.")) {
        return;
    }

    const { error } = await supabaseClient
        .from("tournaments")
        .delete()
        .eq("id", id);

    if (error) {
        window.sportifyUI.showToast(error.message, "error");
        return;
    }

    window.sportifyUI.showToast("Tournament deleted successfully!");
    await loadTournaments();
}

// SEARCH & FILTER
function applyTournamentFilters() {
    const search = (tournamentSearch.value || "").toLowerCase();
    const sportFilter = tournamentSportFilter ? tournamentSportFilter.value : "";

    const filtered = tournaments.filter(t => {
        const matchesSearch =
            (t.name || "").toLowerCase().includes(search) ||
            (t.sport || "").toLowerCase().includes(search) ||
            (t.location || "").toLowerCase().includes(search) ||
            (t.status || "").toLowerCase().includes(search);
        const matchesSport = !sportFilter || t.sport === sportFilter;
        return matchesSearch && matchesSport;
    });

    displayTournaments(filtered);
}

tournamentSearch.addEventListener("input", applyTournamentFilters);
if (tournamentSportFilter) {
    tournamentSportFilter.addEventListener("change", applyTournamentFilters);
}

// INITIALIZE
async function initializePage() {
    if (await checkSession()) {
        await loadTournaments();
    }
}

initializePage();
