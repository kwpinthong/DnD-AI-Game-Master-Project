CREATE TABLE `admin_session` (
	`token_sha256` text PRIMARY KEY NOT NULL,
	`expires_at` integer NOT NULL,
	`secret_fingerprint` text NOT NULL,
	`created_at` integer NOT NULL
);
