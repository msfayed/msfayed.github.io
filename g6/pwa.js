(() => {
  const status = document.getElementById('offline-status');
  if (!status || location.protocol === 'file:') return;

  function show(message) {
    status.textContent = message;
  }

  if (!('serviceWorker' in navigator) || !('caches' in window)) {
    show('Offline installation is unavailable in this browser.');
    return;
  }

  show('Preparing all math topics for offline use. Stay online until ready.');

  navigator.serviceWorker.register('./sw.js').then((registration) => {
    function watch(worker) {
      if (!worker) return;
      let activated = worker.state === 'activated';
      function update() {
        if (worker.state === 'activated') activated = true;
        if (worker.state === 'redundant' && !activated) {
          show(registration.active
            ? 'The offline update failed. The previous version is still available.'
            : 'Offline preparation failed. Check your connection and reload.');
        } else if (worker.state === 'installed' && registration.active) {
          show('An offline update is ready; close all Grade 6 Math tabs to apply it.');
        }
      }
      worker.addEventListener('statechange', update);
      update();
    }

    watch(registration.installing);
    registration.addEventListener('updatefound', () => watch(registration.installing));

    navigator.serviceWorker.ready.then(() => {
      if (registration.waiting) {
        show('An offline update is ready; close all Grade 6 Math tabs to apply it.');
      } else {
        show('All math topics are ready for offline use.');
      }
    }).catch((error) => {
      console.error('Grade 6 offline preparation failed:', error);
      show('Offline preparation failed. Check your connection and reload.');
    });
  }).catch((error) => {
    console.error('Grade 6 service worker registration failed:', error);
    show(navigator.serviceWorker.controller
      ? 'Offline update check failed. The current offline version remains available.'
      : 'Offline preparation failed. Check your connection and reload.');
  });
})();
