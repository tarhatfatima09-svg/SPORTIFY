const supabase = require("../supabase");

/**
 * Compute live league standings for a tournament strictly from Approved teams
 * and Completed matches stored in Supabase PostgreSQL.
 */
async function calculateTournamentStandings(tournamentId) {
    const { data: tournament, error: tErr } = await supabase
        .from("tournaments")
        .select("id, name, sport, win_points, draw_points, loss_points")
        .eq("id", tournamentId)
        .maybeSingle();

    if (tErr || !tournament) return null;

    const [{ data: regs, error: rErr }, { data: completedMatches, error: mErr }] = await Promise.all([
        supabase
            .from("registrations")
            .select("team_id, teams(id, name)")
            .eq("tournament_id", tournamentId)
            .eq("status", "Approved"),
        supabase
            .from("matches")
            .select("id, team_a_id, team_b_id, team_a_score, team_b_score")
            .eq("tournament_id", tournamentId)
            .eq("status", "Completed")
            .not("team_a_score", "is", null)
            .not("team_b_score", "is", null)
    ]);

    if (rErr) throw new Error(rErr.message);
    if (mErr) throw new Error(mErr.message);

    const winPts = Number(tournament.win_points ?? 3);
    const drawPts = Number(tournament.draw_points ?? 1);
    const lossPts = Number(tournament.loss_points ?? 0);

    const table = new Map();
    (regs || []).forEach(r => {
        if (!r.teams) return;
        table.set(r.teams.id, {
            team_id: r.teams.id,
            team_name: r.teams.name,
            played: 0,
            won: 0,
            drawn: 0,
            lost: 0,
            scored: 0,
            conceded: 0,
            goal_diff: 0,
            points: 0
        });
    });

    (completedMatches || []).forEach(m => {
        const a = table.get(m.team_a_id);
        const b = table.get(m.team_b_id);
        if (!a || !b) return;

        const sa = Number(m.team_a_score);
        const sb = Number(m.team_b_score);

        a.played += 1;
        b.played += 1;
        a.scored += sa;
        a.conceded += sb;
        b.scored += sb;
        b.conceded += sa;

        if (sa > sb) {
            a.won += 1;
            a.points += winPts;
            b.lost += 1;
            b.points += lossPts;
        } else if (sb > sa) {
            b.won += 1;
            b.points += winPts;
            a.lost += 1;
            a.points += lossPts;
        } else {
            a.drawn += 1;
            b.drawn += 1;
            a.points += drawPts;
            b.points += drawPts;
        }
    });

    const standings = Array.from(table.values())
        .map(row => ({ ...row, goal_diff: row.scored - row.conceded }))
        .sort((x, y) =>
            y.points - x.points ||
            y.won - x.won ||
            y.goal_diff - x.goal_diff ||
            y.scored - x.scored ||
            x.team_name.localeCompare(y.team_name)
        )
        .map((row, idx) => ({
            position: idx + 1,
            ...row
        }));

    return {
        tournament: {
            tournament_id: tournament.id,
            tournament_name: tournament.name,
            sport: tournament.sport,
            win_points: winPts,
            draw_points: drawPts,
            loss_points: lossPts
        },
        completed_matches: (completedMatches || []).length,
        standings
    };
}

function formatMatchResult(teamAName, teamBName, scoreA, scoreB) {
    if (scoreA > scoreB) return `${teamAName} won`;
    if (scoreB > scoreA) return `${teamBName} won`;
    return "Draw";
}

module.exports = { calculateTournamentStandings, formatMatchResult };
