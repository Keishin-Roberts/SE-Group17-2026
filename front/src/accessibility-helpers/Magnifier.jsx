import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

/** Adds a circle with content magnified within
 *  Magnifier lens follows the mouse to zoom in on content hovered over
 */

function Magnifier({ isActive, zoom = 1.75, size = 180 }) {
  const lensRef = useRef(null);
  const cloneContainerRef = useRef(null);

  useEffect(() => {
    if (!isActive) return;

    const cloneContainer = cloneContainerRef.current;
    const lens = lensRef.current;
    if (!cloneContainer || !lens) return;

    const updateClone = () => {
      // Clone document.body so all #root and page-level CSS selectors still match
      const bodyClone = document.body.cloneNode(true);

      // Remove the lens itself from the clone
      const nestedLens = bodyClone.querySelector('.magnifier-lens');
      if (nestedLens) nestedLens.remove();

      // Strip IDs from form inputs/labels only, keeping #root intact for layout CSS
      bodyClone.querySelectorAll('input[id], select[id], label[for]').forEach((el) => {
        el.removeAttribute('id');
        el.removeAttribute('for');
      });

      // Sync live input, slider, and checkbox values
      const origInputs = document.body.querySelectorAll('input, select');
      const cloneInputs = bodyClone.querySelectorAll('input, select');
      origInputs.forEach((input, index) => {
        if (!cloneInputs[index]) return;
        if (input.type === 'checkbox') {
          cloneInputs[index].checked = input.checked;
        } else {
          cloneInputs[index].value = input.value;
        }
      });

      // Render as a plain div with body's exact layout dimensions
      const wrapper = document.createElement('div');
      wrapper.style.width = `${document.documentElement.scrollWidth}px`;
      wrapper.style.height = `${document.documentElement.scrollHeight}px`;
      wrapper.style.margin = '0';
      wrapper.style.padding = getComputedStyle(document.body).padding;
      wrapper.style.position = 'relative';
      wrapper.append(...bodyClone.childNodes);

      cloneContainer.replaceChildren(wrapper);
    };

    updateClone();

    const handleSync = () => {
      requestAnimationFrame(updateClone);
    };

    const handleMouseMove = (e) => {
      // Use inner clientWidth/clientHeight so the 3px border never offsets the center
      const innerRadiusX = lens.clientWidth / 2;
      const innerRadiusY = lens.clientHeight / 2;
      const outerRadius = size / 2;

      lens.style.left = `${e.clientX - outerRadius}px`;
      lens.style.top = `${e.clientY - outerRadius}px`;

      // Document coordinates of the cursor
      const pageX = e.clientX + window.scrollX;
      const pageY = e.clientY + window.scrollY;

      const offsetX = innerRadiusX - pageX * zoom;
      const offsetY = innerRadiusY - pageY * zoom;

      cloneContainer.style.transform = `translate(${offsetX}px, ${offsetY}px) scale(${zoom})`;
    };

    window.addEventListener('mousemove', handleMouseMove, { passive: true });
    window.addEventListener('resize', handleSync);
    document.addEventListener('change', handleSync);
    document.addEventListener('input', handleSync);

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('resize', handleSync);
      document.removeEventListener('change', handleSync);
      document.removeEventListener('input', handleSync);
      cloneContainer.replaceChildren();
    };
  }, [isActive, zoom, size]);

  if (!isActive) return null;

  return createPortal(
    <div
      ref={lensRef}
      className="magnifier-lens"
      aria-hidden="true"
      style={{
        position: 'fixed',
        boxSizing: 'border-box',
        width: `${size}px`,
        height: `${size}px`,
        borderRadius: '50%',
        overflow: 'hidden',
        pointerEvents: 'none',
        border: '3px solid currentColor',
        boxShadow: '0 8px 24px rgba(0, 0, 0, 0.35)',
        zIndex: 9999,
        backgroundColor: 'var(--bg-color, #ffffff)',
        left: '-9999px',
        top: '-9999px',
      }}
    >
      <div
        ref={cloneContainerRef}
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          transformOrigin: '0 0',
          pointerEvents: 'none',
        }}
      />
    </div>,
    document.body
  );
}

export default Magnifier;
