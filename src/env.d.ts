declare module 'cloudflare:workers' {
  export const env: {
    DB: import('./academy/types').Db;
    STREAM: import('./academy/types').Stream;
    ADMIN_SETUP_CODE?: string;
  };
}

declare namespace App {
  interface Locals {
    user: import('./academy/types').User | null;
  }
}
