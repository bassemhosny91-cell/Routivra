declare namespace App {
  interface Locals {
    user: import('./academy/types').User | null;
    /** The outside addresses that a form on this page may lead to. */
    payPages?: string;
  }
}
