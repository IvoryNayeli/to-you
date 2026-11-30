(function () {
  'use strict';

  const buttonsContainer = document.getElementById('buttons-container');
  const yesButton = document.getElementById('yes-button');
  const noButton = document.getElementById('no-button');
  const successContainer = document.getElementById('success-container');
  const loadingContainer = document.getElementById('loading-container');
  const refusalForm = document.getElementById('refusal-form');
  const submitRefusal = document.getElementById('submit-refusal');
  const refusalMessage = document.getElementById('refusal-message');
  const resultContainer = document.getElementById('result-container');
  const endpoint = 'https://formsubmit.co/ajax/coralieludwig@outlook.fr';

  // Envoi de l'email : délai maximal et une nouvelle tentative. L'interface ne l'attend pas.
  async function postOnce(message) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 12000);
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
        },
        body: JSON.stringify({
          _subject: 'Reponse site to-you',
          _captcha: 'false',
          message,
        }),
        signal: ctrl.signal,
      });
      return response.ok;
    } catch (error) {
      console.log(error);
      return false;
    } finally {
      clearTimeout(timer);
    }
  }

  async function sendResponse(message) {
    if (await postOnce(message)) return true;
    await new Promise((r) => setTimeout(r, 2500));
    return postOnce(message);
  }

  function reveal(el) {
    el.classList.add('show');
    setTimeout(() => el.scrollIntoView({ behavior: 'smooth', block: 'center' }), 150);
  }

  // L'affichage passe toujours en premier ; le reste (vibration, confettis, email) est accessoire
  const safely = (fn) => { try { fn(); } catch (e) { console.warn(e); } };

  yesButton.addEventListener('click', () => {
    yesButton.disabled = true;
    buttonsContainer.style.display = 'none';
    reveal(successContainer);
    safely(() => window.ToYou.vibrate([20, 40, 20, 40, 80]));
    safely(() => window.ToYou.confetti({ count: 70 }));
    safely(() => window.ToYou.confetti({ origin: { x: 0.5, y: 0.6 }, count: 90 }));
    sendResponse('Il a dit OUI ❤️');
  });

  // Le « Non » hésite deux fois avant de se laisser attraper
  let dodges = 0;
  let skipClick = false;

  function dodge() {
    dodges++;
    const rect = noButton.getBoundingClientRect();
    const current = new DOMMatrixReadOnly(getComputedStyle(noButton).transform);
    let dx = (Math.random() < 0.5 ? -1 : 1) * (50 + Math.random() * 40);
    const dy = (dodges === 1 ? 1 : -1) * (36 + Math.random() * 24);
    if (rect.left + dx < 12 || rect.right + dx > window.innerWidth - 12) dx = -dx;
    noButton.style.transform = `translate(${current.m41 + dx}px, ${current.m42 + dy}px) rotate(${dx > 0 ? 4 : -4}deg)`;
    yesButton.style.transform = `scale(${1 + dodges * 0.07})`;
    window.ToYou.vibrate(8);
  }

  noButton.addEventListener('pointerdown', (e) => {
    if (dodges >= 2) return;
    e.preventDefault();
    dodge();
    skipClick = true;
    setTimeout(() => { skipClick = false; }, 500);
  });

  noButton.addEventListener('click', () => {
    if (skipClick) return;
    buttonsContainer.style.display = 'none';
    reveal(loadingContainer);

    setTimeout(() => {
      loadingContainer.style.display = 'none';
      reveal(refusalForm);
    }, 1444);
  });

  submitRefusal.addEventListener('click', () => {
    const text = refusalMessage.value.trim();
    if (!text) {
      refusalMessage.focus();
      return;
    }

    submitRefusal.disabled = true;
    refusalForm.style.display = 'none';
    reveal(resultContainer);
    sendResponse('Refus 😢 Raison : ' + text);
  });
})();
