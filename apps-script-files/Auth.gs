/**
 * Auth.gs
 * Salted SHA-256 authentication, expiring session tokens (Sessions sheet + CacheService),
 * role-based authorization helper (requireRole), logout, and demo staff seeding.
 */

var SESSION_CACHE_PREFIX_ = 'SESSION_';
var MAX_CACHE_TTL_SECONDS_ = 21600; // CacheService hard cap: 6 hours

/**
 * Computes a salted SHA-256 hex digest using Utilities.computeDigest.
 *
 * @param {string} password Plaintext password
 * @param {string} salt Per-user random salt
 * @return {string} 64-character lowercase hex digest
 */
function hashPassword_(password, salt) {
  var rawBytes = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    String(salt) + ':' + String(password),
    Utilities.Charset.UTF_8
  );
  return bytesToHex_(rawBytes);
}

/**
 * Converts a signed byte array from Utilities.computeDigest into lowercase hex.
 *
 * @param {Array<number>} bytes
 * @return {string}
 */
function bytesToHex_(bytes) {
  var hex = [];
  for (var i = 0; i < bytes.length; i++) {
    var unsigned = bytes[i] < 0 ? bytes[i] + 256 : bytes[i];
    var h = unsigned.toString(16);
    if (h.length < 2) {
      h = '0' + h;
    }
    hex.push(h);
  }
  return hex.join('');
}

/**
 * Generates a random hex string via SHA-256 of two UUIDs + timestamp.
 *
 * @return {string} 64-character hex string
 */
function generateRandomHex_() {
  var seed = Utilities.getUuid() + ':' + Utilities.getUuid() + ':' + Date.now();
  return bytesToHex_(
    Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, seed, Utilities.Charset.UTF_8)
  );
}

/**
 * Constant-time string comparison to reduce timing side-channels.
 *
 * @param {string} a
 * @param {string} b
 * @return {boolean}
 */
