import { defineEnvVars } from '@sveltejs/kit/env';

export const variables = defineEnvVars({
	GOOGLE_CLIENT_ID: { static: true },
	GOOGLE_CLIENT_SECRET: { static: true },
	GOOGLE_REDIRECT_URI: { static: true },
	DATABASE_URL: { static: true }
});
