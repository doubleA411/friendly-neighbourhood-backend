const PHONE_REGEX = /(\+91[\-\s]?)?[6-9]\d{9}/g;
const EMAIL_REGEX = /[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}/g;
const AADHAAR_REGEX = /\d{4}[\s\-]?\d{4}[\s\-]?\d{4}/g;

function maskPII(text) {
  return text
    .replace(PHONE_REGEX, '[PHONE REDACTED]')
    .replace(EMAIL_REGEX, '[EMAIL REDACTED]')
    .replace(AADHAAR_REGEX, '[ID REDACTED]');
}

module.exports = maskPII;