function constantTimeEquals_(a, b) {
  var strA = String(a || '');
  var strB = String(b || '');
  if (strA.length !== strB.length) {
    return false;
  }
  var diff = 0;
  for (var i = 0; i < strA.length; i++) {
    diff |= strA.charCodeAt(i) ^ strB.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Authenticates a staff/admin user and issues an expiring session token.
 *
 * @param {Object} data { email, password }
 * @return {Object} { token, expires_at, user }
 */
function handleAuthLogin_(data) {
  var email = requireEmail_(data, 'email');
  var password = requireString_(data, 'password', { minLength: 1, maxLength: 200 });

  var staffRows = readTable(CONFIG.SHEETS.STAFF);
  var matchedUser = null;
  for (var i = 0; i < staffRows.length; i++) {
    if (String(staffRows[i].email || '').trim().toLowerCase() === email) {
      matchedUser = staffRows[i];
      break;
    }
  }

  if (!matchedUser) {
    throw new Error('Invalid email or password.');
  }

  var isActive =
    matchedUser.active === undefined ||
    matchedUser.active === '' ||
    matchedUser.active === true ||
    String(matchedUser.active).toLowerCase() === 'true' ||
    String(matchedUser.active) === '1';
  if (!isActive) {
    throw new Error('Account is disabled. Contact an administrator.');
  }

  var expectedHash = String(matchedUser.password_hash || '').trim();
  var salt = String(matchedUser.salt || '').trim();
  var computedHash = hashPassword_(password, salt);

  if (!expectedHash || !salt || !constantTimeEquals_(computedHash, expectedHash)) {
    throw new Error('Invalid email or password.');
  }

  var ttlHours = CONFIG.SESSION_TTL_HOURS || 12;
  var now = new Date();
  var expiresAt = new Date(now.getTime() + ttlHours * 3600 * 1000);
  var token = generateRandomHex_();

  var sessionRecord = {
    token: token,
    email: String(matchedUser.email).trim().toLowerCase(),
    role: String(matchedUser.role || CONFIG.ROLES.STAFF).trim().toUpperCase(),
    department_id: String(matchedUser.department_id || '').trim(),
    expires_at: expiresAt.toISOString(),
    created_at: now.toISOString()
  };

  appendRow(CONFIG.SHEETS.SESSIONS, sessionRecord);
  cacheSession_(token, sessionRecord, ttlHours * 3600);

  return {
    token: token,
    expires_at: sessionRecord.expires_at,
    user: {
      email: sessionRecord.email,
      role: sessionRecord.role,
      department_id: sessionRecord.department_id
    }
  };
}

/**
 * Stores a session in CacheService up to CacheService's 6-hour maximum.
 *
 * @param {string} token
 * @param {Object} sessionRecord
 * @param {number} remainingSeconds
 */
function cacheSession_(token, sessionRecord, remainingSeconds) {
  if (remainingSeconds <= 0) {
    return;
  }
  var ttl = Math.min(Math.floor(remainingSeconds), MAX_CACHE_TTL_SECONDS_);
  if (ttl > 0) {
    CacheService.getScriptCache().put(
      SESSION_CACHE_PREFIX_ + token,
      JSON.stringify(sessionRecord),
      ttl
    );
  }
}

/**
 * Resolves and validates an active session by token from CacheService or Sessions tab.
 *
 * @param {string} token
 * @return {Object|null}
 */
function getSession_(token) {
  if (!token || typeof token !== 'string') {
    return null;
  }
  var cleanToken = token.trim();
  if (!cleanToken) {
    return null;
  }

  var cache = CacheService.getScriptCache();
  var cachedJson = cache.get(SESSION_CACHE_PREFIX_ + cleanToken);
  var session = null;

  if (cachedJson) {
    try {
      session = JSON.parse(cachedJson);
    } catch (e) {
      session = null;
    }
  }

  if (!session) {
    var rows = readTable(CONFIG.SHEETS.SESSIONS);
    for (var i = rows.length - 1; i >= 0; i--) {
      if (String(rows[i].token || '').trim() === cleanToken) {
        session = rows[i];
        break;
      }
    }
  }

  if (!session || !session.expires_at || String(session.expires_at) === 'REVOKED') {
    cache.remove(SESSION_CACHE_PREFIX_ + cleanToken);
    return null;
  }

  var expiresMs = new Date(session.expires_at).getTime();
  var nowMs = Date.now();
  if (isNaN(expiresMs) || expiresMs <= nowMs) {
    cache.remove(SESSION_CACHE_PREFIX_ + cleanToken);
    return null;
  }

  if (!cachedJson) {
    cacheSession_(cleanToken, session, (expiresMs - nowMs) / 1000);
  }

  return {
    token: cleanToken,
    email: String(session.email || '').trim().toLowerCase(),
    role: String(session.role || '').trim().toUpperCase(),
    department_id: String(session.department_id || '').trim(),
    expires_at: new Date(expiresMs).toISOString()
  };
}

/**
 * Verifies that a token is valid, unexpired, and holds one of the allowed roles.
 *
 * @param {string} token
 * @param {string|Array<string>=} roles Allowed role(s), e.g. ['STAFF', 'ADMIN']
 * @return {Object} Active session object
 */
function requireRole(token, roles) {
  if (!token || !String(token).trim()) {
    throw new Error('Unauthorized: authentication token is required.');
  }

  var session = getSession_(String(token).trim());
  if (!session) {
    throw new Error('Unauthorized: invalid or expired session token.');
  }

  if (roles !== undefined && roles !== null) {
    var allowed = Array.isArray(roles) ? roles : [roles];
    if (allowed.length > 0 && allowed.indexOf(session.role) === -1) {
      throw new Error('Forbidden: requires role ' + allowed.join(' or ') + '.');
    }
  }

  return session;
}

/**
 * Logs out a session by removing it from CacheService and revoking it in Sessions.
 *
 * @param {string} token
 * @return {Object}
 */
function handleAuthLogout_(token) {
  var cleanToken = String(token || '').trim();
  if (cleanToken) {
    CacheService.getScriptCache().remove(SESSION_CACHE_PREFIX_ + cleanToken);
    try {
      updateRow(CONFIG.SHEETS.SESSIONS, 'token', cleanToken, {
        expires_at: 'REVOKED'
      });
    } catch (err) {
      // Best-effort revocation if Sessions sheet is already missing row
    }
  }
  return { logged_out: true };
}

/**
 * Protected action returning the authenticated staff/admin profile.
 *
 * @param {string} token
 * @return {Object}
 */
function handleAuthMe_(token) {
  var session = requireRole(token, [CONFIG.ROLES.STAFF, CONFIG.ROLES.ADMIN]);
  return {
    user: {
      email: session.email,
      role: session.role,
      department_id: session.department_id,
      expires_at: session.expires_at
    }
  };
}

/**
 * Protected admin-only verification endpoint.
 *
 * @param {string} token
 * @return {Object}
 */
function handleAdminPing_(token) {
  var session = requireRole(token, [CONFIG.ROLES.ADMIN]);
  return {
    message: 'Admin access verified.',
    email: session.email,
    role: session.role
  };
}

/**
 * Seeds demo staff (one per department) and one admin account with salted SHA-256 hashes.
 * Idempotent: only inserts accounts whose email is not already present in Staff.
 *
 * @return {Object} Summary of seeded accounts
 */
function seedDemoStaff() {
  var demoAccounts = [
    {
      email: 'admin@gmail.com',
      password: 'admin123',
      role: CONFIG.ROLES.ADMIN,
      department_id: 'ALL'
    },
    {
      email: 'staff@gmail.com',
      password: 'staff123',
      role: CONFIG.ROLES.STAFF,
      department_id: 'ALL'
    },
    {
      email: 'admin@college.edu',
      password: 'Admin@123',
      role: CONFIG.ROLES.ADMIN,
      department_id: 'ALL'
    },
    {
      email: 'accounts@college.edu',
      password: 'Staff@123',
      role: CONFIG.ROLES.STAFF,
      department_id: 'DEPT-ACCOUNTS'
    },
    {
      email: 'exam@college.edu',
      password: 'Staff@123',
      role: CONFIG.ROLES.STAFF,
      department_id: 'DEPT-EXAM'
    },
    {
      email: 'hostel@college.edu',
      password: 'Staff@123',
      role: CONFIG.ROLES.STAFF,
      department_id: 'DEPT-HOSTEL'
    },
    {
      email: 'it@college.edu',
      password: 'Staff@123',
      role: CONFIG.ROLES.STAFF,
      department_id: 'DEPT-IT'
    },
    {
      email: 'academic@college.edu',
      password: 'Staff@123',
      role: CONFIG.ROLES.STAFF,
      department_id: 'DEPT-ACADEMIC'
    }
  ];

  var existingRows = readTable(CONFIG.SHEETS.STAFF);
  var existingEmails = {};
  for (var i = 0; i < existingRows.length; i++) {
    var existingEmail = String(existingRows[i].email || '').trim().toLowerCase();
    if (existingEmail) {
      existingEmails[existingEmail] = true;
    }
  }

  var toInsert = [];
  for (var j = 0; j < demoAccounts.length; j++) {
    var acct = demoAccounts[j];
    if (existingEmails[acct.email]) {
      continue;
    }
    var salt = generateRandomHex_().slice(0, 32);
    var hash = hashPassword_(acct.password, salt);
    toInsert.push({
      email: acct.email,
      password_hash: hash,
      salt: salt,
      role: acct.role,
      department_id: acct.department_id,
      active: true
    });
  }

  var added = appendRows(CONFIG.SHEETS.STAFF, toInsert);
  return {
    ok: true,
    added: added,
    total_demo_accounts: demoAccounts.length
  };
}

/* ---------------- Short-Lived Student Session (No Student DB) ---------------- */

/**
 * Returns the HMAC signing secret for student session tokens from Script Properties.
 * Lazily generates and stores a random secret under LockService if not yet set.
 *
 * @return {string}
 */
function getStudentTokenSecret_() {
  var props = PropertiesService.getScriptProperties();
  var secret = props.getProperty('STUDENT_TOKEN_SECRET');
  if (secret) {
    return secret;
  }

  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    secret = props.getProperty('STUDENT_TOKEN_SECRET');
    if (!secret) {
      secret = generateRandomHex_() + generateRandomHex_();
      props.setProperty('STUDENT_TOKEN_SECRET', secret);
    }
    return secret;
  } finally {
    lock.releaseLock();
  }
}

/**
 * Validates a student identifier (roll_no or registration_no) against CONFIG.STUDENT_ID_RULES.
 * Never performs any student database lookup.
 *
 * @param {*} rawValue
 * @param {Object} rule { minLength, maxLength, pattern, description }
 * @param {string} label Human-readable field label
 * @return {string} Normalized uppercase trimmed identifier
 */
function validateStudentIdFormat_(rawValue, rule, label) {
  if (rawValue === null || rawValue === undefined) {
    throw new Error(label + ' is required.');
  }
  var trimmed = String(rawValue).trim();
  if (!trimmed) {
    throw new Error(label + ' is required.');
  }
  if (trimmed.length < rule.minLength || trimmed.length > rule.maxLength) {
    throw new Error(
      label + ' must be between ' + rule.minLength + ' and ' + rule.maxLength + ' characters.'
    );
  }
  var regex = new RegExp(rule.pattern);
  if (!regex.test(trimmed)) {
    throw new Error(label + ' may only contain ' + rule.description + '.');
  }
  return trimmed.toUpperCase();
}

/**
 * Signs a student session payload using HMAC-SHA256.
 *
 * @param {Object} payloadObj
 * @return {string} Signed token "<base64url>.<hexSig>"
 */
function signStudentToken_(payloadObj) {
  var json = JSON.stringify(payloadObj);
  var payloadB64 = Utilities.base64EncodeWebSafe(json, Utilities.Charset.UTF_8);
  var sigBytes = Utilities.computeHmacSha256Signature(payloadB64, getStudentTokenSecret_());
  return payloadB64 + '.' + bytesToHex_(sigBytes);
}

/**
 * Verifies a short-lived student token signature and expiry.
 *
 * @param {string} token
 * @return {Object|null}
 */
function verifyStudentToken_(token) {
  if (!token || typeof token !== 'string') {
    return null;
  }
  var parts = token.trim().split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return null;
  }

  var payloadB64 = parts[0];
  var actualSig = parts[1];
  var expectedSig = bytesToHex_(
    Utilities.computeHmacSha256Signature(payloadB64, getStudentTokenSecret_())
  );

  if (!constantTimeEquals_(actualSig, expectedSig)) {
    return null;
  }

  try {
    var decodedBytes = Utilities.base64DecodeWebSafe(payloadB64);
    var json = Utilities.newBlob(decodedBytes).getDataAsString('UTF-8');
    var payload = JSON.parse(json);

    if (
      !payload ||
      payload.role !== 'STUDENT' ||
      !payload.roll_no ||
      !payload.registration_no ||
      !payload.exp ||
      Number(payload.exp) <= Date.now()
    ) {
      return null;
    }

    return {
      role: 'STUDENT',
      roll_no: String(payload.roll_no).trim().toUpperCase(),
      registration_no: String(payload.registration_no).trim().toUpperCase(),
      expires_at: new Date(Number(payload.exp)).toISOString()
    };
  } catch (err) {
    return null;
  }
}

