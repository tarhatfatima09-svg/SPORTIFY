// Shared UI, API, and formatting helpers for Public, Admin, and Referee pages

window.sportify = {
    async api(url, options = {}) {
        if (window.location.protocol === "file:") {
            throw new Error("Please open Sportify from the running server URL (http://localhost:3000), not as a local file.");
        }

        const controller = new AbortController();
        const timeoutMs = options.timeoutMs || 10000;
        const timer = setTimeout(() => controller.abort(), timeoutMs);

        let res;
        try {
            res = await fetch(url, {
                credentials: "same-origin",
                signal: controller.signal,
                headers: {
                    "Content-Type": "application/json",
                    ...(options.headers || {})
                },
                ...options
            });
        } catch (netErr) {
            if (netErr.name === "AbortError") {
                throw new Error("Server request timed out. Please confirm the Node server is running on port 3000.");
            }
            throw new Error("Cannot reach Sportify server. Make sure `npm start` is running on http://localhost:3000.");
        } finally {
            clearTimeout(timer);
        }

        let payload = null;
        const text = await res.text();
        try {
            payload = text ? JSON.parse(text) : {};
        } catch {
            payload = { error: text || "Unexpected server response." };
        }

        if (!res.ok) {
            const msg = res.status === 405 || res.status === 404
                ? (payload?.error || `Endpoint not found (${res.status}). Open this page via http://localhost:3000.`)
                : (payload?.error || `Request failed (${res.status})`);
            const err = new Error(msg);
            err.status = res.status;
            throw err;
        }
        return payload;
    },

    toast(message, type = "success") {
        let container = document.getElementById("sportifyToastContainer");
        if (!container) {
            container = document.createElement("div");
            container.id = "sportifyToastContainer";
            container.className = "toast-container";
            document.body.appendChild(container);
        }
        const el = document.createElement("div");
        el.className = `toast toast-${type}`;
        el.textContent = message;
        container.appendChild(el);
        requestAnimationFrame(() => el.classList.add("show"));
        setTimeout(() => {
            el.classList.remove("show");
            setTimeout(() => el.remove(), 300);
        }, 3400);
    },

    formatDate(dateStr) {
        if (!dateStr) return "-";
        const clean = String(dateStr).slice(0, 10);
        const parsed = new Date(`${clean}T00:00:00`);
        if (Number.isNaN(parsed.getTime())) return clean;
        return parsed.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
    },

    formatTime(timeStr) {
        if (!timeStr) return "";
        const [hRaw, mRaw] = String(timeStr).split(":");
        const h = Number(hRaw);
        if (Number.isNaN(h)) return timeStr;
        const suffix = h >= 12 ? "PM" : "AM";
        return `${h % 12 || 12}:${mRaw || "00"} ${suffix}`;
    },

    badge(label) {
        const text = label || "-";
        const lower = text.toLowerCase();
        let variant = "neutral";
        if (["registration open", "ongoing", "approved", "available"].includes(lower)) variant = "live";
        else if (["completed", "won"].includes(lower)) variant = "success";
        else if (["upcoming", "scheduled"].includes(lower)) variant = "info";
        else if (["pending", "postponed", "busy"].includes(lower)) variant = "warning";
        else if (["registration closed", "rejected", "cancelled", "unavailable"].includes(lower)) variant = "danger";

        const span = document.createElement("span");
        span.className = `status-badge status-${variant}`;
        span.textContent = text;
        return span;
    },

    sportIcon(sport) {
        const icons = {
            Football: "⚽",
            Cricket: "🏏",
            Basketball: "🏀",
            Badminton: "🏸",
            Volleyball: "🏐",
            Tennis: "🎾"
        };
        return icons[sport] || "🏆";
    },

    esc(str) {
        const div = document.createElement("div");
        div.textContent = str ?? "";
        return div.innerHTML;
    }
};

document.addEventListener("DOMContentLoaded", () => {
    const toggle = document.getElementById("navToggle");
    const links = document.getElementById("navLinks");
    if (toggle && links) {
        toggle.addEventListener("click", () => {
            const open = links.classList.toggle("open");
            toggle.setAttribute("aria-expanded", String(open));
        });
    }
});
