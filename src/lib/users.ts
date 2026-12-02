import { all, first, run } from "./db";
import { newId, nowIso } from "./util";

export interface User {
  id: string;
  email: string;
  name: string;
}

/** The owner record for a signed-in email, created on first sight. Who may sign in is decided by Cloudflare Access. */
export async function ensureUser(email: string): Promise<User> {
  const existing = await first<User>("SELECT id, email, name FROM users WHERE email = ?", email);
  if (existing) return existing;
  const local = email.split("@")[0] ?? email;
  const name =
    local
      .replace(/[._-]+/g, " ")
      .replace(/\b\w/g, (c) => c.toUpperCase())
      .slice(0, 60) || email;
  const user = { id: newId(), email, name };
  await run("INSERT OR IGNORE INTO users (id, email, name, created_at) VALUES (?, ?, ?, ?)", user.id, email, name, nowIso());
  return (await first<User>("SELECT id, email, name FROM users WHERE email = ?", email)) ?? user;
}

export const listUsers = () => all<User>("SELECT id, email, name FROM users ORDER BY name");
