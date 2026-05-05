/**
 * Full validation: schema + cross-references (required_controls, applicability keys, enum values).
 * Returns { valid: boolean, errors: Array<{ path, message }> }.
 */
import { parseThreatModel } from './schema.js';

function addError(errors, path, message) {
  errors.push({ path: path.join('.'), message });
}

function getPredicateMap(predicates) {
  const m = new Map();
  if (!predicates) return m;

  // Support both array format [{key, type, ...}] and record format {key: {type, ...}}
  if (Array.isArray(predicates)) {
    for (const p of predicates) {
      m.set(p.key, p);
    }
  } else if (typeof predicates === 'object') {
    for (const [key, def] of Object.entries(predicates)) {
      m.set(key, { key, ...def });
    }
  }
  return m;
}

function getControlIds(controls) {
  return new Set((controls || []).map((c) => c.control_id));
}

function checkApplicabilityCondition(cond, predicateMap, errors, basePath) {
  if (typeof cond === 'string') {
    // New format: scoped ref like "self.predicate_name" - extract predicate key
    const predicateKey = cond.includes('.') ? cond.split('.').slice(1).join('.') : cond;
    if (!predicateMap.has(predicateKey)) {
      addError(errors, basePath, `Unknown predicate key: ${cond}`);
    }
    return;
  }
  if (cond.eq) {
    const { key, value } = cond.eq;
    // New format: scoped key like "self.predicate_name"
    const predicateKey = key.includes('.') ? key.split('.').slice(1).join('.') : key;
    const pred = predicateMap.get(predicateKey);
    if (!pred) {
      addError(errors, basePath, `Unknown predicate key in eq: ${key}`);
    } else if (pred.type === 'enum') {
      if (!pred.allowed_values?.includes(value)) {
        addError(errors, basePath, `Value "${value}" not in allowed_values for enum predicate ${key}`);
      }
    } else {
      addError(errors, basePath, `eq condition used for non-enum predicate: ${key}`);
    }
    return;
  }
  if (cond.in) {
    const { key, values } = cond.in;
    // New format: scoped key like "self.predicate_name"
    const predicateKey = key.includes('.') ? key.split('.').slice(1).join('.') : key;
    const pred = predicateMap.get(predicateKey);
    if (!pred) {
      addError(errors, basePath, `Unknown predicate key in in: ${key}`);
    } else if (pred.type === 'enum') {
      for (const v of values || []) {
        if (!pred.allowed_values?.includes(v)) {
          addError(errors, basePath, `Value "${v}" not in allowed_values for enum predicate ${key}`);
        }
      }
    } else {
      addError(errors, basePath, `in condition used for non-enum predicate: ${key}`);
    }
  }
}

function checkApplicability(app, predicateMap, errors, basePath) {
  for (const cond of app.all_of || []) {
    checkApplicabilityCondition(cond, predicateMap, errors, [...basePath, 'all_of']);
  }
  for (const cond of app.any_of || []) {
    checkApplicabilityCondition(cond, predicateMap, errors, [...basePath, 'any_of']);
  }
  for (const cond of app.none_of || []) {
    checkApplicabilityCondition(cond, predicateMap, errors, [...basePath, 'none_of']);
  }
}

