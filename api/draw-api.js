import { connectToDatabase } from '../utils/db.js';
import { authenticateUser } from '../utils/auth.js';
import { cachePublic } from '../utils/cache.js';
import { decodePngDataUrl, encodeAlphaPng } from '../utils/png.js';
import { reportDrawing } from '../utils/moderation.js';
import { recordWeekly } from '../utils/weekly.js';
import { boardBefore, notifyPassed } from '../utils/notifications.js';
import { gradeDrawing, cleanInk, GRADER_VERSION } from '../scripts/games/draw-grader.js';
import { DRAW_SIZE } from '../scripts/games/draw-reference.js';

// Drawings are shown to every visitor, so only accept a real PNG data URL of sane size.
const PNG_DATA_URL = /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/;
const MAX_IMAGE_LENGTH = 1_000_000;

// The copy that gets stored and shown is redrawn from the pixels as black ink (cleanInk), never the upload
// itself, so nothing can hide in faint pixels, colors or extra PNG data, and a few huge drawings can't make the
// leaderboard response too big to send.
function cleanDrawing(rgba) {
    return `data:image/png;base64,${encodeAlphaPng(cleanInk(rgba), DRAW_SIZE, DRAW_SIZE).toString('base64')}`;
}

// Scores from older graders aren't comparable, so boards and personal bests only count the current one.
const CURRENT = { grader: GRADER_VERSION };

export default async (req, res) => {
    const { action } = req.query;

    // Reporting a drawing (POST ?action=report) is handled in utils/moderation.js.
    if (action === 'report') {
        return reportDrawing(req, res);
    }

    try {
        const db = await connectToDatabase();
        const collection = db.collection('draw_scores');

        // --- HANDLER 1: GET LEADERBOARD ---
        if (req.method === 'GET' && action === 'get_leaderboard') {
            const scores = await collection
                .find(CURRENT)
                .project({ name: 1, score: 1, drawing: 1, timestamp: 1 })
                .sort({ score: -1, timestamp: 1 })
                .limit(10)
                .toArray();
            // `id` and `at` pick out this exact drawing for the Report button (see utils/moderation.js).
            cachePublic(req, res);
            return res.status(200).json(scores.map(({ _id, timestamp, ...entry }) => ({ ...entry, id: _id, at: timestamp })));
        }

        // --- HANDLER 2: GET USER HIGH SCORE ---
        if (req.method === 'GET' && action === 'get_personal') {
            const user = authenticateUser(req);
            if (!user) return res.status(200).json({ highScore: 0 });

            const personalHighScore = await collection.findOne(
                { userId: user.userId, ...CURRENT },
                { sort: { score: -1 } }
            );
            return res.status(200).json({ highScore: personalHighScore ? personalHighScore.score : 0 });
        }

        // --- HANDLER 3: SUBMIT SCORE ---
        if (req.method === 'POST' && action === 'submit') {
            const user = authenticateUser(req);
            if (!user) return res.status(401).json({ error: 'Auth required' });

            // The browser's score is ignored: the drawing is graded again here.
            const { image } = req.body || {};
            if (typeof image !== 'string' || image.length > MAX_IMAGE_LENGTH || !PNG_DATA_URL.test(image)) {
                return res.status(400).json({ error: 'Invalid image' });
            }

            let pixels;
            let graded;
            try {
                pixels = decodePngDataUrl(image, { width: DRAW_SIZE, height: DRAW_SIZE }).data;
                graded = gradeDrawing(pixels).score;
            } catch {
                return res.status(400).json({ error: 'Invalid image' });
            }

            // Every drawing goes on this week's board (utils/weekly.js) if it's the player's best this week. It
            // shares its timestamp with the saved drawing, so taking that drawing down takes this down too.
            const timestamp = new Date();
            await recordWeekly(user, 'draw', graded, timestamp);

            const existingScore = await collection.findOne(
                { userId: user.userId, ...CURRENT },
                { sort: { score: -1 } }
            );

            if (existingScore && graded <= existingScore.score) {
                return res.status(200).json({ message: 'Not a new high score', score: graded });
            }

            // Anyone this passes on the board's top 10 hears about it (utils/notifications.js).
            const top = await boardBefore(collection, CURRENT);
            // A new drawing starts with no reports; the old one's reports were about a different picture.
            await collection.updateOne(
                { userId: user.userId },
                {
                    $set: {
                        userId: user.userId,
                        name: user.username,
                        score: graded,
                        drawing: cleanDrawing(pixels),
                        grader: GRADER_VERSION,
                        timestamp
                    },
                    $unset: { reports: '', reportedBy: '' }
                },
                { upsert: true }
            );
            await notifyPassed('draw', top, user, graded);
            return res.status(201).json({ message: 'Score saved!', score: graded });
        }

        return res.status(400).json({ error: 'Invalid action or method' });

    } catch (error) {
        console.error("API Error:", error);
        return res.status(500).json({ error: 'Internal Server Error' });
    }
};
