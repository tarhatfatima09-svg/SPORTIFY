// Team Leader Login & Session Guard Helper

function initTeamAuth() {
    const teamLoginForm = document.getElementById("teamLoginForm");
    if (teamLoginForm && !teamLoginForm.dataset.bound) {
        teamLoginForm.dataset.bound = "1";

        window.sportify.api("/api/team/me", { timeoutMs: 4000 })
            .then(() => {
                window.location.replace("/team-dashboard.html");
            })
            .catch(() => {});

        teamLoginForm.addEventListener("submit", async (e) => {
            e.preventDefault();
            const errBox = document.getElementById("teamLoginError");
            const btn = document.getElementById("teamLoginBtn");
            if (errBox) errBox.hidden = true;

            const captain_email = document.getElementById("teamCaptainEmail").value.trim();
            const reference_number = document.getElementById("teamRefNumber").value.trim().toUpperCase();

            if (!captain_email || !reference_number) {
                errBox.textContent = "Please enter both captain email and registration reference number.";
                errBox.hidden = false;
                return;
            }

            btn.disabled = true;
            btn.textContent = "Signing in...";

            try {
                await window.sportify.api("/api/team/login", {
                    method: "POST",
                    body: JSON.stringify({ captain_email, reference_number })
                });
                window.location.href = "/team-dashboard.html";
            } catch (err) {
                errBox.textContent = err.message;
                errBox.hidden = false;
                btn.disabled = false;
                btn.textContent = "Sign In to Team Portal ↗";
            }
        });
    }
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initTeamAuth);
} else {
    initTeamAuth();
}

window.requireTeamSession = async function () {
    try {
        const res = await window.sportify.api("/api/team/me");
        return res.teamLeader;
    } catch {
        window.location.replace("/team-login.html");
        return null;
    }
};

window.teamLogout = async function () {
    try {
        await window.sportify.api("/api/team/logout", { method: "POST" });
    } catch {
        // Ignore network errors on logout
    }
    window.location.href = "/team-login.html";
};