/**
 * Action: studentSession
 * Validates roll_no and registration_no format ONLY and returns a short-lived token
 * tied to those two identifiers. Performs NO student database lookup.
 *
 * @param {Object} data { roll_no, registration_no }
 * @return {Object} { token, expires_at, student: { roll_no, registration_no } }
 */
function handleStudentSession_(data) {
  var rules = CONFIG.STUDENT_ID_RULES;
  var rollNo = validateStudentIdFormat_(data.roll_no, rules.ROLL_NO, 'Roll number');
  var regNo = validateStudentIdFormat_(
    data.registration_no,
    rules.REGISTRATION_NO,
    'Registration number'
  );

  var ttlHours = CONFIG.STUDENT_SESSION_TTL_HOURS || 2;
  var expMs = Date.now() + ttlHours * 3600 * 1000;
  var token = signStudentToken_({
    role: 'STUDENT',
    roll_no: rollNo,
    registration_no: regNo,
    exp: expMs,
    jti: Utilities.getUuid()
  });

  return {
    token: token,
    expires_at: new Date(expMs).toISOString(),
    student: {
      roll_no: rollNo,
      registration_no: regNo
    }
  };
}

/**
 * Enforces a valid short-lived student session token.
 *
 * @param {string} token
 * @return {Object} { role: 'STUDENT', roll_no, registration_no, expires_at }
 */
