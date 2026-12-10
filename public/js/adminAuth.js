// Admin Login & Session Guard Helper

function initAdminAuth() {
    const adminLoginForm = document.getElementById("adminLoginForm");
    if (adminLoginForm && !adminLoginForm.dataset.bound) {
        adminLoginForm.dataset.bound = "1";

        // Check existing session quickly without blocking form interaction
        window.sportify.api("/api/auth/me", { timeoutMs: 4000 })
            .then(() => {
                window.location.replace("/admin/dashboard.html");
            })
            .catch(() => {});

        adminLoginForm.addEventListener("submit", async (e) => {
            e.preventDefault();
            const errBox = document.getElementById("adminLoginError");
            const btn = document.getElementById("adminLoginBtn");
            if (errBox) errBox.hidden = true;

            const usernameEl = document.getElementById("adminUsername");
            const passwordEl = document.getElementById("adminPassword");
            const username = usernameEl ? usernameEl.value.trim() : "";
            const password = passwordEl ? passwordEl.value : "";

            if (!username || !password) {
                if (errBox) {
                    errBox.textContent = "Please enter both username and password.";
                    errBox.hidden = false;
                }
                return;
            }

            if (btn) {
                btn.disabled = true;
                btn.textContent = "Signing in...";
            }

            try {
                await window.sportify.api("/api/auth/login", {
                    method: "POST",
                    body: JSON.stringify({ username, password })
                });
                window.location.href = "/admin/dashboard.html";
            } catch (err) {
                if (errBox) {
                    errBox.textContent = err.message;
                    errBox.hidden = false;
                } else {
                    window.sportify.toast(err.message, "error");
                }
                if (btn) {
                    btn.disabled = false;
                    btn.textContent = "Login to Admin Dashboard ↗";
                }
            }
        });
    }

    const sidebarToggle = document.getElementById("sidebarToggle");
    const sidebar = document.getElementById("adminSidebar");
    if (sidebarToggle && sidebar && !sidebarToggle.dataset.bound) {
        sidebarToggle.dataset.bound = "1";
        sidebarToggle.addEventListener("click", () => {
            sidebar.classList.toggle("open");
        });
    }
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initAdminAuth);
} else {
    initAdminAuth();
}

window.requireAdminSession = async function () {
    try {
        const res = await window.sportify.api("/api/auth/me");
        const badge = document.getElementById("adminUsernameBadge");
        if (badge && res.admin?.username) {
            badge.textContent = res.admin.username;
        }
        return res.admin;
    } catch {
        window.location.replace("/admin-login.html");
        return null;
    }
};

window.adminLogout = async function () {
    try {
        await window.sportify.api("/api/auth/logout", { method: "POST" });
    } catch {
        // Ignore network errors on logout
    }
    window.location.href = "/admin-login.html";
};
