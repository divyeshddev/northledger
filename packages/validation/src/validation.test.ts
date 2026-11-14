import { describe, expect, it } from 'vitest';
import { loginSchema, registerSchema } from './index';

describe('auth schemas', () => {
  it('accepts a valid login and trims the email', () => {
    const r = loginSchema.parse({ email: '  a@b.ca ', password: 'x' });
    expect(r.email).toBe('a@b.ca');
  });
  it('rejects bad emails with a plain message', () => {
    const r = loginSchema.safeParse({ email: 'nope', password: 'x' });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.message).toBe('Enter a valid email address.');
  });
  it('enforces password length and confirmation on register', () => {
    const base = { fullName: 'A B', email: 'a@b.ca', password: 'short', confirmPassword: 'short' };
    expect(registerSchema.safeParse(base).success).toBe(false);
    const long = 'a-long-enough-password';
    expect(
      registerSchema.safeParse({ ...base, password: long, confirmPassword: long }).success,
    ).toBe(true);
    const mismatch = registerSchema.safeParse({
      ...base,
      password: long,
      confirmPassword: long + 'x',
    });
    expect(mismatch.success).toBe(false);
    expect(mismatch.error?.issues[0]?.path).toEqual(['confirmPassword']);
  });
});