function requireStudentSession(token) {
  if (!token || !String(token).trim()) {
    throw new Error('Unauthorized: student session token is required.');
  }
  var session = verifyStudentToken_(String(token).trim());
  if (!session) {
    throw new Error('Unauthorized: invalid or expired student session token.');
  }
  return session;
}

/**
 * Verifies a ticket belongs to the student bound to the given student session.
 * Enforces matching roll_no AND registration_no.
 *
 * @param {Object} studentSession
 * @param {Object} ticket
 * @return {boolean}
 */
function assertStudentOwnsTicket(studentSession, ticket) {
  if (!studentSession || !ticket) {
    return false;
  }
  var ticketRoll = String(ticket.roll_no || '').trim().toUpperCase();
  var ticketReg = String(ticket.registration_no || '').trim().toUpperCase();
  return (
    ticketRoll !== '' &&
    ticketReg !== '' &&
    ticketRoll === studentSession.roll_no &&
    ticketReg === studentSession.registration_no
  );
}

/**
 * Action: student.myTickets
 * Returns ONLY tickets whose roll_no and registration_no match the student token.
 * Never accepts roll_no or registration_no filters from client input.
 *
 * @param {string} token
 * @return {Object} { student, tickets }
 */
function handleStudentMyTickets_(token) {
  var studentSession = requireStudentSession(token);
  var allTickets = readTable(CONFIG.SHEETS.TICKETS);
  var scopedTickets = [];

  for (var i = 0; i < allTickets.length; i++) {
    if (assertStudentOwnsTicket(studentSession, allTickets[i])) {
      scopedTickets.push(allTickets[i]);
    }
  }

  return {
    student: {
      roll_no: studentSession.roll_no,
      registration_no: studentSession.registration_no
    },
    tickets: scopedTickets
  };
}

