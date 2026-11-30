(function () {
  'use strict';

  const TOTAL = 10;
  const cards = Array.from(document.querySelectorAll('#cards .card'));
  const countEl = document.getElementById('count');
  const meterFill = document.getElementById('meter-fill');
  const finale = document.getElementById('finale');
  const finaleButton = document.getElementById('finale-button');
  const finaleText = document.getElementById('finale-text');
  const reader = document.getElementById('reader');
  const readerLabel = document.getElementById('reader-label');
  const readerTitle = document.getElementById('reader-title');
  const readerText = document.getElementById('reader-text');
  const readerActions = document.getElementById('reader-actions');

  let readCount = 0;
  let hintTimer = null;
  let finaleShown = false;
  let closing = false;

  // Sépare le titre (surligné) du corps du texte
  function parse(node) {
    const clone = node.cloneNode(true);
    const hl = clone.querySelector('.highlight');
    const title = hl ? hl.textContent.trim() : '';
    if (hl) hl.remove();
    return { title, text: clone.textContent.replace(/\s+/g, ' ').trim() };
  }

  const reasons = cards.map((card) => {
    const data = parse(card.parentElement.querySelector('.reason-text'));
    card.querySelector('.card__title').textContent = data.title;
    return data;
  });

  function makeButton(label, cls, onClick) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn ' + cls;
    b.textContent = label;
    b.addEventListener('click', onClick);
    return b;
  }

  function openReader({ label, title, text, last }) {
    readerLabel.textContent = label;
    readerTitle.textContent = title;
    readerText.textContent = text;
    readerActions.replaceChildren();

    if (last) {
      const go = document.createElement('a');
      go.className = 'btn btn--rose btn--block';
      go.href = 'invitation.html';
      go.innerHTML = 'Et maintenant ... <span class="arrow" aria-hidden="true">&rarr;</span>';
      readerActions.append(go, makeButton('Relire encore un peu', 'btn--ghost btn--block', closeReader));
    } else {
      readerActions.append(makeButton('Continuer', 'btn--block', closeReader));
    }

    closing = false;
    reader.showModal();
    reader.scrollTop = 0;
    requestAnimationFrame(() => requestAnimationFrame(() => reader.classList.add('in')));
  }

  function closeReader() {
    if (closing || !reader.open) return;
    closing = true;
    reader.classList.remove('in');
    setTimeout(() => {
      reader.close();
      closing = false;
      afterClose();
    }, 420);
  }

  reader.addEventListener('cancel', (e) => { e.preventDefault(); closeReader(); });
  reader.addEventListener('click', (e) => { if (e.target === reader) closeReader(); });

  function afterClose() {
    updateHint();
    if (readCount === TOTAL && !finaleShown) {
      finaleShown = true;
      window.ToYou.confetti({ origin: { x: 0.5, y: 0.7 }, count: 70 });
      setTimeout(() => {
        finale.classList.add('show');
        finale.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 700);
    }
  }

  function updateHint() {
    cards.forEach((c) => c.classList.remove('hint'));
    clearTimeout(hintTimer);
    const next = cards.find((c) => !c.classList.contains('is-read'));
    if (next) hintTimer = setTimeout(() => next.classList.add('hint'), 6000);
  }

  function setProgress() {
    countEl.textContent = readCount;
    meterFill.style.setProperty('--p', readCount);
  }

  cards.forEach((card, i) => {
    card.addEventListener('click', () => {
      const first = !card.classList.contains('is-read');
      if (first) {
        card.classList.add('is-read');
        card.classList.remove('hint');
        card.setAttribute('aria-label', 'Raison n°' + (i + 1) + ' : ' + reasons[i].title + ' (relire)');
        readCount++;
        setProgress();
        window.ToYou.vibrate(12);
      }
      const open = () => openReader({
        label: 'Raison n°' + (i + 1),
        title: reasons[i].title,
        text: reasons[i].text,
      });
      if (first && !window.ToYou.reduced) setTimeout(open, 650); else open();
    });
  });

  finaleButton.addEventListener('click', () => {
    const d = parse(finaleText);
    window.ToYou.vibrate([12, 30, 12]);
    openReader({ label: 'Conclusion', title: d.title, text: d.text, last: true });
  });

  updateHint();
})();
