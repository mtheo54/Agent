/* Notifications de l'appli OMNIS : le PC envoie une notification vide (rien de privé ne passe par Google ou Apple),
   le téléphone vient lire ce qui attend et l'affiche. Rien n'est mis en cache : l'appli montre toujours l'état réel. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('push', e => e.waitUntil((async () => {
  let titre = 'OMNIS', corps = 'Ouvre l\'appli : quelque chose t\'attend.';
  try {
    const r = await fetch('/api/etat', { credentials: 'same-origin', cache: 'no-store' });
    if (r.ok) {
      const s = await r.json(), v = s.validations.length, p = s.aPoster.length;
      const morceaux = [v ? `${v} validation${v > 1 ? 's' : ''} t'attend${v > 1 ? 'ent' : ''}` : '', p ? `${p} vidéo${p > 1 ? 's' : ''} prête${p > 1 ? 's' : ''} à poster sur TikTok` : ''].filter(Boolean);
      if (morceaux.length) corps = morceaux.join(' · ');
      if (v) titre = `OMNIS attend ton feu vert`;
      else if (p) titre = 'OMNIS : à poster';
    }
  } catch { /* PC injoignable : message générique */ }
  await self.registration.showNotification(titre, { body: corps, tag: 'omnis', renotify: true, icon: '/icone.svg', badge: '/icone.svg' });
})()));
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil((async () => {
    const l = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (l.length) return l[0].focus();
    return self.clients.openWindow('/');
  })());
});
