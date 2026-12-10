const crypto = require("crypto");
require("dotenv").config();

const SESSION_SECRET = process.env.SESSION_SECRET || "sportify-dev-session-secret-change-in-env";

/**
 * Hash a plaintext password with a random 16-byte salt using Node's scrypt.
 */
function hashPassword(password) {
    const salt = crypto.randomBytes(16).toString("hex");
    const derived = crypto.scryptSync(String(password), salt, 64).toString("hex");
    return `${salt}:${derived}`;
}

/**
 * Verify a plaintext password against a stored `salt:hash` string in constant time.
 */
function verifyPassword(password, storedHash) {
    if (!storedHash || !storedHash.includes(":")) return false;
    const [salt, keyHex] = storedHash.split(":");
    const keyBuf = Buffer.from(keyHex, "hex");
    const derivedBuf = crypto.scryptSync(String(password), salt, 64);
    if (keyBuf.length !== derivedBuf.length) return false;
    return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

/**
 * Generate a high-entropy single-use referee token and its SHA-256 hash.
 */
function generateRefereeToken() {
    const rawToken = crypto.randomBytes(32).toString("hex");
    const tokenHash = hashToken(rawToken);
    return { rawToken, tokenHash };
}

function hashToken(rawToken) {
    return crypto.createHash("sha256").update(String(rawToken)).digest("hex");
}

/**
 * Sign an admin session payload into an HMAC-verified token.
 */
function signSessionToken(payload) {
    const data = Buffer.from(JSON.stringify(payload)).toString("base64url");
    const sig = crypto
        .createHmac("sha256", SESSION_SECRET)
        .update(data)
        .digest("base64url");
    return `${data}.${sig}`;
}

function verifySessionToken(token) {
    if (!token || !token.includes(".")) return null;
    const [data, sig] = token.split(".");
    const expected = crypto
        .createHmac("sha256", SESSION_SECRET)
        .update(data)
        .digest("base64url");
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expected);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
        return null;
    }
    try {
        const parsed = JSON.parse(Buffer.from(data, "base64url").toString("utf8"));
        if (parsed.exp && Date.now() > parsed.exp) return null;
        return parsed;
    } catch {
        return null;
    }
}

function parseCookies(cookieHeader) {
    const out = {};
    if (!cookieHeader) return out;
    cookieHeader.split(";").forEach(pair => {
        const idx = pair.indexOf("=");
        if (idx === -1) return;
        const key = pair.slice(0, idx).trim();
        const val = decodeURIComponent(pair.slice(idx + 1).trim());
        out[key] = val;
    });
    return out;
}

module.exports = {
    hashPassword,
    verifyPassword,
    generateRefereeToken,
    hashToken,
    signSessionToken,
    verifySessionToken,
    parseCookies
};
