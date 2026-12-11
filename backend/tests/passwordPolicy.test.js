import test from 'node:test';
import assert from 'node:assert/strict';
import { validatePassword } from '../src/utils/inputValidation.js';
import {
  evaluatePassword,
  getPasswordValidationError,
  generateStrongPassword,
} from '../../frontend/src/utils/passwordPolicy.js';

test('validatePassword and frontend policy reject short or missing character classes', () => {
  assert.match(validatePassword('Ab1!'), /at least 8/i);
  assert.match(validatePassword('lowercase1!'), /uppercase/i);
  assert.match(validatePassword('UPPERCASE1!'), /lowercase/i);
  assert.match(validatePassword('NoNumbers!'), /number/i);
  assert.match(validatePassword('NoSymbol123'), /special character/i);
  assert.match(validatePassword('Has Space1!'), /spaces/i);

  assert.match(getPasswordValidationError('Ab1!'), /at least 8/i);
  assert.match(getPasswordValidationError('NoSymbol123'), /special character/i);
});

test('validatePassword and frontend policy reject common weak passwords and sequences', () => {
  for (const weak of ['Password1!', 'Admin123!', 'Qwerty99!', 'Isatu2026!', 'Fixit#2026', 'Abcd#9087', 'Kkkkk#9087']) {
    assert.ok(validatePassword(weak), `Backend should reject weak password: ${weak}`);
    const evalRes = evaluatePassword(weak);
    assert.equal(evalRes.label, 'Weak password', `Frontend should flag as Weak password: ${weak}`);
    assert.equal(evalRes.isValid, false);
  }
});

test('validatePassword and frontend policy reject passwords containing user personal info', () => {
  const ctx = {
    firstName: 'Roselyn',
    lastName: 'Villanueva',
    email: 'karendeo@gmail.com',
    idNumber: 'ISATU8423',
  };
  assert.match(validatePassword('Roselyn#92!', ctx), /name, email, or ID/i);
  assert.match(validatePassword('Karendeo@77', ctx), /name, email, or ID/i);
  assert.equal(evaluatePassword('Roselyn#92!', ctx).label, 'Weak password');
});

test('strong and good passwords pass both backend and frontend policy', () => {
  const good = 'K9#mP2xQ';
  assert.equal(validatePassword(good), null);
  const goodEval = evaluatePassword(good);
  assert.equal(goodEval.isValid, true);
  assert.equal(goodEval.label, 'Good');

  const strong = 'K9#mP2xQ!vR4';
  assert.equal(validatePassword(strong), null);
  const strongEval = evaluatePassword(strong);
  assert.equal(strongEval.isValid, true);
  assert.equal(strongEval.label, 'Strong');

  const generated = generateStrongPassword(12);
  assert.equal(validatePassword(generated), null);
  assert.equal(evaluatePassword(generated).label, 'Strong');
});
