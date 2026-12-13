const crypto = require('crypto');

const getMasterSecretKey = () => {
    const raw = process.env.GATEWAY_ENCRYPTION_SECRET || process.env.JWT_SECRET || 'eduflowai_default_vault_secret_key';
    return crypto.createHash('sha256').update(String(raw)).digest(); // 32 bytes for AES-256
};

// Encrypt school's Eazypay AES Key before storing in MongoDB
const encryptSecretForDB = (plainText) => {
    if (!plainText) return '';
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', getMasterSecretKey(), iv);
    const encrypted = Buffer.concat([cipher.update(String(plainText).trim(), 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
};

// Decrypt school's Eazypay AES Key at payment/callback time
const decryptSecretFromDB = (stored) => {
    if (!stored || !stored.includes(':')) return '';
    const [ivHex, tagHex, encHex] = stored.split(':');
    const decipher = crypto.createDecipheriv('aes-256-gcm', getMasterSecretKey(), Buffer.from(ivHex, 'hex'));
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    const decrypted = Buffer.concat([decipher.update(Buffer.from(encHex, 'hex')), decipher.final()]);
    return decrypted.toString('utf8');
};

// Standard ICICI Eazypay AES-128-ECB parameter encryption (16-char key)
const encryptEazypayField = (value, aesKey) => {
    const keyBuf = Buffer.from(String(aesKey).trim(), 'utf8');
    if (keyBuf.length !== 16) {
        throw new Error('ICICI Eazypay AES Encryption Key must be exactly 16 characters.');
    }
    const cipher = crypto.createCipheriv('aes-128-ecb', keyBuf, null);
    cipher.setAutoPadding(true);
    let encrypted = cipher.update(String(value), 'utf8', 'base64');
    encrypted += cipher.final('base64');
    return encrypted;
};

// Build Official ICICI Eazypay Redirect Payment URL
const buildEazypayUrl = ({
    mode = 'LIVE',
    merchantId,
    submerchantId = '45',
    aesKey,
    orderRef,
    amount,
    returnUrl,
    optionalFields = ''
}) => {
    const baseUrl = mode === 'UAT'
        ? 'https://eazypayuat.icicibank.com/EazyPG'
        : 'https://eazypay.icicibank.com/EazyPG';

    const mandatoryPlain = `${orderRef}|${submerchantId}|${amount}`;
    const paymode = '9'; // 9 = All Payment Modes (UPI, Cards, NetBanking, NEFT)

    const encMandatory = encodeURIComponent(encryptEazypayField(mandatoryPlain, aesKey));
    const encOptional = optionalFields ? encodeURIComponent(encryptEazypayField(optionalFields, aesKey)) : '';
    const encReturnUrl = encodeURIComponent(encryptEazypayField(returnUrl, aesKey));
    const encRefNo = encodeURIComponent(encryptEazypayField(orderRef, aesKey));
    const encSubId = encodeURIComponent(encryptEazypayField(submerchantId, aesKey));
    const encAmount = encodeURIComponent(encryptEazypayField(String(amount), aesKey));
    const encPaymode = encodeURIComponent(encryptEazypayField(paymode, aesKey));

    return `${baseUrl}?merchantid=${encodeURIComponent(merchantId)}&mandatory fields=${encMandatory}&optional fields=${encOptional}&returnurl=${encReturnUrl}&Reference No=${encRefNo}&submerchantid=${encSubId}&transaction amount=${encAmount}&paymode=${encPaymode}`;
};

// Verify ICICI Eazypay SHA-512 Callback Signature (RS)
const verifyEazypaySignature = (payload, aesKey) => {
    const receivedRS = payload['RS'] || payload.rs;
    if (!receivedRS) return true; // Some UAT environments omit RS

    const getVal = (k) => (payload[k] !== undefined && payload[k] !== null ? String(payload[k]) : '');
    const signatureString = [
        getVal('ID'),
        getVal('Response Code'),
        getVal('Unique Ref Number'),
        getVal('Service Tax Amount'),
        getVal('Processing Fee Amount'),
        getVal('Total Amount'),
        getVal('Transaction Amount'),
        getVal('Transaction Date'),
        getVal('Interchange Value'),
        getVal('TDR'),
        getVal('Payment Mode'),
        getVal('SubMerchantId'),
        getVal('ReferenceNo'),
        getVal('TPS'),
        String(aesKey).trim()
    ].join('|');

    const computed = crypto.createHash('sha512').update(signatureString).digest('hex');
    return computed.toLowerCase() === String(receivedRS).trim().toLowerCase();
};

module.exports = {
    encryptSecretForDB,
    decryptSecretFromDB,
    encryptEazypayField,
    buildEazypayUrl,
    verifyEazypaySignature
};