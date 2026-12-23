import db from '../config/db';

const MAX_AUDIT_SNAPSHOT_CHARS = 6144;

function compactAuditSnapshot(value: any): string | null {
  if (value === undefined) return null;
  const serialized = typeof value === 'string' ? value : JSON.stringify(value);
  if (!serialized || serialized.length <= MAX_AUDIT_SNAPSHOT_CHARS) {
    return serialized;
  }

  let parsed = value;
  if (typeof value === 'string') {
    try {
      parsed = JSON.parse(value);
    } catch {
      return serialized.slice(0, MAX_AUDIT_SNAPSHOT_CHARS) + '...[truncated]';
    }
  }

  if (Array.isArray(parsed)) {
    return JSON.stringify({ _summary: `[Array with ${parsed.length} items]` });
  }

  if (parsed && typeof parsed === 'object') {
    const compact: Record<string, any> = {};
    for (const key of Object.keys(parsed)) {
      const v = parsed[key];
      if (Array.isArray(v)) {
        compact[key] = `[${v.length} items]`;
      } else if (v && typeof v === 'object') {
        compact[key] = `{${Object.keys(v).length} fields}`;
      } else if (typeof v === 'string' && v.length > 200) {
        compact[key] = v.slice(0, 120) + '...';
      } else {
        compact[key] = v;
      }
    }
    const compactJson = JSON.stringify(compact);
    return compactJson.length <= MAX_AUDIT_SNAPSHOT_CHARS
      ? compactJson
      : compactJson.slice(0, MAX_AUDIT_SNAPSHOT_CHARS) + '...';
  }

  return String(serialized).slice(0, MAX_AUDIT_SNAPSHOT_CHARS);
}

export function logSecurityAction(
  userId: string | null,
  email: string | null,
  actionType: string,
  details: string | null,
  req?: any,
  before?: any,
  after?: any
) {
  const ipAddress = req ? (req.headers['x-forwarded-for'] || req.ip || req.socket.remoteAddress || '') : '';
  const userAgent = req ? req.headers['user-agent'] || '' : '';

  // Compute changed fields BEFORE compacting so all top-level key diffs remain accurate
  let changedFields: string | null = null;
  if (before && after && typeof before === 'object' && typeof after === 'object') {
    const allKeys = new Set([...Object.keys(before), ...Object.keys(after)]);
    const changed = [...allKeys].filter(k => JSON.stringify(before[k]) !== JSON.stringify(after[k]));
    if (changed.length > 0) changedFields = changed.join(', ');
  }

  const beforeValue = compactAuditSnapshot(before);
  const afterValue = compactAuditSnapshot(after);

  db.run(
    `INSERT INTO security_audit_logs (user_id, user_email, action_type, details, ip_address, user_agent, before_value, after_value, changed_fields)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [userId, email, actionType, details, String(ipAddress), String(userAgent), beforeValue, afterValue, changedFields],
    (err) => {
      if (err) {
        // Fallback: try without new columns (in case migration hasn't run yet)
        db.run(
          `INSERT INTO security_audit_logs (user_id, user_email, action_type, details, ip_address, user_agent)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [userId, email, actionType, details, String(ipAddress), String(userAgent)],
          (fallbackErr) => {
            if (fallbackErr) console.error('❌ Failed to save security audit log:', fallbackErr);
          }
        );
      }
    }
  );
}
