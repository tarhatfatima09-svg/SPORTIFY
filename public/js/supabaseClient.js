// Single shared Supabase client for all Sportify frontend modules.
// Uses the public Supabase project URL and publishable key (never secret/service-role keys).
(function () {
    const SUPABASE_URL = "https://kiibefwbytlpuccjmhub.supabase.co";
    const SUPABASE_KEY = "sb_publishable_4FlPIagfk9vZuOBZKNoAqA_O2BIYzJV";

    if (!window.supabaseClient) {
        if (!window.supabase || typeof window.supabase.createClient !== "function") {
            console.error("Supabase JS SDK is not loaded.");
            return;
        }
        window.supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
    }
})();

var supabaseClient = window.supabaseClient;

// Shared UI helpers used across Sportify pages
window.sportifyUI = {
    showToast(message, type = "success") {
        let container = document.getElementById("sportifyToastContainer");
        if (!container) {
            container = document.createElement("div");
            container.id = "sportifyToastContainer";
            container.className = "toast-container";
            document.body.appendChild(container);
        }

        const toast = document.createElement("div");
        toast.className = `toast toast-${type}`;
        toast.textContent = message;
        container.appendChild(toast);

        requestAnimationFrame(() => toast.classList.add("show"));
        setTimeout(() => {
            toast.classList.remove("show");
            setTimeout(() => toast.remove(), 300);
        }, 3400);
    },

    formatDate(dateStr) {
        if (!dateStr) return "-";
        const parsed = new Date(dateStr + (dateStr.length === 10 ? "T00:00:00" : ""));
        if (Number.isNaN(parsed.getTime())) return dateStr;
        return parsed.toLocaleDateString("en-US", {
            month: "short",
            day: "numeric",
            year: "numeric"
        });
    },

    formatTime(timeStr) {
        if (!timeStr) return "";
        const [hoursRaw, minutesRaw] = String(timeStr).split(":");
        const hours = Number(hoursRaw);
        if (Number.isNaN(hours)) return timeStr;
        const suffix = hours >= 12 ? "PM" : "AM";
        const displayHour = hours % 12 || 12;
        return `${displayHour}:${minutesRaw || "00"} ${suffix}`;
    },

    statusBadge(status) {
        const label = status || "Scheduled";
        const normalized = label.toLowerCase();
        let variant = "neutral";
        if (["ongoing", "active", "live"].includes(normalized)) variant = "live";
        else if (["completed", "won"].includes(normalized)) variant = "success";
        else if (["upcoming", "scheduled"].includes(normalized)) variant = "info";
        else if (["cancelled", "lost"].includes(normalized)) variant = "danger";
        else if (["draw", "drawn"].includes(normalized)) variant = "warning";

        const span = document.createElement("span");
        span.className = `status-badge status-${variant}`;
        span.textContent = label;
        return span;
    },

    sportIcon(sport) {
        const map = {
            Cricket: "🏏",
            Football: "⚽",
            Basketball: "🏀",
            Badminton: "🏸",
            Volleyball: "🏐",
            Tennis: "🎾"
        };
        return map[sport] || "🏆";
    }
};
