/* To you — utilitaires partagés (confettis, vibration) */
(function () {
  'use strict';

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const PALETTE = ['#4c9cde', '#2b6fae', '#a5667b', '#c2a4af', '#e3b3c4', '#d9a441', '#fffdf9', '#1f3550'];

  let canvas, ctx, W = 0, H = 0, dpr = 1;
  let parts = [];
  let raf = 0;

  function ensure() {
    if (canvas) return;
    canvas = document.getElementById('confetti');
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.id = 'confetti';
      document.body.appendChild(canvas);
    }
    ctx = canvas.getContext('2d');
    resize();
    window.addEventListener('resize', resize);
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  const rand = (a, b) => a + Math.random() * (b - a);

  function drawHeart(x, y, s) {
    ctx.beginPath();
    ctx.moveTo(0, s);
    ctx.bezierCurveTo(-s * 1.5, -s * 0.1, -s * 0.75, -s * 1.15, 0, -s * 0.4);
    ctx.bezierCurveTo(s * 0.75, -s * 1.15, s * 1.5, -s * 0.1, 0, s);
    ctx.fill();
  }

  function spawn(x, y, vx, vy) {
    const shape = Math.random();
    parts.push({
      x, y, vx, vy,
      size: rand(5, 10),
      shape: shape < 0.25 ? 'heart' : shape < 0.5 ? 'dot' : 'rect',
      color: PALETTE[(Math.random() * PALETTE.length) | 0],
      rot: rand(0, Math.PI * 2),
      rotV: rand(-7, 7),
      wob: rand(0, Math.PI * 2),
      life: rand(2.6, 4.2),
      age: 0,
    });
  }

  function step(now) {
    const dt = Math.min((now - step.last) / 1000, 0.05);
    step.last = now;
    ctx.clearRect(0, 0, W, H);

    parts = parts.filter((p) => p.age < p.life && p.y < H + 30);
    for (const p of parts) {
      p.age += dt;
      p.vy += 520 * dt;
      const drag = Math.exp(-1.8 * dt);
      p.vx *= drag;
      p.vy *= Math.exp(-0.9 * dt);
      p.wob += dt * 6;
      p.x += (p.vx + Math.sin(p.wob) * 28) * dt;
      p.y += p.vy * dt;
      p.rot += p.rotV * dt;

      const fade = Math.min(1, (p.life - p.age) / 0.6);
      ctx.save();
      ctx.globalAlpha = Math.max(0, fade);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      if (p.shape === 'rect') {
        ctx.scale(1, Math.abs(Math.cos(p.wob * 0.7)) * 0.8 + 0.2);
        ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.66);
      } else if (p.shape === 'dot') {
        ctx.beginPath();
        ctx.arc(0, 0, p.size / 2.4, 0, Math.PI * 2);
        ctx.fill();
      } else {
        drawHeart(0, 0, p.size / 2);
      }
      ctx.restore();
    }

    if (parts.length) {
      raf = requestAnimationFrame(step);
    } else {
      raf = 0;
      ctx.clearRect(0, 0, W, H);
    }
  }

  function kick() {
    if (!raf) {
      step.last = performance.now();
      raf = requestAnimationFrame(step);
    }
  }

  const ToYou = {
    reduced,

    vibrate(pattern) {
      if (navigator.vibrate) navigator.vibrate(pattern);
    },

    // Explosion depuis un point, ou pluie depuis le haut de l'écran
    confetti(opts = {}) {
      if (reduced) return;
      ensure();
      const count = opts.count || 90;
      if (opts.origin) {
        const ox = opts.origin.x * W;
        const oy = opts.origin.y * H;
        for (let i = 0; i < count; i++) {
          const a = -Math.PI / 2 + rand(-0.9, 0.9);
          const sp = rand(380, 900);
          spawn(ox, oy, Math.cos(a) * sp, Math.sin(a) * sp);
        }
      } else {
        for (let i = 0; i < count; i++) spawn(rand(0, W), rand(-60, -10), rand(-40, 40), rand(40, 220));
      }
      kick();
    },
  };

  window.ToYou = ToYou;
})();
