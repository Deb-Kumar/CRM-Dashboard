import { AppError } from './AppError.js';

export function assertNonNegativeIntegerMinor(amountMinor: number, fieldName = 'amountMinor'): number {
  if (!Number.isInteger(amountMinor) || amountMinor < 0) {
    throw new AppError(`${fieldName} must be a non-negative integer in minor units`, 400, 'INVALID_AMOUNT');
  }
  return amountMinor;
}

export function assertPositiveIntegerMinor(amountMinor: number, fieldName = 'amountMinor'): number {
  if (!Number.isInteger(amountMinor) || amountMinor <= 0) {
    throw new AppError(`${fieldName} must be a positive integer in minor units`, 400, 'INVALID_AMOUNT');
  }
  return amountMinor;
}

export function sumMinor(values: number[]): number {
  return values.reduce((acc, v) => acc + v, 0);
}

export function formatMinorToMajorString(amountMinor: number, currency = 'INR'): string {
  const sign = amountMinor < 0 ? '-' : '';
  const abs = Math.abs(amountMinor);
  const major = (abs / 100).toFixed(2);
  return `${sign}${currency} ${major}`;
}
