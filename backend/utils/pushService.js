const { initializeApp, getApps, cert } = require('firebase-admin/app');
const { getMessaging } = require('firebase-admin/messaging');
const User = require('../models/User');

let firebaseInitialized = false;
let warnedMissingConfig = false;

const initFirebase = () => {
    if (firebaseInitialized) return true;
    if (getApps().length > 0) {
        firebaseInitialized = true;
        return true;
    }

    const projectId = process.env.FIREBASE_PROJECT_ID?.trim();
    const clientEmail = process.env.FIREBASE_CLIENT_EMAIL?.trim();
    const rawKey = process.env.FIREBASE_PRIVATE_KEY;

    if (!projectId || !clientEmail || !rawKey) {
        if (!warnedMissingConfig) {
            warnedMissingConfig = true;
            console.warn('⚠️ Firebase Push disabled: FIREBASE_PROJECT_ID / CLIENT_EMAIL / PRIVATE_KEY missing in .env');
        }
        return false;
    }

    try {
        // Handles both Render multiline keys & .env escaped "\n" wrapped in quotes
        const privateKey = rawKey
            .trim()
            .replace(/^["']|["']$/g, '')
            .replace(/\\n/g, '\n');

        initializeApp({
            credential: cert({
                projectId,
                clientEmail,
                privateKey
            })
        });

        firebaseInitialized = true;
        console.log('🔔 Firebase Cloud Messaging (FCM) Engine Initialized!');
        return true;
    } catch (err) {
        console.error('❌ Firebase Admin Init Error:', err.message);
        return false;
    }
};

// FCM requires every data map value to be a string
const stringifyData = (obj = {}) => {
    const out = {};
    Object.entries(obj).forEach(([k, v]) => {
        if (v !== undefined && v !== null) {
            out[k] = typeof v === 'string' ? v : String(v);
        }
    });
    return out;
};

const DEAD_TOKEN_CODES = new Set([
    'messaging/registration-token-not-registered',
    'messaging/invalid-registration-token',
    'messaging/mismatched-credential'
]);

const removeDeadTokensFromDB = async (deadTokens) => {
    if (!deadTokens || deadTokens.length === 0) return;
    try {
        await User.updateMany(
            { 'fcmTokens.token': { $in: deadTokens } },
            { $pull: { fcmTokens: { token: { $in: deadTokens } } } }
        );
    } catch (err) {
        console.error('FCM_CLEANUP_ERR:', err.message);
    }
};

/**
 * Low-level batched multicast sender (auto-chunks by 500 tokens & prunes dead tokens)
 */
const sendPushToTokens = async (tokens, {
    title,
    body,
    route = '/dashboard',
    type = 'GENERAL',
    channelId = 'eduflow_general',
    data = {}
}) => {
    if (!initFirebase()) return { sent: 0, failed: 0 };

    const uniqueTokens = [...new Set((tokens || []).filter((t) => typeof t === 'string' && t.trim().length > 10))];
    if (uniqueTokens.length === 0) return { sent: 0, failed: 0 };

    const safeTitle = String(title || 'EduFlowAI').slice(0, 120);
    const safeBody = String(body || '').slice(0, 300);
    const webBase = (process.env.FRONTEND_URL || 'https://eduflowai.uk').replace(/\/$/, '');
    const cleanRoute = route.startsWith('/') ? route : `/${route}`;

    const dataPayload = stringifyData({
        ...data,
        route: cleanRoute,
        type,
        title: safeTitle,
        body: safeBody,
        click_action: 'FLUTTER_NOTIFICATION_CLICK'
    });

    let totalSent = 0;
    let totalFailed = 0;
    const deadTokens = [];
    const messaging = getMessaging();

    // Firebase multicast limit = 500 tokens per call
    const BATCH_SIZE = 500;
    for (let i = 0; i < uniqueTokens.length; i += BATCH_SIZE) {
        const batch = uniqueTokens.slice(i, i + BATCH_SIZE);
        try {
            const response = await messaging.sendEachForMulticast({
                tokens: batch,
                notification: {
                    title: safeTitle,
                    body: safeBody
                },
                data: dataPayload,
                android: {
                    priority: 'high',
                    notification: {
                        channelId,
                        sound: 'default',
                        defaultVibrateTimings: true,
                        clickAction: 'FLUTTER_NOTIFICATION_CLICK'
                    }
                },
                apns: {
                    headers: { 'apns-priority': '10' },
                    payload: {
                        aps: {
                            sound: 'default',
                            badge: 1
                        }
                    }
                },
                webpush: {
                    headers: { Urgency: 'high' },
                    notification: {
                        title: safeTitle,
                        body: safeBody,
                        icon: `${webBase}/logo192.png`,
                        badge: `${webBase}/logo192.png`
                    },
                    fcmOptions: {
                        link: `${webBase}${cleanRoute}`
                    }
                }
            });

            totalSent += response.successCount;
            totalFailed += response.failureCount;

            if (response.failureCount > 0) {
                response.responses.forEach((resp, idx) => {
                    if (!resp.success && resp.error && DEAD_TOKEN_CODES.has(resp.error.code)) {
                        deadTokens.push(batch[idx]);
                    }
                });
            }
        } catch (err) {
            console.error('FCM_BATCH_SEND_ERR:', err.message);
            totalFailed += batch.length;
        }
    }

    if (deadTokens.length > 0) {
        removeDeadTokensFromDB(deadTokens);
    }

    return { sent: totalSent, failed: totalFailed, cleaned: deadTokens.length };
};

/**
 * Send push to specific user IDs (Fire-and-Forget safe — never throws)
 */
const sendPushToUsers = async (userIds, payload) => {
    try {
        const ids = (Array.isArray(userIds) ? userIds : [userIds]).filter(Boolean);
        if (ids.length === 0) return { sent: 0, failed: 0 };

        const users = await User.find({
            _id: { $in: ids },
            status: { $nin: ['Alumni', 'Left'] },
            'fcmTokens.0': { $exists: true }
        }).select('fcmTokens.token').lean();

        const tokens = users.flatMap((u) => (u.fcmTokens || []).map((t) => t.token));
        return await sendPushToTokens(tokens, payload);
    } catch (err) {
        console.error('FCM_SEND_USERS_ERR:', err.message);
        return { sent: 0, failed: 0 };
    }
};

/**
 * Send push to any MongoDB User query (e.g., class, role, school, route)
 */
const sendPushToQuery = async (mongoQuery, payload) => {
    try {
        const users = await User.find({
            ...mongoQuery,
            status: { $nin: ['Alumni', 'Left'] },
            'fcmTokens.0': { $exists: true }
        }).select('fcmTokens.token').lean();

        const tokens = users.flatMap((u) => (u.fcmTokens || []).map((t) => t.token));
        return await sendPushToTokens(tokens, payload);
    } catch (err) {
        console.error('FCM_SEND_QUERY_ERR:', err.message);
        return { sent: 0, failed: 0 };
    }
};

/**
 * Send push to all active students of a specific class/grade
 */
const sendPushToClass = (schoolId, grade, payload) => {
    if (!schoolId || !grade) return Promise.resolve({ sent: 0, failed: 0 });
    const escaped = String(grade).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return sendPushToQuery(
        {
            schoolId,
            role: 'student',
            grade: { $regex: new RegExp(`^${escaped}$`, 'i') }
        },
        payload
    );
};

/**
 * Send push to selected roles across a school (pass empty/null roles for entire campus)
 */
const sendPushToSchool = (schoolId, roles, payload) => {
    if (!schoolId) return Promise.resolve({ sent: 0, failed: 0 });
    const query = { schoolId };
    if (Array.isArray(roles) && roles.length > 0) {
        query.role = { $in: roles };
    }
    return sendPushToQuery(query, payload);
};

module.exports = {
    initFirebase,
    sendPushToTokens,
    sendPushToUsers,
    sendPushToQuery,
    sendPushToClass,
    sendPushToSchool
};