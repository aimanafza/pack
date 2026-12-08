// The password rules people see while they type. The server checks the same ones
// (backend/app/core/security.py, PASSWORD_RULES), so keep the two in step.
export const PASSWORD_RULES = [
  { key: 'length', label: 'At least 8 characters', test: (p) => p.length >= 8 },
  { key: 'lower', label: 'A lowercase letter', test: (p) => /\p{Ll}/u.test(p) },
  { key: 'upper', label: 'An uppercase letter', test: (p) => /\p{Lu}/u.test(p) },
  { key: 'number', label: 'A number', test: (p) => /\d/.test(p) },
  { key: 'special', label: 'A special character', test: (p) => /[^\p{L}\p{N}\s]/u.test(p) },
]

// bcrypt reads only the first 72 bytes, so the server refuses anything longer
export const PASSWORD_MAX = 64

export function passwordPasses(password) {
  return password.length <= PASSWORD_MAX && PASSWORD_RULES.every((r) => r.test(password))
}

// 0 (nothing typed) to 4. Every rule met is Strong; a longer one is Very strong.
export function passwordStrength(password) {
  if (!password) return { score: 0, label: '' }
  const met = PASSWORD_RULES.filter((r) => r.test(password)).length
  if (met === PASSWORD_RULES.length && password.length >= 12) return { score: 4, label: 'Very strong' }
  if (met === PASSWORD_RULES.length) return { score: 3, label: 'Strong' }
  if (met >= 3) return { score: 2, label: 'Fair' }
  return { score: 1, label: 'Weak' }
}
