import { registerDecorator } from 'class-validator';
import type { ValidationOptions } from 'class-validator';

import { isValidCalendarDate } from '../utils/calendar-date.util.js';

/**
 * Validates a strict, real calendar date in YYYY-MM-DD format without going
 * through JavaScript Date, so impossible dates are rejected and no timezone
 * conversion can occur.
 */
export function IsCalendarDate(
  validationOptions?: ValidationOptions,
): PropertyDecorator {
  return (object: object, propertyName: string | symbol): void => {
    registerDecorator({
      name: 'isCalendarDate',
      target: object.constructor,
      propertyName: propertyName as string,
      options: validationOptions,
      validator: {
        validate(value: unknown): boolean {
          return typeof value === 'string' && isValidCalendarDate(value);
        },
        defaultMessage(): string {
          return '$property must be a valid calendar date in YYYY-MM-DD format';
        },
      },
    });
  };
}
