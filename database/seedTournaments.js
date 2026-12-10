// Idempotently add one published, open sample tournament for each missing sport.
// This script writes only to public.tournaments; it never seeds teams or fixtures.
const supabase = require("../backend/supabase");

const samples = [
    {
        name: "Inter-College Cricket Championship",
        sport: "Cricket",
        description: "Inter-college cricket league with a championship final.",
        start_date: "2027-03-15",
        end_date: "2027-03-28",
        location: "College Cricket Ground",
        registration_deadline: "2027-03-01",
        max_teams: 8,
        min_players: 11,
        max_players: 15
    },
    {
        name: "Inter-College Basketball Championship",
        sport: "Basketball",
        description: "Inter-college basketball league followed by a knockout final.",
        start_date: "2027-04-05",
        end_date: "2027-04-12",
        location: "University Indoor Arena",
        registration_deadline: "2027-03-20",
        max_teams: 8,
        min_players: 5,
        max_players: 12
    },
    {
        name: "Inter-College Volleyball Championship",
        sport: "Volleyball",
        description: "Inter-college volleyball league with a championship final.",
        start_date: "2027-04-19",
        end_date: "2027-04-26",
        location: "University Volleyball Court",
        registration_deadline: "2027-04-05",
        max_teams: 8,
        min_players: 6,
        max_players: 12
    }
].map(tournament => ({
    ...tournament,
    format: "League",
    win_points: 3,
    draw_points: 1,
    loss_points: 0,
    status: "Registration Open",
    is_published: true
}));

const normalizeSport = value => String(value || "").trim().toLocaleLowerCase("en");

async function main() {
    const { data: existing, error: readError } = await supabase
        .from("tournaments")
        .select("id, name, sport");
    if (readError) throw new Error(`Could not inspect existing tournaments: ${readError.message}`);

    const existingSports = new Set((existing || []).map(row => normalizeSport(row.sport)));
    for (const sample of samples) {
        if (existingSports.has(normalizeSport(sample.sport))) {
            const current = (existing || []).find(row => normalizeSport(row.sport) === normalizeSport(sample.sport));
            console.log(`Skipped ${sample.sport}: tournament ${current.id} (${current.name}) already exists.`);
            continue;
        }

        const { data, error } = await supabase
            .from("tournaments")
            .insert([sample])
            .select("id, name, sport, start_date, end_date, location, registration_deadline, status, is_published")
            .single();
        if (error) throw new Error(`Could not create ${sample.sport} sample: ${error.message}`);
        existing.push(data);
        existingSports.add(normalizeSport(sample.sport));
        console.log(`Created ${data.sport} tournament ${data.id}: ${data.name}.`);
    }

    const { data: verified, error: verifyError } = await supabase
        .from("tournaments")
        .select("id, name, sport, start_date, end_date, location, registration_deadline, status, is_published")
        .order("id", { ascending: true });
    if (verifyError) throw new Error(`Tournament seed completed, but verification failed: ${verifyError.message}`);

    const requiredSports = ["Cricket", "Football", "Basketball", "Volleyball"];
    const counts = Object.fromEntries(requiredSports.map(sport => [
        sport,
        (verified || []).filter(row => normalizeSport(row.sport) === normalizeSport(sport)).length
    ]));
    console.log("Tournament verification counts:", JSON.stringify(counts));
    const invalid = Object.entries(counts).filter(([, count]) => count !== 1);
    if (invalid.length) {
        throw new Error(`Expected exactly one tournament for each requested sport; got ${JSON.stringify(counts)}. Existing records were left untouched.`);
    }
    console.log("Verified one tournament for each requested sport.");
}

main().catch(error => {
    console.error("Tournament seed failed:", error.message);
    process.exitCode = 1;
});
