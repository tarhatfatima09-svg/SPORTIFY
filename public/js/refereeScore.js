document.addEventListener("DOMContentLoaded", async () => {
    const params = new URLSearchParams(window.location.search);
    const token = params.get("token") || "";

    const loadingEl = document.getElementById("refLoadingState");
    const errorEl = document.getElementById("refErrorState");
    const errorMsgEl = document.getElementById("refErrorMessage");
    const formStateEl = document.getElementById("refFormState");
    const successEl = document.getElementById("refSuccessState");

    if (!token) {
        loadingEl.hidden = true;
        errorMsgEl.textContent = "No referee token was provided in this link.";
        errorEl.hidden = false;
        return;
    }

    try {
        const match = await window.sportify.api(`/api/referee/match?token=${encodeURIComponent(token)}`);
        document.getElementById("refTournamentName").textContent = `${match.tournament_name} (${match.sport})`;
        document.getElementById("refMatchTitle").textContent = `${match.match_number}: ${match.team_a_name} vs ${match.team_b_name}`;
        document.getElementById("refMatchMeta").textContent =
            `${window.sportify.formatDate(match.match_date)} · ${window.sportify.formatTime(match.match_time)} · ${match.venue}`;

        document.getElementById("refLabelTeamA").textContent = `${match.team_a_name} Final Score`;
        document.getElementById("refLabelTeamB").textContent = `${match.team_b_name} Final Score`;

        loadingEl.hidden = true;
        formStateEl.hidden = false;

        document.getElementById("refereeScoreForm").addEventListener("submit", async (e) => {
            e.preventDefault();
            const submitErr = document.getElementById("refSubmitError");
            const btn = document.getElementById("refSubmitBtn");
            submitErr.hidden = true;

            const team_a_score = Number(document.getElementById("refScoreA").value);
            const team_b_score = Number(document.getElementById("refScoreB").value);

            if (!Number.isInteger(team_a_score) || !Number.isInteger(team_b_score) || team_a_score < 0 || team_b_score < 0) {
                submitErr.textContent = "Please enter valid non-negative whole numbers for both teams.";
                submitErr.hidden = false;
                return;
            }

            btn.disabled = true;
            btn.textContent = "Submitting Score...";

            try {
                const res = await window.sportify.api("/api/referee/submit", {
                    method: "POST",
                    body: JSON.stringify({ token, team_a_score, team_b_score })
                });

                document.getElementById("refSuccessResult").textContent =
                    `${match.team_a_name} ${res.team_a_score} – ${res.team_b_score} ${match.team_b_name} (${res.result})`;
                formStateEl.hidden = true;
                successEl.hidden = false;
            } catch (err) {
                submitErr.textContent = err.message;
                submitErr.hidden = false;
                btn.disabled = false;
                btn.textContent = "Submit Final Score";
            }
        });
    } catch (err) {
        loadingEl.hidden = true;
        errorMsgEl.textContent = err.message;
        errorEl.hidden = false;
    }
});
