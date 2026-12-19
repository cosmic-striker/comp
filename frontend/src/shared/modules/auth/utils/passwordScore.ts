/**
 * Computes a password strength score from 0 to 6.
 *
 * Criteria:
 * (a) length >= 8
 * (b) length >= 12
 * (c) has uppercase letter
 * (d) has lowercase letter
 * (e) has digit
 * (f) has special character
 */
export function computePasswordScore(password: string): number {
  let score = 0;

  if (password.length >= 8) score++;
  if (password.length >= 12) score++;
  if (/[A-Z]/.test(password)) score++;
  if (/[a-z]/.test(password)) score++;
  if (/\d/.test(password)) score++;
  if (/[!@#$%^&*()_+\-=\[\]{}|;':",.<>?/~`\\]/.test(password)) score++;

  return score;
}

/**
 * Maps a numeric score to a human-readable label and hex colour.
 */
export function getStrengthLevel(score: number): { label: string; colour: string } {
  switch (score) {
    case 1:
      return { label: 'Poor', colour: '#ef4444' };       // red-500
    case 2:
      return { label: 'Weak', colour: '#f97316' };       // orange-500
    case 3:
      return { label: 'Fair', colour: '#eab308' };       // yellow-500
    case 4:
      return { label: 'Good', colour: '#84cc16' };       // lime-500
    case 5:
      return { label: 'Strong', colour: '#22c55e' };     // green-500
    case 6:
      return { label: 'Perfect', colour: '#14b8a6' };    // teal-500
    default:
      return { label: '', colour: '' };
  }
}
