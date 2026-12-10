// Sportify Authentication Module (uses single shared window.supabaseClient)

function showAuthFeedback(message, type = "error") {
    const box = document.getElementById("authMessage");
    if (box) {
        box.textContent = message;
        box.className = `auth-alert auth-alert-${type}`;
        box.hidden = false;
        return;
    }
    if (window.sportifyUI) {
        window.sportifyUI.showToast(message, type);
    } else {
        alert(message);
    }
}

function setSubmitBusy(form, busy, busyLabel) {
    const btn = form.querySelector('button[type="submit"]');
    if (!btn) return;
    if (busy) {
        btn.dataset.originalText = btn.textContent;
        btn.textContent = busyLabel;
        btn.disabled = true;
    } else {
        btn.textContent = btn.dataset.originalText || btn.textContent;
        btn.disabled = false;
    }
}

// LOGIN
const loginForm = document.getElementById("loginForm");

if (loginForm) {
    loginForm.addEventListener("submit", async (event) => {
        event.preventDefault();

        const email = document.getElementById("email").value.trim();
        const password = document.getElementById("password").value;

        if (!email || !password) {
            showAuthFeedback("Please enter both email and password.");
            return;
        }

        setSubmitBusy(loginForm, true, "Signing in...");
        const { error } = await window.supabaseClient.auth.signInWithPassword({
            email,
            password
        });

        if (error) {
            setSubmitBusy(loginForm, false);
            showAuthFeedback(error.message);
            return;
        }

        window.location.href = "dashboard.html";
    });
}

// REGISTER
const registerForm = document.getElementById("registerForm");

if (registerForm) {
    registerForm.addEventListener("submit", async (event) => {
        event.preventDefault();

        const name = document.getElementById("name").value.trim();
        const email = document.getElementById("email").value.trim();
        const password = document.getElementById("password").value;
        const confirmPassword = document.getElementById("confirmPassword").value;

        if (!name) {
            showAuthFeedback("Please enter your full name.");
            return;
        }

        if (password !== confirmPassword) {
            showAuthFeedback("Passwords do not match.");
            return;
        }

        if (password.length < 8) {
            showAuthFeedback("Password must be at least 8 characters.");
            return;
        }

        setSubmitBusy(registerForm, true, "Creating account...");
        const { data, error } = await window.supabaseClient.auth.signUp({
            email,
            password,
            options: {
                data: { full_name: name }
            }
        });

        if (error) {
            setSubmitBusy(registerForm, false);
            showAuthFeedback(error.message);
            return;
        }

        if (data.session) {
            window.location.href = "dashboard.html";
        } else {
            setSubmitBusy(registerForm, false);
            showAuthFeedback(
                "Registration successful! Check your email to confirm your account before logging in.",
                "success"
            );
            setTimeout(() => {
                window.location.href = "login.html";
            }, 2200);
        }
    });
}

// CHECK LOGIN SESSION
window.checkSession = async function () {
    const { data, error } = await window.supabaseClient.auth.getSession();

    if (error || !data.session) {
        window.location.replace("login.html");
        return false;
    }

    const user = data.session.user;
    const displayName = user?.user_metadata?.full_name || user?.email?.split("@")[0] || "Organizer";
    const userBadge = document.getElementById("navUserName");
    if (userBadge) {
        userBadge.textContent = displayName;
    }
    const dashUser = document.getElementById("userName");
    if (dashUser) {
        dashUser.textContent = displayName;
    }

    return true;
};

// LOGOUT
window.logout = async function () {
    const { error } = await window.supabaseClient.auth.signOut();

    if (error) {
        if (window.sportifyUI) window.sportifyUI.showToast(error.message, "error");
        else alert(error.message);
        return;
    }

    window.location.href = "login.html";
};
