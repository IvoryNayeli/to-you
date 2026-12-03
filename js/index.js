import { createWrap } from './wrap.bundle.js?v=15';

const canvas = document.getElementById('gift-canvas');
const tag = document.getElementById('tag');
const hero = document.getElementById('hero');
const hint = document.getElementById('hint');
const fallback = document.getElementById('fallback-open');
const ToYou = window.ToYou || { reduced: false, confetti() {}, vibrate() {} };

function showHero() {
  hero.classList.add('show');
  const steps = document.querySelectorAll('#steps li');
  steps[0].className = 'is-on';
  steps[1].className = 'is-now';
  document.getElementById('steps').setAttribute('aria-label', 'Chapitre 2 sur 5');
}

function startFallback() {
  document.body.classList.add('no-gl');
  canvas.hidden = true;
  hint.hidden = true;
  fallback.hidden = false;
  fallback.addEventListener('click', () => {
    document.body.classList.add('is-open');
    fallback.hidden = true;
    ToYou.vibrate(14);
    setTimeout(() => {
      showHero();
      ToYou.confetti({ origin: { x: 0.5, y: 0.6 }, count: 110 });
    }, 500);
  }, { once: true });
}

let wrap = null;
try {
  wrap = createWrap(canvas, {
    reducedMotion: ToYou.reduced,
    onOpen() { document.body.classList.add('is-open'); },
    onReveal: showHero,
    onDone() {
      canvas.classList.add('is-gone');
      tag.hidden = true;
      wrap.dispose();
    },
  });
  wrap.ready.then(() => requestAnimationFrame(() => canvas.classList.add('is-ready'))).catch((err) => {
    console.warn('Nœud indisponible, version simplifiée', err);
    wrap.dispose();
    startFallback();
  });
} catch (err) {
  console.warn('WebGL indisponible, version simplifiée', err);
  startFallback();
}
