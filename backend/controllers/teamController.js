const supabase = require("../supabase");

async function getApprovedTeams(req, res) {
    try {
        const { tournament_id } = req.query;
        let query = supabase
            .from("registrations")
            .select("id, reference_number, tournament_id, team_id, tournaments(name, sport, min_players, max_players), teams(id, name, captain_name, captain_phone, captain_email)")
            .eq("status", "Approved");

        if (tournament_id) query = query.eq("tournament_id", Number(tournament_id));

        const [{ data: regs, error: rErr }, { data: players, error: pErr }] = await Promise.all([
            query,
            supabase.from("players").select("*").order("id", { ascending: true })
        ]);
        if (rErr || pErr) return res.status(500).json({ error: (rErr || pErr).message });

        const playerMap = new Map();
        (players || []).forEach(p => {
            if (!playerMap.has(p.team_id)) playerMap.set(p.team_id, []);
            playerMap.get(p.team_id).push({
                player_id: p.id,
                team_id: p.team_id,
                player_name: p.name,
                player_identifier: p.player_identifier
            });
        });

        const enriched = (regs || [])
            .filter(r => r.teams)
            .map(r => ({
                team_id: r.teams.id,
                team_name: r.teams.name,
                captain_name: r.teams.captain_name || "-",
                captain_phone: r.teams.captain_phone || "-",
                captain_email: r.teams.captain_email || "-",
                registration_id: r.id,
                reference_number: r.reference_number,
                tournament_id: r.tournament_id,
                tournament_name: r.tournaments?.name || "-",
                sport: r.tournaments?.sport || "-",
                min_players: r.tournaments?.min_players ?? 3,
                max_players: r.tournaments?.max_players ?? 15,
                players: playerMap.get(r.teams.id) || []
            }))
            .sort((a, b) => a.tournament_name.localeCompare(b.tournament_name) || a.team_name.localeCompare(b.team_name));

        res.json(enriched);
    } catch (err) {
        res.status(500).json({ error: "Failed to load approved teams." });
    }
}

module.exports = { getApprovedTeams };
