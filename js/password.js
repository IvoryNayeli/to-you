(function () {
  'use strict';

  const PASSWORD = 'monstrueux';
  const MESSAGES = [
    'Mmmh, essaie encore. 🤔',
    'Non, toujours pas !',
    'La prochaine tentative sera la bonne ?',
  ];

  const pw = document.getElementById('pw');
  const inputs = Array.from(pw.querySelectorAll('input'));
  const msg = document.getElementById('msg');
  const helpButton = document.getElementById('help-button');
  const success = document.getElementById('success');
  const successText = document.getElementById('success-text');

  let attempts = 0;
  let firstAttempt = true;
  let revealed = 0;
  let done = false;

  const isRevealed = (i) => inputs[i].classList.contains('revealed');
  const attempt = () => inputs.map((i) => i.value.toLowerCase()).join('');

  function focusFirstFree() {
    const free = inputs.find((i) => !i.classList.contains('revealed') && !i.value) ||
                 inputs.find((i) => !i.classList.contains('revealed'));
    if (free) free.focus();
  }

  function focusNext(from) {
    let n = from + 1;
    while (n < inputs.length && isRevealed(n)) n++;
    if (n < inputs.length) inputs[n].focus();
  }

  function win(text) {
    done = true;
    msg.classList.remove('show');
    inputs.forEach((i) => { i.disabled = true; });
    pw.classList.add('win');
    document.activeElement && document.activeElement.blur();
    window.ToYou.vibrate([20, 40, 20, 40, 60]);
    window.ToYou.confetti({ count: 70 });
    window.ToYou.confetti({ origin: { x: 0.5, y: 0.45 }, count: 80 });

    successText.innerHTML = text;
    helpButton.hidden = true;
    setTimeout(() => {
      success.classList.add('show');
      success.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 700);
  }

  function lose() {
    attempts++;
    msg.textContent = MESSAGES[Math.min(attempts - 1, MESSAGES.length - 1)];
    msg.classList.add('show');
    window.ToYou.vibrate([30, 40, 30]);

    pw.classList.add('shake');
    setTimeout(() => pw.classList.remove('shake'), 340);

    inputs.forEach((i) => { if (!i.classList.contains('revealed')) i.value = ''; });
    focusFirstFree();
    firstAttempt = false;
  }

  function evaluate() {
    if (done) return;
    const a = attempt();
    if (a === PASSWORD) {
      win(firstAttempt ? 'Du premier coup, <em>évidemment</em> ! 🏆' : '<em>Évidemment</em> ! 🏆');
    } else if (a.length === PASSWORD.length) {
      lose();
    }
  }

  // Remplit à partir de l'index donné (saisie, collage)
  function fill(start, text) {
    const letters = text.replace(/[^\p{L}]/gu, '').toUpperCase().split('');
    let idx = start;
    for (const ch of letters) {
      while (idx < inputs.length && isRevealed(idx)) idx++;
      if (idx >= inputs.length) break;
      inputs[idx].value = ch;
      idx++;
    }
    if (idx < inputs.length) focusNext(idx - 1); else inputs[inputs.length - 1].blur();
  }

  inputs.forEach((input, idx) => {
    input.addEventListener('input', () => {
      if (isRevealed(idx)) return;
      input.value = input.value.toUpperCase();
      if (input.value) {
        input.classList.remove('pop');
        void input.offsetWidth;
        input.classList.add('pop');
        focusNext(idx);
      }
      evaluate();
    });

    input.addEventListener('keydown', (e) => {
      if (e.key === 'Backspace' && !input.value && idx > 0) {
        let prev = idx - 1;
        while (prev >= 0 && isRevealed(prev)) prev--;
        if (prev >= 0) inputs[prev].focus();
      }
    });

    input.addEventListener('focus', () => input.select());

    input.addEventListener('paste', (e) => {
      const text = (e.clipboardData || window.clipboardData).getData('text');
      if (!text) return;
      e.preventDefault();
      fill(idx, text);
      evaluate();
    });
  });

  helpButton.addEventListener('click', () => {
    if (done || revealed >= PASSWORD.length) return;
    const input = inputs[revealed];
    input.value = PASSWORD[revealed].toUpperCase();
    input.classList.add('revealed');
    input.disabled = true;
    revealed++;
    window.ToYou.vibrate(10);
    if (attempt() === PASSWORD) win('<em>Évidemment</em> ! 🏆');
  });

  // Sur ordinateur, on place directement le curseur ; sur mobile on laisse le clavier fermé
  if (window.matchMedia('(pointer: fine)').matches) {
    setTimeout(() => inputs[0].focus(), 700);
  }
})();
