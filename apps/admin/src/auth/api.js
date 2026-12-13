// Match the working Ops API origin so Admin Desk calls the staff API directly.
const API_BASE = (import.meta.env.VITE_API_URL || 'http://localhost:5000').replace(/\/$/, '');
// The standalone Admin Desk must never reuse the legacy Ops application's session.
const TOKEN_KEY = 'upec_admin_session';
const LEGACY_TOKEN_KEYS = ['upec_ops_session', 'upec_staff_token', 'upec_admin_token'];

export function getStaffToken() {
  return sessionStorage.getItem(TOKEN_KEY);
}

export function clearStaffToken() {
  for (const key of [TOKEN_KEY, ...LEGACY_TOKEN_KEYS]) {
    sessionStorage.removeItem(key);
    localStorage.removeItem(key);
  }
}

function friendlyStaffError(message, status) {
  const raw = typeof message === 'string' ? message.trim() : '';
  if (!raw || /database|sql|postgres|neon|supabase|\bapi\b|endpoint|server|internal error|stack trace|exception|relation .* does not exist|column .* does not exist/i.test(raw) || raw.length > 150) {
    if (status === 401) return 'Your session has expired. Please sign in again.';
    if (status === 403) return 'You do not have permission to do this.';
    if (status === 404) return 'We could not find what you are looking for.';
    return 'Something went wrong. Check your internet connection and try again.';
  }
  return raw;
}

async function sendStaffRequest(url, options = {}) {
  let response;
  try {
    response = await fetch(url, options);
  } catch {
    throw new Error('Unable to connect. Check your internet connection and try again.');
  }

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(friendlyStaffError(data.error || data.message, response.status));
  }
  return data;
}

export async function staffRequest(path, options = {}) {
  const token = getStaffToken();
  return sendStaffRequest(API_BASE + '/api/staff' + path, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
      ...options.headers,
    },
  });
}

export async function staffSignIn(email, password) {
  const data = await sendStaffRequest(API_BASE + '/api/staff/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  if (!data.token) {
    throw new Error('We could not sign you in. Please check your details and try again.');
  }
  sessionStorage.setItem(TOKEN_KEY, data.token);
  return data;
}