/* ---------------- Admin Staff Account Management ---------------- */

/**
 * Action: listStaff (ADMIN)
 * Lists staff accounts without password hashes or salts.
 */
function handleListStaff_(token) {
  requireRole(token, [CONFIG.ROLES.ADMIN]);
  ensureColumn_(CONFIG.SHEETS.STAFF, 'active');
  var rows = readTable(CONFIG.SHEETS.STAFF);
  var staff = [];

  for (var i = 0; i < rows.length; i++) {
    var r = rows[i];
    if (!r.email) continue;
    var active =
      r.active === undefined ||
      r.active === '' ||
      r.active === true ||
      String(r.active).toLowerCase() === 'true' ||
      String(r.active) === '1';
    staff.push({
      email: String(r.email).trim().toLowerCase(),
      role: String(r.role || CONFIG.ROLES.STAFF).trim().toUpperCase(),
      department_id: String(r.department_id || '').trim(),
      active: active
    });
  }

  return { staff: staff };
}

/**
 * Action: createStaff (ADMIN)
 */
function handleCreateStaff_(token, data) {
  requireRole(token, [CONFIG.ROLES.ADMIN]);
  ensureColumn_(CONFIG.SHEETS.STAFF, 'active');
  var email = requireEmail_(data, 'email');
  var password = requireString_(data, 'password', { minLength: 6, maxLength: 200 });
  var role = requireOneOf_(
    requireString_(data, 'role', { minLength: 4, maxLength: 10 }).toUpperCase(),
    [CONFIG.ROLES.STAFF, CONFIG.ROLES.ADMIN],
    'role'
  );
  var deptId = requireString_(data, 'department_id', { minLength: 2, maxLength: 40 });

  var existing = readTable(CONFIG.SHEETS.STAFF);
  for (var i = 0; i < existing.length; i++) {
    if (String(existing[i].email || '').trim().toLowerCase() === email) {
      throw new Error('A staff account with email "' + email + '" already exists.');
    }
  }

  var salt = generateRandomHex_().slice(0, 32);
  var hash = hashPassword_(password, salt);
  appendRow(CONFIG.SHEETS.STAFF, {
    email: email,
    password_hash: hash,
    salt: salt,
    role: role,
    department_id: deptId,
    active: true
  });

  return {
    staff: { email: email, role: role, department_id: deptId, active: true }
  };
}

/**
 * Action: toggleStaffActive (ADMIN)
 */
function handleToggleStaffActive_(token, data) {
  var admin = requireRole(token, [CONFIG.ROLES.ADMIN]);
  ensureColumn_(CONFIG.SHEETS.STAFF, 'active');
  var email = requireEmail_(data, 'email');
  var active = data.active === true || String(data.active).toLowerCase() === 'true';

  if (email === admin.email && !active) {
    throw new Error('You cannot disable your own active Admin account.');
  }

  var updated = updateRow(CONFIG.SHEETS.STAFF, 'email', email, { active: active });
  if (!updated) {
    throw new Error('Staff account not found: ' + email);
  }
  return { email: email, active: active };
}

/**
 * Action: resetStaffPassword (ADMIN)
 */
function handleResetStaffPassword_(token, data) {
  requireRole(token, [CONFIG.ROLES.ADMIN]);
  var email = requireEmail_(data, 'email');
  var newPassword = requireString_(data, 'new_password', { minLength: 6, maxLength: 200 });

  var salt = generateRandomHex_().slice(0, 32);
  var hash = hashPassword_(newPassword, salt);
  var updated = updateRow(CONFIG.SHEETS.STAFF, 'email', email, {
    password_hash: hash,
    salt: salt
  });
  if (!updated) {
    throw new Error('Staff account not found: ' + email);
  }
  return { email: email, password_reset: true };
}
