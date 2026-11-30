import { connectToDatabase } from '../utils/db.js';
import { authenticateUser } from '../utils/auth.js';
import { cachePublic } from '../utils/cache.js';
import { decodePngDataUrl } from '../utils/png.js';
import { reportDrawing } from '../utils/moderation.js';
import { recordWeekly } from '../utils/weekly.js';
import { boardBefore, notifyPassed } from '../utils/notifications.js';
import { gradeDrawing, GRADER_VERSION } from '../scripts/games/draw-grader.js';

// Drawings are shown to every visitor, so only accept a real PNG data URL of sane size.
const PNG_DATA_URL = /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/;
const MAX_IMAGE_LENGTH = 1_000_000;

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

            const { score, image } = req.body || {};
            if (typeof score !== 'number' || score < 0) {
                return res.status(400).json({ error: 'Invalid score' });
            }
            if (typeof image !== 'string' || image.length > MAX_IMAGE_LENGTH || !PNG_DATA_URL.test(image)) {
                return res.status(400).json({ error: 'Invalid image' });
            }

            // Grade the drawing here rather than trusting the score the browser sent.
            let graded;
            try {
                graded = gradeDrawing(decodePngDataUrl(image, { width: 500, height: 500 }).data).score;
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
                        drawing: image,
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