function checkControlPrerequisites(ctrl, predicateMap, errors, basePath) {
  for (const prereq of ctrl.control_prerequisites || []) {
    if (typeof prereq === 'string') {
      const predicateKey = prereq.includes('.') ? prereq.split('.').slice(1).join('.') : prereq;
      if (!predicateMap.has(predicateKey)) {
        addError(errors, basePath, `Unknown predicate key in control_prerequisites: ${prereq}`);
      }
    } else if (prereq.eq) {
      const { key, value } = prereq.eq;
      const predicateKey = key.includes('.') ? key.split('.').slice(1).join('.') : key;
      const pred = predicateMap.get(predicateKey);
      if (!pred) {
        addError(errors, basePath, `Unknown predicate key in control_prerequisites eq: ${key}`);
      } else if (pred.type === 'enum' && !pred.allowed_values?.includes(value)) {
        addError(errors, basePath, `Value "${value}" not in allowed_values for ${key}`);
      }
    } else if (prereq.in) {
      const { key, values } = prereq.in;
      const predicateKey = key.includes('.') ? key.split('.').slice(1).join('.') : key;
      const pred = predicateMap.get(predicateKey);
      if (!pred) {
        addError(errors, basePath, `Unknown predicate key in control_prerequisites in: ${key}`);
      } else if (pred.type === 'enum') {
        for (const v of values || []) {
          if (!pred.allowed_values?.includes(v)) {
            addError(errors, basePath, `Value "${v}" not in allowed_values for ${key}`);
          }
        }
      }
    }
  }
}

/**
 * Full validation. data must already be schema-valid.
 */
export function validateThreatModel(data) {
  const errors = [];
  const predicateMap = getPredicateMap(data.predicates);
  const controlIds = getControlIds(data.controls);

  // Skip predicate duplicate check for record format (keys are unique by definition)
  if (Array.isArray(data.predicates)) {
    const predicateKeys = new Set();
    for (let i = 0; i < (data.predicates || []).length; i++) {
      const p = data.predicates[i];
      if (predicateKeys.has(p.key)) {
        addError(errors, ['predicates', i, 'key'], `Duplicate predicate key: ${p.key}`);
      }
      predicateKeys.add(p.key);
    }
  }

  const threatIds = new Set();
  for (let i = 0; i < (data.threats || []).length; i++) {
    const t = data.threats[i];
    const basePath = ['threats', i];
    if (threatIds.has(t.threat_id)) {
      addError(errors, [...basePath, 'threat_id'], `Duplicate threat_id: ${t.threat_id}`);
    }
    threatIds.add(t.threat_id);

    // Old format: required_controls at threat level
    for (const cid of t.required_controls || []) {
      if (!controlIds.has(cid)) {
        addError(errors, [...basePath, 'required_controls'], `required_control "${cid}" does not exist in controls`);
      }
    }

    // Old format: applicability at threat level
    if (t.applicability) {
      checkApplicability(t.applicability, predicateMap, errors, [...basePath, 'applicability']);
    }

    // New format: cases array
    if (t.cases) {
      for (let j = 0; j < t.cases.length; j++) {
        const c = t.cases[j];
        const casePath = [...basePath, 'cases', j];
        for (const cid of c.required_controls || []) {
          if (!controlIds.has(cid)) {
            addError(errors, [...casePath, 'required_controls'], `required_control "${cid}" does not exist in controls`);
          }
        }
        if (c.applicability) {
          checkApplicability(c.applicability, predicateMap, errors, [...casePath, 'applicability']);
        }
      }
    }
  }

  const ctrlIds = new Set();
  for (let i = 0; i < (data.controls || []).length; i++) {
    const c = data.controls[i];
    const basePath = ['controls', i];
    if (ctrlIds.has(c.control_id)) {
      addError(errors, [...basePath, 'control_id'], `Duplicate control_id: ${c.control_id}`);
    }
    ctrlIds.add(c.control_id);
    checkControlPrerequisites(c, predicateMap, errors, basePath);
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

/**
 * Load raw object, parse with schema, then run full validation.
 * Returns { success, data, schemaError, validationErrors }.
 */
export function loadAndValidate(raw) {
  const parsed = parseThreatModel(raw);
  if (!parsed.success) {
    return {
      success: false,
      schemaError: parsed.error,
      validationErrors: [],
    };
  }
  const data = parsed.data;
  const validation = validateThreatModel(data);
  if (!validation.valid) {
    return {
      success: false,
      data,
      validationErrors: validation.errors,
    };
  }
  return {
    success: true,
    data,
    validationErrors: [],
  };
}
