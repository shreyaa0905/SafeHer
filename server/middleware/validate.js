const { z } = require('zod');
const { normalizePhone } = require('../utils/phone');
const { parseCoords } = require('../utils/location');
const ApiError = require('../utils/ApiError');

// Every value that reaches a database query comes out of one of these schemas, so
// objects such as {"$ne": null} are rejected before they can act as operators.
const validate = (schema, source = 'body') => (req, res, next) => {
  const result = schema.safeParse(req[source] ?? {});
  if (!result.success) {
    return next(new ApiError(400, 'VALIDATION_ERROR', result.error.issues[0].message));
  }
  req.valid = { ...req.valid, [source]: result.data };
  return next();
};

const text = (label, max, min = 1) =>
  z.string({ error: `${label} is required` }).trim()
    .min(min, `${label} is required`).max(max, `${label} must be at most ${max} characters`);

// Names are inserted in SMS messages, so links and control characters are not allowed.
const personName = text('Name', 60).refine(
  (v) => !/[\p{Cc}<>{}\\/:@]/u.test(v) && !/www\./i.test(v), 'Name contains characters that are not allowed');
const phone = text('Phone number', 25).transform((value, ctx) => {
  const normalized = normalizePhone(value);
  if (!normalized) {
    ctx.addIssue({ code: 'custom', message: 'Enter a valid phone number with country code, for example +91 98765 43210' });
    return z.NEVER;
  }
  return normalized;
});
const email = z.string({ error: 'Email is required' }).trim().toLowerCase().max(254, 'Email is too long')
  .pipe(z.email('Enter a valid email address'));
const newPassword = z.string({ error: 'Password is required' })
  .min(8, 'Password must be at least 8 characters')
  .refine((v) => Buffer.byteLength(v) <= 72, 'Password is too long (72 bytes maximum)');
const pin = z.string({ error: 'PIN must be exactly 4 digits' }).regex(/^\d{4}$/, 'PIN must be exactly 4 digits');
const secret = z.string({ error: 'Enter your safety PIN or account password' })
  .min(1, 'Enter your safety PIN or account password').max(200, 'Incorrect PIN or password');
// Accepts "pin" as an alias so the arrival form and the cancel form work alike.
const secretBody = z.object({ secret: secret.optional(), pin: secret.optional() })
  .transform((v) => ({ secret: v.secret ?? v.pin }))
  .refine((v) => Boolean(v.secret), 'Enter your safety PIN or account password');

const coordsFields = { latitude: z.any(), longitude: z.any() };
const withCoords = (shape) => z.object({ ...shape, ...coordsFields }).transform((value, ctx) => {
  const coords = parseCoords(value);
  if (!coords) {
    ctx.addIssue({ code: 'custom', message: 'Valid latitude and longitude are required' });
    return z.NEVER;
  }
  return { ...value, ...coords };
});

const integer = (label, min, max) => z.union([z.number(), z.string().trim().regex(/^\d+$/).transform(Number)],
  { error: `${label} must be a whole number` })
  .refine((n) => Number.isInteger(n) && n >= min && n <= max, `${label} must be a whole number between ${min} and ${max}`);
const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');
const idParam = validate(z.object({ id: objectId }), 'params');

module.exports = { z, validate, text, personName, phone, email, newPassword, pin, secret, secretBody, withCoords, integer, objectId, idParam };
