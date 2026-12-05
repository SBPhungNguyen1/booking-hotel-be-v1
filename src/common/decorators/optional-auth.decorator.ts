import { SetMetadata } from '@nestjs/common';

export const IS_OPTIONAL_AUTH_KEY = 'isOptionalAuth';

// The route stays available to anonymous callers, but a bearer token, when
// supplied, is verified by the normal JWT strategy and exposed as request.user.
export const OptionalAuth = () => SetMetadata(IS_OPTIONAL_AUTH_KEY, true);
