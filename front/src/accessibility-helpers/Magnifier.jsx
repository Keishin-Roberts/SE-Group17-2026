import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

const zoom = 1.75;

/**
 * Mirror the app in a non-interactive lens outside the root element.
 * @returns {import("react").ReactPortal} A magnified view that follows the pointer.
 */
export default function Magnifier() {
  const lensRef = useRef(null);
  const viewRef = useRef(null);

  useEffect(() => {
    const app = document.getElementById('root');
    const lens = lensRef.current;
    const view = viewRef.current;
    let frame = 0;
    let scrollPairs = [];
    let appCopy = null;

    function syncScroll() {
      // The copy uses viewport coordinates, so move page content as the page scrolls.
      if (appCopy) {
        appCopy.style.top = `${-window.scrollY}px`;
        appCopy.style.left = `${-window.scrollX}px`;
      }
      for (const [source, copy] of scrollPairs) {
        copy.scrollTop = source.scrollTop;
        copy.scrollLeft = source.scrollLeft;
      }
    }

    function refresh() {
      frame = 0;
      // Only copy the app. The portal lives outside it, so it cannot copy itself.
      const copy = app.cloneNode(true);
      copy.removeAttribute('id');
      copy.removeAttribute('role');
      copy.querySelectorAll('[id]').forEach(node => node.removeAttribute('id'));
      copy.style.position = 'relative';
      appCopy = copy;

      const controls = copy.querySelectorAll('input, select, textarea');
      app.querySelectorAll('input, select, textarea').forEach((source, index) => {
        controls[index].value = source.value;
        if (source.type === 'checkbox') controls[index].checked = source.checked;
      });

      // The wallpaper belongs to the body, outside the copied app.
      const bodyStyle = getComputedStyle(document.body);
      for (const property of ['backgroundColor', 'backgroundImage', 'backgroundSize',
        'backgroundPosition', 'backgroundRepeat']) {
        view.style[property] = bodyStyle[property];
      }
      view.style.width = app.clientWidth + 'px';
      view.style.height = app.clientHeight + 'px';
      view.replaceChildren(copy);

      const scrollable = '.chat-history, .accessibility-container, input, textarea';
      const copies = copy.querySelectorAll(scrollable);
      scrollPairs = Array.from(app.querySelectorAll(scrollable), (source, i) => [source, copies[i]]);
      syncScroll();
    }

    function queueRefresh() {
      if (!frame) frame = requestAnimationFrame(refresh);
    }

    function move(event) {
      const { clientX: x, clientY: y } = event;
      const radius = lens.offsetWidth / 2;
      const center = lens.clientWidth / 2;
      lens.style.transform = `translate(${x - radius}px, ${y - radius}px)`;
      view.style.transform = `translate(${center - x * zoom}px, ${center - y * zoom}px) scale(${zoom})`;
      lens.style.visibility = 'visible';
    }

    function hide() { lens.style.visibility = 'hidden'; }

    // React can replace a reply, tick, or badge without any mouse movement.
    const observer = new MutationObserver(queueRefresh);
    observer.observe(app, { subtree: true, attributes: true, characterData: true, childList: true });
    observer.observe(document.body, { attributes: true });
    observer.observe(document.documentElement, { attributes: true });
    app.addEventListener('input', queueRefresh);
    app.addEventListener('change', queueRefresh);
    app.addEventListener('scroll', syncScroll, true);
    window.addEventListener('scroll', syncScroll, { passive: true });
    window.addEventListener('resize', queueRefresh);
    window.addEventListener('mousemove', move);
    window.addEventListener('blur', hide);
    document.documentElement.addEventListener('mouseleave', hide);
    refresh();

    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      app.removeEventListener('input', queueRefresh);
      app.removeEventListener('change', queueRefresh);
      app.removeEventListener('scroll', syncScroll, true);
      window.removeEventListener('scroll', syncScroll);
      window.removeEventListener('resize', queueRefresh);
      window.removeEventListener('mousemove', move);
      window.removeEventListener('blur', hide);
      document.documentElement.removeEventListener('mouseleave', hide);
    };
  }, []);

  return createPortal(
    <div className="magnifier-lens" ref={lensRef} aria-hidden="true" inert>
      <div className="magnifier-view" ref={viewRef} />
    </div>,
    document.body
  );
}
