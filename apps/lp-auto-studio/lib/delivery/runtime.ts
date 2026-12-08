export const siteScript = `
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const animated = [...document.querySelectorAll('[data-motion]:not([data-motion="none"])')];
if (animated.length && !reduced.matches && 'IntersectionObserver' in window) {
  const observer = new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting || reduced.matches) continue;
      observer.unobserve(target);
      const selector = { type: 'h1, h2', image: '.media img', reveal: '.inner' }[target.dataset.motion];
      const subject = selector ? target.querySelector(selector) : null;
      if (!subject) continue;
      const run = () => window.gsap?.fromTo(subject,
        { opacity: .62, y: 14 }, { opacity: 1, y: 0, duration: .55, ease: 'power2.out', clearProps: 'transform,opacity' });
      if (window.gsap) run();
      else {
        window.studioMotion ??= new Promise(resolve => {
          const script = document.createElement('script');
          script.src = new URL('./gsap.min.js', import.meta.url).href;
          script.onload = resolve;
          document.head.append(script);
        });
        void window.studioMotion.then(() => { if (!reduced.matches) run() });
      }
    }
  }, { threshold: .16 });
  for (const block of animated) observer.observe(block);
  reduced.addEventListener('change', event => {
    if (event.matches) {
      observer.disconnect();
      for (const block of animated) {
        const nodes = block.querySelectorAll('.inner,h1,h2,.media img');
        window.gsap?.killTweensOf(nodes);
        for (const node of nodes) {
          node.style.removeProperty('opacity');
          node.style.removeProperty('transform');
        }
      }
    }
  });
}
for (const button of document.querySelectorAll('[data-stage]')) {
  let close;
  button.setAttribute('aria-expanded', 'false');
  button.addEventListener('click', async () => {
    if (close) {
      close(); close = null;
      button.setAttribute('aria-expanded', 'false');
      button.textContent = '画像を3Dで見る';
      return;
    }
    const image = button.parentElement.querySelector('img');
    if (!image) return;
    button.disabled = true;
    try {
      const stage = await import('./stage.js');
      close = await stage.openStage(image, button);
      button.setAttribute('aria-expanded', 'true');
      button.textContent = '3D表示を閉じる';
    } catch {
      button.textContent = '3Dを利用できません（画像を表示中）';
    } finally { button.disabled = false; }
  });
}
`

export const stageScript = `
import * as Three from './three.module.js';

export async function openStage(image, button) {
  const renderer = new Three.WebGLRenderer({ antialias: true, alpha: true });
  const canvas = renderer.domElement;
  canvas.className = 'site-stage';
  canvas.setAttribute('aria-label', '矢印キーまたはドラッグで回転できる画像パネル');
  canvas.setAttribute('role', 'img');
  canvas.tabIndex = 0;
  const texture = new Three.Texture(image);
  texture.colorSpace = Three.SRGBColorSpace;
  try { await image.decode(); }
  catch (error) { texture.dispose(); renderer.dispose(); throw error; }
  texture.needsUpdate = true;
  const scene = new Three.Scene();
  const camera = new Three.PerspectiveCamera(38, 1, .1, 20);
  camera.position.z = 4.8;
  const ratio = image.naturalWidth / image.naturalHeight;
  const geometry = new Three.BoxGeometry(Math.min(2.7, 2.3 * ratio), Math.min(2.3, 2.7 / ratio), .08);
  const sides = new Three.MeshBasicMaterial({ color: 0x343434 });
  const front = new Three.MeshBasicMaterial({ map: texture });
  const panel = new Three.Mesh(geometry, [sides, sides, sides, sides, front, sides]);
  panel.rotation.set(.06, -.16, 0);
  scene.add(panel);
  button.before(canvas);
  image.hidden = true;
  const draw = () => renderer.render(scene, camera);
  const resize = () => {
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if (!width || !height) return;
    camera.aspect = width / height;
    camera.position.z = Math.max(4.8, 3.7 / camera.aspect);
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    renderer.setSize(width, height, false);
    draw();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  let pointer = null;
  canvas.style.touchAction = 'pan-y';
  canvas.addEventListener('pointerdown', event => {
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', event => {
    if (!pointer || event.pointerId !== pointer.id) return;
    panel.rotation.y += (event.clientX - pointer.x) * .012;
    panel.rotation.x += (event.clientY - pointer.y) * .012;
    pointer.x = event.clientX; pointer.y = event.clientY; draw();
  });
  canvas.addEventListener('lostpointercapture', () => { pointer = null; });
  canvas.addEventListener('keydown', event => {
    const direction = { ArrowLeft: [0, -.12], ArrowRight: [0, .12], ArrowUp: [-.12, 0], ArrowDown: [.12, 0] }[event.key];
    if (!direction) return;
    event.preventDefault();
    panel.rotation.x += direction[0]; panel.rotation.y += direction[1]; draw();
  });
  resize();
  return () => {
    observer.disconnect(); texture.dispose(); geometry.dispose(); front.dispose(); sides.dispose();
    renderer.dispose(); renderer.forceContextLoss(); canvas.remove(); image.hidden = false;
  };
}
`
