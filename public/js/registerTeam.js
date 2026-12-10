const regForm = document.getElementById("publicTeamRegistrationForm");
const regPanel = document.getElementById("teamRegistrationPanel");
const confPanel = document.getElementById("registrationConfirmation");
const tournamentSelect = document.getElementById("regTournament");
const ruleHint = document.getElementById("tournamentRuleHint");
const playerRowsContainer = document.getElementById("playerRowsContainer");
const playerCountLabel = document.getElementById("playerCountLabel");
const addPlayerRowBtn = document.getElementById("addPlayerRowBtn");
const errBanner = document.getElementById("regErrorBanner");

let openTournaments = [];
let selectedTournament = null;

function showRegError(msg) {
    errBanner.textContent = msg;
    errBanner.hidden = false;
    errBanner.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function clearRegError() {
    errBanner.hidden = true;
}

function updatePlayerCount() {
    const count = playerRowsContainer.querySelectorAll(".player-input-row").length;
    playerCountLabel.textContent = selectedTournament
        ? `${count} / ${selectedTournament.min_players}–${selectedTournament.max_players} required`
        : `${count} added`;
}

function addPlayerRow(name = "", ident = "") {
    if (selectedTournament && playerRowsContainer.children.length >= selectedTournament.max_players) {
        window.sportify.toast(`Maximum ${selectedTournament.max_players} players allowed.`, "error");
        return;
    }

    const row = document.createElement("div");
    row.className = "player-input-row";

    const nameInput = document.createElement("input");
    nameInput.type = "text";
    nameInput.className = "player-name-input";
    nameInput.placeholder = "Player full name";
    nameInput.value = name;
    nameInput.required = true;

    const idInput = document.createElement("input");
    idInput.type = "text";
    idInput.className = "player-id-input";
    idInput.placeholder = "Student / Athlete ID (required)";
    idInput.required = true;
    idInput.value = ident;

    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.className = "table-btn table-btn-delete";
    removeBtn.textContent = "Remove";
    removeBtn.addEventListener("click", () => {
        if (playerRowsContainer.children.length <= 1) {
            window.sportify.toast("At least one player row is required.", "error");
            return;
        }
        row.remove();
        updatePlayerCount();
    });

    row.append(nameInput, idInput, removeBtn);
    playerRowsContainer.appendChild(row);
    updatePlayerCount();
}

function onTournamentChange() {
    const tid = Number(tournamentSelect.value);
    selectedTournament = openTournaments.find(t => t.tournament_id === tid) || null;
    if (selectedTournament) {
        ruleHint.textContent =
            `Required roster: ${selectedTournament.min_players} to ${selectedTournament.max_players} players · ` +
            `Deadline: ${window.sportify.formatDate(selectedTournament.registration_deadline)} · ` +
            `Spots: ${selectedTournament.approved_teams || 0}/${selectedTournament.max_teams}`;

        while (playerRowsContainer.children.length < selectedTournament.min_players) {
            addPlayerRow();
        }
    } else {
        ruleHint.textContent = "Select a tournament to view team-size requirements.";
    }
    updatePlayerCount();
}

async function initRegistrationForm() {
    addPlayerRow();
    addPlayerRow();
    addPlayerRow();

    try {
        openTournaments = await window.sportify.api("/api/public/tournaments?openOnly=1");
        tournamentSelect.innerHTML = '<option value="">Select Open Tournament</option>';

        if (openTournaments.length === 0) {
            tournamentSelect.innerHTML = '<option value="">No tournaments currently open for registration</option>';
            return;
        }

        openTournaments.forEach(t => {
            const opt = document.createElement("option");
            opt.value = t.tournament_id;
            opt.textContent = `${t.tournament_name} (${t.sport} · ${t.venue})`;
            tournamentSelect.appendChild(opt);
        });

        const params = new URLSearchParams(window.location.search);
        const presetId = params.get("tournament_id");
        if (presetId && openTournaments.some(t => String(t.tournament_id) === presetId)) {
            tournamentSelect.value = presetId;
        } else if (openTournaments.length === 1) {
            tournamentSelect.value = openTournaments[0].tournament_id;
        }
        onTournamentChange();
    } catch (err) {
        showRegError(err.message);
    }
}

tournamentSelect.addEventListener("change", onTournamentChange);
addPlayerRowBtn.addEventListener("click", () => addPlayerRow());

regForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    clearRegError();

    const tournament_id = Number(tournamentSelect.value);
    const team_name = document.getElementById("regTeamName").value.trim();
    const captain_name = document.getElementById("regCaptainName").value.trim();
    const captain_phone = document.getElementById("regCaptainPhone").value.trim();
    const captain_email = document.getElementById("regCaptainEmail").value.trim();

    const players = Array.from(playerRowsContainer.querySelectorAll(".player-input-row")).map(row => ({
        player_name: row.querySelector(".player-name-input").value.trim(),
        player_identifier: row.querySelector(".player-id-input").value.trim()
    })).filter(p => p.player_name.length > 0);

    if (!tournament_id) {
        showRegError("Please select a tournament.");
        return;
    }

    if (selectedTournament && (players.length < selectedTournament.min_players || players.length > selectedTournament.max_players)) {
        showRegError(`Please enter between ${selectedTournament.min_players} and ${selectedTournament.max_players} players.`);
        return;
    }

    const submitBtn = document.getElementById("submitRegBtn");
    submitBtn.disabled = true;
    submitBtn.textContent = "Submitting...";

    try {
        const res = await window.sportify.api("/api/public/registrations", {
            method: "POST",
            body: JSON.stringify({
                tournament_id,
                team_name,
                captain_name,
                captain_phone,
                captain_email,
                players
            })
        });

        document.getElementById("confRefNumber").textContent = res.reference_number;
        document.getElementById("confSummaryText").textContent =
            `Team "${res.team_name}" registered for "${res.tournament_name}". Status: ${res.status}.`;
        regPanel.hidden = true;
        confPanel.hidden = false;
        window.sportify.toast("Team registration submitted!");
    } catch (err) {
        showRegError(err.message);
    } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = "Submit Team Registration ↗";
    }
});

document.getElementById("registerAnotherBtn").addEventListener("click", () => {
    regForm.reset();
    playerRowsContainer.innerHTML = "";
    addPlayerRow();
    addPlayerRow();
    addPlayerRow();
    confPanel.hidden = true;
    regPanel.hidden = false;
    clearRegError();
    onTournamentChange();
});

initRegistrationForm();
