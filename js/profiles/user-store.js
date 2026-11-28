// Perfis criados pelo usuário (módulo de extração) ficam no localStorage.
const KEY = 'csim.userProfiles.v1';

export function listUserProfiles() {
  try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; }
}
export function saveUserProfile(profile) {
  const all = listUserProfiles().filter((p) => p.id !== profile.id);
  all.push({ ...profile, user: true });
  localStorage.setItem(KEY, JSON.stringify(all));
}
export function deleteUserProfile(id) {
  localStorage.setItem(KEY, JSON.stringify(listUserProfiles().filter((p) => p.id !== id)));
}
