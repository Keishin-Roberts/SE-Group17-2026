import { useEffect } from 'react';

function Narrator({ isActive }) {
  useEffect(() => {
    if (!('speechSynthesis' in window)) return;

    const speak = (text) => {
      if (!text) return;
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      window.speechSynthesis.speak(utterance);
    };

    if (!isActive) {
      window.speechSynthesis.cancel();
      return;
    }

    speak('Narrator enabled');

    const handleInteraction = (e) => {
      const target = e.target;

      // Ignore the magnifier overlay and broad layout containers
      if (
        target.closest('.magnifier-lens') ||
        (['HTML', 'BODY', 'MAIN', 'DIV', 'UL'].includes(target.tagName) &&
          target.children.length > 0)
      ) {
        return;
      }

      // 1. Handle toggle switches (checkbox inputs)
      if (target.tagName === 'INPUT' && target.type === 'checkbox') {
        const wrapper = target.closest('.switch-wrapper');
        const label =
          target.getAttribute('aria-label') ||
          wrapper?.querySelector('.switch-label')?.innerText ||
          'Toggle switch';
        const state = target.checked ? 'on' : 'off';
        speak(`${label}, ${state}`);
        return;
      }

      // 2. Handle sliders (range inputs like Text Size)
      if (target.tagName === 'INPUT' && target.type === 'range') {
        const container = target.closest('.font-size-slider');
        const label =
          target.getAttribute('aria-label') ||
          container?.querySelector('.slider-title')?.innerText ||
          'Slider';
        speak(`${label} ${target.value} pixels`);
        return;
      }

      // 3. Handle native <select> dropdowns
      if (target.tagName === 'SELECT') {
        const label =
          target.getAttribute('aria-label') ||
          target.labels?.[0]?.innerText ||
          'Dropdown box';
        const selectedText = target.options[target.selectedIndex]?.text || '';
        speak(`${label}, selected ${selectedText}`);
        return;
      }

      // 4. Handle general text, headings, buttons, and custom dropdown options
      const textToRead =
        target.getAttribute('aria-label') ||
        target.labels?.[0]?.innerText ||
        target.innerText ||
        target.value ||
        target.alt;

      if (textToRead && textToRead.trim()) {
        speak(textToRead.trim());
      }
    };

    // Announce updated values when the user toggles a switch, drags a slider, or picks a font
    const handleChange = (e) => {
      const target = e.target;

      if (target.tagName === 'INPUT' && target.type === 'checkbox') {
        const wrapper = target.closest('.switch-wrapper');
        const label =
          wrapper?.querySelector('.switch-label')?.innerText || 'Switch';
        speak(`${label} turned ${target.checked ? 'on' : 'off'}`);
      } else if (target.tagName === 'INPUT' && target.type === 'range') {
        speak(`${target.value} pixels`);
      } else if (target.tagName === 'SELECT') {
        const selectedText = target.options[target.selectedIndex]?.text || '';
        speak(`Selected ${selectedText}`);
      }
    };

    document.addEventListener('mouseover', handleInteraction);
    document.addEventListener('focusin', handleInteraction);
    document.addEventListener('change', handleChange);

    return () => {
      document.removeEventListener('mouseover', handleInteraction);
      document.removeEventListener('focusin', handleInteraction);
      document.removeEventListener('change', handleChange);
      window.speechSynthesis.cancel();
    };
  }, [isActive]);

  return null;
}

export default Narrator;
