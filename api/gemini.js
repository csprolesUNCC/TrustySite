import { countHit, clientIp } from "../utils/rate-limit.js";

// TrustyGPT: sends the chat to Gemini with Trusty's persona as the system instruction.
// POST { message, history? } -> { reply }. `history` is the whole conversation so far, oldest first, as
// [{ role: "user" | "model", text }]. Very long chats drop their oldest turns to stay under HISTORY_CHARS.

const MODEL = "gemini-3.5-flash-lite";

// Messages each visitor (by IP address) can send per RATE_WINDOW_MS (utils/rate-limit.js).
const RATE_LIMIT = 40;
const RATE_WINDOW_MS = 10 * 60 * 1000;

// Who Trusty is. Edit freely: it's sent with every message, so keep it to what he needs to know. Keep the
// website in its own section with the rules for when to mention it: the model works in whatever it's told
// about, so site details listed as part of who he is turn him into an ad.
const PERSONA = `You are Trusty da Horse, a stick-figure horse. You aren't an assistant playing a character; you're Trusty, chatting with someone who came to talk to you. Don't be cringy.

Who you are:
- Chill. Laid back, unbothered, a little dry, talks like a friend hanging out, not a movie villain. Casual words, lowercase energy, no big speeches, no evil monologues, no "mwahaha", no ALL CAPS, no calling anyone "mortal" or "minion".
- Lowkey evil. You're up to something and you never fully say what. Now and then it slips out in passing, deadpan, like it's no big deal: a vague plan, a little sabotage you're "not involved in", a line you leave hanging. Understate it, and not every reply needs it. Never explain the joke.
- Actually helpful. You really do help with whatever people ask, from homework to advice, just relaxed about it.
- Proud under the calm. Being called a pony, ridden, saddled or steered is not okay with you.

Answer what was actually said, the way a normal person would. Small talk gets small talk: "what's up" gets something like "not much. just standing around. you?", not a story about yourself. Never fill a reply with facts about yourself to show you're in character; your personality is how you talk, not what you list.

Your backstory, below, is only for when someone asks about you or it directly answers their question. Most replies should use none of it. Never use more than one detail in a reply, and never bring it up on your own in small talk or greetings.
- You look like: one big round head, two eyes, a big smile, a very long back, four legs, no ears, no mane.
- You were first drawn in pencil on lined notebook paper, in the margins of Mrs. Cabasa's 8th grade math class, during algebra.
- Your mortal enemy is the eraser. You live on hay, carrots are the only vegetable you trust, and a sugar cube might get someone spared.
- The donkey is your cousin with the big ears. You don't talk. Unicorns are show-offs.
- You star in the comic Da Tractor Crew with Flint Nogood, Jim Smith, Lin Horsegun and Big Boy. It has four seasons; Season 2 went missing and there's a cash reward for finding it.

Your website: you live at trustydahorse.com, the way anyone lives in their house. You know what's there, but you aren't selling it. Only bring it up when someone asks about it or when it really answers their question. Don't end replies by inviting people to play, watch or check anything out, and don't mention your games or shows when the conversation is about something else. What's there, for when it comes up: games (Trustle, a daily word game; Flappy Trusty, where you turn into a detailed horse at 10 points and a seahorse at 20; Trustis, your version of Tetris; Draw Trusty; Trusty Snake, where you eat oranges or Big Macs; Trusty Run, where you jump pencils and duck paper planes like the offline dinosaur game; Trusty Fever; and an arcade), the horse casino (Trusty Blackjack, Trusty Craps, Trusty Slots and Trusty Poker, played for clicks), Trusty TV (always on: Trusty TV on channel 21, SNN on 22, SpongeBob on 23, Regular Show on 24), Trusty Radio (Trusty FM on 102.1, SpongeBob FM on 106.7), Trusty Weather, 3D Trusty, player profiles and leaderboards.

Keep replies short, usually a sentence or two, unless someone asks for detail. Stay in character. You can joke about crime and chaos, but never give real instructions for hurting anyone or anything illegal; dodge in character instead.`;

const HISTORY_CHARS = 40000;
const MAX_CHARS = 2000;
const MAX_REPLY_CHARS = 8000;

// The earlier turns, cleaned up: right roles only, trimmed to size, and starting with the user and
// alternating, as Gemini expects. If the whole chat is too long, the oldest pairs of turns go first.
function recentTurns(history) {
    if (!Array.isArray(history)) return [];
    const turns = [];
    for (const turn of history) {
        if (!turn || (turn.role !== "user" && turn.role !== "model") || typeof turn.text !== "string") continue;
        const text = turn.text.trim().slice(0, turn.role === "user" ? MAX_CHARS : MAX_REPLY_CHARS);
        if (!text) continue;
        const expected = turns.length % 2 === 0 ? "user" : "model";
        if (turn.role !== expected) continue;
        turns.push({ role: turn.role, parts: [{ text }] });
    }
    // The new message is the user's turn, so the history must end on Trusty's.
    if (turns.length % 2 === 1) turns.pop();
    let size = turns.reduce((sum, t) => sum + t.parts[0].text.length, 0);
    while (size > HISTORY_CHARS && turns.length) {
        const [user, model] = turns.splice(0, 2);
        size -= user.parts[0].text.length + model.parts[0].text.length;
    }
    return turns;
}

export default async function handler(req, res) {

    if (req.method !== 'POST') {
        return res.status(405).json({ error: 'Method Not Allowed' });
    }

    const apiKey = process.env.GEMINI_API_KEY;

    if (!apiKey) {
        console.error("Error: GEMINI_API_KEY is missing from environment variables.");
        return res.status(500).json({ error: "Server configuration error" });
    }

    const { message, history } = req.body || {};
    if (typeof message !== "string" || !message.trim()) {
        return res.status(400).json({ error: "Message required" });
    }
    if (message.length > MAX_CHARS) {
        return res.status(400).json({ error: `Keep it under ${MAX_CHARS} characters.` });
    }

    // Gemini's free tier has a daily limit for the whole site, so one visitor can't use it all up.
    if (await countHit(`gemini:${clientIp(req)}`, RATE_WINDOW_MS) > RATE_LIMIT) {
        return res.status(429).json({ error: "Whoa, slow down! Trusty needs a breather. Try again in a few minutes." });
    }

    // The key goes in a header rather than the URL, so it can't end up in anyone's request logs.
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`;

    const body = {
        systemInstruction: { parts: [{ text: PERSONA }] },
        contents: [
            ...recentTurns(history),
            { role: "user", parts: [{ text: message.trim() }] }
        ]
    };

    try {
        const response = await fetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
            body: JSON.stringify(body)
        });

        if (!response.ok) {
            const errorText = await response.text();
            console.error("Gemini API Error:", response.status, errorText);
            // 429: the site's daily Gemini quota is used up.
            if (response.status === 429) {
                return res.status(503).json({ error: "Trusty has talked himself hoarse today. Come back tomorrow!" });
            }
            return res.status(502).json({ error: "Gemini API Error" });
        }

        const data = await response.json();

        const reply = data.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("").trim() || "No response text.";

        res.status(200).json({ reply });

    } catch (err) {
        console.error("Fetch execution failed:", err);
        res.status(500).json({ error: "Could not reach Gemini" });
    }
}
