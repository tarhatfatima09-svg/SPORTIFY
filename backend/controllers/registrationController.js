const supabase = require("../supabase");

async function getRegistrations(req, res) {
    try {
        const { status, tournament_id } = req.query;
        let query = supabase
            .from("registrations")
            .select("*, tournaments(name, sport), teams(id, name, captain_name, captain_phone, captain_email)")
            .order("id", { ascending: false });

        if (status) query = query.eq("status", status);
        if (tournament_id) query = query.eq("tournament_id", Number(tournament_id));

        const [{ data: regs, error: rErr }, { data: players }] = await Promise.all([
            query,
            supabase.from("players").select("id, team_id")
        ]);
        if (rErr) return res.status(500).json({ error: rErr.message });

        const pCounts = new Map();
        (players || []).forEach(p => pCounts.set(p.team_id, (pCounts.get(p.team_id) || 0) + 1));

        const formatted = (regs || [])
            .map(r => ({
                registration_id: r.id,
                reference_number: r.reference_number,
                tournament_id: r.tournament_id,
                team_id: r.team_id,
                registration_date: r.registration_date,
                status: r.status,
                rejection_reason: r.rejection_reason,
                tournament_name: r.tournaments?.name || "-",
                sport: r.tournaments?.sport || "-",
                team_name: r.teams?.name || "-",
                captain_name: r.teams?.captain_name || "-",
                captain_phone: r.teams?.captain_phone || "-",
                captain_email: r.teams?.captain_email || "-",
                player_count: pCounts.get(r.team_id) || 0
            }))
            .sort((a, b) => {
                const order = { Pending: 0, Approved: 1, Rejected: 2 };
                return (order[a.status] ?? 3) - (order[b.status] ?? 3) || b.registration_id - a.registration_id;
            });

        res.json(formatted);
    } catch (err) {
        res.status(500).json({ error: "Failed to fetch team registrations." });
    }
}

async function getRegistrationDetails(req, res) {
    try {
        const id = Number(req.params.id);
        const { data: reg, error } = await supabase
            .from("registrations")
            .select("*, tournaments(name, sport, min_players, max_players), teams(id, name, captain_name, captain_phone, captain_email)")
            .eq("id", id)
            .maybeSingle();

        if (error) return res.status(500).json({ error: error.message });
        if (!reg) return res.status(404).json({ error: "Registration not found." });

        const { data: players } = await supabase
            .from("players")
            .select("id, name, player_identifier")
            .eq("team_id", reg.team_id)
            .order("id", { ascending: true });

        res.json({
            registration_id: reg.id,
            reference_number: reg.reference_number,
            status: reg.status,
            rejection_reason: reg.rejection_reason,
            tournament_name: reg.tournaments?.name || "-",
            sport: reg.tournaments?.sport || "-",
            min_players: reg.tournaments?.min_players ?? 3,
            max_players: reg.tournaments?.max_players ?? 15,
            team_name: reg.teams?.name || "-",
            captain_name: reg.teams?.captain_name || "-",
            captain_phone: reg.teams?.captain_phone || "-",
            captain_email: reg.teams?.captain_email || "-",
            players: (players || []).map(p => ({
                player_id: p.id,
                player_name: p.name,
                player_identifier: p.player_identifier
            }))
        });
    } catch (err) {
        res.status(500).json({ error: "Failed to load registration details." });
    }
}

async function approveRegistration(req, res) {
    try {
        const id = Number(req.params.id);
        const { data: reg } = await supabase
            .from("registrations")
            .select("id, tournament_id, team_id, status, tournaments(max_teams), teams(name)")
            .eq("id", id)
            .maybeSingle();

        if (!reg) return res.status(404).json({ error: "Registration not found." });

        if (reg.status !== "Approved") {
            const { data: approvedList } = await supabase
                .from("registrations")
                .select("id, teams(name)")
                .eq("tournament_id", reg.tournament_id)
                .eq("status", "Approved");

            const maxTeams = reg.tournaments?.max_teams ?? 16;
            if ((approvedList || []).length >= maxTeams) {
                return res.status(400).json({ error: "Maximum team limit for this tournament has been reached." });
            }

            const dup = (approvedList || []).some(
                x => x.id !== id && (x.teams?.name || "").toLowerCase() === (reg.teams?.name || "").toLowerCase()
            );
            if (dup) {
                return res.status(409).json({ error: "An approved team with this name already exists in the tournament." });
            }
        }

        const { error } = await supabase
            .from("registrations")
            .update({ status: "Approved", rejection_reason: null })
            .eq("id", id);

        if (error) return res.status(400).json({ error: error.message });
        res.json({ message: "Team registration approved.", registration_id: id, status: "Approved" });
    } catch (err) {
        res.status(500).json({ error: "Failed to approve registration." });
    }
}

async function rejectRegistration(req, res) {
    try {
        const id = Number(req.params.id);
        const reason = String(req.body?.rejection_reason || "").trim() || null;

        const { data, error } = await supabase
            .from("registrations")
            .update({ status: "Rejected", rejection_reason: reason })
            .eq("id", id)
            .select("id")
            .maybeSingle();

        if (error) return res.status(400).json({ error: error.message });
        if (!data) return res.status(404).json({ error: "Registration not found." });

        res.json({ message: "Team registration rejected.", registration_id: id, status: "Rejected", rejection_reason: reason });
    } catch (err) {
        res.status(500).json({ error: "Failed to reject registration." });
    }
}

module.exports = {
    getRegistrations,
    getRegistrationDetails,
    approveRegistration,
    rejectRegistration
};
