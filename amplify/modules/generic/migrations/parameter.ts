/**
 * The SSM parameter that holds a backend's table names: written by `ledger.ts`, read by `ddb-migrations.config.ts`.
 * Namespace and name are Amplify's: app id and branch, or package name and user name for a sandbox. A character SSM does not
 * allow becomes its code (`_20_`), so two branches never share a parameter.
 */
export const migrationParameter = (namespace: string, name: string) =>
    `/cosplayresources/migrations/${[namespace, name].map(part => part.replace(/[^A-Za-z0-9./-]/gu, char => `_${char.codePointAt(0)!.toString(16)}_`)).join('/')}`;
