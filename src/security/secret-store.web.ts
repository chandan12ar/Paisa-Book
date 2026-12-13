/**
 * Web app: browsers have no Keychain, so device secrets sit in this site's own storage (localStorage), next
 * to the database. Only this site can read them, and only on this phone. The relay still only ever sees
 * encrypted messages. Anyone who can open this browser on the unlocked phone can open the app.
 */
const PREFIX = 'paisabook.secret.';

function store(): Storage {
  if (typeof localStorage === 'undefined') throw new Error('No browser storage');
  return localStorage;
}

export const secretStore = {
  get: async (name: string): Promise<string | null> => store().getItem(PREFIX + name),
  set: async (name: string, value: string): Promise<void> => store().setItem(PREFIX + name, value),
  remove: async (name: string): Promise<void> => store().removeItem(PREFIX + name),
};
