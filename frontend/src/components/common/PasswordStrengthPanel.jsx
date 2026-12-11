import React, { useMemo } from 'react';
import { Check, Circle, AlertCircle, CheckCircle2 } from 'lucide-react';
import { evaluatePassword } from '../../utils/passwordPolicy';

export const PasswordStrengthPanel = ({
  password = '',
  context = {},
  alwaysShowRules = true,
}) => {
  const { firstName, lastName, email, idNumber } = context || {};
  const evaluation = useMemo(
    () => evaluatePassword(password, { firstName, lastName, email, idNumber }),
    [password, firstName, lastName, email, idNumber]
  );

  const hasTyped = String(password || '').length > 0;
  if (!hasTyped && !alwaysShowRules) return null;

  return (
    <div className="pw-strength-panel" aria-live="polite">
      {hasTyped && (
        <div className="pw-strength-meter-row">
          <div className="pw-strength-bars" role="meter" aria-label="Password strength" aria-valuemin={0} aria-valuemax={4} aria-valuenow={evaluation.score}>
            {[1, 2, 3, 4].map((step) => (
              <span
                key={step}
                className="pw-strength-segment"
                style={{
                  backgroundColor: step <= evaluation.score ? evaluation.color : '#e2e8f0',
                }}
              />
            ))}
          </div>
          <span className="pw-strength-label" style={{ color: evaluation.color }}>
            {evaluation.label}
          </span>
        </div>
      )}

      {evaluation.weakReason && (
        <div className="pw-strength-warning" role="alert">
          <AlertCircle size={13} style={{ flexShrink: 0, marginTop: '1px' }} aria-hidden="true" />
          <span>{evaluation.weakReason}</span>
        </div>
      )}

      <ul className="pw-rules-list" aria-label="Password requirements">
        {evaluation.rules.map((rule) => (
          <li
            key={rule.id}
            className={`pw-rule-item ${rule.met ? 'is-met' : hasTyped ? 'is-unmet' : ''}`}
          >
            {rule.met ? (
              <Check size={13} className="pw-rule-icon" aria-hidden="true" />
            ) : (
              <Circle size={11} className="pw-rule-icon" aria-hidden="true" />
            )}
            <span>{rule.label}</span>
          </li>
        ))}
      </ul>
    </div>
  );
};

export const PasswordMatchHint = ({ password = '', confirmPassword = '' }) => {
  if (!confirmPassword) return null;
  const matches = password === confirmPassword;
  return (
    <div
      className={`pw-match-hint ${matches ? 'is-match' : 'is-mismatch'}`}
      aria-live="polite"
    >
      {matches ? (
        <CheckCircle2 size={13} aria-hidden="true" />
      ) : (
        <AlertCircle size={13} aria-hidden="true" />
      )}
      <span>{matches ? 'Passwords match' : 'Passwords do not match'}</span>
    </div>
  );
};
